import test from 'node:test';
import assert from 'node:assert/strict';
import { createFreshBusinessLedger } from './irdEngine';
import {
  createSignedAuditCheckpoint,
  verifySignedAuditCheckpoint,
} from './auditCheckpoint';

test('Ed25519 audit checkpoint verifies intact payload and rejects tampering', async () => {
  const state = createFreshBusinessLedger({
    legalName: 'Kathmandu Audit Test Pvt. Ltd.',
    panVatNo: '601234567',
    address: 'Kathmandu',
    phone: '+977-9800000000',
    operatorName: 'Audit Owner',
    activeDateAd: '2026-12-26',
    openingCash: 10000,
    openingBank: 20000,
    isVatRegistered: true,
  });

  const checkpoint = await createSignedAuditCheckpoint(state, '2026-12-26T00:00:00.000Z');
  assert.equal(checkpoint.format, 'KOSH_AUDIT_CHECKPOINT');
  assert.equal(checkpoint.algorithm, 'Ed25519');
  assert.equal(checkpoint.payload.trialBalanceBalanced, true);
  assert.equal(await verifySignedAuditCheckpoint(checkpoint), true);

  // Tamper with invoiceCount
  const tamperedCount = {
    ...checkpoint,
    payload: { ...checkpoint.payload, invoiceCount: 99 },
  };
  assert.equal(await verifySignedAuditCheckpoint(tamperedCount), false);

  // Tamper with tipEntryHash
  const tamperedHash = {
    ...checkpoint,
    payload: { ...checkpoint.payload, tipEntryHash: 'f'.repeat(64) },
  };
  assert.equal(await verifySignedAuditCheckpoint(tamperedHash), false);
});
