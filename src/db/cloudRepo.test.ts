import assert from 'node:assert/strict';
import test from 'node:test';
import { hashDeviceToken, normalizeEmail, VALID_CLOUD_ROLES } from '../db/cloudRepo';
import { isCloudSqlConfigured } from '../db/index';

test('cloudRepo helpers normalize emails, hash device tokens deterministically, and validate RBAC roles', () => {
  assert.equal(normalizeEmail('  Owner@Shop.NP '), 'owner@shop.np');
  assert.equal(VALID_CLOUD_ROLES.has('OWNER'), true);
  assert.equal(VALID_CLOUD_ROLES.has('ACCOUNTANT'), true);
  assert.equal(VALID_CLOUD_ROLES.has('CASHIER'), true);
  assert.equal(VALID_CLOUD_ROLES.has('AUDITOR'), true);
  assert.equal(VALID_CLOUD_ROLES.has('SUPERADMIN'), false);

  const raw = 'ksh_test_token_value';
  const digest = hashDeviceToken(raw);
  assert.equal(digest.length, 64);
  assert.equal(digest.includes(raw), false);
  assert.equal(hashDeviceToken(raw), digest);
  assert.notEqual(hashDeviceToken('ksh_other_token'), digest);

  // Lazy pool helper must never crash or connect when env vars are unset in test runtime
  assert.equal(typeof isCloudSqlConfigured(), 'boolean');
});
