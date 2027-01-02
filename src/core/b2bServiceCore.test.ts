import assert from 'node:assert/strict';
import test from 'node:test';
import {
  authorizeB2bAction,
  authorizeB2bGate,
  buildB2bDunningPlan,
  buildDeferredRevenueSchedule,
  computeBillableTimesheetTotals,
  computeEngagementMargin,
  computeRetainerOffsetSettlement,
  computeServiceMilestoneInvoice,
  evaluateB2bCreditHold,
  type B2bTdsMode,
} from './b2bServiceCore';
import { toPaisa } from './money';

test('computeServiceMilestoneInvoice enforces Nepal Sec 88/89 service TDS on taxable base and balanced Dr=Cr', () => {
  const res = computeServiceMilestoneInvoice({
    grossFeeNpr: 100_000,
    discountNpr: 10_000,
    vatApplicable: true,
    tdsMode: 'SERVICE_VAT_1_5',
    label: 'Q1 AMC Retainer',
  });
  assert.equal(res.taxableAmountNpr, 90_000);
  assert.equal(res.vatAmountNpr, 11_700);
  assert.equal(res.grossInvoiceTotalNpr, 101_700);
  // 1.5% TDS on NPR 90,000 (excluding VAT) = NPR 1,350
  assert.equal(res.tdsWithheldNpr, 1_350);
  assert.equal(res.netReceivableFromClientNpr, 100_350);
  assert.equal(toPaisa(res.totalDebitNpr), toPaisa(res.totalCreditNpr));

  const nonVat = computeServiceMilestoneInvoice({
    grossFeeNpr: 50_000,
    vatApplicable: false,
    tdsMode: 'SERVICE_NON_VAT_15',
  });
  assert.equal(nonVat.vatAmountNpr, 0);
  assert.equal(nonVat.tdsWithheldNpr, 7_500);
  assert.equal(nonVat.netReceivableFromClientNpr, 42_500);
  assert.equal(toPaisa(nonVat.totalDebitNpr), toPaisa(nonVat.totalCreditNpr));

  assert.throws(() =>
    computeServiceMilestoneInvoice({
      grossFeeNpr: 10_000,
      discountNpr: 12_000,
      vatApplicable: true,
      tdsMode: 'NONE',
    })
  );
});

test('computeBillableTimesheetTotals handles fractional hours, reimbursables, and utilization %', () => {
  const res = computeBillableTimesheetTotals(
    [
      { hours: 1.25, hourlyRateNpr: 1500.5, billable: true },
      { hours: 2.75, hourlyRateNpr: 2000, billable: true },
      { hours: 1, hourlyRateNpr: 2000, billable: false },
    ],
    [
      { amountNpr: 850.25, billable: true },
      { amountNpr: 500, billable: false },
    ]
  );
  assert.equal(res.totalHours, 5);
  assert.equal(res.billableHours, 4);
  assert.equal(res.nonBillableHours, 1);
  assert.equal(res.utilizationPercent, 80);
  // 1.25 * 1500.5 = 1875.625 -> 1875.63; 2.75 * 2000 = 5500 -> labor = 7375.63
  assert.equal(res.billableLaborNpr, 7375.63);
  assert.equal(res.reimbursableExpenseNpr, 850.25);
  assert.equal(res.totalBillableNpr, 8225.88);
});

test('buildDeferredRevenueSchedule guarantees zero 1-paisa drift across N periods', () => {
  const schedule = buildDeferredRevenueSchedule(100_000, 12, 'Annual SaaS');
  assert.equal(schedule.periods.length, 12);
  const sumPaisa = schedule.periods.reduce((s, p) => s + toPaisa(p.recognizedNpr), 0);
  assert.equal(sumPaisa, 10_000_000);
  assert.equal(schedule.totalScheduledNpr, 100_000);
  assert.equal(schedule.periods[11]?.remainingDeferredNpr, 0);
  for (const period of schedule.periods) {
    const dr = period.journalLines.reduce((s, l) => s + toPaisa(l.debit), 0);
    const cr = period.journalLines.reduce((s, l) => s + toPaisa(l.credit), 0);
    assert.equal(dr, cr);
  }
  assert.throws(() => buildDeferredRevenueSchedule(1000, 0));
});

