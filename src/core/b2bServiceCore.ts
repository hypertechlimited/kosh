/**
 * Fresh B2B Service Accounting & ERP Core Engine (integer-paisa exact math).
 * Covers:
 *   1. Milestone & retainer invoicing with Nepal Income Tax Act service TDS (1.5% / 15%)
 *      and strictly balanced double-entry journal lines (Dr === Cr to exact paisa).
 *   2. Time & expense billing calculator (fractional hours, reimbursables, utilization %).
 *   3. Deferred revenue straight-line amortization schedule (zero 1-paisa drift).
 *   4. Deterministic B2B credit-hold & dunning evaluator.
 *   5. Engagement profitability & gross margin calculator.
 *   6. Role-based action gate helper returning typed Result<true, DomainError>.
 */
import { allocatePaisaByWeights, fromPaisa, mulQtyPricePaisa, mulRatePaisa, toPaisa } from './money';
import { err, ok, type DomainError, type Result } from './result';
import { canPerformAction, type RestrictedAction, type RolePermissionMatrix, type StaffRole } from './securityRbac';

export type B2bTdsMode = 'NONE' | 'SERVICE_VAT_1_5' | 'CONTRACT_1_5' | 'SERVICE_NON_VAT_15';

export interface BalancedJournalLine {
  readonly accountCode: string;
  readonly debit: number;
  readonly credit: number;
  readonly narration: string;
}

export interface ServiceMilestoneInput {
  readonly grossFeeNpr: number;
  readonly discountNpr?: number;
  readonly vatApplicable: boolean;
  readonly tdsMode: B2bTdsMode;
  readonly vatRatePercent?: number;
  readonly label?: string;
}

export interface ServiceMilestoneResult {
  readonly grossFeeNpr: number;
  readonly discountNpr: number;
  readonly taxableAmountNpr: number;
  readonly vatAmountNpr: number;
  readonly grossInvoiceTotalNpr: number;
  readonly tdsRatePercent: number;
  readonly tdsWithheldNpr: number;
  readonly netReceivableFromClientNpr: number;
  readonly journalLines: readonly BalancedJournalLine[];
  readonly totalDebitNpr: number;
  readonly totalCreditNpr: number;
}

const TDS_RATE_MAP: Record<B2bTdsMode, number> = {
  NONE: 0,
  SERVICE_VAT_1_5: 1.5,
  CONTRACT_1_5: 1.5,
  SERVICE_NON_VAT_15: 15,
};

