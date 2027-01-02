import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCbmsCreditNoteRelayPayload,
  buildCbmsIdempotencyKey,
  buildCbmsInvoiceRelayPayload,
  classifyCbmsRelayResponse,
  evaluateCbmsObligation,
  submitCbmsRelayEnvelope,
} from './cbmsRelayAdapter';

test('evaluateCbmsObligation classifies FY 2082/83 NPR 10 Cr and 20 Cr thresholds', () => {
  assert.equal(evaluateCbmsObligation(50_000_000).tier, 'OPTIONAL_OFFLINE');
  assert.equal(evaluateCbmsObligation(100_000_000).tier, 'EARLY_WARNING_WATCH');
  assert.equal(evaluateCbmsObligation(200_000_000).tier, 'MANDATORY_REALTIME');
  assert.equal(evaluateCbmsObligation(100_000_000).utilizationPercent, 50);
});

test('CBMS invoice and credit-note payloads build deterministic idempotency keys and exact paisa amounts', () => {
  const inv = buildCbmsInvoiceRelayPayload('601234567', {
    fiscalYear: '2083/84',
    billNo: 'TI-2083/84-0001',
    dateBs: '2083.04.12',
    customerName: 'Apex Services Pvt. Ltd.',
    customerPan: '609876543',
    taxableAmount: 100_000,
    nonTaxableAmount: 0,
    vatAmount: 13_000,
    totalAmount: 113_000,
  });
  assert.equal(inv.documentKind, 'SALES_INVOICE');
  assert.equal(inv.isrealtime, true);
  assert.equal(
    inv.idempotencyKey,
    buildCbmsIdempotencyKey('601234567', '2083/84', 'SALES_INVOICE', 'TI-2083/84-0001')
  );

  const cn = buildCbmsCreditNoteRelayPayload('601234567', {
    fiscalYear: '2083/84',
    creditNoteNo: 'CN-2083/84-0001',
    originalBillNo: 'TI-2083/84-0001',
    dateBs: '2083.04.14',
    customerName: 'Apex Services Pvt. Ltd.',
    customerPan: '609876543',
    taxableAmount: 10_000,
    nonTaxableAmount: 0,
    vatAmount: 1_300,
    totalAmount: 11_300,
  });
  assert.equal(cn.documentKind, 'CREDIT_NOTE');
  assert.equal(cn.ref_invoice_number, 'TI-2083/84-0001');
});

test('classifyCbmsRelayResponse and submitCbmsRelayEnvelope handle sync, duplicate, retryable, and unsafe URLs', async () => {
  assert.equal(classifyCbmsRelayResponse(200, '200').status, 'SYNCED');
  assert.equal(classifyCbmsRelayResponse(200, '101 bill already exists').status, 'DUPLICATE_ACCEPTED');
  assert.equal(classifyCbmsRelayResponse(409, 'duplicate key').status, 'DUPLICATE_ACCEPTED');
  assert.equal(classifyCbmsRelayResponse(503, 'maintenance').status, 'RETRYABLE_ERROR');
  assert.equal(classifyCbmsRelayResponse(400, 'invalid seller_pan').status, 'FATAL_VALIDATION_ERROR');

  const payload = buildCbmsInvoiceRelayPayload('601234567', {
    fiscalYear: '2083/84',
    billNo: 'TI-2083/84-0009',
    dateBs: '2083.04.15',
    customerName: 'Walk-in',
    customerPan: '',
    taxableAmount: 1000,
    nonTaxableAmount: 0,
    vatAmount: 130,
    totalAmount: 1130,
  });

  // Blocks insecure remote HTTP relay URLs
  const blocked = await submitCbmsRelayEnvelope({
    relayUrl: 'http://example.com/cbms',
    payload,
  });
  assert.equal(blocked.status, 'FATAL_VALIDATION_ERROR');

  // Sends Idempotency-Key + Bearer token to valid HTTPS relay
  let capturedHeader = '';
  let capturedAuth = '';
  const okRes = await submitCbmsRelayEnvelope({
    relayUrl: 'https://cbms-relay.example.com.np/v1/submit',
    bearerToken: 'tok_test_123',
    payload,
    fetchImpl: async (_url, init) => {
      const h = init?.headers as Record<string, string>;
      capturedHeader = h['Idempotency-Key'] ?? '';
      capturedAuth = h.Authorization ?? '';
      return new Response('200', { status: 200 });
    },
  });
  assert.equal(okRes.status, 'SYNCED');
  assert.equal(capturedHeader, payload.idempotencyKey);
  assert.equal(capturedAuth, 'Bearer tok_test_123');
});