test('evaluateB2bCreditHold flags soft warnings, limit breaches, disputes, and hard overdue days', () => {
  const okRes = evaluateB2bCreditHold({
    creditLimitNpr: 100_000,
    currentReceivableNpr: 20_000,
    proposedInvoiceNpr: 30_000,
    maxOverdueDays: 10,
  });
  assert.equal(okRes.decision, 'ALLOW');
  assert.equal(okRes.headroomNpr, 50_000);

  const soft = evaluateB2bCreditHold({
    creditLimitNpr: 100_000,
    currentReceivableNpr: 50_000,
    proposedInvoiceNpr: 40_000,
    maxOverdueDays: 45,
  });
  assert.equal(soft.decision, 'WARN_SOFT');
  assert.ok(soft.reasons.includes('CREDIT_UTILIZATION_HIGH'));
  assert.ok(soft.reasons.includes('OVERDUE_SOFT_THRESHOLD'));

  const hold = evaluateB2bCreditHold({
    creditLimitNpr: 100_000,
    currentReceivableNpr: 80_000,
    proposedInvoiceNpr: 25_000,
    maxOverdueDays: 75,
    hasActiveDispute: true,
  });
  assert.equal(hold.decision, 'HOLD_REQUIRE_OVERRIDE');
  assert.deepEqual(hold.reasons, ['ACTIVE_DISPUTE', 'CREDIT_LIMIT_EXCEEDED', 'OVERDUE_HARD_THRESHOLD']);
});

test('computeEngagementMargin and authorizeB2bAction compute exact margin and enforce RBAC', () => {
  const margin = computeEngagementMargin({
    billedRevenueNpr: 200_000,
    directLaborCostNpr: 90_000,
    directVendorCostNpr: 40_000,
    unbilledExpenseCostNpr: 10_000,
    targetMarginPercent: 25,
  });
  assert.equal(margin.totalDirectCostNpr, 140_000);
  assert.equal(margin.grossMarginNpr, 60_000);
  assert.equal(margin.grossMarginPercent, 30);
  assert.equal(margin.healthy, true);

  assert.equal(authorizeB2bAction('OWNER', 'MANAGE_SECURITY').ok, true);
  assert.equal(authorizeB2bAction('ACCOUNTANT', 'MANAGE_SECURITY').ok, false);
  assert.equal(authorizeB2bAction('AUDITOR', 'POS_BILLING').ok, false);
  assert.equal(authorizeB2bAction('ACCOUNTANT', 'VERTICAL_POST_DRAFT').ok, true);
  assert.equal(authorizeB2bAction('CASHIER', 'VERTICAL_POST_DRAFT').ok, false);

  // Maker-Checker B2B gates
  assert.equal(authorizeB2bGate('OWNER', 'milestone_billing').ok, true);
  assert.equal(authorizeB2bGate('OWNER', 'deferred_release').ok, true);
  assert.equal(authorizeB2bGate('OWNER', 'credit_override').ok, true);
  assert.equal(authorizeB2bGate('ACCOUNTANT', 'milestone_billing').ok, true);
  assert.equal(authorizeB2bGate('ACCOUNTANT', 'deferred_release').ok, true);
  assert.equal(authorizeB2bGate('ACCOUNTANT', 'credit_override').ok, false);
  assert.equal(authorizeB2bGate('CASHIER', 'milestone_billing').ok, false);
  assert.equal(authorizeB2bGate('AUDITOR', 'deferred_release').ok, false);
});

test('computeRetainerOffsetSettlement offsets advances cleanly and rejects over-application', () => {
  const offset = computeRetainerOffsetSettlement({
    invoiceNetDueNpr: 100_350,
    availableAdvanceNpr: 40_000,
    invoiceRef: 'INV-2083/84-0012',
  });
  assert.equal(offset.advanceAppliedNpr, 40_000);
  assert.equal(offset.remainingAdvanceNpr, 0);
  assert.equal(offset.netBalanceDueNpr, 60_350);
  assert.equal(toPaisa(offset.totalDebitNpr), toPaisa(offset.totalCreditNpr));
  assert.throws(() =>
    computeRetainerOffsetSettlement({
      invoiceNetDueNpr: 10_000,
      availableAdvanceNpr: 5_000,
      requestedApplyNpr: 6_000,
    })
  );
  assert.throws(() =>
    computeRetainerOffsetSettlement({
      invoiceNetDueNpr: 10_000,
      availableAdvanceNpr: 25_000,
      requestedApplyNpr: 12_000,
    })
  );
});

