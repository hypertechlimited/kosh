import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialKoshState } from '../core/seedData';
import { KoshLedgerState } from '../core/types';
import {
  checkRevisionConflict,
  entityStorageKey,
  evaluateStorageHealth,
  makeEnvelope,
  migrateState,
  migrateV1ToV2,
  migrateV2ToV3,
  reassembleStateFromEntityStore,
  resolveLoadCandidate,
  saveKoshState,
  SPLIT_ENTITY_COLLECTIONS,
  type SplitEntityCollectionKey,
  splitStateForEntityStore,
  stableStringify,
  verifyEnvelope,
  withWorkspaceLock,
} from './koshStore';
import { decryptEnvelopeAtRest, encryptEnvelopeAtRest, isEncryptedVaultRecord } from './vaultCrypto';

function seededState(): KoshLedgerState {
  return createInitialKoshState();
}

test('stableStringify is key-order independent and recursive', () => {
  const a = { b: 1, a: { d: 2, c: [3, { f: 4, e: 5 }] } };
  const b = { a: { c: [3, { e: 5, f: 4 }], d: 2 }, b: 1 };
  assert.equal(stableStringify(a), stableStringify(b));
  assert.equal(stableStringify({ x: undefined, y: 1 }), stableStringify({ y: 1 }));
});

test('checksum round-trips and detects any tampering', async () => {
  const state = seededState();
  const envelope = await makeEnvelope(state, 'tab-1', '2026-01-01T00:00:00.000Z');
  assert.equal(await verifyEnvelope(envelope), envelope);

  const tampered = { ...envelope, state: { ...envelope.state, nextAssetSeq: 99 } };
  assert.equal(await verifyEnvelope(tampered), null);

  const metadataOnlyChange = { ...envelope, savedAt: '2026-01-02T00:00:00.000Z' };
  assert.deepEqual(await verifyEnvelope(metadataOnlyChange), metadataOnlyChange);
});

test('verifyEnvelope rejects structurally invalid payloads', async () => {
  assert.equal(await verifyEnvelope(null), null);
  assert.equal(await verifyEnvelope('junk'), null);
  assert.equal(await verifyEnvelope({ checksum: 'x' }), null);
  assert.equal(await verifyEnvelope({ checksum: 'x', tabId: 't', state: {} }), null);
});

const V1_STATE = {
  version: 1,
  company: { legalName: 'Ram Shop', panVatNo: '123456789' },
  accounts: [{ code: '1010', name: 'Cash', nameNe: 'नगद', type: 'ASSET' }],
  parties: [],
  inventory: [{ id: 'sku-1', sku: 'CARD-01', name: 'Cardamom', stockQty: 5 }],
  stockMovements: [],
  invoices: [{ id: 'inv-1', billNo: 'TIN-2081/82-7' }],
  purchases: [{ id: 'pur-1', billRefNo: 'PUR-2081/82-3' }],
  udharoSettlements: [],
  journalEntries: [{ id: 'j-1', voucherNo: 'JV-2081/82-11' }],
  creditNotes: [],
  auditLogs: [],
  nextInvoiceSeqByFy: { '2081/82': 8 },
  nextVoucherSeqByFy: { '2081/82': 12 },
} as unknown as KoshLedgerState;

test('migration chain v1→v3 preserves every document and reaches version 3', () => {
  const { state, migrationsApplied } = migrateState(V1_STATE);
  assert.deepEqual(migrationsApplied, ['v1→v2', 'v2→v3']);
  assert.equal(state.version, 3);
  assert.equal(state.invoices.length, 1);
  assert.equal(state.invoices[0].billNo, 'TIN-2081/82-7');
  assert.equal(state.purchases.length, 1);
  assert.equal(state.journalEntries.length, 1);
  assert.equal(state.inventory.length, 1);
  assert.equal(state.accounts.length >= 1, true);
  assert.deepEqual(state.quotations, []);
  assert.deepEqual(state.debitNotes, []);
  assert.deepEqual(state.fixedAssets, []);
  assert.deepEqual(state.payrollRecords, []);
  assert.deepEqual(state.bankReconEntries, []);
  assert.deepEqual(state.closedFiscalYears, []);
});

