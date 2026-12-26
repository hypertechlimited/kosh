import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeQuotationPipelineSummary,
  getDueCrmFollowUps,
  recordCrmFollowUp,
  resolveCrmFollowUp,
} from './crmEngine';
import { verifyAuditChain } from './irdEngine';
import { createInitialKoshState } from '../test-fixtures/seedData';
import type { ProformaQuotation } from './types';

test('recordCrmFollowUp logs to audit chain, buckets due queue, and resolves cleanly', () => {
  let state = createInitialKoshState();
  const party = state.parties[0];
  const baseDate = '2026-06-15';

  // Overdue promise
  const r1 = recordCrmFollowUp(state, {
    partyId: party.id,
    dateAd: '2026-06-10',
    channel: 'PHONE',
    outcome: 'PROMISED',
    summary: 'Promised partial cheque',
    promisedAmountNpr: 25_000,
    nextFollowUpDateAd: '2026-06-12',
  });
  state = r1.state;

  // Due today
  const r2 = recordCrmFollowUp(state, {
    partyId: party.id,
    dateAd: '2026-06-13',
    channel: 'WHATSAPP',
    outcome: 'FOLLOW_UP',
    summary: 'Sent statement reminder',
    promisedAmountNpr: 10_000,
    nextFollowUpDateAd: baseDate,
  });
  state = r2.state;

  // Upcoming
  const r3 = recordCrmFollowUp(state, {
    partyId: party.id,
    dateAd: baseDate,
    channel: 'VISIT',
    outcome: 'PROMISED',
    summary: 'Owner asked to check next week',
    nextFollowUpDateAd: '2026-06-22',
  });
  state = r3.state;

  assert.equal(verifyAuditChain(state.auditLogs).valid, true);

  const due = getDueCrmFollowUps(state, baseDate);
  assert.equal(due.overdue.length, 1);
  assert.equal(due.dueToday.length, 1);
  assert.equal(due.upcoming.length, 1);
  assert.equal(due.totalPromisedDueNpr, 35_000);

  state = resolveCrmFollowUp(state, r1.entry.id);
  const afterResolve = getDueCrmFollowUps(state, baseDate);
  assert.equal(afterResolve.overdue.length, 0);
  assert.equal(afterResolve.totalPromisedDueNpr, 10_000);
  assert.equal(verifyAuditChain(state.auditLogs).valid, true);
});

test('recordCrmFollowUp rejects empty summary, invalid date, and non-finite promised amount', () => {
  const state = createInitialKoshState();
  const partyId = state.parties[0].id;
  assert.throws(() =>
    recordCrmFollowUp(state, { partyId, channel: 'PHONE', outcome: 'FOLLOW_UP', summary: '   ' })
  );
  assert.throws(() =>
    recordCrmFollowUp(state, {
      partyId,
      channel: 'PHONE',
      outcome: 'PROMISED',
      summary: 'Call',
      nextFollowUpDateAd: '2026-13-40',
    })
  );
  assert.throws(() =>
    recordCrmFollowUp(state, {
      partyId,
      channel: 'PHONE',
      outcome: 'PROMISED',
      summary: 'Call',
      promisedAmountNpr: Number.NaN,
    })
  );
});

test('computeQuotationPipelineSummary tracks open pipeline, expiring soon, expired, and conversion rate', () => {
  const base: Omit<ProformaQuotation, 'id' | 'quotationNo' | 'status' | 'totalAmount' | 'validUntilAd'> = {
    fiscalYear: '2082/83',
    dateAd: '2026-06-01',
    dateBs: '2083-02-18',
    partyId: 'p1',
    customerName: 'Test Buyer',
    customerPan: '',
    lines: [],
    grossAmount: 0,
    discountAmount: 0,
    taxableAmount: 0,
    nonTaxableAmount: 0,
    vatAmount: 0,
    enteredBy: 'Admin',
    createdAtIso: '2026-06-01T00:00:00.000Z',
  };

  const quotes: ProformaQuotation[] = [
    { ...base, id: 'q1', quotationNo: 'QT-1', status: 'OPEN', totalAmount: 50_000, validUntilAd: '2026-06-10' },
    { ...base, id: 'q2', quotationNo: 'QT-2', status: 'OPEN', totalAmount: 30_000, validUntilAd: '2026-06-18' },
    { ...base, id: 'q3', quotationNo: 'QT-3', status: 'CONVERTED', totalAmount: 100_000 },
    { ...base, id: 'q4', quotationNo: 'QT-4', status: 'CANCELLED', totalAmount: 20_000 },
  ];

  const summary = computeQuotationPipelineSummary(quotes, '2026-06-15');
  assert.equal(summary.openCount, 2);
  assert.equal(summary.openValueNpr, 80_000);
  assert.equal(summary.expiredOpenCount, 1);
  assert.equal(summary.expiringSoonCount, 1);
  assert.equal(summary.convertedCount, 1);
  assert.equal(summary.convertedValueNpr, 100_000);
  assert.equal(summary.cancelledCount, 1);
  assert.equal(summary.conversionRatePct, 50);
});