test('buildB2bDunningPlan escalates levels L1..L4 and computes exact BigInt overdue interest', () => {
  assert.equal(buildB2bDunningPlan({ overdueAmountNpr: 50_000, overdueDays: 3 }).stage, 'CURRENT');
  assert.equal(buildB2bDunningPlan({ overdueAmountNpr: 50_000, overdueDays: 10 }).stage, 'L1_GENTLE');
  assert.equal(buildB2bDunningPlan({ overdueAmountNpr: 50_000, overdueDays: 35 }).stage, 'L2_FIRM');

  const l3 = buildB2bDunningPlan({
    overdueAmountNpr: 365_000,
    overdueDays: 67,
    graceDays: 7,
    annualInterestRatePercent: 12,
  });
  assert.equal(l3.stage, 'L3_FINAL');
  assert.equal(l3.escalateOwner, true);
  assert.equal(l3.freezeNewCredit, true);
  assert.equal(l3.billableInterestDays, 60);
  // 365,000 * 12% * 60 / 365 = 7,200.00 exact
  assert.equal(l3.accruedInterestNpr, 7_200);
  assert.equal(l3.totalWithInterestNpr, 372_200);

  const l4 = buildB2bDunningPlan({ overdueAmountNpr: 10_000, overdueDays: 95 });
  assert.equal(l4.stage, 'L4_HOLD_LEGAL');
});

test('B2B invariant fuzz: 1,000 deterministic runs maintain exact Dr=Cr and zero 1-paisa drift', () => {
  let seed = 0x5f3759df;
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const tdsModes: readonly B2bTdsMode[] = ['NONE', 'SERVICE_VAT_1_5', 'CONTRACT_1_5', 'SERVICE_NON_VAT_15'];
  const primePeriods = [3, 6, 7, 11, 12, 13, 17, 29, 37];

  for (let i = 0; i < 1000; i += 1) {
    const grossFee = Math.round((nextRand() * 5_000_000 + 100) * 100) / 100;
    const discount = Math.round(grossFee * nextRand() * 0.25 * 100) / 100;
    const vatApplicable = nextRand() > 0.3;
    const tdsMode = tdsModes[i % tdsModes.length] ?? 'NONE';

    const inv = computeServiceMilestoneInvoice({
      grossFeeNpr: grossFee,
      discountNpr: discount,
      vatApplicable,
      tdsMode,
    });
    assert.equal(toPaisa(inv.totalDebitNpr), toPaisa(inv.totalCreditNpr));
    assert.equal(
      toPaisa(inv.netReceivableFromClientNpr) + toPaisa(inv.tdsWithheldNpr),
      toPaisa(inv.grossInvoiceTotalNpr)
    );

    const advance = Math.round(inv.netReceivableFromClientNpr * nextRand() * 1.2 * 100) / 100;
    const offset = computeRetainerOffsetSettlement({
      invoiceNetDueNpr: inv.netReceivableFromClientNpr,
      availableAdvanceNpr: advance,
    });
    assert.equal(toPaisa(offset.totalDebitNpr), toPaisa(offset.totalCreditNpr));
    assert.equal(
      toPaisa(offset.advanceAppliedNpr) + toPaisa(offset.netBalanceDueNpr),
      toPaisa(inv.netReceivableFromClientNpr)
    );

    if (i % 10 === 0) {
      const periods = primePeriods[i % primePeriods.length] ?? 12;
      const sched = buildDeferredRevenueSchedule(grossFee, periods);
      const sumPaisa = sched.periods.reduce((s, p) => s + toPaisa(p.recognizedNpr), 0);
      assert.equal(sumPaisa, toPaisa(grossFee));
      assert.equal(sched.periods[periods - 1]?.remainingDeferredNpr, 0);
    }
  }
});
