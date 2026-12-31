import assert from 'node:assert/strict';
import test from 'node:test';
import {
  burnDummyPasswordCheck,
  generateInviteToken,
  generateSessionToken,
  generateUserUid,
  getSessionExpiryDate,
  hashOpaqueToken,
  hashPassword,
  validateEmailInput,
  validatePasswordInput,
  verifyPassword,
} from './passwordAuth';

test('hashPassword and verifyPassword round-trip with salted scrypt', async () => {
  const hash1 = await hashPassword('CorrectHorseBattery99');
  const hash2 = await hashPassword('CorrectHorseBattery99');
  assert.notEqual(hash1, hash2, 'random salt must produce unique hashes');
  assert.equal(hash1.startsWith('scrypt$16384$8$1$'), true);
  assert.equal(await verifyPassword('CorrectHorseBattery99', hash1), true);
  assert.equal(await verifyPassword('WrongPassword99', hash1), false);
  assert.equal(await verifyPassword('CorrectHorseBattery99', 'corrupt-hash'), false);
  await burnDummyPasswordCheck('nonexistent-user-attempt');
});

test('opaque token and uid generators produce prefixed unique values and SHA-256 hashes', () => {
  const uid = generateUserUid();
  const ses1 = generateSessionToken();
  const ses2 = generateSessionToken();
  const inv = generateInviteToken();

  assert.equal(uid.startsWith('usr_'), true);
  assert.equal(ses1.startsWith('kshs_'), true);
  assert.equal(inv.startsWith('kshi_'), true);
  assert.notEqual(ses1, ses2);
  assert.equal(hashOpaqueToken(ses1).length, 64);
  assert.equal(hashOpaqueToken(ses1), hashOpaqueToken(ses1));
  assert.notEqual(hashOpaqueToken(ses1), hashOpaqueToken(ses2));
});

test('validateEmailInput, validatePasswordInput, and getSessionExpiryDate enforce bounds', () => {
  assert.equal(validateEmailInput('  Owner@Example.COM '), 'owner@example.com');
  assert.equal(validateEmailInput('not-an-email'), null);
  assert.equal(validateEmailInput(42), null);
  assert.equal(validatePasswordInput('short'), null);
  assert.equal(validatePasswordInput('validpass123'), 'validpass123');
  assert.equal(validatePasswordInput('x'.repeat(129)), null);
  const now = 1_700_000_000_000;
  assert.ok(getSessionExpiryDate(now).getTime() > now + 29 * 24 * 60 * 60 * 1000);
});
