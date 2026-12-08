import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDepartmentPerformance,
  calculateElectricityCost,
  calculateEnergySavings,
  calculateReadingConsumption,
  calculateWhatIfSimulation,
} from './energyCalculations';
import { generateEnergyForecast } from './forecasting';
import { detectEnergyAlerts } from './alertsEngine';
import { generateSafeCsv, parseAndValidateReadingsCsv, sanitizeCsvCell } from './csvUtils';
import { buildGroundedDataSummary, runRuleBasedAnalysis } from './aiAnalyzer';
import type { Department, EnergyReading, Organization, WastageReport } from './types';

const sampleOrg: Organization = {
  id: 1,
  name: 'Test Org',
  orgType: 'Campus',
  currency: 'INR',
  defaultRatePerKwh: 8.5,
  fixedMonthlyChargeInr: 0,
  alertSpikeThresholdPct: 25,
};

const sampleDepts: Department[] = [
  {
    id: 1,
    organizationId: 1,
    name: 'Computer Lab',
    code: 'LAB',
    floorAreaSqFt: 6000,
    occupancy: 120,
    operatingHoursPerDay: 12,
    equipmentTier: 'compute_heavy',
    baselineDailyKwh: 100,
    thresholdDailyKwh: 130,
    monthlyBudgetInr: 30000,
  },
  {
    id: 2,
    organizationId: 1,
    name: 'Commerce',
    code: 'COM',
    floorAreaSqFt: 6000,
    occupancy: 120,
    operatingHoursPerDay: 8,
    equipmentTier: 'standard',
    baselineDailyKwh: 80,
    thresholdDailyKwh: 110,
    monthlyBudgetInr: 22000,
  },
];

test('calculateReadingConsumption handles interval and cumulative meters accurately', () => {
  const interval = calculateReadingConsumption({
    readingType: 'interval',
    consumptionKwh: 124.5,
  });
  assert.equal(interval.valid, true);
  assert.equal(interval.consumptionKwh, 124.5);

  const cumulative = calculateReadingConsumption({
    readingType: 'cumulative',
    currentMeterReading: 1580,
    previousMeterReading: 1450,
  });
  assert.equal(cumulative.valid, true);
  assert.equal(cumulative.consumptionKwh, 130);

  const invalidCumulative = calculateReadingConsumption({
    readingType: 'cumulative',
    currentMeterReading: 1400,
    previousMeterReading: 1450,
  });
  assert.equal(invalidCumulative.valid, false);

  const zeroDeltaCumulative = calculateReadingConsumption({
    readingType: 'cumulative',
    currentMeterReading: 1450,
    previousMeterReading: 1450,
  });
  assert.equal(zeroDeltaCumulative.valid, true);
  assert.equal(zeroDeltaCumulative.consumptionKwh, 0);

  const negativeInterval = calculateReadingConsumption({
    readingType: 'interval',
    consumptionKwh: -10,
  });
  assert.equal(negativeInterval.valid, false);
});

test('calculateElectricityCost and calculateEnergySavings avoid NaN and Infinity', () => {
  const cost = calculateElectricityCost(100, 8.5);
  assert.equal(cost.estimatedCostInr, 850);
  assert.equal(cost.isEstimate, true);

  const zeroBaseline = calculateEnergySavings(0, 50, true);
  assert.equal(zeroBaseline.hasSufficientBaseline, false);
  assert.equal(zeroBaseline.energySavedKwh, 0);
  assert.equal(zeroBaseline.savingPct, 0);

  const validSavings = calculateEnergySavings(1000, 800, true);
  assert.equal(validSavings.hasSufficientBaseline, true);
  assert.equal(validSavings.energySavedKwh, 200);
  assert.equal(validSavings.savingPct, 20);
});

test('calculateWhatIfSimulation matches ₹1,00,000 / 20% reduction example and validates bounds', () => {
  const sim = calculateWhatIfSimulation({
    currentMonthlyBillInr: 100000,
    currentMonthlyConsumptionKwh: 10000,
    expectedReductionPct: 20,
    electricityRatePerKwh: 10,
  });
  assert.equal(sim.valid, true);
  assert.equal(sim.expectedMonthlyConsumptionKwh, 8000);
  assert.equal(sim.expectedMonthlyBillInr, 80000);
  assert.equal(sim.monthlySavingsInr, 20000);
  assert.equal(sim.yearlySavingsInr, 240000);
  assert.equal(sim.energySavedKwh, 2000);

  const badSim = calculateWhatIfSimulation({
    currentMonthlyBillInr: 100000,
    currentMonthlyConsumptionKwh: 10000,
    expectedReductionPct: -5,
    electricityRatePerKwh: 10,
  });
  assert.equal(badSim.valid, false);
});

