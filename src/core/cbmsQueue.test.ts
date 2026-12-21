import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CBMS_QUEUE_KEY,
  CbmsQueue,
  CbmsQueueItem,
  clearCbmsQueue,
  enqueueCbmsDocument,
  getCbmsQueueKey,
  loadCbmsQueue,
  manualFallbackSheet,
  resolveCbmsEndpointUrl,
  saveCbmsQueue,
  transmitCbmsQueue,
  validateCbmsPayload,
} from './cbmsQueue';
import { CbmPayloadPreview } from './types';

function payload(overrides?: Partial<CbmPayloadPreview>): CbmPayloadPreview {
  return {
    username: 'cbms_123456789',
    password: '********',
    seller_pan: '123456789',
    buyer_pan: '987654321',
    buyer_name: 'Himalayan Traders',
    fiscal_year: '2083.084',
    invoice_number: 'INV-2083/84-0101',
    invoice_date: '2083.02.01',
    total_sales: 113000,
    taxable_sales_vat: 100000,
    vat: 13000,
    excisable_amount: 0,
    excise: 0,
    taxable_sales_hst: 0,
    hst: 0,
    amount_for_esf: 0,
    esf: 0,
    export_sales: 0,
    tax_exempted_sales: 0,
    isrealtime: false,
    datetimeClient: '2026-05-15T10:00:00.000Z',
    ...overrides,
  };
}

function item(overrides?: Partial<CbmsQueueItem>): CbmsQueueItem {
  return {
    docType: 'INVOICE',
    docNo: 'INV-2083/84-0101',
    enqueuedAtIso: '2026-05-15T10:00:00.000Z',
    attempts: 0,
    payload: payload(),
    ...overrides,
  };
}

function mockStorage(): { store: Map<string, string>; storage: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void } } {
  const store = new Map<string, string>();
  return {
    store,
    storage: {
      getItem: (k) => (store.has(k) ? store.get(k)! : null),
      setItem: (k, v) => void store.set(k, v),
      removeItem: (k) => void store.delete(k),
    },
  };
}

test('Gate G.1 — payload conformance: valid IRD body passes, each defect is named', () => {
  assert.deepEqual(validateCbmsPayload(payload()), []);

  const defects = validateCbmsPayload(
    payload({
      seller_pan: '12345',
      buyer_pan: 'abc',
      fiscal_year: '2083/84',
      invoice_date: '2083-02-01',
      invoice_number: '  ',
      total_sales: Number.NaN,
      taxable_sales_vat: 100000,
      vat: 13000,
      tax_exempted_sales: 0,
    })
  );
  assert.ok(defects.some((e) => e.includes('seller_pan')));
  assert.ok(defects.some((e) => e.includes('buyer_pan')));
  assert.ok(defects.some((e) => e.includes('fiscal_year')));
  assert.ok(defects.some((e) => e.includes('invoice_date')));
  assert.ok(defects.some((e) => e.includes('invoice_number')));
  assert.ok(defects.some((e) => e.includes('total_sales must be a finite')));

  const unbalanced = validateCbmsPayload(payload({ total_sales: 113001 }));
  assert.ok(unbalanced.some((e) => e.includes('total_sales must equal')));

  const noBuyerPan = validateCbmsPayload(payload({ buyer_pan: '' }));
  assert.ok(noBuyerPan.some((e) => e.includes('buyer_pan is required')));

  const smallBillNoPan = validateCbmsPayload(
    payload({ buyer_pan: '', total_sales: 5000, taxable_sales_vat: 4424.78, vat: 575.22, tax_exempted_sales: 0 })
  );
  assert.deepEqual(smallBillNoPan, []);
});

test('Gate G.2 — the queue dedupes by document number and never double-enqueues', () => {
  const first = enqueueCbmsDocument([], item());
  assert.equal(first.enqueued, true);
  assert.equal(first.queue.length, 1);

  const second = enqueueCbmsDocument(first.queue, item({ attempts: 3 }));
  assert.equal(second.enqueued, false);
  assert.equal(second.reason, 'DUPLICATE');
  assert.equal(second.queue.length, 1);
  assert.equal(second.queue[0].attempts, 0, 'the queued copy must be preserved, not overwritten');

  const creditNote = enqueueCbmsDocument(first.queue, item({ docType: 'CREDIT_NOTE', docNo: 'INV-2083/84-0101' }));
  assert.equal(creditNote.enqueued, true, 'same number on a different doc type is a distinct document');
});

