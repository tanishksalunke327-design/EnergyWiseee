import { detectEnergyAlerts } from './alertsEngine';
import { runRuleBasedAnalysis } from './aiAnalyzer';
import { calculateElectricityCost } from './energyCalculations';
import type {
  AIRecommendation,
  Department,
  ElectricityRate,
  EnergyAlert,
  EnergyGoal,
  EnergyReading,
  Organization,
  UserProfile,
  WastageReport,
} from './types';

export interface DemoDataset {
  organization: Organization;
  departments: Department[];
  users: UserProfile[];
  rates: ElectricityRate[];
  readings: EnergyReading[];
  alerts: EnergyAlert[];
  wastageReports: WastageReport[];
  recommendations: AIRecommendation[];
  goals: EnergyGoal[];
}

function isoDateDaysAgo(daysAgo: number): string {
  const now = new Date();
  const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysAgo));
  return dt.toISOString().slice(0, 10);
}

/**
 * Deterministic 90-day demo dataset for competition judges.
 * Completely isolated from production PostgreSQL data.
 */
export function buildDemoDataset(): DemoDataset {
  const organization: Organization = {
    id: 9001,
    name: 'Sahyadri Institute of Technology (DEMO DATA)',
    orgType: 'Engineering University Campus',
    currency: 'INR',
    defaultRatePerKwh: 8.5,
    fixedMonthlyChargeInr: 4500,
    alertSpikeThresholdPct: 25,
  };

  const departments: Department[] = [
    {
      id: 1,
      organizationId: 9001,
      name: 'Computer Science',
      code: 'CS-DEPT',
      floorAreaSqFt: 12000,
      occupancy: 340,
      operatingHoursPerDay: 10,
      equipmentTier: 'compute_heavy',
      baselineDailyKwh: 215,
      thresholdDailyKwh: 270,
      monthlyBudgetInr: 58000,
    },
    {
      id: 2,
      organizationId: 9001,
      name: 'Computer Laboratory',
      code: 'COMP-LAB',
      floorAreaSqFt: 6500,
      occupancy: 160,
      operatingHoursPerDay: 12,
      equipmentTier: 'compute_heavy',
      baselineDailyKwh: 175,
      thresholdDailyKwh: 215,
      monthlyBudgetInr: 48000,
    },
    {
      id: 3,
      organizationId: 9001,
      name: 'Management',
      code: 'MGMT',
      floorAreaSqFt: 9500,
      occupancy: 240,
      operatingHoursPerDay: 9,
      equipmentTier: 'hvac_heavy',
      baselineDailyKwh: 155,
      thresholdDailyKwh: 195,
      monthlyBudgetInr: 42000,
    },
    {
      id: 4,
      organizationId: 9001,
      name: 'Commerce',
      code: 'COMM',
      floorAreaSqFt: 8500,
      occupancy: 280,
      operatingHoursPerDay: 8,
      equipmentTier: 'standard',
      baselineDailyKwh: 118,
      thresholdDailyKwh: 150,
      monthlyBudgetInr: 32000,
    },
    {
      id: 5,
      organizationId: 9001,
      name: 'Administration',
      code: 'ADMIN',
      floorAreaSqFt: 7200,
      occupancy: 110,
      operatingHoursPerDay: 9,
      equipmentTier: 'hvac_heavy',
      baselineDailyKwh: 130,
      thresholdDailyKwh: 165,
      monthlyBudgetInr: 36000,
    },
  ];

  // 10 realistic sample users across Admin, Department Head, and Staff roles
  const users: UserProfile[] = [
    {
      id: 1,
      organizationId: 9001,
      departmentId: null,
      email: 'admin.demo@energywise.app',
      fullName: 'Dr. Aarav Kulkarni (Demo Admin)',
      role: 'admin',
      isActive: true,
      isDemo: true,
    },
    {
      id: 2,
      organizationId: 9001,
      departmentId: 1,
      departmentName: 'Computer Science',
      email: 'head.cs.demo@energywise.app',
      fullName: 'Prof. Meera Deshmukh',
      role: 'department_head',
      isActive: true,
      isDemo: true,
    },
    {
      id: 3,
      organizationId: 9001,
      departmentId: 2,
      departmentName: 'Computer Laboratory',
      email: 'head.lab.demo@energywise.app',
      fullName: 'Prof. Rohan Joshi',
      role: 'department_head',
      isActive: true,
      isDemo: true,
    },
    {
      id: 4,
      organizationId: 9001,
      departmentId: 3,
      departmentName: 'Management',
      email: 'head.mgmt.demo@energywise.app',
      fullName: 'Dr. Kavita Nair',
      role: 'department_head',
      isActive: true,
      isDemo: true,
    },
    {
      id: 5,
      organizationId: 9001,
      departmentId: 4,
      departmentName: 'Commerce',
      email: 'head.comm.demo@energywise.app',
      fullName: 'Prof. Suresh Iyer',
      role: 'department_head',
      isActive: true,
      isDemo: true,
    },
    {
      id: 6,
      organizationId: 9001,
      departmentId: 5,
      departmentName: 'Administration',
      email: 'head.admin.demo@energywise.app',
      fullName: 'Ananya Verma',
      role: 'department_head',
      isActive: true,
      isDemo: true,
    },
    {
      id: 7,
      organizationId: 9001,
      departmentId: 2,
      departmentName: 'Computer Laboratory',
      email: 'staff.lab.demo@energywise.app',
      fullName: 'Vikram Patil (Demo Staff)',
      role: 'staff',
      isActive: true,
      isDemo: true,
    },
    {
      id: 8,
      organizationId: 9001,
      departmentId: 1,
      departmentName: 'Computer Science',
      email: 'staff.cs.demo@energywise.app',
      fullName: 'Neha Sharma',
      role: 'staff',
      isActive: true,
      isDemo: true,
    },
    {
      id: 9,
      organizationId: 9001,
      departmentId: 3,
      departmentName: 'Management',
      email: 'staff.mgmt.demo@energywise.app',
      fullName: 'Siddharth Rao',
      role: 'staff',
      isActive: true,
      isDemo: true,
    },
    {
      id: 10,
      organizationId: 9001,
      departmentId: 5,
      departmentName: 'Administration',
      email: 'staff.ops.demo@energywise.app',
      fullName: 'Priya Menon',
      role: 'staff',
      isActive: true,
      isDemo: true,
    },
  ];

  const rates: ElectricityRate[] = [
    {
      id: 1,
      organizationId: 9001,
      name: 'HT Institutional Commercial Tariff',
      ratePerKwh: 8.5,
      fixedChargeInr: 4500,
      peakMultiplier: 1.2,
      offPeakMultiplier: 0.85,
      effectiveFrom: isoDateDaysAgo(120),
      isActive: true,
    },
  ];

  // 90 days of deterministic consumption readings across all 5 departments
  const readings: EnergyReading[] = [];
  let readingId = 1;

  for (let daysAgo = 89; daysAgo >= 0; daysAgo--) {
    const dateStr = isoDateDaysAgo(daysAgo);
    const dt = new Date(`${dateStr}T00:00:00Z`);
    const dow = dt.getUTCDay(); // 0=Sun, 6=Sat
    const isWeekend = dow === 0 || dow === 6;

    for (const dept of departments) {
      // Deterministic pseudo-variation based on day + dept id
      const wave = Math.sin((daysAgo + dept.id * 7) * 0.45) * 0.06;
      const weekendFactor = isWeekend ? (dept.id === 2 ? 0.55 : 0.42) : 1.0;

      // Realistic patterns:
      // - Computer Science & Commerce steadily improving (-8% over last 30 days)
      // - Computer Laboratory experiencing an upward spike over last 7 days (+32%)
      let trendModifier = 1.0;
      if ((dept.id === 1 || dept.id === 4) && daysAgo < 30) {
        trendModifier = 0.91;
      } else if (dept.id === 2 && daysAgo < 7) {
        trendModifier = isWeekend ? 1.45 : 1.32;
      }

      const rawKwh = dept.baselineDailyKwh * weekendFactor * (1 + wave) * trendModifier;
      const consumptionKwh = Number(Math.max(12, rawKwh).toFixed(1));
      const ratePerKwh = 8.5;
      const { estimatedCostInr } = calculateElectricityCost(consumptionKwh, ratePerKwh);

      readings.push({
        id: readingId++,
        organizationId: 9001,
        departmentId: dept.id,
        departmentName: dept.name,
        meterId: `MTR-${dept.code}-01`,
        readingDate: dateStr,
        readingType: 'interval',
        meterReadingValue: null,
        previousMeterReading: null,
        consumptionKwh,
        ratePerKwh,
        estimatedCostInr,
        peakKwh: Number((consumptionKwh * (dept.id === 2 ? 0.68 : 0.6)).toFixed(1)),
        offPeakKwh: Number((consumptionKwh * (dept.id === 2 ? 0.32 : 0.4)).toFixed(1)),
        notes: dept.id === 2 && daysAgo < 7 ? 'Elevated HVAC & lab cluster load' : null,
      });
    }
  }

  const wastageReports: WastageReport[] = [
    {
      id: 1,
      organizationId: 9001,
      departmentId: 2,
      departmentName: 'Computer Laboratory',
      reportedByProfileId: 7,
      reporterName: 'Vikram Patil (Demo Staff)',
      location: 'Lab Block B — Server & Workstation Wing',
      category: 'air_conditioning',
      description: 'Two 2-ton split AC units left running after evening lab batch ended at 19:30.',
      reportedAt: `${isoDateDaysAgo(1)} 20:15`,
      status: 'pending',
    },
    {
      id: 2,
      organizationId: 9001,
      departmentId: 2,
      departmentName: 'Computer Laboratory',
      reportedByProfileId: 7,
      reporterName: 'Vikram Patil (Demo Staff)',
      location: 'Lab 204 — Systems Row 3',
      category: 'computers',
      description: '18 desktop monitors and 11 towers remained powered on overnight without sleep policy.',
      reportedAt: `${isoDateDaysAgo(3)} 08:20`,
      status: 'in_progress',
      adminNotes: 'IT scheduled Group Policy auto-sleep rollout for Friday.',
    },
    {
      id: 3,
      organizationId: 9001,
      departmentId: 3,
      departmentName: 'Management',
      reportedByProfileId: 9,
      reporterName: 'Siddharth Rao',
      location: 'Seminar Hall 2',
      category: 'lights',
      description: 'Overhead LED bay lights left ON between afternoon sessions with daylight available.',
      reportedAt: `${isoDateDaysAgo(5)} 13:45`,
      status: 'resolved',
      adminNotes: 'Daylight harvesting reminder issued to floor coordinators.',
    },
    {
      id: 4,
      organizationId: 9001,
      departmentId: 5,
      departmentName: 'Administration',
      reportedByProfileId: 10,
      reporterName: 'Priya Menon',
      location: 'Records Wing Corridor',
      category: 'fans',
      description: '6 ceiling fans running continuously in unoccupied annex room.',
      reportedAt: `${isoDateDaysAgo(2)} 17:40`,
      status: 'pending',
    },
  ];

  const alertCandidates = detectEnergyAlerts(
    departments,
    readings,
    wastageReports,
    organization.alertSpikeThresholdPct
  );

  const alerts: EnergyAlert[] = alertCandidates.map((c, idx) => ({
    id: idx + 1,
    organizationId: 9001,
    departmentId: c.departmentId,
    departmentName: departments.find((d) => d.id === c.departmentId)?.name ?? 'Organization',
    severity: c.severity,
    category: c.category,
    eventKey: c.eventKey,
    title: c.title,
    description: c.description,
    baselineKwh: c.baselineKwh,
    observedKwh: c.observedKwh,
    status: 'open',
    createdAt: new Date().toISOString(),
  }));

  const drafts = runRuleBasedAnalysis(
    organization,
    departments,
    readings,
    alerts,
    wastageReports
  );
  const nowIso = new Date().toISOString();
  const recommendations: AIRecommendation[] = drafts.map((d, idx) => ({
    id: idx + 1,
    organizationId: 9001,
    departmentId: d.departmentId,
    departmentName: d.departmentName,
    engine: d.engine,
    problemDetected: d.problemDetected,
    evidenceFromData: d.evidenceFromData,
    possibleReason: d.possibleReason,
    recommendedAction: d.recommendedAction,
    estimatedSavingsKwh: d.estimatedSavingsKwh,
    estimatedSavingsInr: d.estimatedSavingsInr,
    confidenceLevel: d.confidenceLevel,
    priority: d.priority,
    signatureHash: d.signatureHash,
    analyzedAt: nowIso,
  }));

  const goals: EnergyGoal[] = [
    {
      id: 1,
      organizationId: 9001,
      departmentId: null,
      title: 'Campus Q4 Peak-Demand Reduction Target',
      targetReductionPct: 12,
      baselineKwh: 23800,
      startDate: isoDateDaysAgo(30),
      endDate: isoDateDaysAgo(-30),
      status: 'active',
    },
    {
      id: 2,
      organizationId: 9001,
      departmentId: 2,
      title: 'Computer Laboratory HVAC & Idle Workstation Trim',
      targetReductionPct: 15,
      baselineKwh: 5250,
      startDate: isoDateDaysAgo(14),
      endDate: isoDateDaysAgo(-45),
      status: 'active',
    },
  ];

  return {
    organization,
    departments,
    users,
    rates,
    readings,
    alerts,
    wastageReports,
    recommendations,
    goals,
  };
}
