import { and, desc, eq, gte, lte } from 'drizzle-orm';
import express, { type Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db, isDatabaseConfigured } from '../db/index.ts';
import {
  aiRecommendations,
  auditLogs,
  departments,
  electricityRates,
  energyAlerts,
  energyGoals,
  energyReadings,
  organizations,
  profiles,
  wastageReports,
} from '../db/schema.ts';
import { detectEnergyAlerts } from '../lib/alertsEngine.ts';
import { isValidIsoDate, parseAndValidateReadingsCsv } from '../lib/csvUtils.ts';
import {
  calculateElectricityCost,
  calculateReadingConsumption,
} from '../lib/energyCalculations.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import type {
  Department,
  EnergyAlert,
  EnergyReading,
  Organization,
  UserRole,
  WastageReport,
} from '../lib/types.ts';
import { analyzeEnergyWithGeminiOrFallback } from './aiService.ts';
import {
  clearSessionCookie,
  ensureOrgForGoogleUser,
  hashPassword,
  parseCookieHeader,
  requireAuth,
  requireRole,
  sanitizeProfileRow,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  signSessionToken,
  validatePasswordStrength,
  verifyPassword,
  verifySessionToken,
  type AuthenticatedRequest,
} from './auth.ts';

// In-memory brute-force lockout tracker per email
const failedLoginTracker = new Map<string, { count: number; lockUntil: number }>();

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again in 15 minutes.' },
});

const aiRateLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'AI analysis rate limit reached. Please wait a few minutes.' },
});

