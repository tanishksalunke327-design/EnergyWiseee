import { calculateDepartmentPerformance } from './energyCalculations';
import type {
  AIRecommendation,
  Department,
  EnergyAlert,
  EnergyReading,
  Organization,
  PriorityLevel,
  WastageReport,
} from './types';

export interface GeneratedRecommendationDraft {
  departmentId: number | null;
  departmentName: string | null;
  engine: 'gemini_ai' | 'rule_based';
  problemDetected: string;
  evidenceFromData: string;
  possibleReason: string;
  recommendedAction: string;
  estimatedSavingsKwh: number;
  estimatedSavingsInr: number;
  confidenceLevel: PriorityLevel;
  priority: PriorityLevel;
  signatureHash: string;
}

export function hashSignature(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Deterministic rule-based energy optimization engine.
 * Grounded exclusively in actual consumption readings, department baselines, alerts, and wastage reports.
 */
export function runRuleBasedAnalysis(
  org: Organization,
  departments: Department[],
  readings: EnergyReading[],
  alerts: EnergyAlert[],
  wastageReports: WastageReport[]
): GeneratedRecommendationDraft[] {
  const uniqueDates = new Set(readings.map((r) => r.readingDate));
  if (readings.length === 0 || uniqueDates.size < 3 || departments.length === 0) {
    return [
      {
        departmentId: null,
        departmentName: 'Organization-wide',
        engine: 'rule_based',
        problemDetected: 'Insufficient historical data to generate a reliable recommendation.',
        evidenceFromData: `Only ${uniqueDates.size} distinct day(s) and ${readings.length} reading record(s) found across ${departments.length} department(s).`,
        possibleReason: 'New organization setup or sparse meter logging prevents reliable baseline or spike comparison.',
        recommendedAction:
          'Log at least 7 consecutive days of meter readings (manual entry or CSV import) across active departments before running automated optimization.',
        estimatedSavingsKwh: 0,
        estimatedSavingsInr: 0,
        confidenceLevel: 'low',
        priority: 'low',
        signatureHash: hashSignature(`insufficient:${org.id}:${uniqueDates.size}`),
      },
    ];
  }

  const recommendations: GeneratedRecommendationDraft[] = [];
  const rate = org.defaultRatePerKwh > 0 ? org.defaultRatePerKwh : 8.5;

  const performances = departments
    .map((d) => ({ dept: d, perf: calculateDepartmentPerformance(d, readings) }))
    .filter((x) => x.perf.readingCount > 0);

  // 1. Trend spike / elevated consumption vs baseline
  for (const { dept, perf } of performances) {
    if (perf.trendPct >= 15) {
      const monthlyExcessKwh = Math.max(
        0,
        Number(((perf.avgDailyKwh - dept.baselineDailyKwh) * 30).toFixed(1))
      );
      const realisticSavingsKwh = Number(
        Math.max(perf.avgDailyKwh * 30 * 0.1, monthlyExcessKwh * 0.7).toFixed(1)
      );
      const realisticSavingsInr = Number((realisticSavingsKwh * rate).toFixed(0));
      const priority: PriorityLevel = perf.trendPct >= 25 ? 'high' : 'medium';

      recommendations.push({
        departmentId: dept.id,
        departmentName: dept.name,
        engine: 'rule_based',
        problemDetected: `${dept.name} electricity consumption increased by ${perf.trendPct.toFixed(1)}% compared to the prior period.`,
        evidenceFromData: `Observed ${perf.avgDailyKwh.toFixed(1)} kWh/day average across ${perf.readingCount} readings vs ${dept.baselineDailyKwh.toFixed(1)} kWh/day baseline (${perf.totalKwh.toFixed(1)} kWh total).`,
        possibleReason:
          'Possible unscheduled after-hours HVAC, idle workstations, or elevated cooling demand during peak hours (hypothesis requiring physical verification).',
        recommendedAction: `Audit ${dept.name} shutdown checklists after ${dept.operatingHoursPerDay}h operating window, inspect HVAC setpoint schedules, and verify power-management policies on idle systems.`,
        estimatedSavingsKwh: realisticSavingsKwh,
        estimatedSavingsInr: realisticSavingsInr,
        confidenceLevel: perf.readingCount >= 14 ? 'high' : 'medium',
        priority,
        signatureHash: hashSignature(`trend:${org.id}:${dept.id}:${Math.round(perf.trendPct)}`),
      });
    } else if (perf.avgDailyKwh > dept.baselineDailyKwh * 1.12) {
      const excessDaily = perf.avgDailyKwh - dept.baselineDailyKwh;
      const savingsKwh = Number((excessDaily * 30 * 0.65).toFixed(1));
      recommendations.push({
        departmentId: dept.id,
        departmentName: dept.name,
        engine: 'rule_based',
        problemDetected: `${dept.name} is operating above its daily energy baseline.`,
        evidenceFromData: `Average daily usage is ${perf.avgDailyKwh.toFixed(1)} kWh/day compared to ${dept.baselineDailyKwh.toFixed(1)} kWh/day baseline (+${(((perf.avgDailyKwh - dept.baselineDailyKwh) / dept.baselineDailyKwh) * 100).toFixed(1)}%).`,
        possibleReason:
          'Sustained base-load draw outside operating schedules or suboptimal equipment duty cycles (requires physical inspection).',
        recommendedAction: `Review sub-meter loads during non-operating hours in ${dept.name} and recalibrate lighting/cooling timers.`,
        estimatedSavingsKwh: savingsKwh,
        estimatedSavingsInr: Number((savingsKwh * rate).toFixed(0)),
        confidenceLevel: 'medium',
        priority: 'medium',
        signatureHash: hashSignature(`baseline:${org.id}:${dept.id}:${Math.round(perf.avgDailyKwh)}`),
      });
    }
  }

  // 2. Wastage report pattern correlation
  const openWastageByDept = new Map<number, WastageReport[]>();
  for (const w of wastageReports) {
    if (w.status !== 'resolved') {
      const list = openWastageByDept.get(w.departmentId) ?? [];
      list.push(w);
      openWastageByDept.set(w.departmentId, list);
    }
  }

  for (const [deptId, reports] of openWastageByDept.entries()) {
    const dept = departments.find((d) => d.id === deptId);
    if (!dept) continue;
    const categories = Array.from(new Set(reports.map((r) => r.category.replace('_', ' '))));
    const estKwh = Number((reports.length * 45).toFixed(1));

    recommendations.push({
      departmentId: dept.id,
      departmentName: dept.name,
      engine: 'rule_based',
      problemDetected: `Recurring unresolved wastage reports in ${dept.name} (${reports.length} open).`,
      evidenceFromData: `${reports.length} staff-reported incident(s) involving ${categories.join(', ')} at ${reports.map((r) => r.location).slice(0, 2).join(', ')}.`,
      possibleReason:
        'Manual switch-off compliance gaps or missing occupancy-linked controls in shared spaces.',
      recommendedAction: `Resolve pending tickets in ${dept.name}, assign end-of-day floor checks, and install occupancy sensors or auto-off timers on ${categories[0]}.`,
      estimatedSavingsKwh: estKwh,
      estimatedSavingsInr: Number((estKwh * rate).toFixed(0)),
      confidenceLevel: 'medium',
      priority: reports.length >= 2 ? 'high' : 'low',
      signatureHash: hashSignature(`wastage:${org.id}:${dept.id}:${reports.length}`),
    });
  }

  // 3. Peak vs Off-Peak organization pattern
  const totalKwh = readings.reduce((s, r) => s + r.consumptionKwh, 0);
  const totalPeakKwh = readings.reduce((s, r) => s + (r.peakKwh || r.consumptionKwh * 0.62), 0);
  const peakSharePct = totalKwh > 0 ? (totalPeakKwh / totalKwh) * 100 : 0;
  if (peakSharePct > 58 && totalKwh > 0) {
    const shiftableMonthlyKwh = Number(((totalKwh / uniqueDates.size) * 30 * 0.08).toFixed(1));
    recommendations.push({
      departmentId: null,
      departmentName: 'Organization-wide',
      engine: 'rule_based',
      problemDetected: `High peak-window electricity share (${peakSharePct.toFixed(1)}% of total kWh).`,
      evidenceFromData: `${totalPeakKwh.toFixed(1)} kWh out of ${totalKwh.toFixed(1)} kWh occurred during peak tariff periods across ${uniqueDates.size} recorded days.`,
      possibleReason:
        'Concurrent HVAC pre-cooling, lab batches, and administrative loads running simultaneously during daytime tariff peaks.',
      recommendedAction:
        'Stagger heavy batch/lab equipment startup by 45–60 minutes and pre-cool large halls prior to peak tariff windows.',
      estimatedSavingsKwh: shiftableMonthlyKwh,
      estimatedSavingsInr: Number((shiftableMonthlyKwh * rate).toFixed(0)),
      confidenceLevel: 'medium',
      priority: 'medium',
      signatureHash: hashSignature(`peak:${org.id}:${Math.round(peakSharePct)}`),
    });
  }

  // Ensure at least one grounded summary recommendation if facility is performing efficiently
  if (recommendations.length === 0) {
    const topDept = [...performances].sort((a, b) => b.perf.totalKwh - a.perf.totalKwh)[0];
    const conservativeSavings = topDept
      ? Number((topDept.perf.avgDailyKwh * 30 * 0.05).toFixed(1))
      : 0;
    recommendations.push({
      departmentId: topDept?.dept.id ?? null,
      departmentName: topDept?.dept.name ?? 'Organization-wide',
      engine: 'rule_based',
      problemDetected: `Facility consumption is within baselines; largest share is in ${topDept?.dept.name ?? 'primary facilities'}.`,
      evidenceFromData: `Analyzed ${readings.length} readings totaling ${totalKwh.toFixed(1)} kWh across ${uniqueDates.size} days with ${alerts.filter((a) => a.status === 'open').length} open alerts.`,
      possibleReason: 'Normal operational load with incremental optimization potential via scheduling.',
      recommendedAction:
        'Maintain current efficiency benchmarks and pilot automated standby power-down during weekends.',
      estimatedSavingsKwh: conservativeSavings,
      estimatedSavingsInr: Number((conservativeSavings * rate).toFixed(0)),
      confidenceLevel: 'medium',
      priority: 'low',
      signatureHash: hashSignature(`nominal:${org.id}:${Math.round(totalKwh)}`),
    });
  }

  // Deduplicate by signatureHash
  const seen = new Set<string>();
  return recommendations.filter((rec) => {
    if (seen.has(rec.signatureHash)) return false;
    seen.add(rec.signatureHash);
    return true;
  });
}

export function buildGroundedDataSummary(
  org: Organization,
  departments: Department[],
  readings: EnergyReading[],
  alerts: EnergyAlert[],
  wastageReports: WastageReport[]
) {
  const uniqueDates = Array.from(new Set(readings.map((r) => r.readingDate))).sort();
  const totalKwh = Number(readings.reduce((s, r) => s + r.consumptionKwh, 0).toFixed(2));
  const totalEstimatedCostInr = Number(
    readings.reduce((s, r) => s + r.estimatedCostInr, 0).toFixed(2)
  );
  const performances = departments.map((d) => calculateDepartmentPerformance(d, readings));

  return {
    organization: {
      name: org.name,
      orgType: org.orgType,
      defaultRatePerKwh: org.defaultRatePerKwh,
    },
    recordedDaysCount: uniqueDates.length,
    dateRange:
      uniqueDates.length > 0
        ? { start: uniqueDates[0], end: uniqueDates[uniqueDates.length - 1] }
        : null,
    totalKwh,
    totalEstimatedCostInr,
    departments: performances.map((p) => ({
      departmentId: p.departmentId,
      name: p.departmentName,
      totalKwh: p.totalKwh,
      avgDailyKwh: p.avgDailyKwh,
      baselineDailyKwh: p.baselineDailyKwh,
      trendPct: p.trendPct,
      efficiencyScore: p.efficiencyScore,
      readingCount: p.readingCount,
    })),
    openAlerts: alerts
      .filter((a) => a.status === 'open')
      .slice(0, 10)
      .map((a) => ({
        departmentId: a.departmentId,
        severity: a.severity,
        title: a.title,
        baselineKwh: a.baselineKwh,
        observedKwh: a.observedKwh,
      })),
    openWastageReports: wastageReports
      .filter((w) => w.status !== 'resolved')
      .slice(0, 10)
      .map((w) => ({
        departmentId: w.departmentId,
        category: w.category,
        location: w.location,
        description: w.description,
      })),
  };
}

export function formatRecommendationForUI(rec: AIRecommendation): AIRecommendation {
  return {
    ...rec,
    estimatedSavingsKwh: Number(rec.estimatedSavingsKwh.toFixed(1)),
    estimatedSavingsInr: Number(rec.estimatedSavingsInr.toFixed(0)),
  };
}
