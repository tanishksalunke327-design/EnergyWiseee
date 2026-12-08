/**
 * Centralized UTC ISO-date helpers (YYYY-MM-DD) to keep chart windows,
 * forecasting horizons, and report intervals consistent across timezones.
 */

export function todayIsoDate(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function getDayOfWeekUtc(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function formatUtcTimestamp(date: Date = new Date()): string {
  return date.toISOString().slice(0, 16).replace('T', ' ');
}
