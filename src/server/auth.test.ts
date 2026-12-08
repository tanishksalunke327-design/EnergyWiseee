import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword,
  signSessionToken,
  validatePasswordStrength,
  verifyPassword,
  verifySessionToken,
} from './auth';

test('scrypt password hashing verifies matching password and rejects wrong password', () => {
  const { hash, salt } = hashPassword('EnergyWise#2026');
  assert.equal(verifyPassword('EnergyWise#2026', hash, salt), true);
  assert.equal(verifyPassword('WrongPassword#2026', hash, salt), false);
});

test('validatePasswordStrength enforces strong password policy', () => {
  assert.equal(validatePasswordStrength('short').valid, false);
  assert.equal(validatePasswordStrength('alllowercase1!').valid, false);
  assert.equal(validatePasswordStrength('ALLUPPERCASE1!').valid, false);
  assert.equal(validatePasswordStrength('NoNumbersHere!').valid, false);
  assert.equal(validatePasswordStrength('NoSpecialChar123').valid, false);
  assert.equal(validatePasswordStrength('SecurePass#99').valid, true);
});

test('signSessionToken and verifySessionToken reject tampered tokens', () => {
  const token = signSessionToken({
    profileId: 42,
    organizationId: 7,
    email: 'admin@college.edu',
    role: 'admin',
  });
  const verified = verifySessionToken(token);
  assert.ok(verified);
  assert.equal(verified?.profileId, 42);
  assert.equal(verified?.role, 'admin');

  const tampered = `${token.slice(0, -4)}xxxx`;
  assert.equal(verifySessionToken(tampered), null);
});
