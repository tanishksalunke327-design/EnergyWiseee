import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  departments,
  energyAlerts,
  energyReadings,
  organizations,
  profiles,
  wastageReports,
} from '../db/schema.ts';
import { detectEnergyAlerts } from '../lib/alertsEngine.ts';
import type {
  Department,
  EnergyAlert,
  EnergyReading,
  UserProfile,
  UserRole,
  WastageReport,
} from '../lib/types.ts';

export const safeProfileColumns = {
  id: profiles.id,
  organizationId: profiles.organizationId,
  departmentId: profiles.departmentId,
  uid: profiles.uid,
  email: profiles.email,
  fullName: profiles.fullName,
  role: profiles.role,
  isActive: profiles.isActive,
  createdAt: profiles.createdAt,
};

export function mapSafeProfileRow(row: {
  id: number;
  organizationId: number;
  departmentId: number | null;
  uid: string | null;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  createdAt: Date | null;
}): UserProfile {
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

export function mapDepartmentRow(d: typeof departments.$inferSelect): Department {
  return {
    ...d,
    equipmentTier: d.equipmentTier as Department['equipmentTier'],
    createdAt: d.createdAt?.toISOString(),
  };
}

export function mapReadingRow(r: typeof energyReadings.$inferSelect): EnergyReading {
  return {
    ...r,
    readingType: r.readingType as EnergyReading['readingType'],
    createdAt: r.createdAt?.toISOString(),
  };
}

export function mapAlertRow(a: typeof energyAlerts.$inferSelect): EnergyAlert {
  return {
    ...a,
    severity: a.severity as EnergyAlert['severity'],
    status: a.status as EnergyAlert['status'],
    createdAt: a.createdAt.toISOString(),
    resolvedAt: a.resolvedAt?.toISOString() ?? null,
  };
}

export function mapWastageRow(w: typeof wastageReports.$inferSelect): WastageReport {
  return {
    ...w,
    category: w.category as WastageReport['category'],
    status: w.status as WastageReport['status'],
    createdAt: w.createdAt?.toISOString(),
    updatedAt: w.updatedAt?.toISOString(),
  };
}

export async function writeAuditLog(
  organizationId: number,
  actorProfileId: number | null,
  actorEmail: string,
  action: string,
  resourceType: string,
  resourceId: string,
  details: string
): Promise<void> {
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

export async function syncAlertsForOrganization(organizationId: number): Promise<void> {
  const [orgRows, deptRows, readingRows, wastageRows] = await Promise.all([
    db.select().from(organizations).where(eq(organizations.id, organizationId)).limit(1),
    db.select().from(departments).where(eq(departments.organizationId, organizationId)),
    db.select().from(energyReadings).where(eq(energyReadings.organizationId, organizationId)),
    db.select().from(wastageReports).where(eq(wastageReports.organizationId, organizationId)),
  ]);

  const org = orgRows[0];
  if (!org) return;

  const candidates = detectEnergyAlerts(
    deptRows.map(mapDepartmentRow),
    readingRows.map(mapReadingRow),
    wastageRows.map(mapWastageRow),
    org.alertSpikeThresholdPct
  );

  if (candidates.length === 0) return;

  await db
    .insert(energyAlerts)
    .values(
      candidates.map((c) => ({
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
      }))
    )
    .onConflictDoNothing({
      target: [energyAlerts.organizationId, energyAlerts.eventKey],
    });
}