test('Gate G.3 — transmission: acks leave the queue, failures retry and stay queued, invalid payloads are rejected', async () => {
  const queue: CbmsQueue = [
    item(),
    item({ docType: 'INVOICE', docNo: 'INV-2083/84-0102', payload: payload({ invoice_number: 'INV-2083/84-0102' }) }),
    item({ docType: 'INVOICE', docNo: 'INV-2083/84-0103', payload: payload({ invoice_number: 'INV-2083/84-0103', seller_pan: 'bad' }) }),
  ];

  let calls = 0;
  const report = await transmitCbmsQueue(queue, async (transmitted) => {
    calls += 1;
    if (transmitted.docNo === 'INV-2083/84-0101') {
      return { ok: true, ackId: 'ACK-0101' };
    }
    throw new Error('connection refused');
  });

  assert.equal(calls, 2, 'invalid payloads must never reach the transmitter');
  assert.equal(report.acks.length, 1);
  assert.equal(report.acks[0].ackId, 'ACK-0101');
  assert.equal(report.rejected.length, 1);
  assert.equal(report.rejected[0].docNo, 'INV-2083/84-0103');

  assert.equal(report.queue.length, 2);
  const retried = report.queue.find((q) => q.docNo === 'INV-2083/84-0102');
  assert.ok(retried);
  assert.equal(retried.attempts, 1, 'failed transmission increments attempts');
  assert.equal(retried.lastError, 'connection refused');

  const exhausted = await transmitCbmsQueue(
    [item({ attempts: 5, docNo: 'INV-2083/84-0104' })],
    async () => {
      throw new Error('must not be called');
    }
  );
  assert.equal(exhausted.exhausted.length, 1);
  assert.equal(exhausted.queue.length, 1, 'exhausted items stay queued for manual fallback');
});

test('Gate G.4 — the offline queue survives a restart and clears atomically', () => {
  const { store, storage } = mockStorage();

  assert.deepEqual(loadCbmsQueue(storage), [], 'empty storage loads an empty queue');

  const queue = enqueueCbmsDocument([], item()).queue;
  saveCbmsQueue(storage, queue);

  assert.ok(store.has(CBMS_QUEUE_KEY), 'queue is persisted under its key');
  assert.equal(JSON.parse(store.get(CBMS_QUEUE_KEY)!).length, 1);

  const reloaded = loadCbmsQueue(storage);
  assert.equal(reloaded.length, 1);
  assert.equal(reloaded[0].docNo, 'INV-2083/84-0101');
  assert.equal(reloaded[0].payload.total_sales, 113000);

  store.set(CBMS_QUEUE_KEY, 'not-json{');
  assert.deepEqual(loadCbmsQueue(storage), [], 'corrupted storage loads empty, never throws');
  store.delete(CBMS_QUEUE_KEY);
  assert.deepEqual(loadCbmsQueue(storage), []);

  saveCbmsQueue(storage, queue);
  clearCbmsQueue(storage);
  assert.equal(store.has(CBMS_QUEUE_KEY), false);
});

test('Gate G.5 — the manual fallback sheet lists every queued document with portal-ready fields', () => {
  const queue = enqueueCbmsDocument(
    [],
    item({ lastError: 'connection refused', attempts: 2 })
  ).queue;
  const sheet = manualFallbackSheet(queue);

  assert.ok(sheet.includes('CBMS MANUAL FALLBACK SHEET'));
  assert.ok(sheet.includes('[INVOICE] INV-2083/84-0101'));
  assert.ok(sheet.includes('seller_pan: 123456789'));
  assert.ok(sheet.includes('fiscal_year: 2083.084'));
  assert.ok(sheet.includes('invoice_date: 2083.02.01'));
  assert.ok(sheet.includes('total_sales: 113000.00'));
  assert.ok(sheet.includes('last_error: connection refused'));
});