test('migration reconciles counters from issued documents and never lowers them', () => {
  const { state } = migrateState(V1_STATE);
  assert.equal(state.nextInvoiceSeqByFy['2081/82'], 8);
  assert.equal(state.nextVoucherSeqByFy['2081/82'], 12);
  assert.equal(state.nextPurchaseSeqByFy?.['2081/82'], 4);
  assert.ok((state.nextAssetSeq ?? 0) >= 1);
});

test('a state with no version is treated conservatively as v1', () => {
  const { state, migrationsApplied } = migrateState({ ...V1_STATE, version: undefined });
  assert.deepEqual(migrationsApplied, ['v1→v2', 'v2→v3']);
  assert.equal(state.version, 3);
  assert.equal(state.invoices.length, 1);
});

test('migration steps are individually pure and idempotent on their target version', () => {
  const v2 = migrateV1ToV2(V1_STATE as unknown as Record<string, unknown> & Partial<KoshLedgerState>);
  assert.equal(v2.version, 2);
  const v3a = migrateV2ToV3(v2);
  const v3b = migrateV2ToV3(v3a);
  assert.equal(v3b.version, 3);
  assert.deepEqual(stableStringify(v3a), stableStringify(v3b));
});

test('resolveLoadCandidate prefers current, then last_good, mirror, and reports recovery', () => {
  const current = { source: 'current' as const, raw: {}, valid: true };
  const lastGood = { source: 'last_good' as const, raw: {}, valid: true };
  const mirror = { source: 'localstorage' as const, raw: {}, valid: true };

  assert.equal(resolveLoadCandidate([current])?.source, 'current');
  assert.equal(resolveLoadCandidate([current])?.recovered, false);

  const fromLastGood = resolveLoadCandidate([
    { source: 'current', raw: {}, valid: false },
    lastGood,
    mirror,
  ]);
  assert.equal(fromLastGood?.source, 'last_good');
  assert.equal(fromLastGood?.recovered, true);

  const fromMirror = resolveLoadCandidate([
    { source: 'current', raw: {}, valid: false },
    { source: 'last_good', raw: {}, valid: false },
    mirror,
  ]);
  assert.equal(fromMirror?.source, 'localstorage');
  assert.equal(fromMirror?.recovered, true);

  assert.equal(resolveLoadCandidate([{ source: 'current', raw: {}, valid: false }]), null);
});

test('migrated states pass envelope round-trip end to end', async () => {
  const { state } = migrateState(V1_STATE);
  const envelope = await makeEnvelope(state, 'tab-2', '2026-01-01T00:00:00.000Z');
  const verified = await verifyEnvelope(envelope);
  assert.ok(verified);
  const remigrated = migrateState(verified.state);
  assert.equal(remigrated.migrationsApplied.length, 0);
  assert.equal(remigrated.state.version, 3);
  assert.deepEqual(
    stableStringify(remigrated.state.invoices),
    stableStringify(state.invoices)
  );
});

