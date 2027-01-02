import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyKoshState } from '../emptyLedger';
import { runIrdInspectionRehearsal } from './rehearsalChecklist';

test('runIrdInspectionRehearsal passes clean empty ledger with valid 9-digit PAN', () => {
  const state = createEmptyKoshState('2026-12-17');
  state.company.legalName = 'Clean Store Pvt. Ltd.';
  state.company.panVatNo = '601234567';
  const report = runIrdInspectionRehearsal(state, '2026-12-17T08:00:00.000Z');
  assert.equal(report.failCount, 0);
  assert.equal(report.items.length, 7);
});

test('runIrdInspectionRehearsal flags invalid PAN, duplicate bill numbers, and fake CBMS acks', () => {
  const state = createEmptyKoshState('2026-12-17');
  state.company.legalName = 'Test Store';
  state.company.panVatNo = '123';
  const baseInvoice = {
    id: 'i1',
    billNo: 'TI-2083/84-0001',
    fiscalYear: '2083/84',
    dateAd: '2026-12-17',
    dateBs: '2083-09-02',
    partyId: 'p1',
    customerName: 'Big Buyer',
    customerPan: '',
    paymentMode: 'CASH' as const,
    lines: [],
    grossAmount: 10000,
    discountAmount: 0,
    taxableAmount: 10000,
    nonTaxableAmount: 0,
    vatAmount: 1300,
    totalAmount: 11300,
    status: 'ISSUED' as const,
    printCount: 0,
    cbmsStatus: 'SYNCED' as const,
    cbmsAckId: 'CBMS-ACK-0001',
    enteredBy: 'Owner',
    createdAtIso: '2026-12-17T06:00:00.000Z',
  };
  state.invoices.push(baseInvoice, { ...baseInvoice, id: 'i2' });

  const report = runIrdInspectionRehearsal(state, '2026-12-17T08:00:00.000Z');
  const byId = new Map(report.items.map((item) => [item.id, item]));
  assert.equal(byId.get('company-pan')?.status, 'FAIL');
  assert.equal(byId.get('bill-continuity')?.status, 'FAIL');
  assert.equal(byId.get('buyer-pan-threshold')?.status, 'WARN');
  assert.equal(byId.get('cbms-honesty')?.status, 'FAIL');
});
