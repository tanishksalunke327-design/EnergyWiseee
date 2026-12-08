import { calculateDepartmentPerformance } from './energyCalculations';
import type {
  AlertSeverity,
  Department,
  EnergyReading,
  WastageReport,
} from './types';

export interface DetectedAlertCandidate {
  departmentId: number | null;
  severity: AlertSeverity;
  category: 'spike' | 'threshold' | 'efficiency' | 'wastage_pattern';
  eventKey: string;
  title: string;
  description: string;
  baselineKwh: number;
  observedKwh: number;
}

/**
 * Rule-based smart alert detector.
 * - Requires sufficient baseline (>= 3 days) before generating spike/efficiency alerts (avoids false critical alerts).
 * - Produces deterministic eventKey per underlying event to prevent duplicate alerts.
 */
export function detectEnergyAlerts(
  departments: Department[],
  readings: EnergyReading[],
  wastageReports: WastageReport[],
  spikeThresholdPct = 25
): DetectedAlertCandidate[] {
  const candidates: DetectedAlertCandidate[] = [];
  const safeSpikePct = Number.isFinite(spikeThresholdPct) && spikeThresholdPct > 5 ? spikeThresholdPct : 25;

  for (const dept of departments) {
    const deptReadings = readings.filter((r) => r.departmentId === dept.id);
    if (deptReadings.length === 0) continue;

    // Aggregate daily totals
    const dailyTotals = new Map<string, number>();
    for (const r of deptReadings) {
      dailyTotals.set(r.readingDate, (dailyTotals.get(r.readingDate) ?? 0) + r.consumptionKwh);
    }

    const sortedDays = Array.from(dailyTotals.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    if (sortedDays.length === 0) continue;

    const [latestDate, latestKwh] = sortedDays[sortedDays.length - 1];

    // 1. Threshold check (requires latest day exceeding configured thresholdDailyKwh)
    if (dept.thresholdDailyKwh > 0 && latestKwh > dept.thresholdDailyKwh) {
      const ratio = latestKwh / dept.thresholdDailyKwh;
      const severity: AlertSeverity = ratio >= 1.35 && sortedDays.length >= 3 ? 'critical' : 'warning';
      candidates.push({
        departmentId: dept.id,
        severity,
        category: 'threshold',
        eventKey: `threshold:${dept.id}:${latestDate}`,
        title: `${dept.name} exceeded daily threshold`,
        description: `${dept.name} recorded ${latestKwh.toFixed(1)} kWh on ${latestDate}, above the configured daily threshold of ${dept.thresholdDailyKwh.toFixed(1)} kWh.`,
        baselineKwh: dept.thresholdDailyKwh,
        observedKwh: Number(latestKwh.toFixed(2)),
      });
    }

    // 2. Sudden spike check vs prior 7-day rolling mean (requires >= 3 prior days)
    if (sortedDays.length >= 4) {
      const priorWindow = sortedDays.slice(-8, -1);
      const priorMean =
        priorWindow.reduce((sum, [, val]) => sum + val, 0) / priorWindow.length;
      if (priorMean > 0) {
        const pctIncrease = ((latestKwh - priorMean) / priorMean) * 100;
        if (pctIncrease >= safeSpikePct) {
          const severity: AlertSeverity =
            pctIncrease >= safeSpikePct * 1.8 ? 'critical' : 'warning';
          candidates.push({
            departmentId: dept.id,
            severity,
            category: 'spike',
            eventKey: `spike:${dept.id}:${latestDate}`,
            title: `${dept.name} consumption rose ${pctIncrease.toFixed(0)}%`,
            description: `${dept.name} usage increased from ${priorMean.toFixed(1)} kWh (prior average) to ${latestKwh.toFixed(1)} kWh on ${latestDate}.`,
            baselineKwh: Number(priorMean.toFixed(2)),
            observedKwh: Number(latestKwh.toFixed(2)),
          });
        }
      }
    }

    // 3. Low normalized efficiency alert (requires >= 7 days data)
    if (sortedDays.length >= 7) {
      const perf = calculateDepartmentPerformance(dept, deptReadings);
      if (perf.efficiencyScore > 0 && perf.efficiencyScore < 55) {
        candidates.push({
          departmentId: dept.id,
          severity: 'warning',
          category: 'efficiency',
          eventKey: `efficiency:${dept.id}:${latestDate.slice(0, 7)}`,
          title: `Low normalized efficiency in ${dept.name}`,
          description: `${dept.name} efficiency score is ${perf.efficiencyScore}/100 (${perf.avgDailyKwh} kWh/day avg vs ${dept.baselineDailyKwh} kWh/day baseline).`,
          baselineKwh: dept.baselineDailyKwh,
          observedKwh: perf.avgDailyKwh,
        });
      }
    }

    // 4. Repeated open wastage reports
    const openReports = wastageReports.filter(
      (w) => w.departmentId === dept.id && w.status !== 'resolved'
    );
    if (openReports.length >= 2) {
      candidates.push({
        departmentId: dept.id,
        severity: 'information',
        category: 'wastage_pattern',
        eventKey: `wastage:${dept.id}:open_${openReports.length}`,
        title: `${openReports.length} open wastage reports in ${dept.name}`,
        description: `${dept.name} has ${openReports.length} unresolved staff wastage reports requiring inspection.`,
        baselineKwh: dept.baselineDailyKwh,
        observedKwh: Number(latestKwh.toFixed(2)),
      });
    }
  }

  return candidates;
}