test('Gate G.6 — CBMS queue isolates workspaces and routes dual IRD endpoints (/api/bill vs /api/billreturn)', () => {
  const { storage } = mockStorage();
  assert.equal(getCbmsQueueKey(), CBMS_QUEUE_KEY);
  assert.equal(getCbmsQueueKey('default'), CBMS_QUEUE_KEY);
  assert.equal(getCbmsQueueKey('ws_pokhara'), `${CBMS_QUEUE_KEY}:ws_pokhara`);

  const invA = enqueueCbmsDocument([], item({ docNo: 'INV-A-0001' })).queue;
  const invB = enqueueCbmsDocument([], item({ docNo: 'INV-B-0001' })).queue;
  saveCbmsQueue(storage, invA, 'ws_kathmandu');
  saveCbmsQueue(storage, invB, 'ws_pokhara');

  assert.equal(loadCbmsQueue(storage, 'ws_kathmandu')[0]?.docNo, 'INV-A-0001');
  assert.equal(loadCbmsQueue(storage, 'ws_pokhara')[0]?.docNo, 'INV-B-0001');
  assert.equal(loadCbmsQueue(storage, 'default').length, 0, 'other workspaces must never leak into default');

  clearCbmsQueue(storage, 'ws_kathmandu');
  assert.equal(loadCbmsQueue(storage, 'ws_kathmandu').length, 0);
  assert.equal(loadCbmsQueue(storage, 'ws_pokhara')[0]?.docNo, 'INV-B-0001');

  assert.equal(resolveCbmsEndpointUrl('https://cbapi.ird.gov.np', 'INVOICE'), 'https://cbapi.ird.gov.np/api/bill');
  assert.equal(resolveCbmsEndpointUrl('https://cbapi.ird.gov.np', 'CREDIT_NOTE'), 'https://cbapi.ird.gov.np/api/billreturn');
  assert.equal(resolveCbmsEndpointUrl('https://cbapi.ird.gov.np/api/bill', 'CREDIT_NOTE'), 'https://cbapi.ird.gov.np/api/billreturn');
  assert.equal(resolveCbmsEndpointUrl('https://proxy.example.com/cbms-hook', 'INVOICE'), 'https://proxy.example.com/cbms-hook');
});

test('Gate G.7 — CBMS validator enforces excise rules and supports configurable FY wire format', () => {
  // Slash format accepted only when explicitly configured
  assert.ok(validateCbmsPayload(payload({ fiscal_year: '2083/084' })).some((e) => e.includes('fiscal_year')));
  assert.deepEqual(
    validateCbmsPayload(payload({ fiscal_year: '2083/084' }), { fiscalYearFormat: 'slash' }),
    []
  );

  // Excise charged without excisable_amount is rejected
  const orphanExcise = validateCbmsPayload(
    payload({ excisable_amount: 0, excise: 500 })
  );
  assert.ok(orphanExcise.some((e) => e.includes('excisable_amount')));

  // Excise-inclusive gross total passes when includeExciseInTotal is enabled
  const exciseBill = payload({
    total_sales: 113500,
    taxable_sales_vat: 100000,
    vat: 13000,
    excisable_amount: 10000,
    excise: 500,
  });
  assert.ok(validateCbmsPayload(exciseBill).some((e) => e.includes('total_sales must equal')));
  assert.deepEqual(validateCbmsPayload(exciseBill, { includeExciseInTotal: true }), []);

  // Tiny 3-paisa discrepancy is caught by integer-paisa check
  const threePaisaDrift = validateCbmsPayload(
    payload({ total_sales: 113000.03 })
  );
  assert.ok(threePaisaDrift.some((e) => e.includes('total_sales must equal')));
});

test('Gate G.8 — CBMS queue rejects unsafe URL schemes and malformed stored records safely', () => {
  assert.equal(resolveCbmsEndpointUrl('javascript:alert(1)', 'INVOICE'), '');
  assert.equal(resolveCbmsEndpointUrl('data:text/html,hi', 'CREDIT_NOTE'), '');
  assert.equal(resolveCbmsEndpointUrl('not a url', 'INVOICE'), '');

  const { storage } = mockStorage();
  storage.setItem(
    CBMS_QUEUE_KEY,
    JSON.stringify([
      { docType: 'INVOICE', docNo: 'INV-OK', attempts: 0, payload: payload() },
      { docType: 'INVOICE', docNo: 'INV-NO-PAYLOAD', attempts: 0 },
      { docType: 'INVOICE', docNo: 'INV-NEG-ATTEMPTS', attempts: -1, payload: payload() },
      { docType: 'INVOICE', docNo: '   ', attempts: 0, payload: payload() },
    ])
  );
  const loaded = loadCbmsQueue(storage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].docNo, 'INV-OK');

  assert.ok(
    validateCbmsPayload(null as unknown as ReturnType<typeof payload>).some((e) =>
      e.includes('non-null object')
    )
  );
});
