import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BS_MAX_YEAR,
  BS_MIN_YEAR,
  buildBsRegistry,
  PATCHED_BS_REGISTRY,
  parseStrictIsoEpochDay,
  runBsPlausibilityAudit,
} from './bsCalendarData';
import { adToBs, bsToAd, resolvePostingFiscalYear } from './bikramSambat';
import { issueDeliveryChallan, logVehicleEntry } from './dispatchEngine';
import { issueTaxInvoice, recordPurchaseWithTds } from './irdEngine';
import { allocatePaisaByWeights, mulQtyPricePaisa, mulRatePaisa, toPaisa } from './money';
import {
  computeOutboxBackoffMs,
  enqueueOutboxItem,
  flushOutboxQueue,
  markOutboxAttemptResult,
  summarizeOutbox,
  validateWebhookTargetUrl,
} from './offlineOutbox';
import {
  buildWebhookFromPlugin,
  previewErpImportFromPlugin,
  renderLabelFromPlugin,
  renderThermalReceiptFromPlugin,
  runPluginConformanceSuite,
} from './plugins/harness';
import { createInitialKoshState } from '../test-fixtures/seedData';

test('BS 1975–2100 PATCHED registry has zero continuity or day-count errors', () => {
  assert.equal(BS_MIN_YEAR, 1975);
  assert.equal(BS_MAX_YEAR, 2100);
  assert.equal(PATCHED_BS_REGISTRY.length, 126);

  const errors = runBsPlausibilityAudit(PATCHED_BS_REGISTRY).filter((f) => f.severity === 'ERROR');
  assert.equal(errors.length, 0);

  let totalDays = 0;
  for (const rec of PATCHED_BS_REGISTRY) {
    assert.ok(rec.totalDays === 365 || rec.totalDays === 366);
    totalDays += rec.totalDays;
  }
  assert.ok(totalDays > 46_000);
});

test('RAW mode detects BS 2096 364-day defect and PATCHED mode fixes it', () => {
  const raw = buildBsRegistry('RAW');
  const raw2096 = raw.find((r) => r.year === 2096);
  assert.equal(raw2096?.totalDays, 364);
  const rawFindings = runBsPlausibilityAudit(raw);
  assert.ok(rawFindings.some((f) => f.year === 2096 && f.code === 'TOTAL_DAYS_INVALID'));

  const patched2096 = PATCHED_BS_REGISTRY.find((r) => r.year === 2096);
  assert.equal(patched2096?.totalDays, 365);
  assert.equal(patched2096?.differsFromRaw, true);
});

test('ASTRO mode computes valid 365–366 day years offline across BS 1975–2100', () => {
  const astro = buildBsRegistry('ASTRO');
  assert.equal(astro.length, 126);
  for (const rec of astro) {
    assert.ok(rec.totalDays === 365 || rec.totalDays === 366);
  }
});

test('adToBs rejects overflow AD dates and round-trips BS 1975–2100 boundaries', () => {
  assert.equal(parseStrictIsoEpochDay('2026-02-30'), null);
  assert.throws(() => adToBs('2026-02-30'));
  assert.equal(bsToAd('1975-01-01'), '1918-04-13');
  assert.equal(adToBs('1918-04-13').formatted, '1975-01-01');
  assert.equal(adToBs(bsToAd('2100-12-30')).formatted, '2100-12-30');
});

test('resolvePostingFiscalYear honors MANUAL mode across sales, purchase, challan, and vehicle entry', () => {
  const base = createInitialKoshState();
  const state = {
    ...base,
    company: {
      ...base.company,
      fiscalYearMode: 'MANUAL' as const,
      manualFiscalYear: '2084/85',
      fiscalYear: '2084/85',
    },
  };

  assert.equal(resolvePostingFiscalYear(state.company, '2083-01-10'), '2084/85');
  assert.equal(resolvePostingFiscalYear({ ...state.company, fiscalYearMode: 'AUTO' }, '2085-01-23'), '2084/85');

  const activeDateAd = state.company.activeDateAd ?? '2026-08-10';
  const item = state.inventory[0];
  const customer = state.parties.find((p) => p.role === 'CUSTOMER') ?? state.parties[0];
  const supplier = state.parties.find((p) => p.role === 'SUPPLIER') ?? state.parties[0];

  const inv = issueTaxInvoice(state, {
    dateAd: activeDateAd,
    partyId: customer.id,
    paymentMode: 'CASH',
    lines: [
      {
        itemId: item.id,
        itemCode: item.sku,
        description: item.name,
        unit: item.unit,
        quantity: 1,
        unitPrice: item.sellingPrice,
      },
    ],
    isOnline: false,
  });
  assert.equal(inv.invoice.fiscalYear, '2084/85');

  const pur = recordPurchaseWithTds(state, {
    dateAd: activeDateAd,
    partyId: supplier.id,
    supplierInvoiceNo: 'SUP-FY-8485',
    expenseAccountCode: '5010',
    baseAmount: 1000,
    hasVatInvoice: true,
    tdsCategory: 'NONE',
    paymentStatus: 'PAYABLE',
  });
  assert.equal(pur.purchase.fiscalYear, '2084/85');

  const ch = issueDeliveryChallan(state, {
    dateAd: activeDateAd,
    partyId: customer.id,
    partyName: customer.name,
    purpose: 'SALES_DISPATCH',
    lines: [
      {
        itemId: item.id,
        itemCode: item.sku,
        description: item.name,
        quantity: 1,
        unit: item.unit,
      },
    ],
  });
  assert.equal(ch.challan.fiscalYear, '2084/85');

  const ve = logVehicleEntry(state, {
    dateAd: activeDateAd,
    direction: 'INWARD',
    vehicleNo: 'BA 2 KHA 9988',
    partyName: supplier.name,
    purpose: 'DELIVERY',
  });
  assert.equal(ve.entry.fiscalYear, '2084/85');
});

