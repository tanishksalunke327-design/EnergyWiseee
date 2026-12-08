import { z } from 'zod';
import { isValidIsoDate } from '../lib/csvUtils.ts';

export const RegisterSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
  organizationName: z.string().trim().min(2).max(120).optional(),
  orgType: z.string().trim().min(2).max(80).optional(),
});

export const LoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(128),
});

export const GoogleAuthSchema = z.object({
  idToken: z.string().min(20),
});

const DemoOrganizationSchema = z.object({
  id: z.number(),
  name: z.string().min(1).max(120),
  orgType: z.string().min(1).max(80),
  currency: z.string().min(1).max(10),
  defaultRatePerKwh: z.number().positive().max(200),
  fixedMonthlyChargeInr: z.number().min(0).max(500000),
  alertSpikeThresholdPct: z.number().min(5).max(200),
  createdAt: z.string().optional(),
});

const DemoDepartmentSchema = z.object({
  id: z.number(),
  organizationId: z.number(),
  name: z.string().min(1).max(100),
  code: z.string().min(1).max(20),
  floorAreaSqFt: z.number().positive(),
  occupancy: z.number().int().positive(),
  operatingHoursPerDay: z.number().positive().max(24),
  equipmentTier: z.enum(['standard', 'hvac_heavy', 'compute_heavy']),
  baselineDailyKwh: z.number().positive(),
  thresholdDailyKwh: z.number().positive(),
  monthlyBudgetInr: z.number().positive(),
  createdAt: z.string().optional(),
});

const DemoReadingSchema = z.object({
  id: z.number(),
  organizationId: z.number(),
  departmentId: z.number(),
  departmentName: z.string().optional(),
  meterId: z.string().min(1).max(64),
  readingDate: z.string().refine(isValidIsoDate),
  readingType: z.enum(['interval', 'cumulative']),
  meterReadingValue: z.number().nullable().default(null),
  previousMeterReading: z.number().nullable().default(null),
  consumptionKwh: z.number().min(0),
  ratePerKwh: z.number().positive(),
  estimatedCostInr: z.number().min(0),
  peakKwh: z.number().min(0),
  offPeakKwh: z.number().min(0),
  recordedByProfileId: z.number().nullable().optional(),
  notes: z.string().nullable().optional(),
  createdAt: z.string().optional(),
});

const DemoAlertSchema = z.object({
  id: z.number(),
  organizationId: z.number(),
  departmentId: z.number().nullable(),
  departmentName: z.string().nullable().optional(),
  severity: z.enum(['critical', 'warning', 'information']),
  category: z.string().min(1).max(60),
  eventKey: z.string().min(1).max(160),
  title: z.string().min(1).max(200),
  description: z.string().min(1).max(600),
  baselineKwh: z.number().min(0),
  observedKwh: z.number().min(0),
  status: z.enum(['open', 'resolved']),
  resolutionNotes: z.string().nullable().optional(),
  resolvedByProfileId: z.number().nullable().optional(),
  resolvedAt: z.string().nullable().optional(),
  createdAt: z.string(),
});

const DemoWastageReportSchema = z.object({
  id: z.number(),
  organizationId: z.number(),
  departmentId: z.number(),
  departmentName: z.string().optional(),
  reportedByProfileId: z.number().nullable().optional(),
  reporterName: z.string().optional(),
  location: z.string().min(1).max(160),
  category: z.enum(['lights', 'fans', 'computers', 'air_conditioning', 'other']),
  description: z.string().min(1).max(500),
  reportedAt: z.string().min(1).max(60),
  imageDataUrl: z.string().nullable().optional(),
  status: z.enum(['pending', 'in_progress', 'resolved']),
  adminNotes: z.string().nullable().optional(),
  updatedAt: z.string().optional(),
  createdAt: z.string().optional(),
});

export const DemoAnalyzePayloadSchema = z.object({
  organization: DemoOrganizationSchema,
  departments: z.array(DemoDepartmentSchema).max(20),
  readings: z.array(DemoReadingSchema).max(1000),
  alerts: z.array(DemoAlertSchema).max(100),
  wastageReports: z.array(DemoWastageReportSchema).max(100),
});

export const OrganizationUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  orgType: z.string().trim().min(2).max(80).optional(),
  defaultRatePerKwh: z.number().positive().max(100).optional(),
  fixedMonthlyChargeInr: z.number().min(0).max(500000).optional(),
  alertSpikeThresholdPct: z.number().min(5).max(200).optional(),
});

export const ElectricityRateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  ratePerKwh: z.number().positive().max(100),
  fixedChargeInr: z.number().min(0).max(500000).default(0),
  peakMultiplier: z.number().min(0.5).max(3).default(1.2),
  offPeakMultiplier: z.number().min(0.2).max(2).default(0.85),
  effectiveFrom: z.string().refine(isValidIsoDate, 'Valid effective date (YYYY-MM-DD) required.'),
});

export const DepartmentSchema = z.object({
  name: z.string().trim().min(2).max(100),
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .transform((s) => s.toUpperCase()),
  floorAreaSqFt: z.number().min(100).max(1000000),
  occupancy: z.number().int().min(1).max(50000),
  operatingHoursPerDay: z.number().min(1).max(24),
  equipmentTier: z.enum(['standard', 'hvac_heavy', 'compute_heavy']),
  baselineDailyKwh: z.number().min(1).max(100000),
  thresholdDailyKwh: z.number().min(1).max(150000),
  monthlyBudgetInr: z.number().min(100).max(50000000),
});

export const DepartmentPatchSchema = DepartmentSchema.partial();

export const CreateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
  role: z.enum(['admin', 'department_head', 'staff']),
  departmentId: z.number().int().positive().nullable().optional(),
});

export const UpdateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  role: z.enum(['admin', 'department_head', 'staff']).optional(),
  departmentId: z.number().int().positive().nullable().optional(),
  isActive: z.boolean().optional(),
});

export const CreateReadingSchema = z.object({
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

export const CsvImportSchema = z.object({
  csvText: z.string().min(10).max(2_000_000),
});

export const UpdateReadingSchema = z.object({
  consumptionKwh: z.number().min(0).max(500000),
  ratePerKwh: z.number().positive().max(100),
  notes: z.string().trim().max(300).nullable().optional(),
});

export const ResolveAlertSchema = z.object({
  resolutionNotes: z.string().trim().max(400).optional(),
});

export const CreateWastageReportSchema = z.object({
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

export const UpdateWastageReportSchema = z.object({
  status: z.enum(['pending', 'in_progress', 'resolved']),
  adminNotes: z.string().trim().max(400).nullable().optional(),
});

export const CreateEnergyGoalSchema = z.object({
  title: z.string().trim().min(3).max(140),
  departmentId: z.number().int().positive().nullable().optional(),
  targetReductionPct: z.number().min(1).max(75),
  baselineKwh: z.number().positive(),
  startDate: z.string().refine(isValidIsoDate, 'Valid start date (YYYY-MM-DD) is required.'),
  endDate: z.string().refine(isValidIsoDate, 'Valid end date (YYYY-MM-DD) is required.'),
});