test('per-entity storage split & reassembly preserves SHA-256 envelope checksum and detects missing chunks', async () => {
  const state = seededState();
  const fullEnvelope = await makeEnvelope(state, 'tab-split', '2026-12-20T00:00:00.000Z', 4);
  const { manifest, entities } = splitStateForEntityStore(state);

  assert.equal(manifest.__splitEntities, true);
  for (const col of SPLIT_ENTITY_COLLECTIONS) {
    assert.deepEqual(manifest[col], []);
    assert.ok(Array.isArray(entities[col]));
  }
  assert.equal(entityStorageKey('ws_abc', 'invoices'), 'ws_abc::invoices');

  const reassembled = reassembleStateFromEntityStore(manifest, entities);
  assert.ok(reassembled);
  const verified = await verifyEnvelope({ ...fullEnvelope, state: reassembled });
  assert.ok(verified);
  assert.equal(verified.checksum, fullEnvelope.checksum);
  assert.equal(verified.state.invoices.length, state.invoices.length);

  // Tampering with an entity collection invalidates SHA-256 envelope check
  const mutatedEntities = { ...entities, invoices: [] };
  const tamperedReassembled = reassembleStateFromEntityStore(manifest, mutatedEntities);
  assert.ok(tamperedReassembled);
  assert.equal(await verifyEnvelope({ ...fullEnvelope, state: tamperedReassembled }), null);

  // Missing entity collection fails reassembly
  const partialEntities: Partial<Record<SplitEntityCollectionKey, unknown[]>> = { ...entities };
  delete partialEntities.journalEntries;
  assert.equal(reassembleStateFromEntityStore(manifest, partialEntities), null);
});

test('encrypted-at-rest storage vault wraps ledger with AES-256-GCM and rejects wrong passphrase', async () => {
  const state = seededState();
  const vaultRecord = await encryptEnvelopeAtRest(state, 'StrongVaultPass#2083', {
    iterations: 100_000,
    nowIso: '2026-12-20T00:00:00.000Z',
  });
  assert.equal(isEncryptedVaultRecord(vaultRecord), true);
  assert.equal('invoices' in vaultRecord, false);

  const decrypted = await decryptEnvelopeAtRest(vaultRecord, 'StrongVaultPass#2083');
  assert.equal(decrypted.company.panVatNo, state.company.panVatNo);
  assert.equal(decrypted.invoices.length, state.invoices.length);

  await assert.rejects(() => decryptEnvelopeAtRest(vaultRecord, 'WrongPassphrase!'));
});

test('evaluateStorageHealth reports ok, warning (>=80%), critical (>=95%), and unsupported safely', () => {
  assert.equal(evaluateStorageHealth(0, 0).supported, false);
  assert.equal(evaluateStorageHealth(Number.NaN, 100).supported, false);
  assert.equal(evaluateStorageHealth(50, 100).level, 'ok');
  assert.equal(evaluateStorageHealth(80, 100).level, 'warning');
  assert.equal(evaluateStorageHealth(95.5, 100).level, 'critical');
  assert.equal(evaluateStorageHealth(120, 100).usedPercent, 100);
});

test('checkRevisionConflict detects stale tab writes and allows matching or undefined revisions', () => {
  assert.equal(checkRevisionConflict(undefined, 5), false);
  assert.equal(checkRevisionConflict(5, 5), false);
  assert.equal(checkRevisionConflict(6, 5), false);
  assert.equal(checkRevisionConflict(4, 5), true);
  assert.equal(checkRevisionConflict(0, 1), true);
});

test('withWorkspaceLock serializes concurrent calls cleanly without dropping results', async () => {
  const order: string[] = [];
  const p1 = withWorkspaceLock('ws_lock_test', async () => {
    order.push('a-start');
    await new Promise((r) => setTimeout(r, 10));
    order.push('a-end');
    return 'A';
  });
  const p2 = withWorkspaceLock('ws_lock_test', async () => {
    order.push('b-start');
    order.push('b-end');
    return 'B';
  });
  const results = await Promise.all([p1, p2]);
  assert.deepEqual(results, ['A', 'B']);
  assert.ok(order.includes('a-end') && order.includes('b-end'));
});

test('saveKoshState never falls back to full-ledger localStorage when IndexedDB is unavailable', async () => {
  const state = seededState();
  const res = await saveKoshState(state, 'default');
  assert.equal(res.ok, false);
  assert.equal(res.backend, 'none');
  assert.equal(res.mirrorSkipped, true);
  assert.match(res.error ?? '', /backup JSON/i);
});
