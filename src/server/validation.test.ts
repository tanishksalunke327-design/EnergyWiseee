import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request } from 'express';
import { parseCookieHeader, verifyCsrfForCookieAuth } from './auth.ts';
import {
  CreateEnergyGoalSchema,
  CreateReadingSchema,
  CreateWastageReportSchema,
  DemoAnalyzePayloadSchema,
  RegisterSchema,
} from './validation.ts';

test('RegisterSchema enforces valid email, name length, and password length', () => {
  const ok = RegisterSchema.safeParse({
    fullName: 'Asha Sharma',
    email: 'asha@campus.edu',
    password: 'Password@123',
    organizationName: 'Campus One',
  });
  assert.equal(ok.success, true);

  const badEmail = RegisterSchema.safeParse({
    fullName: 'Asha',
    email: 'not-an-email',
    password: 'Password@123',
  });
  assert.equal(badEmail.success, false);
});

test('CreateReadingSchema validates readingDate and meter type', () => {
  const ok = CreateReadingSchema.safeParse({
    departmentId: 1,
    meterId: 'MTR-01',
    readingDate: '2026-11-20',
    readingType: 'interval',
    consumptionKwh: 140.5,
  });
  assert.equal(ok.success, true);

  const badDate = CreateReadingSchema.safeParse({
    departmentId: 1,
    meterId: 'MTR-01',
    readingDate: '2026-02-30',
    consumptionKwh: 100,
  });
  assert.equal(badDate.success, false);
});

test('DemoAnalyzePayloadSchema strictly validates structured demo arrays instead of arbitrary objects', () => {
  const validPayload = {
    organization: {
      id: 1,
      name: 'Demo Campus',
      orgType: 'University',
      currency: 'INR',
      defaultRatePerKwh: 8.5,
      fixedMonthlyChargeInr: 1200,
      alertSpikeThresholdPct: 25,
    },
    departments: [
      {
        id: 1,
        organizationId: 1,
        name: 'Computer Science',
        code: 'CSE',
        floorAreaSqFt: 8000,
        occupancy: 140,
        operatingHoursPerDay: 10,
        equipmentTier: 'compute_heavy',
        baselineDailyKwh: 120,
        thresholdDailyKwh: 160,
        monthlyBudgetInr: 35000,
      },
    ],
    readings: [
      {
        id: 1,
        organizationId: 1,
        departmentId: 1,
        meterId: 'M1',
        readingDate: '2026-11-01',
        readingType: 'interval',
        consumptionKwh: 110,
        ratePerKwh: 8.5,
        estimatedCostInr: 935,
        peakKwh: 68,
        offPeakKwh: 42,
      },
    ],
    alerts: [],
    wastageReports: [],
  };

  assert.equal(DemoAnalyzePayloadSchema.safeParse(validPayload).success, true);

  const malformed = {
    ...validPayload,
    departments: [{ unexpected: true }],
  };
  assert.equal(DemoAnalyzePayloadSchema.safeParse(malformed).success, false);
});

test('CreateWastageReportSchema restricts imageDataUrl format and size', () => {
  const valid = CreateWastageReportSchema.safeParse({
    departmentId: 1,
    location: 'Block A Lab 3',
    category: 'lights',
    description: 'Ceiling lights left on after evening shift.',
    imageDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ',
  });
  assert.equal(valid.success, true);

  const svgRejected = CreateWastageReportSchema.safeParse({
    departmentId: 1,
    location: 'Block A Lab 3',
    category: 'lights',
    description: 'Ceiling lights left on after evening shift.',
    imageDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
  });
  assert.equal(svgRejected.success, false);
});

test('CreateEnergyGoalSchema validates reduction percentage and dates', () => {
  const valid = CreateEnergyGoalSchema.safeParse({
    title: 'Summer HVAC Optimization',
    departmentId: null,
    targetReductionPct: 15,
    baselineKwh: 12000,
    startDate: '2026-11-01',
    endDate: '2026-12-31',
  });
  assert.equal(valid.success, true);

  const overLimit = CreateEnergyGoalSchema.safeParse({
    title: 'Unrealistic Target',
    targetReductionPct: 95,
    baselineKwh: 12000,
    startDate: '2026-11-01',
    endDate: '2026-12-31',
  });
  assert.equal(overLimit.success, false);
});

test('parseCookieHeader decodes cookies safely and tolerates malformed percent encoding', () => {
  assert.deepEqual(parseCookieHeader(undefined), {});
  assert.deepEqual(parseCookieHeader('ew_session=abc%3D123; theme=light'), {
    ew_session: 'abc=123',
    theme: 'light',
  });
  assert.deepEqual(parseCookieHeader('broken=%E0%A4%A; ok=1'), {
    broken: '%E0%A4%A',
    ok: '1',
  });
});

test('verifyCsrfForCookieAuth enforces header/origin checks on state-changing requests', () => {
  const mkReq = (overrides: Partial<Request>): Request =>
    ({
      method: 'POST',
      headers: {},
      ...overrides,
    }) as Request;

  assert.equal(verifyCsrfForCookieAuth(mkReq({ method: 'GET' })), true);
  assert.equal(
    verifyCsrfForCookieAuth(mkReq({ headers: { authorization: 'Bearer tok123' } })),
    true
  );
  assert.equal(
    verifyCsrfForCookieAuth(mkReq({ headers: { 'x-requested-with': 'EnergyWiseSPA' } })),
    true
  );
  assert.equal(
    verifyCsrfForCookieAuth(
      mkReq({ headers: { origin: 'https://energywise.vercel.app', host: 'energywise.vercel.app' } })
    ),
    true
  );
  assert.equal(
    verifyCsrfForCookieAuth(
      mkReq({ headers: { origin: 'https://evil.example', host: 'energywise.vercel.app' } })
    ),
    false
  );
  assert.equal(verifyCsrfForCookieAuth(mkReq({})), false);
});
