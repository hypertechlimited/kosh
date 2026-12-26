import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CBMS_TURNOVER_THRESHOLD_NPR,
  computeCbmsTurnoverStatus,
  computeDueTodaySummary,
} from './dueToday';
import { createEmptyKoshState } from './emptyLedger';
import type { ChequePdcRecord, TaxInvoice } from './types';

function makeInvoice(overrides: Partial<TaxInvoice>): TaxInvoice {
  const gross = overrides.grossAmount ?? overrides.taxableAmount ?? 1000;
  return {
    id: overrides.id ?? 'inv-1',
    billNo: overrides.billNo ?? 'INV-2083/84-0001',
    fiscalYear: overrides.fiscalYear ?? '2083/84',
    dateAd: overrides.dateAd ?? '2026-04-20',
    dateBs: overrides.dateBs ?? '2083-01-07',
    partyId: overrides.partyId ?? 'p-1',
    customerName: overrides.customerName ?? 'Sita Traders',
    customerPan: overrides.customerPan ?? '601234567',
    paymentMode: overrides.paymentMode ?? 'UDHARO_CREDIT',
    lines: [],
    grossAmount: gross,
    discountAmount: 0,
    taxableAmount: overrides.taxableAmount ?? gross,
    nonTaxableAmount: 0,
    vatAmount: overrides.vatAmount ?? 130,
    totalAmount: overrides.totalAmount ?? 1130,
    status: overrides.status ?? 'ISSUED',
    printCount: 0,
    cbmsStatus: 'PENDING_SYNC',
    enteredBy: 'Owner',
    createdAtIso: '2026-04-20T00:00:00.000Z',
  };
}

test('classifies CBMS Rs. 20 crore turnover tiers accurately and excludes reversed bills', () => {
  const base = createEmptyKoshState('2026-06-01');

  base.invoices = [
    makeInvoice({ id: '1', fiscalYear: base.company.fiscalYear, totalAmount: 160_000_000 }),
    makeInvoice({ id: '2', fiscalYear: base.company.fiscalYear, totalAmount: 50_000_000, status: 'REVERSED' }),
  ];

  const approaching = computeCbmsTurnoverStatus(base, '2026-06-01');
  assert.equal(approaching.annualTurnoverNpr, 160_000_000);
  assert.equal(approaching.thresholdNpr, CBMS_TURNOVER_THRESHOLD_NPR);
  assert.equal(approaching.tier, 'APPROACHING');
  assert.equal(approaching.percent, 80);

  base.invoices.push(makeInvoice({ id: '3', fiscalYear: base.company.fiscalYear, totalAmount: 40_000_000 }));
  const mandatory = computeCbmsTurnoverStatus(base, '2026-06-01');
  assert.equal(mandatory.tier, 'MANDATORY');
  assert.equal(mandatory.percent, 100);
});

test('surfaces maturing PDCs within 7 days and skips cleared/bounced cheques', () => {
  const state = createEmptyKoshState('2026-06-01');

  const mkPdc = (
    id: string,
    maturityDateAd: string,
    status: ChequePdcRecord['status'],
    amount: number
  ): ChequePdcRecord => ({
    id,
    chequeNo: `CHQ-${id}`,
    bankName: 'Nabil Bank',
    partyId: 'p-1',
    partyName: 'Sita Traders',
    direction: 'RECEIVED',
    issueDateAd: '2026-05-01',
    issueDateBs: '2083-01-18',
    maturityDateAd,
    maturityDateBs: '2083-02-20',
    fiscalYear: '2083/84',
    amount,
    status,
    createdAtIso: '2026-05-01T00:00:00.000Z',
    updatedAtIso: '2026-05-01T00:00:00.000Z',
  });

  state.pdcCheques = [
    mkPdc('soon', '2026-06-05', 'IN_HAND', 25_000),
    mkPdc('deposited', '2026-06-08', 'DEPOSITED', 15_000),
    mkPdc('later', '2026-06-15', 'IN_HAND', 99_000),
    mkPdc('cleared', '2026-06-02', 'CLEARED', 50_000),
  ];

  const summary = computeDueTodaySummary(state, '2026-06-01');
  assert.deepEqual(
    summary.maturingPdcs.map((p) => p.id),
    ['soon', 'deposited']
  );
  assert.equal(summary.maturingPdcTotalNpr, 40_000);
});
