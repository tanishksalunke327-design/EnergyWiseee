import type {
  Department,
  DepartmentPerformance,
  EnergyReading,
  EquipmentTier,
  ReadingType,
  SimulatorInput,
  SimulatorOutput,
} from './types';

export interface ConsumptionComputationInput {
  readingType: ReadingType;
  consumptionKwh?: number | null;
  currentMeterReading?: number | null;
  previousMeterReading?: number | null;
}

export interface ConsumptionComputationResult {
  valid: boolean;
  consumptionKwh: number;
  error?: string;
}

/**
 * Computes validated electricity consumption (kWh).
 * - For 'cumulative' meters: Current Meter Reading - Previous Meter Reading.
 * - For 'interval' meters: uses interval consumption directly without subtracting twice.
 */
export function calculateReadingConsumption(
  input: ConsumptionComputationInput
): ConsumptionComputationResult {
  if (input.readingType === 'cumulative') {
    if (
      input.currentMeterReading === null ||
      input.currentMeterReading === undefined ||
      Number.isNaN(input.currentMeterReading) ||
      input.previousMeterReading === null ||
      input.previousMeterReading === undefined ||
      Number.isNaN(input.previousMeterReading)
    ) {
      return {
        valid: false,
        consumptionKwh: 0,
        error: 'Both current and previous meter readings are required for cumulative meters.',
      };
    }
    if (input.currentMeterReading < 0 || input.previousMeterReading < 0) {
      return {
        valid: false,
        consumptionKwh: 0,
        error: 'Meter readings cannot be negative.',
      };
    }
    const diff = Number((input.currentMeterReading - input.previousMeterReading).toFixed(3));
    if (diff < 0) {
      return {
        valid: false,
        consumptionKwh: 0,
        error: 'Current meter reading cannot be lower than previous meter reading.',
      };
    }
    if (diff > 500000) {
      return {
        valid: false,
        consumptionKwh: 0,
        error: 'Calculated consumption exceeds realistic single-meter reading limit (500,000 kWh).',
      };
    }
    return { valid: true, consumptionKwh: diff };
  }

  // Interval consumption
  if (
    input.consumptionKwh === null ||
    input.consumptionKwh === undefined ||
    Number.isNaN(input.consumptionKwh)
  ) {
    return {
      valid: false,
      consumptionKwh: 0,
      error: 'Consumption in kWh is required for interval readings.',
    };
  }
  if (input.consumptionKwh < 0) {
    return {
      valid: false,
      consumptionKwh: 0,
      error: 'Consumption in kWh cannot be negative.',
    };
  }
  if (input.consumptionKwh > 500000) {
    return {
      valid: false,
      consumptionKwh: 0,
      error: 'Consumption exceeds realistic single-meter reading limit (500,000 kWh).',
    };
  }

  return {
    valid: true,
    consumptionKwh: Number(input.consumptionKwh.toFixed(3)),
  };
}

/**
 * Computes estimated electricity bill in INR.
 * Clearly labeled as an estimate when utility taxes/TOD surcharges are omitted.
 */
export function calculateElectricityCost(
  consumptionKwh: number,
  ratePerKwh: number,
  fixedChargeInr = 0
): { estimatedCostInr: number; isEstimate: true; note: string } {
  const safeKwh = Number.isFinite(consumptionKwh) && consumptionKwh > 0 ? consumptionKwh : 0;
  const safeRate = Number.isFinite(ratePerKwh) && ratePerKwh > 0 ? ratePerKwh : 0;
  const safeFixed = Number.isFinite(fixedChargeInr) && fixedChargeInr > 0 ? fixedChargeInr : 0;
  const estimatedCostInr = Number((safeKwh * safeRate + safeFixed).toFixed(2));
  return {
    estimatedCostInr,
    isEstimate: true,
    note: 'Estimated cost based on configured kWh tariff; excludes utility taxes, demand penalties, or fuel surcharges.',
  };
}

/**
 * Computes energy savings safely without NaN or Infinity.
 */
export function calculateEnergySavings(
  baselineKwh: number,
  actualKwh: number,
  hasBaselineData = true
): {
  energySavedKwh: number;
  savingPct: number;
  hasSufficientBaseline: boolean;
} {
  if (
    !hasBaselineData ||
    !Number.isFinite(baselineKwh) ||
    baselineKwh <= 0 ||
    !Number.isFinite(actualKwh) ||
    actualKwh < 0
  ) {
    return {
      energySavedKwh: 0,
      savingPct: 0,
      hasSufficientBaseline: false,
    };
  }

  const energySavedKwh = Number((baselineKwh - actualKwh).toFixed(2));
  const rawPct = (energySavedKwh / baselineKwh) * 100;
  const savingPct = Number(Math.max(-500, Math.min(100, rawPct)).toFixed(2));

  return {
    energySavedKwh,
    savingPct,
    hasSufficientBaseline: true,
  };
}