test('calculateDepartmentPerformance normalizes efficiency fairly rather than raw kWh alone', () => {
  const readings: EnergyReading[] = Array.from({ length: 10 }, (_, i) => ({
    id: i + 1,
    organizationId: 1,
    departmentId: 1,
    meterId: 'M1',
    readingDate: `2026-11-0${i + 1}`.replace('010', '10'),
    readingType: 'interval',
    meterReadingValue: null,
    previousMeterReading: null,
    consumptionKwh: 95,
    ratePerKwh: 8.5,
    estimatedCostInr: 807.5,
    peakKwh: 55,
    offPeakKwh: 40,
  }));
  const perf = calculateDepartmentPerformance(sampleDepts[0], readings);
  assert.equal(perf.totalKwh, 950);
  assert.equal(perf.hasSufficientBaseline, true);
  assert.ok(perf.efficiencyScore >= 75);
  assert.ok(perf.efficiencyMethodology.includes('sq ft'));
});

test('generateEnergyForecast flags insufficient history, winsorizes extreme outliers, and avoids negatives', () => {
  const emptyForecast = generateEnergyForecast([], 8.5);
  assert.equal(emptyForecast.insufficientData, true);
  assert.equal(emptyForecast.nextWeekKwh, 0);

  const sparseReadings: EnergyReading[] = [
    {
      id: 1,
      organizationId: 1,
      departmentId: 1,
      meterId: 'M1',
      readingDate: '2026-11-01',
      readingType: 'interval',
      meterReadingValue: null,
      previousMeterReading: null,
      consumptionKwh: 100,
      ratePerKwh: 8.5,
      estimatedCostInr: 850,
      peakKwh: 60,
      offPeakKwh: 40,
    },
  ];
  const sparseForecast = generateEnergyForecast(sparseReadings, 8.5);
  assert.equal(sparseForecast.insufficientData, true);
  assert.ok(sparseForecast.warningMessage);

  const fullReadings: EnergyReading[] = Array.from({ length: 21 }, (_, idx) => ({
    id: idx + 1,
    organizationId: 1,
    departmentId: 1,
    meterId: 'M1',
    readingDate: `2026-10-${String(idx + 1).padStart(2, '0')}`,
    readingType: 'interval',
    meterReadingValue: null,
    previousMeterReading: null,
    consumptionKwh: idx === 10 ? 5000 : 100 + (idx % 7), // single huge 50x spike outlier
    ratePerKwh: 8.5,
    estimatedCostInr: (idx === 10 ? 5000 : 100 + (idx % 7)) * 8.5,
    peakKwh: 60,
    offPeakKwh: 40,
  }));
  const goodForecast = generateEnergyForecast(fullReadings, 8.5);
  assert.equal(goodForecast.insufficientData, false);
  assert.ok(goodForecast.nextWeekKwh > 600);
  // Winsorization keeps 7-day projection bounded near normal regime (~700-1400 kWh), not blown up by 5000 outlier
  assert.ok(goodForecast.nextWeekKwh < 2000);
  assert.ok(goodForecast.series.every((pt) => (pt.predictedKwh ?? 0) >= 0));
});

