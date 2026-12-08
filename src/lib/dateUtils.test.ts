import test from 'node:test';
import assert from 'node:assert/strict';
import { addDaysIso, formatUtcTimestamp, getDayOfWeekUtc, todayIsoDate } from './dateUtils';

test('todayIsoDate returns YYYY-MM-DD format in UTC', () => {
  const fixed = new Date('2026-07-04T23:55:00Z');
  assert.equal(todayIsoDate(fixed), '2026-07-04');
  assert.match(todayIsoDate(), /^\d{4}-\d{2}-\d{2}$/);
});

test('addDaysIso handles month, leap-year, year boundaries, and negative offsets', () => {
  assert.equal(addDaysIso('2024-02-28', 1), '2024-02-29'); // leap year
  assert.equal(addDaysIso('2025-02-28', 1), '2025-03-01'); // non-leap year
  assert.equal(addDaysIso('2026-12-31', 1), '2027-01-01'); // year rollover
  assert.equal(addDaysIso('2026-03-01', -1), '2026-02-28'); // negative offset
  assert.equal(addDaysIso('2026-11-15', -29), '2026-10-17');
});

test('getDayOfWeekUtc returns stable 0-6 weekday index', () => {
  assert.equal(getDayOfWeekUtc('2026-12-07'), 1); // Monday
  assert.equal(getDayOfWeekUtc('2026-12-06'), 0); // Sunday
  assert.equal(getDayOfWeekUtc('2026-12-12'), 6); // Saturday
});

test('formatUtcTimestamp formats YYYY-MM-DD HH:MM UTC string', () => {
  const fixed = new Date('2026-05-09T08:42:19.123Z');
  assert.equal(formatUtcTimestamp(fixed), '2026-05-09 08:42');
});
