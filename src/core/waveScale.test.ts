import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearCollectionTracker,
  commitCollectionSnapshots,
  selectDirtyCollections,
} from '../storage/collectionDirtyTracker';
import {
  allocateNextSeriesBillNo,
  checkSeriesOverlap,
  createCounterBillSeries,
  detectCrossTerminalBillCollisions,
} from './ird/billSeriesPartition';
import { runAnnex13InWorker } from './ledgerWorkerClient';

test('dirty collection tracker skips unchanged arrays and catches mutations immediately', () => {
  const wsId = 'ws_dirty_test';
  clearCollectionTracker(wsId);

  const parties = [{ id: 'p1', name: 'A' }];
  const invoices = [{ id: 'i1', status: 'ISSUED' }];
  const cols = { parties, invoices };

  // First write marks all collections dirty
  assert.deepEqual(selectDirtyCollections(wsId, cols).sort(), ['invoices', 'parties']);
  commitCollectionSnapshots(wsId, cols);

  // Identical references yield zero dirty collections
  assert.deepEqual(selectDirtyCollections(wsId, cols), []);

  // Cloned identical array also stays clean
  assert.deepEqual(
    selectDirtyCollections(wsId, { parties: [...parties], invoices }),
    []
  );

  // New invoice appended marks only invoices dirty
  const nextInvoices = [...invoices, { id: 'i2', status: 'ISSUED' }];
  assert.deepEqual(selectDirtyCollections(wsId, { parties, invoices: nextInvoices }), ['invoices']);

  // forceAll overrides cache
  assert.deepEqual(selectDirtyCollections(wsId, cols, { forceAll: true }).sort(), ['invoices', 'parties']);
  clearCollectionTracker(wsId);
});

test('multi-counter offline bill series enforces disjoint ranges and zero collisions', () => {
  const aRes = createCounterBillSeries({
    terminalId: 'posa',
    fiscalYear: '2083/84',
    rangeStart: 1,
    rangeEnd: 2,
  });
  const bRes = createCounterBillSeries({
    terminalId: 'posb',
    fiscalYear: '2083/84',
    rangeStart: 3,
    rangeEnd: 10,
  });
  const overlapRes = createCounterBillSeries({
    terminalId: 'posc',
    fiscalYear: '2083/84',
    rangeStart: 2,
    rangeEnd: 5,
  });
  assert.equal(aRes.ok && bRes.ok && overlapRes.ok, true);
  if (!aRes.ok || !bRes.ok || !overlapRes.ok) return;

  assert.equal(checkSeriesOverlap([aRes.value], bRes.value).ok, true);
  assert.equal(checkSeriesOverlap([aRes.value], overlapRes.value).ok, false);

  const b1 = allocateNextSeriesBillNo(aRes.value);
  assert.equal(b1.ok, true);
  if (!b1.ok) return;
  assert.equal(b1.value.billNo, 'TI-POSA-2083/84-00001');

  const b2 = allocateNextSeriesBillNo(b1.value.updatedSeries);
  assert.equal(b2.ok, true);
  if (!b2.ok) return;
  assert.equal(b2.value.billNo, 'TI-POSA-2083/84-00002');

  const b3 = allocateNextSeriesBillNo(b2.value.updatedSeries);
  assert.equal(b3.ok, false);
  if (!b3.ok) assert.equal(b3.error.code, 'SERIES_EXHAUSTED');

  assert.deepEqual(
    detectCrossTerminalBillCollisions(['TI-POSA-2083/84-00001', 'TI-POSB-2083/84-00003', 'ti-posa-2083/84-00001']),
    ['ti-posa-2083/84-00001']
  );
});

test('runAnnex13InWorker fallback aggregates cleanly in Node', async () => {
  const rows = await runAnnex13InWorker([], [], [], []);
  assert.deepEqual(rows, []);
});