test('BigInt money math avoids float drift and preserves Hamilton allocation sum', () => {
  assert.equal(toPaisa(1.005), 101);
  assert.equal(toPaisa(-1.005), -101);
  assert.equal(mulQtyPricePaisa(3, 19.99), 5997);
  assert.equal(mulRatePaisa(toPaisa(1000.05), 13), 13001);
  const allocated = allocatePaisaByWeights(10000, [1, 1, 1]);
  assert.equal(allocated.reduce((a, b) => a + b, 0), 10000);
  assert.deepEqual(allocated, [3334, 3333, 3333]);
});

test('Global offline outbox deduplicates, blocks unsafe URLs, backs off, and dead-letters', async () => {
  assert.equal(validateWebhookTargetUrl('https://erp.example.com/hook').ok, true);
  assert.equal(validateWebhookTargetUrl('http://erp.example.com/hook').ok, false);
  assert.equal(validateWebhookTargetUrl('http://169.254.169.254/latest/meta-data').ok, false);

  const first = enqueueOutboxItem([], {
    idempotencyKey: 'wh:1',
    kind: 'WEBHOOK_EVENT',
    label: 'Invoice issued',
    targetUrl: 'https://erp.example.com/hook',
    payload: { ok: true },
    maxAttempts: 2,
    nowIso: '2026-04-14T00:00:00.000Z',
  });
  assert.equal(first.enqueued, true);

  const dup = enqueueOutboxItem(first.queue, {
    idempotencyKey: 'wh:1',
    kind: 'WEBHOOK_EVENT',
    label: 'Invoice issued dup',
    targetUrl: 'https://erp.example.com/hook',
    payload: { ok: true },
  });
  assert.equal(dup.enqueued, false);
  assert.equal(dup.reason, 'DUPLICATE');

  assert.ok(computeOutboxBackoffMs(1) > computeOutboxBackoffMs(0));

  let q = markOutboxAttemptResult(first.queue, first.item!.id, {
    ok: false,
    error: 'Offline',
    nowIso: '2026-04-14T00:00:00.000Z',
  });
  assert.equal(q[0].status, 'FAILED');
  q = markOutboxAttemptResult(q, first.item!.id, {
    ok: false,
    error: 'Timeout',
    nowIso: '2026-04-14T00:05:00.000Z',
  });
  assert.equal(q[0].status, 'DEAD_LETTER');
  assert.equal(summarizeOutbox(q).deadLetter, 1);

  const flushed = await flushOutboxQueue(first.queue, async () => ({ ok: true }), {
    nowIso: '2026-04-14T00:00:01.000Z',
  });
  assert.equal(flushed.succeeded, 1);
  assert.equal(flushed.queue[0].status, 'SENT');
});

test('Hybrid ERP plugin harness passes conformance and sanitizes labels, receipts, webhooks, and imports', () => {
  const state = createInitialKoshState();
  const conf = runPluginConformanceSuite(state);
  assert.equal(conf.passed, true);
  assert.equal(conf.sealedCoreVerified, true);
  assert.ok(conf.findings.some((f) => f.code === 'BS-CAL-OK'));

  const label = renderLabelFromPlugin(state, {
    size: '50x25mm',
    sku: 'SKU\n\x07-01',
    name: 'Rice\t25kg',
    priceNpr: 2450,
  });
  assert.ok(label && !label.sku.includes('\n'));
  assert.equal(label?.subtitle, 'Rice 25kg');

  const receipt = renderThermalReceiptFromPlugin(state, {
    width: '58mm',
    billNo: 'FY82/83-0001',
    dateBs: '2083-01-01',
    buyerName: 'Test\x00Buyer',
    vatAmount: 130,
    totalAmount: 1130,
  });
  assert.ok(receipt.length > 5);
  assert.ok(receipt.every((l) => l.text.length <= 32));

  const env = buildWebhookFromPlugin(state, {
    targetUrl: 'https://erp.example.com/hooks/kosh',
    event: 'invoice.issued',
    entityRef: 'INV-100',
  });
  assert.equal(env.headers['X-Kosh-Signature-Alg'], 'HMAC-SHA256');
  assert.equal(env.body.panVatNo, state.company.panVatNo);

  const csvPreview = previewErpImportFromPlugin(
    state,
    'sku,name,sellingPrice\nA-1,Sugar 1kg,115\nB-2,Tea 500g,320'
  );
  assert.equal(csvPreview.format, 'CSV');
  assert.equal(csvPreview.validCount, 2);

  const polluted = previewErpImportFromPlugin(
    state,
    '[{"sku":"X1","name":"Safe","__proto__":{"polluted":true}}]'
  );
  assert.equal(polluted.validCount, 1);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});