const EQUIPMENT_TIER_FACTORS: Record<EquipmentTier, number> = {
  standard: 1.0,
  hvac_heavy: 1.25,
  compute_heavy: 1.35,
};

/**
 * Computes fair department efficiency score (0-100) accounting for:
 * - Floor area (sq ft)
 * - Occupancy
 * - Operating hours per day
 * - Equipment intensity tier
 * - Historical baseline comparison & recent trend
 * Never ranks departments by raw kWh consumption alone.
 */
export function calculateDepartmentPerformance(
  department: Department,
  readings: EnergyReading[]
): DepartmentPerformance {
  const deptReadings = readings
    .filter((r) => r.departmentId === department.id)
    .sort((a, b) => a.readingDate.localeCompare(b.readingDate));

  // Aggregate by date in case multiple meters exist in the same department
  const dailyMap = new Map<string, { kwh: number; cost: number }>();
  for (const r of deptReadings) {
    const prev = dailyMap.get(r.readingDate) ?? { kwh: 0, cost: 0 };
    dailyMap.set(r.readingDate, {
      kwh: prev.kwh + r.consumptionKwh,
      cost: prev.cost + r.estimatedCostInr,
    });
  }

  const days = Array.from(dailyMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  const totalKwh = Number(days.reduce((sum, [, v]) => sum + v.kwh, 0).toFixed(2));
  const estimatedExpenseInr = Number(days.reduce((sum, [, v]) => sum + v.cost, 0).toFixed(2));
  const dayCount = days.length;
  const avgDailyKwh = dayCount > 0 ? Number((totalKwh / dayCount).toFixed(2)) : 0;

  const hasSufficientBaseline = dayCount >= 3 && department.baselineDailyKwh > 0;
  const expectedBaselineTotal = department.baselineDailyKwh * dayCount;
  const savings = calculateEnergySavings(expectedBaselineTotal, totalKwh, hasSufficientBaseline);

  // Trend: compare last 7 days avg vs prior 7 days avg (if available)
  let trendPct = 0;
  if (dayCount >= 14) {
    const recent7 = days.slice(-7).reduce((s, [, v]) => s + v.kwh, 0) / 7;
    const prev7 = days.slice(-14, -7).reduce((s, [, v]) => s + v.kwh, 0) / 7;
    if (prev7 > 0) {
      trendPct = Number((((recent7 - prev7) / prev7) * 100).toFixed(1));
    }
  } else if (dayCount >= 4) {
    const half = Math.floor(dayCount / 2);
    const recent = days.slice(-half).reduce((s, [, v]) => s + v.kwh, 0) / half;
    const prev = days.slice(0, dayCount - half).reduce((s, [, v]) => s + v.kwh, 0) / (dayCount - half);
    if (prev > 0) {
      trendPct = Number((((recent - prev) / prev) * 100).toFixed(1));
    }
  }

  // Normalized intensity: kWh per (1000 sq ft + occupancy load) per operating hour, adjusted for equipment tier
  const area = Math.max(500, department.floorAreaSqFt || 5000);
  const occupancy = Math.max(10, department.occupancy || 50);
  const hours = Math.max(1, department.operatingHoursPerDay || 8);
  const tierFactor = EQUIPMENT_TIER_FACTORS[department.equipmentTier] ?? 1.0;

  const capacityIndex = (area / 1000 + occupancy / 40) * hours * tierFactor;
  const normalizedIntensity =
    dayCount > 0 && capacityIndex > 0
      ? Number((avgDailyKwh / capacityIndex).toFixed(3))
      : 0;

  // Efficiency score combines:
  // 1) Baseline adherence (60% weight): actual vs baselineDailyKwh
  // 2) Normalized capacity intensity (25% weight): benchmark 0.55 kWh per capacity unit-hour
  // 3) Trend improvement (15% weight): negative trend = improving efficiency
  let efficiencyScore = 75;
  if (dayCount === 0) {
    efficiencyScore = 0;
  } else {
    const baselineRatio =
      department.baselineDailyKwh > 0 ? avgDailyKwh / department.baselineDailyKwh : 1;
    const baselineScore = Math.max(0, Math.min(100, 100 - (baselineRatio - 0.8) * 100));
    const intensityScore = Math.max(0, Math.min(100, 100 - (normalizedIntensity - 0.45) * 65));
    const trendScore = Math.max(0, Math.min(100, 75 - trendPct * 1.5));

    efficiencyScore = Number(
      Math.max(
        5,
        Math.min(99, baselineScore * 0.6 + intensityScore * 0.25 + trendScore * 0.15)
      ).toFixed(1)
    );
  }

  return {
    departmentId: department.id,
    departmentName: department.name,
    code: department.code,
    totalKwh,
    avgDailyKwh,
    baselineDailyKwh: department.baselineDailyKwh,
    estimatedExpenseInr,
    monthlyBudgetInr: department.monthlyBudgetInr,
    energySavedKwh: savings.energySavedKwh,
    savingPct: savings.savingPct,
    hasSufficientBaseline: savings.hasSufficientBaseline,
    normalizedIntensity,
    efficiencyScore,
    efficiencyMethodology: `Normalized by ${area.toLocaleString('en-IN')} sq ft floor area, ${occupancy} occupants, ${hours}h/day schedule, equipment tier (${department.equipmentTier}, ${tierFactor}x), and ${department.baselineDailyKwh} kWh/day baseline.`,
    trendPct,
    readingCount: deptReadings.length,
  };
}

/**
 * What-If Energy Savings Simulator calculations.
 * Validates all inputs and updates outputs deterministically.
 */
export function calculateWhatIfSimulation(input: SimulatorInput): SimulatorOutput {
  const {
    currentMonthlyBillInr,
    currentMonthlyConsumptionKwh,
    expectedReductionPct,
    electricityRatePerKwh,
  } = input;

  if (
    !Number.isFinite(currentMonthlyBillInr) ||
    !Number.isFinite(currentMonthlyConsumptionKwh) ||
    !Number.isFinite(expectedReductionPct) ||
    !Number.isFinite(electricityRatePerKwh)
  ) {
    return {
      valid: false,
      error: 'All simulator fields must be valid numbers.',
      expectedMonthlyConsumptionKwh: 0,
      expectedMonthlyBillInr: 0,
      monthlySavingsInr: 0,
      yearlySavingsInr: 0,
      energySavedKwh: 0,
      isEstimate: true,
    };
  }

  if (currentMonthlyBillInr < 0 || currentMonthlyConsumptionKwh < 0 || electricityRatePerKwh <= 0) {
    return {
      valid: false,
      error: 'Bill and consumption must be non-negative, and electricity rate must be greater than ₹0.',
      expectedMonthlyConsumptionKwh: 0,
      expectedMonthlyBillInr: 0,
      monthlySavingsInr: 0,
      yearlySavingsInr: 0,
      energySavedKwh: 0,
      isEstimate: true,
    };
  }

  if (expectedReductionPct < 0 || expectedReductionPct > 90) {
    return {
      valid: false,
      error: 'Expected energy reduction percentage must be between 0% and 90% for realistic facility targets.',
      expectedMonthlyConsumptionKwh: 0,
      expectedMonthlyBillInr: 0,
      monthlySavingsInr: 0,
      yearlySavingsInr: 0,
      energySavedKwh: 0,
      isEstimate: true,
    };
  }

  const reductionFactor = 1 - expectedReductionPct / 100;
  const expectedMonthlyConsumptionKwh = Number(
    (currentMonthlyConsumptionKwh * reductionFactor).toFixed(2)
  );
  const energySavedKwh = Number(
    (currentMonthlyConsumptionKwh - expectedMonthlyConsumptionKwh).toFixed(2)
  );

  // If consumption > 0, compute bill from rate, or scale current bill proportionally when user enters bill directly
  const computedCurrentBill =
    currentMonthlyConsumptionKwh > 0
      ? currentMonthlyConsumptionKwh * electricityRatePerKwh
      : currentMonthlyBillInr;

  // Use user's entered currentMonthlyBillInr as the baseline when provided (>0) so fixed fees/tariffs scale cleanly,
  // while keeping consumption * rate synchronized if user tracks unit-based bill.
  const effectiveCurrentBill =
    currentMonthlyBillInr > 0 ? currentMonthlyBillInr : computedCurrentBill;

  const expectedMonthlyBillInr = Number((effectiveCurrentBill * reductionFactor).toFixed(2));
  const monthlySavingsInr = Number((effectiveCurrentBill - expectedMonthlyBillInr).toFixed(2));
  const yearlySavingsInr = Number((monthlySavingsInr * 12).toFixed(2));

  return {
    valid: true,
    expectedMonthlyConsumptionKwh,
    expectedMonthlyBillInr,
    monthlySavingsInr,
    yearlySavingsInr,
    energySavedKwh,
    isEstimate: true,
  };
}

export function formatINR(amount: number): string {
  if (!Number.isFinite(amount)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

export function formatKwh(kwh: number): string {
  if (!Number.isFinite(kwh)) return '0 kWh';
  return `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(kwh)} kWh`;
}
