import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const organizations = pgTable('organizations', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  orgType: text('org_type').notNull().default('University Campus'),
  currency: text('currency').notNull().default('INR'),
  defaultRatePerKwh: doublePrecision('default_rate_per_kwh').notNull().default(8.5),
  fixedMonthlyChargeInr: doublePrecision('fixed_monthly_charge_inr').notNull().default(0),
  alertSpikeThresholdPct: doublePrecision('alert_spike_threshold_pct').notNull().default(25),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const departments = pgTable(
  'departments',
  {
    id: serial('id').primaryKey(),
    organizationId: integer('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    code: text('code').notNull(),
    floorAreaSqFt: doublePrecision('floor_area_sq_ft').notNull().default(5000),
    occupancy: integer('occupancy').notNull().default(100),
    operatingHoursPerDay: doublePrecision('operating_hours_per_day').notNull().default(10),
    equipmentTier: text('equipment_tier').notNull().default('standard'), // 'standard' | 'compute_heavy' | 'hvac_heavy'
    baselineDailyKwh: doublePrecision('baseline_daily_kwh').notNull().default(100),
    thresholdDailyKwh: doublePrecision('threshold_daily_kwh').notNull().default(140),
    monthlyBudgetInr: doublePrecision('monthly_budget_inr').notNull().default(30000),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    orgCodeUnique: uniqueIndex('departments_org_code_idx').on(table.organizationId, table.code),
    orgIdx: index('departments_org_idx').on(table.organizationId),
  })
);

export const profiles = pgTable(
  'profiles',
  {
    id: serial('id').primaryKey(),
    organizationId: integer('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    departmentId: integer('department_id').references(() => departments.id, {
      onDelete: 'set null',
    }),
    uid: text('uid').unique(),
    email: text('email').notNull().unique(),
    fullName: text('full_name').notNull(),
    role: text('role').notNull().default('staff'), // 'admin' | 'department_head' | 'staff'
    passwordHash: text('password_hash'),
    passwordSalt: text('password_salt'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    orgIdx: index('profiles_org_idx').on(table.organizationId),
    deptIdx: index('profiles_dept_idx').on(table.departmentId),
  })
);

export const electricityRates = pgTable(
  'electricity_rates',
  {
    id: serial('id').primaryKey(),
    organizationId: integer('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    ratePerKwh: doublePrecision('rate_per_kwh').notNull(),
    fixedChargeInr: doublePrecision('fixed_charge_inr').notNull().default(0),
    peakMultiplier: doublePrecision('peak_multiplier').notNull().default(1.2),
    offPeakMultiplier: doublePrecision('off_peak_multiplier').notNull().default(0.85),
    effectiveFrom: text('effective_from').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    orgIdx: index('rates_org_idx').on(table.organizationId),
  })
);

export const energyReadings = pgTable(
  'energy_readings',
  {
    id: serial('id').primaryKey(),
    organizationId: integer('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    departmentId: integer('department_id')
      .references(() => departments.id, { onDelete: 'cascade' })
      .notNull(),
    meterId: text('meter_id').notNull(),
    readingDate: text('reading_date').notNull(), // YYYY-MM-DD
    readingType: text('reading_type').notNull().default('interval'), // 'interval' | 'cumulative'
    meterReadingValue: doublePrecision('meter_reading_value'),
    previousMeterReading: doublePrecision('previous_meter_reading'),
    consumptionKwh: doublePrecision('consumption_kwh').notNull(),
    ratePerKwh: doublePrecision('rate_per_kwh').notNull(),
    estimatedCostInr: doublePrecision('estimated_cost_inr').notNull(),
    peakKwh: doublePrecision('peak_kwh').notNull().default(0),
    offPeakKwh: doublePrecision('off_peak_kwh').notNull().default(0),
    recordedByProfileId: integer('recorded_by_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    uniqueReadingIdx: uniqueIndex('readings_org_dept_meter_date_idx').on(
      table.organizationId,
      table.departmentId,
      table.meterId,
      table.readingDate
    ),
    orgDateIdx: index('readings_org_date_idx').on(table.organizationId, table.readingDate),
    deptDateIdx: index('readings_dept_date_idx').on(table.departmentId, table.readingDate),
  })
);

