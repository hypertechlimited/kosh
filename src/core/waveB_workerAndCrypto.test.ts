import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialKoshState } from '../test-fixtures/seedData';
import {
  runAuditChainInWorker,
  runGeneralLedgerInWorker,
  runIntegrityCheckInWorker,
  runTrialBalanceInWorker,
} from './ledgerWorkerClient';
import {
  clearWorkspaceAtRestKey,
  deriveAndCacheWorkspaceKey,
  deriveAtRestKey,
  generateAtRestSaltBase64,
  getWorkspaceAtRestKey,
  isSealedIdbRecord,
  sealIdbPayload,
  unsealIdbPayload,
} from '../storage/ledgerCrypto';

test('ledgerWorkerClient computes trial balance, general ledger, and audit chain via fallback seamlessly', async () => {
  const state = createInitialKoshState();

  const tb = await runTrialBalanceInWorker(state.accounts, state.journalEntries);
  assert.equal(tb.isBalanced, true);
  assert.ok(tb.rows.length > 0);

  const gl = await runGeneralLedgerInWorker(state.accounts, state.journalEntries);
  assert.ok(gl.sections.length > 0);
  assert.equal(Math.round(gl.totalDebit * 100), Math.round(gl.totalCredit * 100));

  const audit = await runAuditChainInWorker(state.auditLogs);
  assert.equal(audit.valid, true);

  const snap = await runIntegrityCheckInWorker(state.accounts, state.journalEntries, state.auditLogs);
  assert.equal(snap.trialBalance.isBalanced, true);
  assert.equal(snap.auditCheck.valid, true);
});

test('IndexedDB AES-256-GCM at-rest encryption derives non-extractable keys, seals, detects tampering, and passes legacy records', async () => {
  const salt = generateAtRestSaltBase64();
  const key = await deriveAtRestKey('correct-pin-2082', salt, 100_000);
  assert.equal(key.extractable, false, 'Derived CryptoKey must be non-extractable');

  const wrongKey = await deriveAtRestKey('wrong-pin-9999', salt, 100_000);

  const sample = { company: { legalName: 'Kosh Test Co' }, total: 12345.67, note: 'खाता' };
  const sealed1 = await sealIdbPayload(sample, key, salt);
  const sealed2 = await sealIdbPayload(sample, key, salt);

  assert.equal(isSealedIdbRecord(sealed1), true);
  assert.notEqual(sealed1.iv, sealed2.iv, 'Each write must use a fresh random 96-bit IV');
  assert.notEqual(sealed1.ciphertext, sealed2.ciphertext);

  // Round-trip succeeds with right key
  const okRes = await unsealIdbPayload(sealed1, key);
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.sealed, true);
    assert.deepEqual(okRes.value, sample);
  }

  // Locked without key refuses to overwrite/expose
  const lockedRes = await unsealIdbPayload(sealed1, null);
  assert.equal(lockedRes.ok, false);
  if (!lockedRes.ok) assert.equal(lockedRes.reason, 'LOCKED');

  // Wrong key rejects
  const wrongRes = await unsealIdbPayload(sealed1, wrongKey);
  assert.equal(wrongRes.ok, false);
  if (!wrongRes.ok) assert.equal(wrongRes.reason, 'WRONG_KEY');

  // Tampered ciphertext fails AES-GCM authentication tag
  const tampered = {
    ...sealed1,
    ciphertext: sealed1.ciphertext.slice(0, -4) + (sealed1.ciphertext.endsWith('AAAA') ? 'BBBB' : 'AAAA'),
  };
  const tamperRes = await unsealIdbPayload(tampered, key);
  assert.equal(tamperRes.ok, false);

  // Legacy unsealed records pass through cleanly
  const legacyRes = await unsealIdbPayload(sample, null);
  assert.equal(legacyRes.ok, true);
  if (legacyRes.ok) {
    assert.equal(legacyRes.sealed, false);
    assert.deepEqual(legacyRes.value, sample);
  }

  // In-memory cache clear wipes key cleanly
  await deriveAndCacheWorkspaceKey('ws_crypto_test', 'secure-pass-1', salt, 100_000);
  assert.ok(getWorkspaceAtRestKey('ws_crypto_test'));
  clearWorkspaceAtRestKey('ws_crypto_test');
  assert.equal(getWorkspaceAtRestKey('ws_crypto_test'), null);
});