test('detectEnergyAlerts avoids false critical spikes on sparse data, catches real spikes, and detects wastage clusters', () => {
  const sparse: EnergyReading[] = [
    {
      id: 1,
      organizationId: 1,
      departmentId: 1,
      meterId: 'M1',
      readingDate: '2026-11-01',
      readingType: 'interval',
      meterReadingValue: null,
      previousMeterReading: null,
      consumptionKwh: 140,
      ratePerKwh: 8.5,
      estimatedCostInr: 1190,
      peakKwh: 80,
      offPeakKwh: 60,
    },
  ];
  const sparseAlerts = detectEnergyAlerts([sampleDepts[0]], sparse, [], 25);
  assert.equal(sparseAlerts.some((a) => a.category === 'spike'), false);
  assert.equal(sparseAlerts.some((a) => a.severity === 'critical'), false);

  const spikeReadings: EnergyReading[] = [
    ...[1, 2, 3, 4].map((d) => ({
      id: d,
      organizationId: 1,
      departmentId: 1,
      meterId: 'M1',
      readingDate: `2026-11-0${d}`,
      readingType: 'interval' as const,
      meterReadingValue: null,
      previousMeterReading: null,
      consumptionKwh: 100,
      ratePerKwh: 8.5,
      estimatedCostInr: 850,
      peakKwh: 60,
      offPeakKwh: 40,
    })),
    {
      id: 5,
      organizationId: 1,
      departmentId: 1,
      meterId: 'M1',
      readingDate: '2026-11-05',
      readingType: 'interval',
      meterReadingValue: null,
      previousMeterReading: null,
      consumptionKwh: 185,
      ratePerKwh: 8.5,
      estimatedCostInr: 1572.5,
      peakKwh: 110,
      offPeakKwh: 75,
    },
  ];
  const clusteredWastage: WastageReport[] = [1, 2, 3].map((i) => ({
    id: i,
    organizationId: 1,
    departmentId: 1,
    location: `Room ${i}`,
    category: 'lights',
    description: 'Lights left running',
    reportedAt: `2026-11-0${i} 19:00`,
    status: 'pending',
  }));
  const realAlerts = detectEnergyAlerts([sampleDepts[0], sampleDepts[1]], spikeReadings, clusteredWastage, 25);
  assert.equal(realAlerts.some((a) => a.category === 'spike' && a.severity === 'critical'), true);
  assert.equal(realAlerts.some((a) => a.category === 'wastage_pattern'), true);
  const keys = realAlerts.map((a) => a.eventKey);
  assert.equal(new Set(keys).size, keys.length);
});

test('CSV import validates rows, rejects negative/duplicate/invalid dates, and sanitizes formula injection', () => {
  const csv = [
    'Department Name,Meter ID,Reading Date,Consumption in kWh,Electricity Rate',
    'Computer Lab,MTR-01,2026-11-10,120.5,8.5',
    'Computer Lab,MTR-01,2026-11-10,130,8.5',
    'Computer Lab,MTR-02,2026-02-31,110,8.5',
    'Computer Lab,MTR-03,2026-11-11,-50,8.5',
    'Unknown Dept,MTR-04,2026-11-11,50,8.5',
  ].join('\n');

  const summary = parseAndValidateReadingsCsv(csv, sampleDepts, new Set(), 8.5);
  assert.equal(summary.totalRows, 5);
  assert.equal(summary.importedCount, 1);
  assert.equal(summary.duplicateCount, 1);
  assert.equal(summary.failedCount, 3);

  assert.equal(sanitizeCsvCell('=CMD("calc")'), '"\'=CMD(""calc"")"');
  const safeCsv = generateSafeCsv(['Notes'], [['+SUM(A1:A2)']]);
  assert.ok(safeCsv.includes("'+SUM(A1:A2)"));
});

test('runRuleBasedAnalysis and buildGroundedDataSummary produce bounded, grounded outputs', () => {
  const emptyRecs = runRuleBasedAnalysis(sampleOrg, sampleDepts, [], [], []);
  assert.equal(emptyRecs.length, 1);
  assert.ok(emptyRecs[0].problemDetected.includes('Insufficient historical data'));

  const readings: EnergyReading[] = Array.from({ length: 14 }, (_, idx) => ({
    id: idx + 1,
    organizationId: 1,
    departmentId: 1,
    meterId: 'M1',
    readingDate: `2026-10-${String(idx + 1).padStart(2, '0')}`,
    readingType: 'interval',
    meterReadingValue: null,
    previousMeterReading: null,
    consumptionKwh: idx >= 7 ? 150 : 100,
    ratePerKwh: 8.5,
    estimatedCostInr: (idx >= 7 ? 150 : 100) * 8.5,
    peakKwh: 95,
    offPeakKwh: 55,
  }));
  const reports: WastageReport[] = Array.from({ length: 15 }, (_, idx) => ({
    id: idx + 1,
    organizationId: 1,
    departmentId: 1,
    location: `Lab ${idx + 1}`,
    category: 'lights',
    description: 'Lights left on',
    reportedAt: '2026-10-14 20:00',
    status: 'pending',
  }));
  const recs = runRuleBasedAnalysis(sampleOrg, sampleDepts, readings, [], reports);
  assert.ok(recs.length >= 1);
  assert.equal(recs[0].engine, 'rule_based');
  assert.ok(recs[0].evidenceFromData.includes('kWh'));

  const summary = buildGroundedDataSummary(sampleOrg, sampleDepts, readings, [], reports);
  assert.equal(summary.recordedDaysCount, 14);
  assert.equal(summary.openWastageReports.length, 10);
});
