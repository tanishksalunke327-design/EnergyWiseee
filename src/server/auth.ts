import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { organizations, profiles } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import type { UserProfile, UserRole } from '../lib/types.ts';

const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32).toString('hex');

export function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production' && process.env.STRICT_PROD_ENV === 'true') {
    throw new Error('SESSION_SECRET environment variable must be configured with at least 16 characters in production.');
  }
  return EPHEMERAL_DEV_SECRET;
}

export const SESSION_COOKIE_NAME = 'ew_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours

export interface SessionPayload {
  profileId: number;
  organizationId: number;
  email: string;
  role: UserRole;
  exp: number;
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return {
    hash: derived.toString('hex'),
    salt,
  };
}

export function verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
  if (!storedHash || !storedSalt) return false;
  const { hash } = hashPassword(password, storedSalt);
  const bufA = Buffer.from(hash, 'hex');
  const bufB = Buffer.from(storedHash, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function validatePasswordStrength(password: string): { valid: boolean; reason?: string } {
  if (password.length < 8 || password.length > 128) {
    return { valid: false, reason: 'Password must be between 8 and 128 characters.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, reason: 'Password must contain at least one uppercase letter.' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, reason: 'Password must contain at least one lowercase letter.' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, reason: 'Password must contain at least one number.' };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { valid: false, reason: 'Password must contain at least one special character.' };
  }
  return { valid: true };
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const bufA = Buffer.from(providedSig);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    if (!parsed.profileId || !parsed.organizationId || !parsed.role) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: SESSION_TTL_SECONDS * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export interface AuthenticatedRequest extends Request {
  authProfile?: UserProfile;
}

export function sanitizeProfileRow(row: typeof profiles.$inferSelect): UserProfile {
  return {
    id: row.id,
    organizationId: row.organizationId,
    departmentId: row.departmentId,
    uid: row.uid,
    email: row.email,
    fullName: row.fullName,
    role: row.role as UserRole,
    isActive: row.isActive,
    createdAt: row.createdAt ? row.createdAt.toISOString() : undefined,
  };
}

/**
 * Verifies CSRF protection on cookie-authenticated state-changing requests.
 */
export function verifyCsrfForCookieAuth(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  // If using explicit Bearer token, CSRF cookie risk does not apply
  if (req.headers.authorization?.startsWith('Bearer ')) {
    return true;
  }
  // Require custom header or matching Origin/Host
  if (req.headers['x-requested-with'] === 'EnergyWiseSPA') {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && host) {
    try {
      const parsed = new URL(origin);
      return parsed.host === host;
    } catch {
      return false;
    }
  }
  return false;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const cookies = parseCookieHeader(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME];
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    let profileRow: typeof profiles.$inferSelect | undefined;

    if (bearerToken) {
      // First check if bearerToken is our signed session token
      const sessionPayload = verifySessionToken(bearerToken);
      if (sessionPayload) {
        const rows = await db
          .select()
          .from(profiles)
          .where(eq(profiles.id, sessionPayload.profileId))
          .limit(1);
        profileRow = rows[0];
      } else {
        // Otherwise verify as Firebase ID token
        try {
          const decoded = await adminAuth.verifyIdToken(bearerToken);
          const byUid = await db
            .select()
            .from(profiles)
            .where(eq(profiles.uid, decoded.uid))
            .limit(1);
          if (byUid[0]) {
            profileRow = byUid[0];
          } else if (decoded.email) {
            const byEmail = await db
              .select()
              .from(profiles)
              .where(eq(profiles.email, decoded.email.toLowerCase()))
              .limit(1);
            profileRow = byEmail[0];
          }
        } catch {
          res.status(401).json({ error: 'Unauthorized: Invalid or expired authentication token.' });
          return;
        }
      }
    } else if (cookieToken) {
      if (!verifyCsrfForCookieAuth(req)) {
        res.status(403).json({ error: 'CSRF validation failed.' });
        return;
      }
      const sessionPayload = verifySessionToken(cookieToken);
      if (!sessionPayload) {
        clearSessionCookie(res);
        res.status(401).json({ error: 'Session expired. Please sign in again.' });
        return;
      }
      const rows = await db
        .select()
        .from(profiles)
        .where(eq(profiles.id, sessionPayload.profileId))
        .limit(1);
      profileRow = rows[0];
    }

    if (!profileRow) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!profileRow.isActive) {
      res.status(403).json({ error: 'Account is deactivated. Contact your administrator.' });
      return;
    }

    req.authProfile = sanitizeProfileRow(profileRow);
    next();
  } catch (err) {
    console.error('Authentication middleware error:', err);
    res.status(500).json({ error: 'Authentication verification failed.' });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authProfile) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.authProfile.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}

export async function ensureOrgForGoogleUser(
  uid: string,
  email: string,
  fullName: string
): Promise<UserProfile> {
  const normalizedEmail = email.toLowerCase().trim();
  const existingByUid = await db
    .select()
    .from(profiles)
    .where(eq(profiles.uid, uid))
    .limit(1);
  if (existingByUid[0]) {
    return sanitizeProfileRow(existingByUid[0]);
  }

  const existingByEmail = await db
    .select()
    .from(profiles)
    .where(eq(profiles.email, normalizedEmail))
    .limit(1);
  if (existingByEmail[0]) {
    const updated = await db
      .update(profiles)
      .set({ uid, updatedAt: new Date() })
      .where(eq(profiles.id, existingByEmail[0].id))
      .returning();
    return sanitizeProfileRow(updated[0]);
  }

  // Create a new organization if none exists yet, making the first Google user admin;
  // otherwise attach to first org as staff (prevents privilege escalation on existing orgs)
  const existingOrgs = await db.select().from(organizations).limit(1);
  let orgId: number;
  let assignedRole: UserRole = 'staff';

  if (existingOrgs.length === 0) {
    const [newOrg] = await db
      .insert(organizations)
      .values({
        name: 'My Organization',
        orgType: 'Commercial & Campus',
        currency: 'INR',
        defaultRatePerKwh: 8.5,
      })
      .returning();
    orgId = newOrg.id;
    assignedRole = 'admin';
  } else {
    orgId = existingOrgs[0].id;
    const orgProfiles = await db
      .select()
      .from(profiles)
      .where(eq(profiles.organizationId, orgId))
      .limit(1);
    if (orgProfiles.length === 0) {
      assignedRole = 'admin';
    }
  }

  const [created] = await db
    .insert(profiles)
    .values({
      organizationId: orgId,
      uid,
      email: normalizedEmail,
      fullName: fullName || normalizedEmail.split('@')[0],
      role: assignedRole,
      isActive: true,
    })
    .returning();

  return sanitizeProfileRow(created);
}