function assertNonNegativeFinite(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be a non-negative finite number.`);
  }
  return value;
}

function assertBalancedLines(lines: readonly BalancedJournalLine[]): {
  totalDebitNpr: number;
  totalCreditNpr: number;
} {
  let drPaisa = 0;
  let crPaisa = 0;
  for (const line of lines) {
    drPaisa += toPaisa(line.debit, `Debit (${line.accountCode})`);
    crPaisa += toPaisa(line.credit, `Credit (${line.accountCode})`);
  }
  if (drPaisa !== crPaisa) {
    throw new Error(`Journal imbalance detected: Dr ${fromPaisa(drPaisa)} !== Cr ${fromPaisa(crPaisa)}.`);
  }
  return { totalDebitNpr: fromPaisa(drPaisa), totalCreditNpr: fromPaisa(crPaisa) };
}

/**
 * Computes an exact integer-paisa B2B service milestone/retainer invoice with
 * optional 13% VAT, Nepal Sec 88/89 service TDS withholding, and balanced GL lines.
 */
export function computeServiceMilestoneInvoice(input: ServiceMilestoneInput): ServiceMilestoneResult {
  const grossFeePaisa = toPaisa(assertNonNegativeFinite(input.grossFeeNpr, 'Gross fee'), 'Gross fee');
  if (grossFeePaisa <= 0) {
    throw new Error('Gross service fee must be greater than zero.');
  }
  const discountPaisa = toPaisa(assertNonNegativeFinite(input.discountNpr ?? 0, 'Discount'), 'Discount');
  if (discountPaisa > grossFeePaisa) {
    throw new Error('Discount cannot exceed gross service fee.');
  }

  const taxablePaisa = grossFeePaisa - discountPaisa;
  const vatRate = input.vatApplicable ? (input.vatRatePercent ?? 13) : 0;
  if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100) {
    throw new Error('VAT rate must be between 0 and 100.');
  }
  const vatPaisa = vatRate > 0 ? mulRatePaisa(taxablePaisa, vatRate) : 0;
  const grossTotalPaisa = taxablePaisa + vatPaisa;

  const tdsRatePercent = TDS_RATE_MAP[input.tdsMode];
  // Nepal Income Tax Act Sec 88/89: TDS is withheld on the taxable base (excluding VAT).
  const tdsPaisa = tdsRatePercent > 0 ? mulRatePaisa(taxablePaisa, tdsRatePercent) : 0;
  const netReceivablePaisa = grossTotalPaisa - tdsPaisa;
  const label = (input.label ?? 'B2B service milestone').trim() || 'B2B service milestone';

  const lines: BalancedJournalLine[] = [];
  if (netReceivablePaisa > 0) {
    lines.push({
      accountCode: '1200',
      debit: fromPaisa(netReceivablePaisa),
      credit: 0,
      narration: `AR net of TDS — ${label}`,
    });
  }
  if (tdsPaisa > 0) {
    lines.push({
      accountCode: '1140',
      debit: fromPaisa(tdsPaisa),
      credit: 0,
      narration: `Advance TDS withheld (${tdsRatePercent}%) — ${label}`,
    });
  }
  lines.push({
    accountCode: '4010',
    debit: 0,
    credit: fromPaisa(taxablePaisa),
    narration: `Service revenue — ${label}`,
  });
  if (vatPaisa > 0) {
    lines.push({
      accountCode: '2100',
      debit: 0,
      credit: fromPaisa(vatPaisa),
      narration: `Output VAT (${vatRate}%) — ${label}`,
    });
  }

  const balanced = assertBalancedLines(lines);

  return {
    grossFeeNpr: fromPaisa(grossFeePaisa),
    discountNpr: fromPaisa(discountPaisa),
    taxableAmountNpr: fromPaisa(taxablePaisa),
    vatAmountNpr: fromPaisa(vatPaisa),
    grossInvoiceTotalNpr: fromPaisa(grossTotalPaisa),
    tdsRatePercent,
    tdsWithheldNpr: fromPaisa(tdsPaisa),
    netReceivableFromClientNpr: fromPaisa(netReceivablePaisa),
    journalLines: lines,
    totalDebitNpr: balanced.totalDebitNpr,
    totalCreditNpr: balanced.totalCreditNpr,
  };
}

export interface TimesheetEntry {
  readonly hours: number;
  readonly hourlyRateNpr: number;
  readonly billable: boolean;
}

export interface ReimbursableExpense {
  readonly amountNpr: number;
  readonly billable: boolean;
}

export interface TimesheetBillingResult {
  readonly totalHours: number;
  readonly billableHours: number;
  readonly nonBillableHours: number;
  readonly utilizationPercent: number;
  readonly billableLaborNpr: number;
  readonly reimbursableExpenseNpr: number;
  readonly totalBillableNpr: number;
}

/**
 * Exact integer-paisa time & expense roll-up for B2B retainers and T&M engagements.
 */
export function computeBillableTimesheetTotals(
  entries: readonly TimesheetEntry[],
  expenses: readonly ReimbursableExpense[] = []
): TimesheetBillingResult {
  let totalMinutes = 0;
  let billableMinutes = 0;
  let laborPaisa = 0;

  for (const e of entries) {
    const hrs = assertNonNegativeFinite(e.hours, 'Timesheet hours');
    const rate = assertNonNegativeFinite(e.hourlyRateNpr, 'Hourly rate');
    const mins = Math.round(hrs * 60);
    totalMinutes += mins;
    if (e.billable) {
      billableMinutes += mins;
      laborPaisa += mulQtyPricePaisa(hrs, rate);
    }
  }

  let expensePaisa = 0;
  for (const exp of expenses) {
    const amt = assertNonNegativeFinite(exp.amountNpr, 'Reimbursable expense');
    if (exp.billable) expensePaisa += toPaisa(amt, 'Reimbursable expense');
  }

  const totalHours = Math.round((totalMinutes / 60) * 100) / 100;
  const billableHours = Math.round((billableMinutes / 60) * 100) / 100;
  const nonBillableHours = Math.round(((totalMinutes - billableMinutes) / 60) * 100) / 100;
  const utilizationPercent =
    totalMinutes > 0 ? Math.round((billableMinutes / totalMinutes) * 1000) / 10 : 0;

  return {
    totalHours,
    billableHours,
    nonBillableHours,
    utilizationPercent,
    billableLaborNpr: fromPaisa(laborPaisa),
    reimbursableExpenseNpr: fromPaisa(expensePaisa),
    totalBillableNpr: fromPaisa(laborPaisa + expensePaisa),
  };
}

export interface DeferredRevenuePeriod {
  readonly periodIndex: number;
  readonly recognizedNpr: number;
  readonly remainingDeferredNpr: number;
  readonly journalLines: readonly BalancedJournalLine[];
}

export interface DeferredRevenueSchedule {
  readonly contractTotalNpr: number;
  readonly periodsCount: number;
  readonly totalScheduledNpr: number;
  readonly periods: readonly DeferredRevenuePeriod[];
}

/**
 * Splits upfront B2B AMC/SaaS contract revenue across N equal periods using
 * Hamilton largest-remainder paisa allocation so sum(recognized) === contractTotal exactly.
 */
export function buildDeferredRevenueSchedule(
  contractTotalNpr: number,
  periodsCount: number,
  contractLabel = 'B2B retainer'
): DeferredRevenueSchedule {
  const totalPaisa = toPaisa(assertNonNegativeFinite(contractTotalNpr, 'Contract total'), 'Contract total');
  if (totalPaisa <= 0) throw new Error('Contract total must be greater than zero.');
  if (!Number.isInteger(periodsCount) || periodsCount < 1 || periodsCount > 120) {
    throw new Error('Periods count must be an integer between 1 and 120.');
  }

  const shares = allocatePaisaByWeights(totalPaisa, new Array<number>(periodsCount).fill(1));
  let remainingPaisa = totalPaisa;
  let scheduledPaisa = 0;

  const periods: DeferredRevenuePeriod[] = shares.map((sharePaisa, idx) => {
    remainingPaisa -= sharePaisa;
    scheduledPaisa += sharePaisa;
    const amt = fromPaisa(sharePaisa);
    const lines: BalancedJournalLine[] = [
      {
        accountCode: '2300',
        debit: amt,
        credit: 0,
        narration: `Recognize deferred revenue P${idx + 1}/${periodsCount} — ${contractLabel}`,
      },
      {
        accountCode: '4010',
        debit: 0,
        credit: amt,
        narration: `Service revenue P${idx + 1}/${periodsCount} — ${contractLabel}`,
      },
    ];
    assertBalancedLines(lines);
    return {
      periodIndex: idx + 1,
      recognizedNpr: amt,
      remainingDeferredNpr: fromPaisa(remainingPaisa),
      journalLines: lines,
    };
  });

  return {
    contractTotalNpr: fromPaisa(totalPaisa),
    periodsCount,
    totalScheduledNpr: fromPaisa(scheduledPaisa),
    periods,
  };
}

export interface B2bCreditHoldInput {
  readonly creditLimitNpr: number;
  readonly currentReceivableNpr: number;
  readonly proposedInvoiceNpr: number;
  readonly maxOverdueDays: number;
  readonly hasActiveDispute?: boolean;
  readonly hardOverdueThresholdDays?: number;
}

export interface B2bCreditHoldDecision {
  readonly decision: 'ALLOW' | 'WARN_SOFT' | 'HOLD_REQUIRE_OVERRIDE';
  readonly projectedExposureNpr: number;
  readonly headroomNpr: number;
  readonly reasons: readonly string[];
}

/**
 * Deterministic B2B credit-hold & dunning gate evaluated before issuing credit invoices.
 */
export function evaluateB2bCreditHold(input: B2bCreditHoldInput): B2bCreditHoldDecision {
  const limitPaisa = toPaisa(assertNonNegativeFinite(input.creditLimitNpr, 'Credit limit'), 'Credit limit');
  const currentPaisa = toPaisa(
    assertNonNegativeFinite(input.currentReceivableNpr, 'Current receivable'),
    'Current receivable'
  );
  const proposedPaisa = toPaisa(
    assertNonNegativeFinite(input.proposedInvoiceNpr, 'Proposed invoice'),
    'Proposed invoice'
  );
  const overdueDays = Math.max(0, Math.floor(assertNonNegativeFinite(input.maxOverdueDays, 'Overdue days')));
  const hardDays = input.hardOverdueThresholdDays ?? 60;

  const projectedPaisa = currentPaisa + proposedPaisa;
  const headroomPaisa = limitPaisa > 0 ? limitPaisa - projectedPaisa : 0;
  const reasons: string[] = [];
  let hold = false;
  let warn = false;

  if (input.hasActiveDispute) {
    hold = true;
    reasons.push('ACTIVE_DISPUTE');
  }
  if (limitPaisa > 0 && projectedPaisa > limitPaisa) {
    hold = true;
    reasons.push('CREDIT_LIMIT_EXCEEDED');
  } else if (limitPaisa > 0 && projectedPaisa * 100 >= limitPaisa * 85) {
    warn = true;
    reasons.push('CREDIT_UTILIZATION_HIGH');
  }
  if (overdueDays > hardDays) {
    hold = true;
    reasons.push('OVERDUE_HARD_THRESHOLD');
  } else if (overdueDays > 30) {
    warn = true;
    reasons.push('OVERDUE_SOFT_THRESHOLD');
  }

  return {
    decision: hold ? 'HOLD_REQUIRE_OVERRIDE' : warn ? 'WARN_SOFT' : 'ALLOW',
    projectedExposureNpr: fromPaisa(projectedPaisa),
    headroomNpr: fromPaisa(headroomPaisa),
    reasons,
  };
}

export interface EngagementMarginResult {
  readonly billedRevenueNpr: number;
  readonly totalDirectCostNpr: number;
  readonly grossMarginNpr: number;
  readonly grossMarginPercent: number;
  readonly healthy: boolean;
}

/**
 * Exact paisa gross-margin calculator for B2B service projects/retainers.
 */
export function computeEngagementMargin(input: {
  billedRevenueNpr: number;
  directLaborCostNpr: number;
  directVendorCostNpr?: number;
  unbilledExpenseCostNpr?: number;
  targetMarginPercent?: number;
}): EngagementMarginResult {
  const revPaisa = toPaisa(assertNonNegativeFinite(input.billedRevenueNpr, 'Billed revenue'), 'Billed revenue');
  const laborPaisa = toPaisa(assertNonNegativeFinite(input.directLaborCostNpr, 'Direct labor cost'), 'Direct labor cost');
  const vendorPaisa = toPaisa(assertNonNegativeFinite(input.directVendorCostNpr ?? 0, 'Vendor cost'), 'Vendor cost');
  const unbilledPaisa = toPaisa(
    assertNonNegativeFinite(input.unbilledExpenseCostNpr ?? 0, 'Unbilled expense'),
    'Unbilled expense'
  );

  const costPaisa = laborPaisa + vendorPaisa + unbilledPaisa;
  const marginPaisa = revPaisa - costPaisa;
  const marginPct = revPaisa > 0 ? Math.round((marginPaisa / revPaisa) * 1000) / 10 : 0;
  const target = input.targetMarginPercent ?? 25;

  return {
    billedRevenueNpr: fromPaisa(revPaisa),
    totalDirectCostNpr: fromPaisa(costPaisa),
    grossMarginNpr: fromPaisa(marginPaisa),
    grossMarginPercent: marginPct,
    healthy: revPaisa > 0 && marginPct >= target,
  };
}

export type B2bGateKind = 'milestone_billing' | 'deferred_release' | 'credit_override';

export const B2B_MAKER_CHECKER_ACTIONS: Readonly<Record<B2bGateKind, RestrictedAction>> = {
  milestone_billing: 'APPROVE_MILESTONE_BILLING',
  deferred_release: 'RELEASE_DEFERRED_REVENUE',
  credit_override: 'APPROVE_CREDIT_OVERRIDE',
};

/**
 * Typed RBAC gate for B2B accounting and plugin governance actions.
 */
export function authorizeB2bAction(
  role: StaffRole | null | undefined,
  action: RestrictedAction,
  roleMatrix?: RolePermissionMatrix
): Result<true, DomainError> {
  if (!canPerformAction(role, action, roleMatrix)) {
    return err({
      code: 'RBAC_DENIED',
      message: `Role "${role ?? 'UNKNOWN'}" is not permitted to perform "${action}".`,
    });
  }
  return ok(true);
}

export function authorizeB2bGate(
  role: StaffRole | null | undefined,
  gate: B2bGateKind,
  roleMatrix?: RolePermissionMatrix
): Result<true, DomainError> {
  return authorizeB2bAction(role, B2B_MAKER_CHECKER_ACTIONS[gate], roleMatrix);
}

export interface RetainerOffsetInput {
  readonly invoiceNetDueNpr: number;
  readonly availableAdvanceNpr: number;
  readonly requestedApplyNpr?: number;
  readonly invoiceRef?: string;
}

export interface RetainerOffsetResult {
  readonly invoiceNetDueNpr: number;
  readonly availableAdvanceNpr: number;
  readonly advanceAppliedNpr: number;
  readonly remainingAdvanceNpr: number;
  readonly netBalanceDueNpr: number;
  readonly journalLines: readonly BalancedJournalLine[];
  readonly totalDebitNpr: number;
  readonly totalCreditNpr: number;
}

/**
 * Applies a prepaid B2B customer retainer advance (GL 2310) against an open
 * service invoice receivable (GL 1200) with zero float drift and balanced Dr=Cr.
 */
export function computeRetainerOffsetSettlement(
  input: RetainerOffsetInput
): RetainerOffsetResult {
  const duePaisa = toPaisa(
    assertNonNegativeFinite(input.invoiceNetDueNpr, 'Invoice net due'),
    'Invoice net due'
  );
  const availPaisa = toPaisa(
    assertNonNegativeFinite(input.availableAdvanceNpr, 'Available retainer advance'),
    'Available retainer advance'
  );
  const maxApplyPaisa = Math.min(duePaisa, availPaisa);
  const reqPaisa =
    input.requestedApplyNpr !== undefined
      ? toPaisa(
          assertNonNegativeFinite(input.requestedApplyNpr, 'Requested advance apply'),
          'Requested advance apply'
        )
      : maxApplyPaisa;
  if (reqPaisa > availPaisa) {
    throw new Error('Cannot apply more retainer advance than available balance.');
  }
  if (reqPaisa > duePaisa) {
    throw new Error('Cannot apply more retainer advance than invoice balance due.');
  }

  const ref = (input.invoiceRef ?? 'service invoice').trim() || 'service invoice';
  const appliedNpr = fromPaisa(reqPaisa);
  const lines: BalancedJournalLine[] =
    reqPaisa > 0
      ? [
          {
            accountCode: '2310',
            debit: appliedNpr,
            credit: 0,
            narration: `Retainer advance applied — ${ref}`,
          },
          {
            accountCode: '1200',
            debit: 0,
            credit: appliedNpr,
            narration: `AR offset via retainer — ${ref}`,
          },
        ]
      : [];
  const balanced = assertBalancedLines(lines);

  return {
    invoiceNetDueNpr: fromPaisa(duePaisa),
    availableAdvanceNpr: fromPaisa(availPaisa),
    advanceAppliedNpr: appliedNpr,
    remainingAdvanceNpr: fromPaisa(availPaisa - reqPaisa),
    netBalanceDueNpr: fromPaisa(duePaisa - reqPaisa),
    journalLines: lines,
    totalDebitNpr: balanced.totalDebitNpr,
    totalCreditNpr: balanced.totalCreditNpr,
  };
}

export type DunningStage = 'CURRENT' | 'L1_GENTLE' | 'L2_FIRM' | 'L3_FINAL' | 'L4_HOLD_LEGAL';

export interface B2bDunningInput {
  readonly overdueAmountNpr: number;
  readonly overdueDays: number;
  readonly annualInterestRatePercent?: number;
  readonly graceDays?: number;
}

export interface B2bDunningPlan {
  readonly stage: DunningStage;
  readonly escalateOwner: boolean;
  readonly freezeNewCredit: boolean;
  readonly billableInterestDays: number;
  readonly accruedInterestNpr: number;
  readonly totalWithInterestNpr: number;
  readonly reminderTemplateKey: string;
}

/**
 * Deterministic multi-level B2B dunning ladder with exact BigInt simple daily
 * overdue interest (principalPaisa * rate% * billableDays / (100 * 365)).
 */
export function buildB2bDunningPlan(input: B2bDunningInput): B2bDunningPlan {
  const principalPaisa = toPaisa(
    assertNonNegativeFinite(input.overdueAmountNpr, 'Overdue amount'),
    'Overdue amount'
  );
  const days = Math.floor(assertNonNegativeFinite(input.overdueDays, 'Overdue days'));
  const graceDays = Math.floor(assertNonNegativeFinite(input.graceDays ?? 7, 'Grace days'));
  const rate = assertNonNegativeFinite(input.annualInterestRatePercent ?? 0, 'Annual interest rate');
  if (rate > 100) throw new Error('Annual interest rate cannot exceed 100%.');

  let stage: DunningStage = 'CURRENT';
  if (principalPaisa > 0 && days >= 90) stage = 'L4_HOLD_LEGAL';
  else if (principalPaisa > 0 && days >= 60) stage = 'L3_FINAL';
  else if (principalPaisa > 0 && days >= 30) stage = 'L2_FIRM';
  else if (principalPaisa > 0 && days >= graceDays && days > 0) stage = 'L1_GENTLE';

  const billableInterestDays = principalPaisa > 0 && days > graceDays ? days - graceDays : 0;
  let interestPaisa = 0;
  if (billableInterestDays > 0 && rate > 0) {
    // Scale rate to basis points * 100 (4 decimal precision) for exact BigInt rounding
    const rateScaled = BigInt(Math.round(rate * 10_000));
    const num = BigInt(principalPaisa) * rateScaled * BigInt(billableInterestDays);
    const den = 100n * 10_000n * 365n;
    interestPaisa = Number((num + den / 2n) / den);
  }

  return {
    stage,
    escalateOwner: stage === 'L3_FINAL' || stage === 'L4_HOLD_LEGAL',
    freezeNewCredit: stage === 'L3_FINAL' || stage === 'L4_HOLD_LEGAL',
    billableInterestDays,
    accruedInterestNpr: fromPaisa(interestPaisa),
    totalWithInterestNpr: fromPaisa(principalPaisa + interestPaisa),
    reminderTemplateKey: `dunning.${stage.toLowerCase()}`,
  };
}
