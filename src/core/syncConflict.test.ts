import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyKoshState } from './emptyLedger';
import { buildSyncConflictComparison } from './syncConflict';

test('buildSyncConflictComparison summarizes local vs remote revision and document deltas', () => {
  const local = createEmptyKoshState('2026-12-17');
  local.company.legalName = 'Local Shop';
  local.company.panVatNo = '600111222';
  const remote = structuredClone(local);
  remote.invoices.push({
    id: 'inv-1',
    billNo: 'TI-2083/84-0001',
    fiscalYear: '2083/84',
    dateAd: '2026-12-17',
    dateBs: '2083-09-02',
    partyId: 'p-1',
    customerName: 'Buyer A',
    customerPan: '600999888',
    paymentMode: 'CASH',
    lines: [],
    grossAmount: 1000,
    discountAmount: 0,
    taxableAmount: 1000,
    nonTaxableAmount: 0,
    vatAmount: 130,
    totalAmount: 1130,
    status: 'ISSUED',
    printCount: 0,
    cbmsStatus: 'PENDING_SYNC',
    enteredBy: 'Owner',
    createdAtIso: '2026-12-17T06:00:00.000Z',
  });

  const comparison = buildSyncConflictComparison({
    source: 'CLOUD_REVISION',
    localState: local,
    localRevision: 2,
    remoteState: remote,
    remoteRevision: 4,
  });

  assert.equal(comparison.source, 'CLOUD_REVISION');
  assert.equal(comparison.invoiceDelta, 1);
  assert.equal(comparison.remoteIsAheadByRevision, true);
  assert.equal(comparison.remote?.latestBillNo, 'TI-2083/84-0001');
  assert.match(comparison.summaryText, /rev 4 vs local rev 2/i);
});

test('buildSyncConflictComparison handles local-tab warning with no remote snapshot', () => {
  const local = createEmptyKoshState('2026-12-17');
  local.company.legalName = 'Single Tab';
  local.company.panVatNo = '600111222';
  const comparison = buildSyncConflictComparison({
    source: 'LOCAL_TAB',
    localState: local,
    localRevision: null,
    fallbackMessage: 'Another tab saved a newer revision.',
  });
  assert.equal(comparison.remote, null);
  assert.equal(comparison.summaryText, 'Another tab saved a newer revision.');
});

test('buildSyncConflictComparison captures cloud encrypted revision when remoteState is unavailable', () => {
  const local = createEmptyKoshState('2026-12-17');
  local.company.legalName = 'Branch Counter';
  const comparison = buildSyncConflictComparison({
    source: 'CLOUD_REVISION',
    localState: local,
    localRevision: 3,
    remoteState: null,
    remoteRevision: 6,
    remoteUpdatedLabel: '2026-12-17T10:15:00.000Z',
  });
  assert.equal(comparison.remote, null);
  assert.equal(comparison.remoteRevision, 6);
  assert.equal(comparison.remoteUpdatedLabel, '2026-12-17T10:15:00.000Z');
  assert.equal(comparison.remoteIsAheadByRevision, true);
  assert.match(comparison.summaryText, /encrypted rev 6.*rev 3/i);
});
