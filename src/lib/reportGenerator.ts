import { generateSafeCsv } from './csvUtils';
import { formatUtcTimestamp } from './dateUtils';
import { formatINR } from './energyCalculations';
import type {
  AIRecommendation,
  DepartmentPerformance,
  EnergyAlert,
  EnergyReading,
  Organization,
} from './types';

export type ReportKind =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'department'
  | 'savings'
  | 'expense';

export interface ReportPayload {
  kind: ReportKind;
  organization: Organization;
  periodLabel: string;
  startDate: string;
  endDate: string;
  readings: EnergyReading[];
  performances: DepartmentPerformance[];
  recommendations: AIRecommendation[];
  alerts: EnergyAlert[];
  isDemoMode: boolean;
}

export function exportReportCsv(payload: ReportPayload): void {
  const headers = [
    'Reading Date',
    'Department',
    'Meter ID',
    'Reading Type',
    'Consumption (kWh)',
    'Rate (INR/kWh)',
    'Estimated Cost (INR)',
    'Peak (kWh)',
    'Off-Peak (kWh)',
  ];

  const rows = payload.readings.map((r) => [
    r.readingDate,
    r.departmentName ?? `Dept #${r.departmentId}`,
    r.meterId,
    r.readingType,
    r.consumptionKwh.toFixed(2),
    r.ratePerKwh.toFixed(2),
    r.estimatedCostInr.toFixed(2),
    r.peakKwh.toFixed(2),
    r.offPeakKwh.toFixed(2),
  ]);

  const csv = generateSafeCsv(headers, rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `energywise-${payload.kind}-report-${payload.endDate}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function exportReportPdf(payload: ReportPayload): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 44;
  let y = 52;

  const ensureSpace = (needed: number) => {
    if (y + needed > 780) {
      doc.addPage();
      y = 52;
    }
  };

  // Header band
  doc.setFillColor(6, 78, 59); // Deep Emerald Green #064E3B
  doc.rect(0, 0, pageWidth, 86, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('EnergyWise — Energy Optimization Report', margin, 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const subtitle = `${payload.organization.name} · ${payload.kind.toUpperCase()} REPORT · ${payload.periodLabel}`;
  doc.text(subtitle, margin, 56);
  if (payload.isDemoMode) {
    doc.text('DEMO DATA REPORT — Simulated campus telemetry for evaluation', margin, 72);
  } else {
    doc.text(`Generated ${formatUtcTimestamp()} UTC`, margin, 72);
  }

  y = 114;
  doc.setTextColor(15, 23, 42);

  // Executive KPIs
  const totalKwh = payload.readings.reduce((s, r) => s + r.consumptionKwh, 0);
  const totalCost = payload.readings.reduce((s, r) => s + r.estimatedCostInr, 0);
  const totalSaved = payload.performances.reduce((s, p) => s + p.energySavedKwh, 0);
  const avgEff =
    payload.performances.length > 0
      ? payload.performances.reduce((s, p) => s + p.efficiencyScore, 0) /
        payload.performances.length
      : 0;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Executive Summary', margin, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const summaryLines = [
    `Reporting Window: ${payload.startDate || 'N/A'} to ${payload.endDate || 'N/A'} (${payload.readings.length} meter records)`,
    `Total Electricity Consumption: ${totalKwh.toLocaleString('en-IN', { maximumFractionDigits: 1 })} kWh`,
    `Estimated Electricity Expense: ${formatINR(totalCost)} (estimate based on configured tariff)`,
    `Net Energy Saved vs Baseline: ${totalSaved.toLocaleString('en-IN', { maximumFractionDigits: 1 })} kWh`,
    `Average Fair Efficiency Score: ${avgEff.toFixed(1)} / 100`,
  ];
  for (const line of summaryLines) {
    doc.text(line, margin, y);
    y += 15;
  }

  // Department Comparison Table
  y += 12;
  ensureSpace(120);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Department Performance Breakdown', margin, y);
  y += 18;

  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y - 11, pageWidth - margin * 2, 18, 'F');
  doc.setFontSize(9);
  doc.text('Department', margin + 6, y);
  doc.text('Usage (kWh)', margin + 175, y);
  doc.text('Est. Cost', margin + 260, y);
  doc.text('Saved (kWh)', margin + 350, y);
  doc.text('Eff. Score', margin + 440, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  for (const p of payload.performances) {
    ensureSpace(20);
    doc.text(p.departmentName.slice(0, 28), margin + 6, y);
    doc.text(p.totalKwh.toLocaleString('en-IN', { maximumFractionDigits: 1 }), margin + 175, y);
    doc.text(formatINR(p.estimatedExpenseInr), margin + 260, y);
    doc.text(
      p.hasSufficientBaseline
        ? `${p.energySavedKwh.toFixed(1)} (${p.savingPct.toFixed(1)}%)`
        : 'N/A',
      margin + 350,
      y
    );
    doc.text(`${p.efficiencyScore.toFixed(1)}/100`, margin + 440, y);
    y += 15;
  }

  // Open Alerts & Findings
  y += 14;
  ensureSpace(90);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Key Findings & Active Alerts', margin, y);
  y += 16;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);

  const openAlerts = payload.alerts.filter((a) => a.status === 'open').slice(0, 5);
  if (openAlerts.length === 0) {
    doc.text('No open threshold or spike alerts recorded for this reporting scope.', margin, y);
    y += 15;
  } else {
    for (const alert of openAlerts) {
      ensureSpace(32);
      const lines = doc.splitTextToSize(
        `[${alert.severity.toUpperCase()}] ${alert.title}: ${alert.description}`,
        pageWidth - margin * 2
      );
      doc.text(lines, margin, y);
      y += lines.length * 12 + 4;
    }
  }

  // AI Recommendations
  y += 12;
  ensureSpace(90);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Optimization Recommendations', margin, y);
  y += 16;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);

  if (payload.recommendations.length === 0) {
    doc.text('Run the AI Energy Analyzer to populate tailored recommendations.', margin, y);
  } else {
    for (const rec of payload.recommendations.slice(0, 5)) {
      ensureSpace(55);
      const titleLines = doc.splitTextToSize(
        `[${rec.priority.toUpperCase()}] ${rec.problemDetected} (Est. Savings: ${rec.estimatedSavingsKwh} kWh / ${formatINR(rec.estimatedSavingsInr)})`,
        pageWidth - margin * 2
      );
      doc.setFont('helvetica', 'bold');
      doc.text(titleLines, margin, y);
      y += titleLines.length * 12 + 2;

      doc.setFont('helvetica', 'normal');
      const actionLines = doc.splitTextToSize(
        `Action: ${rec.recommendedAction} | Evidence: ${rec.evidenceFromData}`,
        pageWidth - margin * 2
      );
      doc.text(actionLines, margin, y);
      y += actionLines.length * 11 + 8;
    }
  }

  doc.save(`energywise-${payload.kind}-report-${payload.endDate || 'export'}.pdf`);
}