export const energyAlerts = pgTable(
  'energy_alerts',
  {
    id: serial('id').primaryKey(),
    organizationId: integer('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    departmentId: integer('department_id').references(() => departments.id, {
      onDelete: 'cascade',
    }),
    severity: text('severity').notNull(), // 'critical' | 'warning' | 'information'
    category: text('category').notNull(), // 'spike' | 'threshold' | 'efficiency' | 'wastage_pattern'
    eventKey: text('event_key').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    baselineKwh: doublePrecision('baseline_kwh').notNull().default(0),
    observedKwh: doublePrecision('observed_kwh').notNull().default(0),
    status: text('status').notNull().default('open'), // 'open' | 'resolved'
    resolutionNotes: text('resolution_notes'),
    resolvedByProfileId: integer('resolved_by_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    resolvedAt: timestamp('resolved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    orgEventUnique: uniqueIndex('alerts_org_event_key_idx').on(table.organizationId, table.eventKey),
    orgStatusIdx: index('alerts_org_status_idx').on(table.organizationId, table.status),
  })
);

export const wastageReports = pgTable(
  'wastage_reports',
  {
    id: serial('id').primaryKey(),
    organizationId: integer('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    departmentId: integer('department_id')
      .references(() => departments.id, { onDelete: 'cascade' })
      .notNull(),
    reportedByProfileId: integer('reported_by_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    location: text('location').notNull(),
    category: text('category').notNull(), // 'lights' | 'fans' | 'computers' | 'air_conditioning' | 'other'
    description: text('description').notNull(),
    reportedAt: text('reported_at').notNull(),
    imageDataUrl: text('image_data_url'),
    status: text('status').notNull().default('pending'), // 'pending' | 'in_progress' | 'resolved'
    adminNotes: text('admin_notes'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    orgDeptIdx: index('wastage_org_dept_idx').on(table.organizationId, table.departmentId),
    orgStatusIdx: index('wastage_org_status_idx').on(table.organizationId, table.status),
  })
);

export const aiRecommendations = pgTable(
  'ai_recommendations',
  {
    id: serial('id').primaryKey(),
    organizationId: integer('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    departmentId: integer('department_id').references(() => departments.id, {
      onDelete: 'set null',
    }),
    engine: text('engine').notNull(), // 'gemini_ai' | 'rule_based'
    problemDetected: text('problem_detected').notNull(),
    evidenceFromData: text('evidence_from_data').notNull(),
    possibleReason: text('possible_reason').notNull(),
    recommendedAction: text('recommended_action').notNull(),
    estimatedSavingsKwh: doublePrecision('estimated_savings_kwh').notNull().default(0),
    estimatedSavingsInr: doublePrecision('estimated_savings_inr').notNull().default(0),
    confidenceLevel: text('confidence_level').notNull().default('medium'), // 'low' | 'medium' | 'high'
    priority: text('priority').notNull().default('medium'), // 'low' | 'medium' | 'high'
    signatureHash: text('signature_hash').notNull(),
    analyzedAt: timestamp('analyzed_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    orgSigUnique: uniqueIndex('ai_rec_org_sig_idx').on(table.organizationId, table.signatureHash),
    orgIdx: index('ai_rec_org_idx').on(table.organizationId),
    orgAnalyzedIdx: index('ai_rec_org_analyzed_idx').on(table.organizationId, table.analyzedAt),
  })
);

export const energyGoals = pgTable(
  'energy_goals',
  {
    id: serial('id').primaryKey(),
    organizationId: integer('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    departmentId: integer('department_id').references(() => departments.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    targetReductionPct: doublePrecision('target_reduction_pct').notNull(),
    baselineKwh: doublePrecision('baseline_kwh').notNull(),
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    status: text('status').notNull().default('active'), // 'active' | 'achieved' | 'paused'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    orgIdx: index('goals_org_idx').on(table.organizationId),
  })
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    organizationId: integer('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    actorProfileId: integer('actor_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    actorEmail: text('actor_email').notNull(),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id').notNull(),
    details: text('details').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    orgIdx: index('audit_org_idx').on(table.organizationId),
    orgCreatedIdx: index('audit_org_created_idx').on(table.organizationId, table.createdAt),
  })
);

export const organizationsRelations = relations(organizations, ({ many }) => ({
  departments: many(departments),
  profiles: many(profiles),
  electricityRates: many(electricityRates),
  energyReadings: many(energyReadings),
  energyAlerts: many(energyAlerts),
  wastageReports: many(wastageReports),
  aiRecommendations: many(aiRecommendations),
  energyGoals: many(energyGoals),
  auditLogs: many(auditLogs),
}));

export const departmentsRelations = relations(departments, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [departments.organizationId],
    references: [organizations.id],
  }),
  profiles: many(profiles),
  energyReadings: many(energyReadings),
  energyAlerts: many(energyAlerts),
  wastageReports: many(wastageReports),
  aiRecommendations: many(aiRecommendations),
  energyGoals: many(energyGoals),
}));

export const profilesRelations = relations(profiles, ({ one }) => ({
  organization: one(organizations, {
    fields: [profiles.organizationId],
    references: [organizations.id],
  }),
  department: one(departments, {
    fields: [profiles.departmentId],
    references: [departments.id],
  }),
}));