async function writeAuditLog(
  organizationId: number,
  actorProfileId: number | null,
  actorEmail: string,
  action: string,
  resourceType: string,
  resourceId: string,
  details: string
) {
  try {
    await db.insert(auditLogs).values({
      organizationId,
      actorProfileId,
      actorEmail,
      action,
      resourceType,
      resourceId,
      details,
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

async function syncAlertsForOrganization(organizationId: number): Promise<void> {
  const [orgRows, deptRows, readingRows, wastageRows] = await Promise.all([
    db.select().from(organizations).where(eq(organizations.id, organizationId)).limit(1),
    db.select().from(departments).where(eq(departments.organizationId, organizationId)),
    db.select().from(energyReadings).where(eq(energyReadings.organizationId, organizationId)),
    db.select().from(wastageReports).where(eq(wastageReports.organizationId, organizationId)),
  ]);

  const org = orgRows[0];
  if (!org) return;

  const mappedDepts: Department[] = deptRows.map((d) => ({
    ...d,
    equipmentTier: d.equipmentTier as Department['equipmentTier'],
    createdAt: d.createdAt?.toISOString(),
  }));

  const mappedReadings: EnergyReading[] = readingRows.map((r) => ({
    ...r,
    readingType: r.readingType as EnergyReading['readingType'],
    createdAt: r.createdAt?.toISOString(),
  }));

  const mappedWastage: WastageReport[] = wastageRows.map((w) => ({
    ...w,
    category: w.category as WastageReport['category'],
    status: w.status as WastageReport['status'],
    createdAt: w.createdAt?.toISOString(),
    updatedAt: w.updatedAt?.toISOString(),
  }));

  const candidates = detectEnergyAlerts(
    mappedDepts,
    mappedReadings,
    mappedWastage,
    org.alertSpikeThresholdPct
  );

  for (const c of candidates) {
    await db
      .insert(energyAlerts)
      .values({
        organizationId,
        departmentId: c.departmentId,
        severity: c.severity,
        category: c.category,
        eventKey: c.eventKey,
        title: c.title,
        description: c.description,
        baselineKwh: c.baselineKwh,
        observedKwh: c.observedKwh,
        status: 'open',
      })
      .onConflictDoNothing({
        target: [energyAlerts.organizationId, energyAlerts.eventKey],
      });
  }
}

export function createApiRouter(): Router {
  const router = express.Router();

  // Health Check
  router.get('/health', async (_req, res) => {
    const dbConfigured = isDatabaseConfigured();
    let dbConnected = false;
    if (dbConfigured) {
      try {
        await db.select({ id: organizations.id }).from(organizations).limit(1);
        dbConnected = true;
      } catch {
        dbConnected = false;
      }
    }
    res.json({
      status: 'ok',
      service: 'energywise-api',
      databaseConfigured: dbConfigured,
      databaseConnected: dbConnected,
      aiConfigured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
      timestamp: new Date().toISOString(),
    });
  });

  // ==========================================
  // AUTHENTICATION ROUTES
  // ==========================================

  const RegisterSchema = z.object({
    fullName: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(160),
    password: z.string().min(8).max(128),
    organizationName: z.string().trim().min(2).max(120).optional(),
    orgType: z.string().trim().min(2).max(80).optional(),
  });

  router.post('/auth/register', authRateLimiter, async (req, res) => {
    try {
      const parsed = RegisterSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration details.' });
        return;
      }

      const { fullName, email, password, organizationName, orgType } = parsed.data;
      const pwCheck = validatePasswordStrength(password);
      if (!pwCheck.valid) {
        res.status(400).json({ error: pwCheck.reason });
        return;
      }

      const normalizedEmail = email.toLowerCase();
      const existing = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.email, normalizedEmail))
        .limit(1);

      if (existing.length > 0) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const { hash, salt } = hashPassword(password);

      // Determine organization & safe initial role (never trust client-submitted role)
      const existingOrgs = await db.select().from(organizations).limit(1);
      let orgId: number;
      let assignedRole: UserRole = 'staff';

      if (existingOrgs.length === 0 || organizationName) {
        const [newOrg] = await db
          .insert(organizations)
          .values({
            name: organizationName || `${fullName.split(' ')[0]}'s Organization`,
            orgType: orgType || 'University & Enterprise Facility',
            currency: 'INR',
            defaultRatePerKwh: 8.5,
          })
          .returning();
        orgId = newOrg.id;
        assignedRole = 'admin';

        // Seed 1 default department & tariff so the new organization is immediately usable
        await db.insert(departments).values({
          organizationId: orgId,
          name: 'Main Facility',
          code: 'MAIN',
          floorAreaSqFt: 8000,
          occupancy: 120,
          operatingHoursPerDay: 10,
          equipmentTier: 'standard',
          baselineDailyKwh: 120,
          thresholdDailyKwh: 160,
          monthlyBudgetInr: 35000,
        });

        await db.insert(electricityRates).values({
          organizationId: orgId,
          name: 'Standard Commercial Tariff',
          ratePerKwh: 8.5,
          fixedChargeInr: 0,
          effectiveFrom: new Date().toISOString().slice(0, 10),
          isActive: true,
        });
      } else {
        orgId = existingOrgs[0].id;
        const anyUsers = await db
          .select({ id: profiles.id })
          .from(profiles)
          .where(eq(profiles.organizationId, orgId))
          .limit(1);
        if (anyUsers.length === 0) {
          assignedRole = 'admin';
        }
      }

      const [created] = await db
        .insert(profiles)
        .values({
          organizationId: orgId,
          email: normalizedEmail,
          fullName,
          role: assignedRole,
          passwordHash: hash,
          passwordSalt: salt,
          isActive: true,
        })
        .returning();

      const profile = sanitizeProfileRow(created);
      const token = signSessionToken({
        profileId: profile.id,
        organizationId: profile.organizationId,
        email: profile.email,
        role: profile.role,
      });

      setSessionCookie(res, token);
      await writeAuditLog(
        orgId,
        profile.id,
        profile.email,
        'USER_REGISTERED',
        'profile',
        String(profile.id),
        `Registered account with role ${profile.role}`
      );

      res.status(201).json({ user: profile, token });
    } catch (err) {
      console.error('Registration error:', err);
      res.status(500).json({ error: 'Registration failed. Please try again.' });
    }
  });

  const LoginSchema = z.object({
    email: z.string().trim().email(),
    password: z.string().min(1).max(128),
  });

  router.post('/auth/login', authRateLimiter, async (req, res) => {
    try {
      const parsed = LoginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Valid email and password are required.' });
        return;
      }

      const normalizedEmail = parsed.data.email.toLowerCase();
      const lockState = failedLoginTracker.get(normalizedEmail);
      if (lockState && lockState.lockUntil > Date.now()) {
        res.status(429).json({
          error: 'Account temporarily locked due to repeated failed attempts. Try again in 5 minutes.',
        });
        return;
      }

      const rows = await db
        .select()
        .from(profiles)
        .where(eq(profiles.email, normalizedEmail))
        .limit(1);

      const userRow = rows[0];
      if (!userRow || !userRow.passwordHash || !userRow.passwordSalt) {
        const prev = failedLoginTracker.get(normalizedEmail) ?? { count: 0, lockUntil: 0 };
        const nextCount = prev.count + 1;
        failedLoginTracker.set(normalizedEmail, {
          count: nextCount,
          lockUntil: nextCount >= 5 ? Date.now() + 5 * 60 * 1000 : 0,
        });
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const valid = verifyPassword(parsed.data.password, userRow.passwordHash, userRow.passwordSalt);
      if (!valid) {
        const prev = failedLoginTracker.get(normalizedEmail) ?? { count: 0, lockUntil: 0 };
        const nextCount = prev.count + 1;
        failedLoginTracker.set(normalizedEmail, {
          count: nextCount,
          lockUntil: nextCount >= 5 ? Date.now() + 5 * 60 * 1000 : 0,
        });
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      if (!userRow.isActive) {
        res.status(403).json({ error: 'Your account has been deactivated by an administrator.' });
        return;
      }

      failedLoginTracker.delete(normalizedEmail);
      const profile = sanitizeProfileRow(userRow);
      const token = signSessionToken({
        profileId: profile.id,
        organizationId: profile.organizationId,
        email: profile.email,
        role: profile.role,
      });

      setSessionCookie(res, token);
      res.json({ user: profile, token });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Sign in failed. Please try again.' });
    }
  });

  router.post('/auth/google', authRateLimiter, async (req, res) => {
    try {
      const idToken = z.string().min(20).parse(req.body?.idToken);
      const decoded = await adminAuth.verifyIdToken(idToken);
      if (!decoded.email) {
        res.status(400).json({ error: 'Google account must provide a verified email address.' });
        return;
      }
      const profile = await ensureOrgForGoogleUser(
        decoded.uid,
        decoded.email,
        decoded.name || decoded.email.split('@')[0]
      );
      const token = signSessionToken({
        profileId: profile.id,
        organizationId: profile.organizationId,
        email: profile.email,
        role: profile.role,
      });
      setSessionCookie(res, token);
      res.json({ user: profile, token });
    } catch (err) {
      console.error('Google sign-in error:', err);
      res.status(401).json({ error: 'Failed to verify Google authentication token.' });
    }
  });

  router.post('/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  router.get('/auth/session', async (req, res) => {
    try {
      const cookies = parseCookieHeader(req.headers.cookie);
      const cookieToken = cookies[SESSION_COOKIE_NAME];
      if (!cookieToken) {
        res.json({ authenticated: false, user: null, organization: null });
        return;
      }
      const payload = verifySessionToken(cookieToken);
      if (!payload) {
        clearSessionCookie(res);
        res.json({ authenticated: false, user: null, organization: null });
        return;
      }
      const rows = await db
        .select()
        .from(profiles)
        .where(eq(profiles.id, payload.profileId))
        .limit(1);
      const profileRow = rows[0];
      if (!profileRow || !profileRow.isActive) {
        clearSessionCookie(res);
        res.json({ authenticated: false, user: null, organization: null });
        return;
      }
      const orgRows = await db
        .select()
        .from(organizations)
        .where(eq(organizations.id, profileRow.organizationId))
        .limit(1);
      res.json({
        authenticated: true,
        user: sanitizeProfileRow(profileRow),
        organization: orgRows[0] ?? null,
      });
    } catch {
      res.json({ authenticated: false, user: null, organization: null });
    }
  });

  router.get('/auth/me', requireAuth, async (req: AuthenticatedRequest, res) => {
    const profile = req.authProfile!;
    const orgRows = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, profile.organizationId))
      .limit(1);

    res.json({
      user: profile,
      organization: orgRows[0] ?? null,
    });
  });

  // ==========================================
  // PUBLIC DEMO AI ANALYZER (ISOLATED FROM DB)
  // ==========================================
  router.post('/demo/analyze', aiRateLimiter, async (req, res) => {
    try {
      const DemoPayloadSchema = z.object({
        organization: z.object({
          id: z.number(),
          name: z.string(),
          orgType: z.string(),
          currency: z.string(),
          defaultRatePerKwh: z.number().positive(),
          fixedMonthlyChargeInr: z.number().min(0),
          alertSpikeThresholdPct: z.number().min(5),
        }),
        departments: z.array(z.any()).max(20),
        readings: z.array(z.any()).max(1000),
        alerts: z.array(z.any()).max(100),
        wastageReports: z.array(z.any()).max(100),
      });

      const parsed = DemoPayloadSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid demo dataset payload.' });
        return;
      }

      const result = await analyzeEnergyWithGeminiOrFallback(
        parsed.data.organization as Organization,
        parsed.data.departments as Department[],
        parsed.data.readings as EnergyReading[],
        parsed.data.alerts as EnergyAlert[],
        parsed.data.wastageReports as WastageReport[]
      );

      res.json(result);
    } catch (err) {
      console.error('Demo AI analyzer error:', err);
      res.status(500).json({ error: 'Failed to run demo energy analysis.' });
    }
  });

  // ==========================================
  // WORKSPACE DATA AGGREGATION (RBAC-SCOPED)
  // ==========================================
  router.get('/workspace', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authProfile!;
      const orgId = user.organizationId;
      const isAdmin = user.role === 'admin';
      const scopedDeptId = !isAdmin ? user.departmentId : null;

      const startDate = typeof req.query.startDate === 'string' && isValidIsoDate(req.query.startDate)
        ? req.query.startDate
        : null;
      const endDate = typeof req.query.endDate === 'string' && isValidIsoDate(req.query.endDate)
        ? req.query.endDate
        : null;

      const [orgRows, deptRows, rateRows, goalRows] = await Promise.all([
        db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1),
        isAdmin || !scopedDeptId
          ? db.select().from(departments).where(eq(departments.organizationId, orgId))
          : db
              .select()
              .from(departments)
              .where(and(eq(departments.organizationId, orgId), eq(departments.id, scopedDeptId))),
        db
          .select()
          .from(electricityRates)
          .where(eq(electricityRates.organizationId, orgId))
          .orderBy(desc(electricityRates.createdAt)),
        isAdmin || !scopedDeptId
          ? db.select().from(energyGoals).where(eq(energyGoals.organizationId, orgId))
          : db
              .select()
              .from(energyGoals)
              .where(and(eq(energyGoals.organizationId, orgId), eq(energyGoals.departmentId, scopedDeptId))),
      ]);

      // Build reading conditions strictly with backend identity
      const readingConditions = [eq(energyReadings.organizationId, orgId)];
      if (!isAdmin) {
        if (scopedDeptId) {
          readingConditions.push(eq(energyReadings.departmentId, scopedDeptId));
        } else {
          // Unassigned staff/dept head sees empty readings until assigned by admin
          readingConditions.push(eq(energyReadings.departmentId, -1));
        }
      }
      if (startDate) readingConditions.push(gte(energyReadings.readingDate, startDate));
      if (endDate) readingConditions.push(lte(energyReadings.readingDate, endDate));

      const alertConditions = [eq(energyAlerts.organizationId, orgId)];
      if (!isAdmin && scopedDeptId) {
        alertConditions.push(eq(energyAlerts.departmentId, scopedDeptId));
      } else if (!isAdmin && !scopedDeptId) {
        alertConditions.push(eq(energyAlerts.departmentId, -1));
      }

      const wastageConditions = [eq(wastageReports.organizationId, orgId)];
      if (!isAdmin && scopedDeptId) {
        wastageConditions.push(eq(wastageReports.departmentId, scopedDeptId));
      } else if (!isAdmin && !scopedDeptId) {
        wastageConditions.push(eq(wastageReports.departmentId, -1));
      }

      const [readingRows, alertRows, wastageRows, recRows] = await Promise.all([
        db
          .select()
          .from(energyReadings)
          .where(and(...readingConditions))
          .orderBy(desc(energyReadings.readingDate))
          .limit(2000),
        db
          .select()
          .from(energyAlerts)
          .where(and(...alertConditions))
          .orderBy(desc(energyAlerts.createdAt))
          .limit(200),
        db
          .select()
          .from(wastageReports)
          .where(and(...wastageConditions))
          .orderBy(desc(wastageReports.createdAt))
          .limit(200),
        db
          .select()
          .from(aiRecommendations)
          .where(eq(aiRecommendations.organizationId, orgId))
          .orderBy(desc(aiRecommendations.analyzedAt))
          .limit(50),
      ]);

      // Filter AI recommendations for non-admin users to their department or org-wide notices
      const filteredRecs = isAdmin
        ? recRows
        : recRows.filter((r) => r.departmentId === null || r.departmentId === scopedDeptId);

      // Admin-only user directory and audit logs
      let usersList: ReturnType<typeof sanitizeProfileRow>[] = [];
      let logsList: typeof auditLogs.$inferSelect[] = [];
      if (isAdmin) {
        const [rawUsers, rawLogs] = await Promise.all([
          db.select().from(profiles).where(eq(profiles.organizationId, orgId)),
          db
            .select()
            .from(auditLogs)
            .where(eq(auditLogs.organizationId, orgId))
            .orderBy(desc(auditLogs.createdAt))
            .limit(100),
        ]);
        usersList = rawUsers.map(sanitizeProfileRow);
        logsList = rawLogs;
      }

      const deptMap = new Map(deptRows.map((d) => [d.id, d.name]));

      res.json({
        organization: orgRows[0] ?? null,
        departments: deptRows,
        rates: rateRows,
        goals: goalRows,
        readings: readingRows.map((r) => ({
          ...r,
          departmentName: deptMap.get(r.departmentId) ?? 'Department',
        })),
        alerts: alertRows.map((a) => ({
          ...a,
          departmentName: a.departmentId ? deptMap.get(a.departmentId) ?? 'Department' : 'Organization',
        })),
        wastageReports: wastageRows.map((w) => ({
          ...w,
          departmentName: deptMap.get(w.departmentId) ?? 'Department',
        })),
        recommendations: filteredRecs.map((rec) => ({
          ...rec,
          departmentName: rec.departmentId
            ? deptMap.get(rec.departmentId) ?? 'Department'
            : 'Organization-wide',
        })),
        users: usersList,
        auditLogs: logsList,
      });
    } catch (err) {
      console.error('Workspace fetch error:', err);
      res.status(500).json({ error: 'Failed to load workspace data.' });
    }
  });

  // ==========================================
  // ORGANIZATION & RATES (ADMIN ONLY)
  // ==========================================
  router.patch(
    '/organization',
    requireAuth,
    requireRole('admin'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const Schema = z.object({
          name: z.string().trim().min(2).max(120).optional(),
          orgType: z.string().trim().min(2).max(80).optional(),
          defaultRatePerKwh: z.number().positive().max(100).optional(),
          fixedMonthlyChargeInr: z.number().min(0).max(500000).optional(),
          alertSpikeThresholdPct: z.number().min(5).max(200).optional(),
        });
        const parsed = Schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid organization settings.' });
          return;
        }
        const user = req.authProfile!;
        const [updated] = await db
          .update(organizations)
          .set(parsed.data)
          .where(eq(organizations.id, user.organizationId))
          .returning();

        await writeAuditLog(
          user.organizationId,
          user.id,
          user.email,
          'ORG_UPDATED',
          'organization',
          String(user.organizationId),
          JSON.stringify(parsed.data)
        );
        res.json(updated);
      } catch (err) {
        console.error('Update org error:', err);
        res.status(500).json({ error: 'Failed to update organization settings.' });
      }
    }
  );

  router.post(
    '/rates',
    requireAuth,
    requireRole('admin'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const Schema = z.object({
          name: z.string().trim().min(2).max(100),
          ratePerKwh: z.number().positive().max(100),
          fixedChargeInr: z.number().min(0).max(500000).default(0),
          peakMultiplier: z.number().min(0.5).max(3).default(1.2),
          offPeakMultiplier: z.number().min(0.2).max(2).default(0.85),
          effectiveFrom: z.string().refine(isValidIsoDate, 'Valid effective date (YYYY-MM-DD) required.'),
        });
        const parsed = Schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid electricity rate.' });
          return;
        }
        const user = req.authProfile!;
        await db
          .update(electricityRates)
          .set({ isActive: false })
          .where(eq(electricityRates.organizationId, user.organizationId));

        const [created] = await db
          .insert(electricityRates)
          .values({
            organizationId: user.organizationId,
            ...parsed.data,
            isActive: true,
          })
          .returning();

        await db
          .update(organizations)
          .set({
            defaultRatePerKwh: parsed.data.ratePerKwh,
            fixedMonthlyChargeInr: parsed.data.fixedChargeInr,
          })
          .where(eq(organizations.id, user.organizationId));

        await writeAuditLog(
          user.organizationId,
          user.id,
          user.email,
          'RATE_UPDATED',
          'electricity_rate',
          String(created.id),
          `Set active rate to ₹${parsed.data.ratePerKwh}/kWh`
        );
        res.status(201).json(created);
      } catch (err) {
        console.error('Create rate error:', err);
        res.status(500).json({ error: 'Failed to save electricity rate.' });
      }
    }
  );

  // ==========================================
  // DEPARTMENTS CRUD (ADMIN ONLY)
  // ==========================================
  const DeptSchema = z.object({
    name: z.string().trim().min(2).max(100),
    code: z.string().trim().min(2).max(20).transform((s) => s.toUpperCase()),
    floorAreaSqFt: z.number().min(100).max(1000000),
    occupancy: z.number().int().min(1).max(50000),
    operatingHoursPerDay: z.number().min(1).max(24),
    equipmentTier: z.enum(['standard', 'hvac_heavy', 'compute_heavy']),
    baselineDailyKwh: z.number().min(1).max(100000),
    thresholdDailyKwh: z.number().min(1).max(150000),
    monthlyBudgetInr: z.number().min(100).max(50000000),
  });

  router.post(
    '/departments',
    requireAuth,
    requireRole('admin'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const parsed = DeptSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid department details.' });
          return;
        }
        const user = req.authProfile!;
        const [created] = await db
          .insert(departments)
          .values({
            organizationId: user.organizationId,
            ...parsed.data,
          })
          .returning();

        await writeAuditLog(
          user.organizationId,
          user.id,
          user.email,
          'DEPARTMENT_CREATED',
          'department',
          String(created.id),
          `Created department ${created.name} (${created.code})`
        );
        res.status(201).json(created);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('unique') || msg.includes('duplicate')) {
          res.status(409).json({ error: 'A department with this code already exists.' });
          return;
        }
        console.error('Create department error:', err);
        res.status(500).json({ error: 'Failed to create department.' });
      }
    }
  );

  router.patch(
    '/departments/:id',
    requireAuth,
    requireRole('admin'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const deptId = Number(req.params.id);
        if (!Number.isInteger(deptId) || deptId <= 0) {
          res.status(400).json({ error: 'Invalid department ID.' });
          return;
        }
        const parsed = DeptSchema.partial().safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid department update.' });
          return;
        }
        const user = req.authProfile!;
        const [updated] = await db
          .update(departments)
          .set(parsed.data)
          .where(and(eq(departments.id, deptId), eq(departments.organizationId, user.organizationId)))
          .returning();

        if (!updated) {
          res.status(404).json({ error: 'Department not found.' });
          return;
        }
        await writeAuditLog(
          user.organizationId,
          user.id,
          user.email,
          'DEPARTMENT_UPDATED',
          'department',
          String(deptId),
          `Updated department ${updated.name}`
        );
        res.json(updated);
      } catch (err) {
        console.error('Update department error:', err);
        res.status(500).json({ error: 'Failed to update department.' });
      }
    }
  );

  router.delete(
    '/departments/:id',
    requireAuth,
    requireRole('admin'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const deptId = Number(req.params.id);
        if (!Number.isInteger(deptId) || deptId <= 0) {
          res.status(400).json({ error: 'Invalid department ID.' });
          return;
        }
        const user = req.authProfile!;
        const [deleted] = await db
          .delete(departments)
          .where(and(eq(departments.id, deptId), eq(departments.organizationId, user.organizationId)))
          .returning();

        if (!deleted) {
          res.status(404).json({ error: 'Department not found.' });
          return;
        }
        await writeAuditLog(
          user.organizationId,
          user.id,
          user.email,
          'DEPARTMENT_DELETED',
          'department',
          String(deptId),
          `Deleted department ${deleted.name}`
        );
        res.json({ deletedId: deptId });
      } catch (err) {
        console.error('Delete department error:', err);
        res.status(500).json({ error: 'Failed to delete department.' });
      }
    }
  );

  // ==========================================
  // USER MANAGEMENT (ADMIN ONLY)
  // ==========================================
  router.post(
    '/users',
    requireAuth,
    requireRole('admin'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const Schema = z.object({
          fullName: z.string().trim().min(2).max(100),
          email: z.string().trim().email().max(160),
          password: z.string().min(8).max(128),
          role: z.enum(['admin', 'department_head', 'staff']),
          departmentId: z.number().int().positive().nullable().optional(),
        });
        const parsed = Schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid user details.' });
          return;
        }
        const pwCheck = validatePasswordStrength(parsed.data.password);
        if (!pwCheck.valid) {
          res.status(400).json({ error: pwCheck.reason });
          return;
        }

        const user = req.authProfile!;
        const normalizedEmail = parsed.data.email.toLowerCase();
        const existing = await db
          .select({ id: profiles.id })
          .from(profiles)
          .where(eq(profiles.email, normalizedEmail))
          .limit(1);
        if (existing.length > 0) {
          res.status(409).json({ error: 'A user with this email already exists.' });
          return;
        }

        if (parsed.data.departmentId) {
          const deptCheck = await db
            .select({ id: departments.id })
            .from(departments)
            .where(
              and(
                eq(departments.id, parsed.data.departmentId),
                eq(departments.organizationId, user.organizationId)
              )
            )
            .limit(1);
          if (deptCheck.length === 0) {
            res.status(400).json({ error: 'Assigned department does not belong to your organization.' });
            return;
          }
        }

        const { hash, salt } = hashPassword(parsed.data.password);
        const [created] = await db
          .insert(profiles)
          .values({
            organizationId: user.organizationId,
            departmentId: parsed.data.departmentId ?? null,
            email: normalizedEmail,
            fullName: parsed.data.fullName,
            role: parsed.data.role,
            passwordHash: hash,
            passwordSalt: salt,
            isActive: true,
          })
          .returning();

        await writeAuditLog(
          user.organizationId,
          user.id,
          user.email,
          'USER_CREATED',
          'profile',
          String(created.id),
          `Created ${parsed.data.role} account for ${normalizedEmail}`
        );

        res.status(201).json(sanitizeProfileRow(created));
      } catch (err) {
        console.error('Admin create user error:', err);
        res.status(500).json({ error: 'Failed to create user.' });
      }
    }
  );

  router.patch(
    '/users/:id',
    requireAuth,
    requireRole('admin'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const targetId = Number(req.params.id);
        if (!Number.isInteger(targetId) || targetId <= 0) {
          res.status(400).json({ error: 'Invalid user ID.' });
          return;
        }
        const Schema = z.object({
          fullName: z.string().trim().min(2).max(100).optional(),
          role: z.enum(['admin', 'department_head', 'staff']).optional(),
          departmentId: z.number().int().positive().nullable().optional(),
          isActive: z.boolean().optional(),
        });
        const parsed = Schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload.' });
          return;
        }

        const user = req.authProfile!;
        if (targetId === user.id && (parsed.data.isActive === false || (parsed.data.role && parsed.data.role !== 'admin'))) {
          res.status(400).json({ error: 'Admins cannot deactivate or demote their own account.' });
          return;
        }

        if (parsed.data.departmentId) {
          const deptCheck = await db
            .select({ id: departments.id })
            .from(departments)
            .where(
              and(
                eq(departments.id, parsed.data.departmentId),
                eq(departments.organizationId, user.organizationId)
              )
            )
            .limit(1);
          if (deptCheck.length === 0) {
            res.status(400).json({ error: 'Department does not belong to your organization.' });
            return;
          }
        }

        const [updated] = await db
          .update(profiles)
          .set({ ...parsed.data, updatedAt: new Date() })
          .where(and(eq(profiles.id, targetId), eq(profiles.organizationId, user.organizationId)))
          .returning();

        if (!updated) {
          res.status(404).json({ error: 'User not found.' });
          return;
        }

        await writeAuditLog(
          user.organizationId,
          user.id,
          user.email,
          'USER_UPDATED',
          'profile',
          String(targetId),
          JSON.stringify(parsed.data)
        );
        res.json(sanitizeProfileRow(updated));
      } catch (err) {
        console.error('Update user error:', err);
        res.status(500).json({ error: 'Failed to update user.' });
      }
    }
  );

  // ==========================================
  // ENERGY READINGS CRUD & CSV IMPORT
  // ==========================================
  router.post('/readings', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authProfile!;
      const Schema = z.object({
        departmentId: z.number().int().positive().optional(),
        meterId: z.string().trim().min(1).max(64),
        readingDate: z.string().refine(isValidIsoDate, 'Valid reading date (YYYY-MM-DD) is required.'),
        readingType: z.enum(['interval', 'cumulative']).default('interval'),
        consumptionKwh: z.number().nullable().optional(),
        meterReadingValue: z.number().nullable().optional(),
        previousMeterReading: z.number().nullable().optional(),
        ratePerKwh: z.number().positive().max(100).optional(),
        notes: z.string().trim().max(300).optional(),
      });

      const parsed = Schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid reading input.' });
        return;
      }

      // Enforce department isolation on backend
      const targetDeptId =
        user.role === 'admin'
          ? parsed.data.departmentId
          : user.departmentId;

      if (!targetDeptId) {
        res.status(403).json({
          error: 'No department assigned to your profile. Contact an administrator.',
        });
        return;
      }

      if (user.role !== 'admin' && parsed.data.departmentId && parsed.data.departmentId !== user.departmentId) {
        res.status(403).json({
          error: 'You may only submit meter readings for your assigned department.',
        });
        return;
      }

      const deptRows = await db
        .select()
        .from(departments)
        .where(and(eq(departments.id, targetDeptId), eq(departments.organizationId, user.organizationId)))
        .limit(1);
      if (deptRows.length === 0) {
        res.status(404).json({ error: 'Department not found in your organization.' });
        return;
      }

      const calc = calculateReadingConsumption({
        readingType: parsed.data.readingType,
        consumptionKwh: parsed.data.consumptionKwh,
        currentMeterReading: parsed.data.meterReadingValue,
        previousMeterReading: parsed.data.previousMeterReading,
      });

      if (!calc.valid) {
        res.status(400).json({ error: calc.error });
        return;
      }

      const orgRows = await db
        .select()
        .from(organizations)
        .where(eq(organizations.id, user.organizationId))
        .limit(1);
      const effectiveRate = parsed.data.ratePerKwh ?? orgRows[0]?.defaultRatePerKwh ?? 8.5;
      const { estimatedCostInr } = calculateElectricityCost(calc.consumptionKwh, effectiveRate);

      const [created] = await db
        .insert(energyReadings)
        .values({
          organizationId: user.organizationId,
          departmentId: targetDeptId,
          meterId: parsed.data.meterId.toUpperCase(),
          readingDate: parsed.data.readingDate,
          readingType: parsed.data.readingType,
          meterReadingValue: parsed.data.meterReadingValue ?? null,
          previousMeterReading: parsed.data.previousMeterReading ?? null,
          consumptionKwh: calc.consumptionKwh,
          ratePerKwh: effectiveRate,
          estimatedCostInr,
          peakKwh: Number((calc.consumptionKwh * 0.62).toFixed(2)),
          offPeakKwh: Number((calc.consumptionKwh * 0.38).toFixed(2)),
          recordedByProfileId: user.id,
          notes: parsed.data.notes ?? null,
        })
        .returning();

      await syncAlertsForOrganization(user.organizationId);
      await writeAuditLog(
        user.organizationId,
        user.id,
        user.email,
        'READING_CREATED',
        'energy_reading',
        String(created.id),
        `${created.consumptionKwh} kWh for ${deptRows[0].name} (${created.readingDate})`
      );

      res.status(201).json({ ...created, departmentName: deptRows[0].name });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('unique') || msg.includes('duplicate')) {
        res.status(409).json({
          error: 'A reading for this department, meter ID, and date already exists.',
        });
        return;
      }
      console.error('Create reading error:', err);
      res.status(500).json({ error: 'Failed to save meter reading.' });
    }
  });

  router.post(
    '/readings/import-csv',
    requireAuth,
    requireRole('admin', 'department_head'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const user = req.authProfile!;
        const csvText = z.string().min(10).max(2_000_000).parse(req.body?.csvText);

        const [orgRows, deptRows, existingRows] = await Promise.all([
          db.select().from(organizations).where(eq(organizations.id, user.organizationId)).limit(1),
          user.role === 'admin'
            ? db.select().from(departments).where(eq(departments.organizationId, user.organizationId))
            : user.departmentId
            ? db
                .select()
                .from(departments)
                .where(
                  and(
                    eq(departments.organizationId, user.organizationId),
                    eq(departments.id, user.departmentId)
                  )
                )
            : Promise.resolve([]),
          db.select().from(energyReadings).where(eq(energyReadings.organizationId, user.organizationId)),
        ]);

        const existingKeys = new Set(
          existingRows.map(
            (r) => `${r.departmentId}::${r.meterId.toUpperCase()}::${r.readingDate}`
          )
        );
        const mappedDepts: Department[] = deptRows.map((d) => ({
          ...d,
          equipmentTier: d.equipmentTier as Department['equipmentTier'],
          createdAt: d.createdAt?.toISOString(),
        }));

        const summary = parseAndValidateReadingsCsv(
          csvText,
          mappedDepts,
          existingKeys,
          orgRows[0]?.defaultRatePerKwh ?? 8.5
        );

        if (summary.parsedRecords.length > 0) {
          await db.insert(energyReadings).values(
            summary.parsedRecords.map((rec) => ({
              organizationId: user.organizationId,
              departmentId: rec.departmentId,
              meterId: rec.meterId,
              readingDate: rec.readingDate,
              readingType: rec.readingType,
              meterReadingValue: rec.meterReadingValue,
              previousMeterReading: rec.previousMeterReading,
              consumptionKwh: rec.consumptionKwh,
              ratePerKwh: rec.ratePerKwh,
              estimatedCostInr: rec.estimatedCostInr,
              peakKwh: rec.peakKwh,
              offPeakKwh: rec.offPeakKwh,
              recordedByProfileId: user.id,
            }))
          );
          await syncAlertsForOrganization(user.organizationId);
          await writeAuditLog(
            user.organizationId,
            user.id,
            user.email,
            'CSV_IMPORT',
            'energy_reading',
            'batch',
            `Imported ${summary.importedCount} rows (${summary.failedCount} failed, ${summary.duplicateCount} duplicates)`
          );
        }

        res.json({
          totalRows: summary.totalRows,
          importedCount: summary.importedCount,
          failedCount: summary.failedCount,
          duplicateCount: summary.duplicateCount,
          errors: summary.errors.slice(0, 50),
        });
      } catch (err) {
        console.error('CSV import error:', err);
        res.status(400).json({ error: 'Invalid CSV upload payload.' });
      }
    }
  );

  router.patch(
    '/readings/:id',
    requireAuth,
    requireRole('admin', 'department_head'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const readingId = Number(req.params.id);
        if (!Number.isInteger(readingId) || readingId <= 0) {
          res.status(400).json({ error: 'Invalid reading ID.' });
          return;
        }
        const Schema = z.object({
          consumptionKwh: z.number().min(0).max(500000),
          ratePerKwh: z.number().positive().max(100),
          notes: z.string().trim().max(300).nullable().optional(),
        });
        const parsed = Schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid reading update.' });
          return;
        }

        const user = req.authProfile!;
        const existing = await db
          .select()
          .from(energyReadings)
          .where(and(eq(energyReadings.id, readingId), eq(energyReadings.organizationId, user.organizationId)))
          .limit(1);

        if (!existing[0]) {
          res.status(404).json({ error: 'Reading not found.' });
          return;
        }
        if (user.role !== 'admin' && existing[0].departmentId !== user.departmentId) {
          res.status(403).json({ error: 'Cannot edit readings outside your department.' });
          return;
        }

        const { estimatedCostInr } = calculateElectricityCost(
          parsed.data.consumptionKwh,
          parsed.data.ratePerKwh
        );

        const [updated] = await db
          .update(energyReadings)
          .set({
            consumptionKwh: parsed.data.consumptionKwh,
            ratePerKwh: parsed.data.ratePerKwh,
            estimatedCostInr,
            peakKwh: Number((parsed.data.consumptionKwh * 0.62).toFixed(2)),
            offPeakKwh: Number((parsed.data.consumptionKwh * 0.38).toFixed(2)),
            notes: parsed.data.notes ?? existing[0].notes,
          })
          .where(eq(energyReadings.id, readingId))
          .returning();

        await syncAlertsForOrganization(user.organizationId);
        await writeAuditLog(
          user.organizationId,
          user.id,
          user.email,
          'READING_UPDATED',
          'energy_reading',
          String(readingId),
          `Updated consumption to ${parsed.data.consumptionKwh} kWh`
        );
        res.json(updated);
      } catch (err) {
        console.error('Update reading error:', err);
        res.status(500).json({ error: 'Failed to update reading.' });
      }
    }
  );

  router.delete(
    '/readings/:id',
    requireAuth,
    requireRole('admin', 'department_head'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const readingId = Number(req.params.id);
        if (!Number.isInteger(readingId) || readingId <= 0) {
          res.status(400).json({ error: 'Invalid reading ID.' });
          return;
        }
        const user = req.authProfile!;
        const existing = await db
          .select()
          .from(energyReadings)
          .where(and(eq(energyReadings.id, readingId), eq(energyReadings.organizationId, user.organizationId)))
          .limit(1);

        if (!existing[0]) {
          res.status(404).json({ error: 'Reading not found.' });
          return;
        }
        if (user.role !== 'admin' && existing[0].departmentId !== user.departmentId) {
          res.status(403).json({ error: 'Cannot delete readings outside your department.' });
          return;
        }

        await db.delete(energyReadings).where(eq(energyReadings.id, readingId));
        await writeAuditLog(
          user.organizationId,
          user.id,
          user.email,
          'READING_DELETED',
          'energy_reading',
          String(readingId),
          `Deleted reading ${existing[0].meterId} (${existing[0].readingDate})`
        );
        res.json({ deletedId: readingId });
      } catch (err) {
        console.error('Delete reading error:', err);
        res.status(500).json({ error: 'Failed to delete reading.' });
      }
    }
  );

  // ==========================================
  // ALERTS MANAGEMENT
  // ==========================================
  router.patch(
    '/alerts/:id/resolve',
    requireAuth,
    requireRole('admin'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const alertId = Number(req.params.id);
        if (!Number.isInteger(alertId) || alertId <= 0) {
          res.status(400).json({ error: 'Invalid alert ID.' });
          return;
        }
        const notes = z.string().trim().max(400).optional().parse(req.body?.resolutionNotes);
        const user = req.authProfile!;

        const [updated] = await db
          .update(energyAlerts)
          .set({
            status: 'resolved',
            resolutionNotes: notes || 'Reviewed and resolved by administrator.',
            resolvedByProfileId: user.id,
            resolvedAt: new Date(),
          })
          .where(and(eq(energyAlerts.id, alertId), eq(energyAlerts.organizationId, user.organizationId)))
          .returning();

        if (!updated) {
          res.status(404).json({ error: 'Alert not found.' });
          return;
        }

        await writeAuditLog(
          user.organizationId,
          user.id,
          user.email,
          'ALERT_RESOLVED',
          'energy_alert',
          String(alertId),
          updated.resolutionNotes || 'Resolved'
        );
        res.json(updated);
      } catch (err) {
        console.error('Resolve alert error:', err);
        res.status(500).json({ error: 'Failed to resolve alert.' });
      }
    }
  );

  // ==========================================
  // WASTAGE REPORTING
  // ==========================================
  router.post('/wastage-reports', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authProfile!;
      const Schema = z.object({
        departmentId: z.number().int().positive().optional(),
        location: z.string().trim().min(2).max(160),
        category: z.enum(['lights', 'fans', 'computers', 'air_conditioning', 'other']),
        description: z.string().trim().min(5).max(500),
        reportedAt: z.string().trim().min(4).max(40).optional(),
        imageDataUrl: z
          .string()
          .max(350000)
          .refine(
            (val) => /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val),
            'Only PNG, JPEG, or WebP images up to 250 KB are allowed.'
          )
          .nullable()
          .optional(),
      });

      const parsed = Schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid wastage report.' });
        return;
      }

      const targetDeptId =
        user.role === 'admin' ? parsed.data.departmentId : user.departmentId;

      if (!targetDeptId) {
        res.status(403).json({
          error: 'No department assigned to your account. Contact an administrator.',
        });
        return;
      }

      if (user.role !== 'admin' && parsed.data.departmentId && parsed.data.departmentId !== user.departmentId) {
        res.status(403).json({
          error: 'You may only report wastage for your assigned department.',
        });
        return;
      }

      const deptRows = await db
        .select()
        .from(departments)
        .where(and(eq(departments.id, targetDeptId), eq(departments.organizationId, user.organizationId)))
        .limit(1);

      if (deptRows.length === 0) {
        res.status(404).json({ error: 'Department not found.' });
        return;
      }

      const [created] = await db
        .insert(wastageReports)
        .values({
          organizationId: user.organizationId,
          departmentId: targetDeptId,
          reportedByProfileId: user.id,
          location: parsed.data.location,
          category: parsed.data.category,
          description: parsed.data.description,
          reportedAt: parsed.data.reportedAt || new Date().toISOString().slice(0, 16).replace('T', ' '),
          imageDataUrl: parsed.data.imageDataUrl ?? null,
          status: 'pending',
        })
        .returning();

      await syncAlertsForOrganization(user.organizationId);
      await writeAuditLog(
        user.organizationId,
        user.id,
        user.email,
        'WASTAGE_REPORTED',
        'wastage_report',
        String(created.id),
        `${created.category} at ${created.location}`
      );

      res.status(201).json({ ...created, departmentName: deptRows[0].name });
    } catch (err) {
      console.error('Create wastage report error:', err);
      res.status(500).json({ error: 'Failed to submit wastage report.' });
    }
  });

  router.patch(
    '/wastage-reports/:id',
    requireAuth,
    requireRole('admin', 'department_head'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const reportId = Number(req.params.id);
        if (!Number.isInteger(reportId) || reportId <= 0) {
          res.status(400).json({ error: 'Invalid report ID.' });
          return;
        }
        const Schema = z.object({
          status: z.enum(['pending', 'in_progress', 'resolved']),
          adminNotes: z.string().trim().max(400).nullable().optional(),
        });
        const parsed = Schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid status update.' });
          return;
        }
        const user = req.authProfile!;
        const existing = await db
          .select()
          .from(wastageReports)
          .where(and(eq(wastageReports.id, reportId), eq(wastageReports.organizationId, user.organizationId)))
          .limit(1);

        if (!existing[0]) {
          res.status(404).json({ error: 'Wastage report not found.' });
          return;
        }
        if (user.role !== 'admin' && existing[0].departmentId !== user.departmentId) {
          res.status(403).json({ error: 'Cannot update wastage reports outside your department.' });
          return;
        }

        const [updated] = await db
          .update(wastageReports)
          .set({
            status: parsed.data.status,
            adminNotes: parsed.data.adminNotes ?? existing[0].adminNotes,
            updatedAt: new Date(),
          })
          .where(eq(wastageReports.id, reportId))
          .returning();

        res.json(updated);
      } catch (err) {
        console.error('Update wastage report error:', err);
        res.status(500).json({ error: 'Failed to update wastage report.' });
      }
    }
  );

  // ==========================================
  // ENERGY GOALS
  // ==========================================
  router.post(
    '/goals',
    requireAuth,
    requireRole('admin', 'department_head'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const user = req.authProfile!;
        const Schema = z.object({
          title: z.string().trim().min(3).max(140),
          departmentId: z.number().int().positive().nullable().optional(),
          targetReductionPct: z.number().min(1).max(75),
          baselineKwh: z.number().positive(),
          startDate: z.string().refine(isValidIsoDate),
          endDate: z.string().refine(isValidIsoDate),
        });
        const parsed = Schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid energy goal.' });
          return;
        }
        const targetDept = user.role === 'admin' ? parsed.data.departmentId ?? null : user.departmentId;
        const [created] = await db
          .insert(energyGoals)
          .values({
            organizationId: user.organizationId,
            departmentId: targetDept,
            title: parsed.data.title,
            targetReductionPct: parsed.data.targetReductionPct,
            baselineKwh: parsed.data.baselineKwh,
            startDate: parsed.data.startDate,
            endDate: parsed.data.endDate,
            status: 'active',
          })
          .returning();

        res.status(201).json(created);
      } catch (err) {
        console.error('Create goal error:', err);
        res.status(500).json({ error: 'Failed to create energy goal.' });
      }
    }
  );

  // ==========================================
  // AI ENERGY ANALYZER (BACKEND ONLY)
  // ==========================================
  router.post(
    '/ai/analyze',
    requireAuth,
    requireRole('admin', 'department_head'),
    aiRateLimiter,
    async (req: AuthenticatedRequest, res) => {
      try {
        const user = req.authProfile!;
        const orgId = user.organizationId;
        const isAdmin = user.role === 'admin';

        const [orgRows, deptRows, readingRows, alertRows, wastageRows] = await Promise.all([
          db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1),
          isAdmin || !user.departmentId
            ? db.select().from(departments).where(eq(departments.organizationId, orgId))
            : db
                .select()
                .from(departments)
                .where(and(eq(departments.organizationId, orgId), eq(departments.id, user.departmentId))),
          isAdmin || !user.departmentId
            ? db.select().from(energyReadings).where(eq(energyReadings.organizationId, orgId))
            : db
                .select()
                .from(energyReadings)
                .where(
                  and(
                    eq(energyReadings.organizationId, orgId),
                    eq(energyReadings.departmentId, user.departmentId)
                  )
                ),
          db.select().from(energyAlerts).where(eq(energyAlerts.organizationId, orgId)),
          db.select().from(wastageReports).where(eq(wastageReports.organizationId, orgId)),
        ]);

        const org = orgRows[0];
        if (!org) {
          res.status(404).json({ error: 'Organization not found.' });
          return;
        }

        const result = await analyzeEnergyWithGeminiOrFallback(
          {
            ...org,
            createdAt: org.createdAt?.toISOString(),
          },
          deptRows.map((d) => ({
            ...d,
            equipmentTier: d.equipmentTier as Department['equipmentTier'],
            createdAt: d.createdAt?.toISOString(),
          })),
          readingRows.map((r) => ({
            ...r,
            readingType: r.readingType as EnergyReading['readingType'],
            createdAt: r.createdAt?.toISOString(),
          })),
          alertRows.map((a) => ({
            ...a,
            severity: a.severity as EnergyAlert['severity'],
            status: a.status as EnergyAlert['status'],
            createdAt: a.createdAt.toISOString(),
            resolvedAt: a.resolvedAt?.toISOString() ?? null,
          })),
          wastageRows.map((w) => ({
            ...w,
            category: w.category as WastageReport['category'],
            status: w.status as WastageReport['status'],
            createdAt: w.createdAt?.toISOString(),
            updatedAt: w.updatedAt?.toISOString(),
          }))
        );

        const saved = [];
        for (const rec of result.recommendations) {
          const [upserted] = await db
            .insert(aiRecommendations)
            .values({
              organizationId: orgId,
              departmentId: rec.departmentId,
              engine: rec.engine,
              problemDetected: rec.problemDetected,
              evidenceFromData: rec.evidenceFromData,
              possibleReason: rec.possibleReason,
              recommendedAction: rec.recommendedAction,
              estimatedSavingsKwh: rec.estimatedSavingsKwh,
              estimatedSavingsInr: rec.estimatedSavingsInr,
              confidenceLevel: rec.confidenceLevel,
              priority: rec.priority,
              signatureHash: rec.signatureHash,
              analyzedAt: new Date(result.analyzedAt),
            })
            .onConflictDoUpdate({
              target: [aiRecommendations.organizationId, aiRecommendations.signatureHash],
              set: {
                engine: rec.engine,
                evidenceFromData: rec.evidenceFromData,
                estimatedSavingsKwh: rec.estimatedSavingsKwh,
                estimatedSavingsInr: rec.estimatedSavingsInr,
                analyzedAt: new Date(result.analyzedAt),
              },
            })
            .returning();

          saved.push({
            ...upserted,
            departmentName: rec.departmentName,
          });
        }

        res.json({
          engine: result.engine,
          analyzedAt: result.analyzedAt,
          fallbackReason: result.fallbackReason ?? null,
          recommendations: saved,
        });
      } catch (err) {
        console.error('AI analysis route error:', err);
        res.status(500).json({ error: 'Energy AI analysis failed.' });
      }
    }
  );

  return router;
}
