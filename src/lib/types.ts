export type UserRole = 'admin' | 'department_head' | 'staff';

export type EquipmentTier = 'standard' | 'hvac_heavy' | 'compute_heavy';

export type ReadingType = 'interval' | 'cumulative';

export type AlertSeverity = 'critical' | 'warning' | 'information';

export type AlertStatus = 'open' | 'resolved';

export type WastageCategory = 'lights' | 'fans' | 'computers' | 'air_conditioning' | 'other';

export type WastageStatus = 'pending' | 'in_progress' | 'resolved';

export type PriorityLevel = 'low' | 'medium' | 'high';

export type AnalysisEngine = 'gemini_ai' | 'rule_based';

export interface Organization {
  id: number;
  name: string;
  orgType: string;
  currency: string;
  defaultRatePerKwh: number;
  fixedMonthlyChargeInr: number;
  alertSpikeThresholdPct: number;
  createdAt?: string;
}

export interface Department {
  id: number;
  organizationId: number;
  name: string;
  code: string;
  floorAreaSqFt: number;
  occupancy: number;
  operatingHoursPerDay: number;
  equipmentTier: EquipmentTier;
  baselineDailyKwh: number;
  thresholdDailyKwh: number;
  monthlyBudgetInr: number;
  createdAt?: string;
}

export interface UserProfile {
  id: number;
  organizationId: number;
  departmentId: number | null;
  departmentName?: string | null;
  uid?: string | null;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  isDemo?: boolean;
  createdAt?: string;
}

export interface ElectricityRate {
  id: number;
  organizationId: number;
  name: string;
  ratePerKwh: number;
  fixedChargeInr: number;
  peakMultiplier: number;
  offPeakMultiplier: number;
  effectiveFrom: string;
  isActive: boolean;
}

export interface EnergyReading {
  id: number;
  organizationId: number;
  departmentId: number;
  departmentName?: string;
  meterId: string;
  readingDate: string;
  readingType: ReadingType;
  meterReadingValue: number | null;
  previousMeterReading: number | null;
  consumptionKwh: number;
  ratePerKwh: number;
  estimatedCostInr: number;
  peakKwh: number;
  offPeakKwh: number;
  recordedByProfileId?: number | null;
  notes?: string | null;
  createdAt?: string;
}

export interface EnergyAlert {
  id: number;
  organizationId: number;
  departmentId: number | null;
  departmentName?: string | null;
  severity: AlertSeverity;
  category: string;
  eventKey: string;
  title: string;
  description: string;
  baselineKwh: number;
  observedKwh: number;
  status: AlertStatus;
  resolutionNotes?: string | null;
  resolvedByProfileId?: number | null;
  resolvedAt?: string | null;
  createdAt: string;
}

export interface WastageReport {
  id: number;
  organizationId: number;
  departmentId: number;
  departmentName?: string;
  reportedByProfileId?: number | null;
  reporterName?: string;
  location: string;
  category: WastageCategory;
  description: string;
  reportedAt: string;
  imageDataUrl?: string | null;
  status: WastageStatus;
  adminNotes?: string | null;
  updatedAt?: string;
  createdAt?: string;
}

export interface AIRecommendation {
  id: number;
  organizationId: number;
  departmentId: number | null;
  departmentName?: string | null;
  engine: AnalysisEngine;
  problemDetected: string;
  evidenceFromData: string;
  possibleReason: string;
  recommendedAction: string;
  estimatedSavingsKwh: number;
  estimatedSavingsInr: number;
  confidenceLevel: PriorityLevel;
  priority: PriorityLevel;
  signatureHash: string;
  analyzedAt: string;
}

export interface EnergyGoal {
  id: number;
  organizationId: number;
  departmentId: number | null;
  title: string;
  targetReductionPct: number;
  baselineKwh: number;
  startDate: string;
  endDate: string;
  status: string;
}

export interface AuditLog {
  id: number;
  organizationId: number;
  actorProfileId?: number | null;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details: string;
  createdAt: string;
}

export interface DepartmentPerformance {
  departmentId: number;
  departmentName: string;
  code: string;
  totalKwh: number;
  avgDailyKwh: number;
  baselineDailyKwh: number;
  estimatedExpenseInr: number;
  monthlyBudgetInr: number;
  energySavedKwh: number;
  savingPct: number;
  hasSufficientBaseline: boolean;
  normalizedIntensity: number; // kWh per 1000 sq ft per operating hour adjusted
  efficiencyScore: number; // 0-100
  efficiencyMethodology: string;
  trendPct: number;
  readingCount: number;
}

export interface ForecastPoint {
  date: string;
  actualKwh: number | null;
  predictedKwh: number | null;
  lowerBoundKwh: number | null;
  upperBoundKwh: number | null;
  type: 'actual' | 'predicted';
}

export interface ForecastResult {
  historicalDaysCount: number;
  insufficientData: boolean;
  warningMessage: string | null;
  nextWeekKwh: number;
  nextMonthKwh: number;
  estimatedMonthlyBillInr: number;
  estimatedPotentialSavingsKwh: number;
  confidenceLevel: 'low' | 'medium' | 'high';
  methodology: string;
  isEstimate: true;
  series: ForecastPoint[];
}

export interface SimulatorInput {
  currentMonthlyBillInr: number;
  currentMonthlyConsumptionKwh: number;
  expectedReductionPct: number;
  electricityRatePerKwh: number;
}

export interface SimulatorOutput {
  valid: boolean;
  error?: string;
  expectedMonthlyConsumptionKwh: number;
  expectedMonthlyBillInr: number;
  monthlySavingsInr: number;
  yearlySavingsInr: number;
  energySavedKwh: number;
  isEstimate: true;
}

export interface CsvImportRowError {
  rowNumber: number;
  reason: string;
}

export interface CsvParsedReading {
  departmentId: number;
  departmentName: string;
  meterId: string;
  readingDate: string;
  readingType: ReadingType;
  meterReadingValue: number | null;
  previousMeterReading: number | null;
  consumptionKwh: number;
  ratePerKwh: number;
  estimatedCostInr: number;
  peakKwh: number;
  offPeakKwh: number;
}

export interface CsvImportSummary {
  totalRows: number;
  importedCount: number;
  failedCount: number;
  duplicateCount: number;
  errors: CsvImportRowError[];
  parsedRecords: CsvParsedReading[];
}
