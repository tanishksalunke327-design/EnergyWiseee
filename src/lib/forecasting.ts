import type { EnergyReading, ForecastPoint, ForecastResult } from './types';

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function getDayOfWeekUtc(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Transparent statistical energy forecasting engine.
 * - Aggregates multi-meter readings per date cleanly.
 * - Handles missing dates and extreme spike outliers via Winsorized dampening.
 * - Uses Weighted Moving Average + Ordinary Least Squares Linear Trend + Day-of-Week Seasonality (when >= 14 days).
 * - Clearly flags insufficient historical data (< 7 days) and avoids arbitrary negative or floor values.
 */
export function generateEnergyForecast(
  readings: EnergyReading[],
  averageRatePerKwh: number
): ForecastResult {
  const dailyTotals = new Map<string, number>();
  for (const r of readings) {
    if (!r.readingDate || !Number.isFinite(r.consumptionKwh) || r.consumptionKwh < 0) continue;
    dailyTotals.set(r.readingDate, (dailyTotals.get(r.readingDate) ?? 0) + r.consumptionKwh);
  }

  const sortedDays = Array.from(dailyTotals.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, kwh]) => ({ date, kwh: Number(kwh.toFixed(2)) }));

  const n = sortedDays.length;

  if (n === 0) {
    return {
      historicalDaysCount: 0,
      insufficientData: true,
      warningMessage:
        'No historical consumption data available. Add at least 7 days of meter readings to generate statistical estimates.',
      nextWeekKwh: 0,
      nextMonthKwh: 0,
      estimatedMonthlyBillInr: 0,
      estimatedPotentialSavingsKwh: 0,
      confidenceLevel: 'low',
      methodology: 'Insufficient data (0 days recorded)',
      isEstimate: true,
      series: [],
    };
  }

  const safeRate = Number.isFinite(averageRatePerKwh) && averageRatePerKwh > 0 ? averageRatePerKwh : 8.5;

  // Outlier-dampened series (Winsorize spikes > 2.2x median only for trend fitting, while keeping actuals intact)
  const values = sortedDays.map((d) => d.kwh);
  const sortedVals = [...values].sort((a, b) => a - b);
  const median = sortedVals[Math.floor(sortedVals.length / 2)] || 0;
  const upperCap = median > 0 ? median * 2.2 : Infinity;
  const dampenedValues = values.map((v) => (v > upperCap ? upperCap : v));

  // Linear regression on dampened values: y = intercept + slope * x
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += dampenedValues[i];
    sumXY += i * dampenedValues[i];
    sumXX += i * i;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  const denom = sumXX - n * meanX * meanX;
  const rawSlope = denom !== 0 ? (sumXY - n * meanX * meanY) / denom : 0;
  // Constrain slope lightly when sample size is small to avoid wild extrapolations
  const maxDailySlope = meanY > 0 ? meanY * 0.015 : 0;
  const slope = n >= 7 ? Math.max(-maxDailySlope, Math.min(maxDailySlope, rawSlope)) : 0;

  // Weighted moving average over last up to 14 days (more recent days weighted higher)
  const windowSize = Math.min(14, n);
  const recentSlice = dampenedValues.slice(-windowSize);
  let weightSum = 0;
  let weightedTotal = 0;
  for (let i = 0; i < recentSlice.length; i++) {
    const w = i + 1;
    weightSum += w;
    weightedTotal += recentSlice[i] * w;
  }
  const wmaBaseline = weightSum > 0 ? weightedTotal / weightSum : meanY;

  // Day-of-week seasonality indices if >= 14 days
  const dowFactors = [1, 1, 1, 1, 1, 1, 1];
  if (n >= 14 && meanY > 0) {
    const dowSums = [0, 0, 0, 0, 0, 0, 0];
    const dowCounts = [0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const dow = getDayOfWeekUtc(sortedDays[i].date);
      dowSums[dow] += dampenedValues[i];
      dowCounts[dow] += 1;
    }
    for (let d = 0; d < 7; d++) {
      if (dowCounts[d] > 0) {
        const rawFactor = dowSums[d] / dowCounts[d] / meanY;
        dowFactors[d] = Math.max(0.55, Math.min(1.45, rawFactor));
      }
    }
  }

  // Standard deviation of residuals for uncertainty band
  const variance =
    recentSlice.reduce((acc, v) => acc + Math.pow(v - wmaBaseline, 2), 0) /
    Math.max(1, recentSlice.length);
  const stdDev = Math.sqrt(variance);

  const lastDate = sortedDays[n - 1].date;
  const recentActualDays = sortedDays.slice(-30);

  const series: ForecastPoint[] = recentActualDays.map((d) => ({
    date: d.date,
    actualKwh: d.kwh,
    predictedKwh: null,
    lowerBoundKwh: null,
    upperBoundKwh: null,
    type: 'actual',
  }));

  let nextWeekKwh = 0;
  let nextMonthKwh = 0;

  for (let h = 1; h <= 30; h++) {
    const forecastDate = addDaysIso(lastDate, h);
    const dow = getDayOfWeekUtc(forecastDate);
    const trendAdjusted = wmaBaseline + slope * h * 0.5;
    const seasonalAdjusted = trendAdjusted * dowFactors[dow];
    const predicted = Number(Math.max(0, seasonalAdjusted).toFixed(2));
    const margin = Number((stdDev * (1 + h / 60)).toFixed(2));
    const lower = Number(Math.max(0, predicted - margin).toFixed(2));
    const upper = Number((predicted + margin).toFixed(2));

    if (h <= 7) nextWeekKwh += predicted;
    nextMonthKwh += predicted;

    series.push({
      date: forecastDate,
      actualKwh: null,
      predictedKwh: predicted,
      lowerBoundKwh: lower,
      upperBoundKwh: upper,
      type: 'predicted',
    });
  }

  nextWeekKwh = Number(nextWeekKwh.toFixed(1));
  nextMonthKwh = Number(nextMonthKwh.toFixed(1));

  const insufficientData = n < 7;
  const confidenceLevel: 'low' | 'medium' | 'high' =
    n < 7 ? 'low' : n < 30 ? 'medium' : 'high';

  const warningMessage = insufficientData
    ? `Prediction based on limited historical data (${n} day${n === 1 ? '' : 's'}). Record at least 7–14 days for reliable trend & seasonality estimates.`
    : null;

  // Potential savings estimate if facility achieves a conservative 12% off-peak / wastage reduction
  const estimatedPotentialSavingsKwh = Number((nextMonthKwh * 0.12).toFixed(1));
  const estimatedMonthlyBillInr = Number((nextMonthKwh * safeRate).toFixed(2));

  const methodology =
    n >= 14
      ? `14-day Weighted Moving Average + dampened Linear Trend + Day-of-Week Seasonality across ${n} historical days.`
      : n >= 7
      ? `${n}-day Weighted Moving Average + dampened Linear Trend (seasonality disabled below 14 days).`
      : `Simple ${n}-day baseline average (insufficient history for trend or seasonality).`;

  return {
    historicalDaysCount: n,
    insufficientData,
    warningMessage,
    nextWeekKwh,
    nextMonthKwh,
    estimatedMonthlyBillInr,
    estimatedPotentialSavingsKwh,
    confidenceLevel,
    methodology,
    isEstimate: true,
    series,
  };
}
