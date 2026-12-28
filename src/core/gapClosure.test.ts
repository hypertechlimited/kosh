import assert from 'node:assert/strict';
import test from 'node:test';
import {
  loadCbmsQueue,
  saveCbmsQueue,
  transmitCbmsQueue,
  type CbmsQueueItem,
} from './cbmsQueue';
import { createEmptyKoshState } from './emptyLedger';
import { HYBRID_ERP_PLUGINS } from './plugins/hybridErpPlugs';
import { runCbmsPluginSandboxTest } from './plugins/sandboxConnectors';
import { checkSyncServerHealth, compareLedgerSnapshots } from './serverSync';
import { buildHelpSetupChecks } from './setupChecks';
import type { CbmPayloadPreview } from './types';

function makePayload(overrides?: Partial<CbmPayloadPreview>): CbmPayloadPreview {
  return {
    username: 'cbms_test',
    password: '********',
    seller_pan: '123456789',
    buyer_pan: '987654321',
    buyer_name: 'Everest Suppliers Pvt. Ltd.',
    fiscal_year: '2083/084',
    invoice_number: 'INV-2083/84-0001',
    invoice_date: '2083.02.15',
    total_sales: 11300,
    taxable_sales_vat: 10000,
    vat: 1300,
    excisable_amount: 0,
    excise: 0,
    taxable_sales_hst: 0,
    hst: 0,
    amount_for_esf: 0,
    esf: 0,
    export_sales: 0,
    tax_exempted_sales: 0,
    isrealtime: false,
    datetimeClient: '2026-05-29T10:00:00.000Z',
    ...overrides,
  };
}

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

test('Gap closure: transmitCbmsQueue forwards validateOptions for slash FY and excise totals', async () => {
  const item: CbmsQueueItem = {
    docType: 'INVOICE',
    docNo: 'INV-2083/84-0001',
    enqueuedAtIso: '2026-05-29T10:00:00.000Z',
    attempts: 0,
    payload: makePayload({
      fiscal_year: '2083/084',
      excisable_amount: 1000,
      excise: 100,
      total_sales: 11400,
    }),
  };

  // Without forwarded options, default dot-FY validator rejects it
  const defaultRes = await transmitCbmsQueue([item], async () => ({ ok: true, ackId: 'ACK-1' }));
  assert.equal(defaultRes.acks.length, 0);
  assert.equal(defaultRes.rejected.length, 1);

  // With forwarded options, the valid slash-FY + excise-inclusive bill succeeds
  const optRes = await transmitCbmsQueue(
    [item],
    async () => ({ ok: true, ackId: 'ACK-SLASH-1' }),
    { validateOptions: { fiscalYearFormat: 'slash', includeExciseInTotal: true } }
  );
  assert.equal(optRes.rejected.length, 0);
  assert.equal(optRes.acks.length, 1);
  assert.equal(optRes.acks[0].ackId, 'ACK-SLASH-1');
});

test('Gap closure: loadCbmsQueue deduplicates repeated doc keys and caps lastError', () => {
  const storage = makeMemoryStorage();
  const longError = 'E'.repeat(900);
  const dup: CbmsQueueItem = {
    docType: 'INVOICE',
    docNo: 'INV-2083/84-0010',
    enqueuedAtIso: '2026-05-29T10:00:00.000Z',
    attempts: 1,
    lastError: longError,
    payload: makePayload({ fiscal_year: '2083.084' }),
  };
  saveCbmsQueue(storage, [dup, dup], 'ws-gap');
  const loaded = loadCbmsQueue(storage, 'ws-gap');
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].lastError?.length, 500);
});

test('Gap closure: runCbmsPluginSandboxTest blocks non-finite numbers instead of coercing to 0', async () => {
  const result = await runCbmsPluginSandboxTest(
    {
      id: 'bad-nan',
      label: 'Bad NaN Payload',
      labelNe: 'अमान्य पेलोड',
      fiscal_year: '2083/84',
      seller_pan: '301234567',
      buyer_pan: '601234567',
      buyer_name: 'Test Party',
      invoice_number: 'SI-2083-9999',
      payment_mode: 'CASH',
      total_sales: Number.NaN,
      taxable_sales_vat: 0,
      vat: 0,
      item_count: 1,
      isrealtime: false,
    },
    []
  );
  assert.equal(result.passed, false);
  assert.ok(result.findings.some((f) => f.code === 'SANDBOX-NUMERIC-INVALID' && f.severity === 'BLOCK'));
});

test('Gap closure: ERP canonical importer rejects invalid/negative amounts in JSON and CSV', () => {
  const importer = HYBRID_ERP_PLUGINS.find((p) => p.manifest.id === 'plug-erp-canonical-importer');
  assert.ok(importer?.parseErpImport);

  const jsonPreview = importer.parseErpImport(
    JSON.stringify([
      { sku: 'OK-1', name: 'Valid Item', sellingPrice: 123.456 },
      { sku: 'BAD-1', name: 'Negative Item', sellingPrice: -50 },
      { sku: 'BAD-2', name: 'Text Price', sellingPrice: 'not-a-number' },
    ])
  );
  assert.equal(jsonPreview.validCount, 1);
  assert.equal(jsonPreview.rejectedCount, 2);
  assert.equal(jsonPreview.records[0].amount, 123.46);

  const csvPreview = importer.parseErpImport(
    'sku,name,price\nA1,Cement,780.50\nA2,Iron,-10\nA3,Sand,oops'
  );
  assert.equal(csvPreview.validCount, 1);
  assert.equal(csvPreview.rejectedCount, 2);
  assert.equal(csvPreview.records[0].amount, 780.5);
});

test('Gap closure: compareLedgerSnapshots uses exact integer-paisa deltas', () => {
  const base = createEmptyKoshState();
  const remote = createEmptyKoshState();
  base.invoices = [
    { ...base.invoices[0], id: 'i1', billNo: '1', totalAmount: 0.1 } as (typeof base.invoices)[number],
    { ...base.invoices[0], id: 'i2', billNo: '2', totalAmount: 0.2 } as (typeof base.invoices)[number],
  ];
  remote.invoices = [
    { ...remote.invoices[0], id: 'i3', billNo: '3', totalAmount: 0.3 } as (typeof remote.invoices)[number],
  ];

  const diff = compareLedgerSnapshots(base, remote);
  const invRow = diff.rows.find((r) => r.key === 'invoiceTotal');
  assert.ok(invRow);
  assert.equal(invRow.localValue, 0.3);
  assert.equal(invRow.remoteValue, 0.3);
  assert.equal(invRow.delta, 0);
});

test('Gap closure: checkSyncServerHealth returns clean error on aborted/timeout fetch', async () => {
  const res = await checkSyncServerHealth({
    workspaceId: 'shop_a',
    endpointUrl: 'https://sync.example.com/api/sync',
    bearerToken: 'token',
    fetchImpl: async () => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      throw err;
    },
  });
  assert.equal(res.ok, false);
  assert.match(res.message, /timed out/i);
});

test('Gap closure: buildHelpSetupChecks validates PAN, backup age, and CBMS queue count bilingually', () => {
  const checks = buildHelpSetupChecks({
    panVatNo: '60123456',
    pinEnabled: true,
    recoveryConfigured: false,
    neverExported: true,
    backupOverdue: false,
    daysSinceBackup: null,
    trialBalanceBalanced: true,
    auditValid: true,
    pendingCbmsCount: 3,
  });

  const pan = checks.find((c) => c.id === 'pan');
  const backup = checks.find((c) => c.id === 'backup');
  const cbms = checks.find((c) => c.id === 'cbms');
  assert.equal(pan?.ok, false);
  assert.equal(backup?.ok, false);
  assert.equal(backup?.detailEn, 'No backup exported yet');
  assert.equal(backup?.detailNe, 'ब्याकअप लिइएको छैन');
  assert.equal(cbms?.ok, false);
  assert.equal(cbms?.detailEn, '3 pending');
  assert.equal(cbms?.detailNe, '3 बाँकी');

  const healthy = buildHelpSetupChecks({
    panVatNo: '601234567',
    pinEnabled: true,
    recoveryConfigured: true,
    neverExported: false,
    backupOverdue: false,
    daysSinceBackup: 2,
    trialBalanceBalanced: true,
    auditValid: true,
    pendingCbmsCount: 0,
  });
  assert.equal(healthy.every((c) => c.ok), true);
  assert.equal(healthy.find((c) => c.id === 'backup')?.detailEn, '2d ago');
});

