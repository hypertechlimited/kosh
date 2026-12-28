import { adToBs, resolvePostingFiscalYear } from '../bikramSambat';
import { assertBalancedJournal, assertFiniteAmount, assertFiscalYearOpen, roundPaisa } from '../doubleEntry';
import { appendAuditLog, nextSeq } from '../irdEngine';
import type {
  JournalEntry,
  JournalLine,
  KoshLedgerState,
  PayrollRecord,
  TaxRulePack,
  TaxSlabRuleEntry,
  TaxSlabScheme,
} from '../types';

export type RemoteAreaCategory = 'A' | 'B' | 'C' | 'D' | 'E';

export const REMOTE_AREA_ALLOWANCES: Record<RemoteAreaCategory, number> = {
  A: 50000,
  B: 40000,
  C: 30000,
  D: 20000,
  E: 10000,
};

export interface SalaryTdsInput {
  annualGrossSalary: number;
  isMarriedCouple: boolean;
  isSsfEnrolled: boolean;
  isFemaleResident: boolean;
  annualRetirementContribution: number; // Combined Employee + Employer SSF or EPF/CIT
  annualLifeInsurancePremium?: number;
  annualHealthInsurancePremium?: number;
  remoteAreaCategory?: RemoteAreaCategory;
  isDifferentlyAbled?: boolean;
  fiscalYear?: string;
  taxSlabScheme?: TaxSlabScheme;
  rulePack?: TaxRulePack;
}

export interface SalaryTdsBreakdown {
  taxSlabScheme: TaxSlabScheme;
  annualGrossSalary: number;
  retirementDeduction: number;
  lifeInsuranceDeduction: number;
  healthInsuranceDeduction: number;
  remoteAreaDeduction: number;
  disabledExemptionDeduction: number;
  taxableIncome: number;
  sstOrFirstSlabTax: number;
  slab10Tax: number;
  slab20Tax: number;
  slab30Tax: number;
  surchargeTax: number;
  grossAnnualTax: number;
  femaleRebate: number;
  netAnnualTax: number;
  monthlySalaryTds: number;
  monthlyGross: number;
  monthlyRetirementEmployee: number;
  monthlyRetirementEmployer: number;
  monthlyNetPay: number;
}

function evaluateCustomSlabs(
  taxableIncome: number,
  slabs: TaxSlabRuleEntry[],
  isSsfEnrolled: boolean
): {
  sstOrFirstSlabTax: number;
  slab10Tax: number;
  slab20Tax: number;
  slab30Tax: number;
  surchargeTax: number;
} {
  let remaining = taxableIncome;
  const bucketTaxes: number[] = [];
  for (let i = 0; i < slabs.length; i += 1) {
    const slab = slabs[i];
    const slice = slab.limitWidthNpr === null ? remaining : Math.min(remaining, slab.limitWidthNpr);
    remaining = Math.max(0, remaining - slice);
    const exemptFirstSst = i === 0 && isSsfEnrolled && slab.rate <= 0.015;
    bucketTaxes.push(exemptFirstSst ? 0 : roundPaisa(slice * slab.rate));
  }
  const sstOrFirstSlabTax = bucketTaxes[0] ?? 0;
  const slab10Tax = bucketTaxes[1] ?? 0;
  const slab20Tax = bucketTaxes[2] ?? 0;
  const slab30Tax = bucketTaxes[3] ?? 0;
  const surchargeTax = roundPaisa(bucketTaxes.slice(4).reduce((s, t) => s + t, 0));
  return { sstOrFirstSlabTax, slab10Tax, slab20Tax, slab30Tax, surchargeTax };
}

export function calculateNepalSalaryTds2083(input: SalaryTdsInput): SalaryTdsBreakdown {
  const scheme: TaxSlabScheme =
    input.taxSlabScheme ??
    (input.fiscalYear
      ? input.fiscalYear >= '2083/84'
        ? 'FY_2083_84_UNIFIED'
        : 'FY_2082_83_CLASSIC'
      : 'FY_2082_83_CLASSIC');
  assertFiniteAmount(input.annualGrossSalary, 'Annual gross salary');
  assertFiniteAmount(input.annualRetirementContribution, 'Annual retirement contribution');
  if (input.annualLifeInsurancePremium !== undefined) {
    assertFiniteAmount(input.annualLifeInsurancePremium, 'Life insurance premium');
  }
  if (input.annualHealthInsurancePremium !== undefined) {
    assertFiniteAmount(input.annualHealthInsurancePremium, 'Health insurance premium');
  }
  const gross = Math.max(0, roundPaisa(input.annualGrossSalary));
  const retCap = roundPaisa(Math.min(gross / 3, 500000));
  const retirementDeduction = roundPaisa(Math.min(Math.max(0, input.annualRetirementContribution), retCap));
  const lifeInsuranceDeduction = roundPaisa(Math.min(Math.max(0, input.annualLifeInsurancePremium ?? 0), 40000));
  const healthInsuranceDeduction = roundPaisa(Math.min(Math.max(0, input.annualHealthInsurancePremium ?? 0), 20000));
  const remoteAreaDeduction = input.remoteAreaCategory
    ? REMOTE_AREA_ALLOWANCES[input.remoteAreaCategory]
    : 0;
  const basicExemption =
    scheme === 'FY_2083_84_UNIFIED' ? 1000000 : input.isMarriedCouple ? 600000 : 500000;
  const disabledExemptionDeduction = input.isDifferentlyAbled ? roundPaisa(basicExemption * 0.5) : 0;

  const taxableIncome = roundPaisa(
    Math.max(
      0,
      gross -
        retirementDeduction -
        lifeInsuranceDeduction -
        healthInsuranceDeduction -
        remoteAreaDeduction -
        disabledExemptionDeduction
    )
  );

  let sstOrFirstSlabTax = 0;
  let slab10Tax = 0;
  let slab20Tax = 0;
  let slab30Tax = 0;
  let surchargeTax = 0;

  if (input.rulePack) {
    const chosenSlabs =
      scheme === 'FY_2083_84_UNIFIED'
        ? input.rulePack.unifiedSalarySlabs
        : input.isMarriedCouple
          ? input.rulePack.classicMarriedSlabs
          : input.rulePack.classicSingleSlabs;
    const res = evaluateCustomSlabs(taxableIncome, chosenSlabs, input.isSsfEnrolled);
    sstOrFirstSlabTax = res.sstOrFirstSlabTax;
    slab10Tax = res.slab10Tax;
    slab20Tax = res.slab20Tax;
    slab30Tax = res.slab30Tax;
    surchargeTax = res.surchargeTax;
  } else if (scheme === 'FY_2083_84_UNIFIED') {
    let remaining = taxableIncome;
    const s1 = Math.min(remaining, 1000000);
    remaining = Math.max(0, remaining - s1);
    sstOrFirstSlabTax = input.isSsfEnrolled ? 0 : roundPaisa(s1 * 0.01);

    const s2 = Math.min(remaining, 500000);
    remaining = Math.max(0, remaining - s2);
    slab10Tax = roundPaisa(s2 * 0.1);

    const s3 = Math.min(remaining, 1000000);
    remaining = Math.max(0, remaining - s3);
    slab20Tax = roundPaisa(s3 * 0.2);

    const s4 = Math.min(remaining, 1500000);
    remaining = Math.max(0, remaining - s4);
    slab30Tax = roundPaisa(s4 * 0.27);

    const s5 = remaining;
    surchargeTax = roundPaisa(s5 * 0.29);
  } else {
    let remaining = taxableIncome;
    const firstSlabLimit = input.isMarriedCouple ? 600000 : 500000;
    const s1 = Math.min(remaining, firstSlabLimit);
    remaining = Math.max(0, remaining - s1);
    sstOrFirstSlabTax = input.isSsfEnrolled ? 0 : roundPaisa(s1 * 0.01);

    const s2 = Math.min(remaining, 200000);
    remaining = Math.max(0, remaining - s2);
    slab10Tax = roundPaisa(s2 * 0.1);

    const s3 = Math.min(remaining, 300000);
    remaining = Math.max(0, remaining - s3);
    slab20Tax = roundPaisa(s3 * 0.2);

    const s4 = Math.min(remaining, 1000000);
    remaining = Math.max(0, remaining - s4);
    slab30Tax = roundPaisa(s4 * 0.3);

    const upTo50Limit = Math.max(0, 5000000 - (firstSlabLimit + 1500000));
    const s5 = Math.min(remaining, upTo50Limit);
    remaining = Math.max(0, remaining - s5);
    const s6 = remaining;
    surchargeTax = roundPaisa(s5 * 0.36 + s6 * 0.39);
  }

  const grossAnnualTax = roundPaisa(sstOrFirstSlabTax + slab10Tax + slab20Tax + slab30Tax + surchargeTax);
  const rebateRate = input.rulePack?.femaleRebateRate ?? 0.1;
  const femaleRebate = input.isFemaleResident ? roundPaisa(grossAnnualTax * rebateRate) : 0;
  const netAnnualTax = roundPaisa(Math.max(0, grossAnnualTax - femaleRebate));

  const monthlyGross = roundPaisa(gross / 12);
  const monthlySalaryTds = roundPaisa(netAnnualTax / 12);

  const totalRetMonthly = roundPaisa(input.annualRetirementContribution / 12);
  const monthlyRetirementEmployee = input.isSsfEnrolled
    ? roundPaisa(totalRetMonthly * (11 / 31))
    : roundPaisa(totalRetMonthly * 0.5);
  const monthlyRetirementEmployer = roundPaisa(Math.max(0, totalRetMonthly - monthlyRetirementEmployee));
  const monthlyNetPay = roundPaisa(Math.max(0, monthlyGross - monthlyRetirementEmployee - monthlySalaryTds));

  return {
    taxSlabScheme: scheme,
    annualGrossSalary: gross,
    retirementDeduction,
    lifeInsuranceDeduction,
    healthInsuranceDeduction,
    remoteAreaDeduction,
    disabledExemptionDeduction,
    taxableIncome,
    sstOrFirstSlabTax,
    slab10Tax,
    slab20Tax,
    slab30Tax,
    surchargeTax,
    grossAnnualTax,
    femaleRebate,
    netAnnualTax,
    monthlySalaryTds,
    monthlyGross,
    monthlyRetirementEmployee,
    monthlyRetirementEmployer,
    monthlyNetPay,
  };
}

/**
 * Verifies every worked-example vector shipped inside a TaxRulePack against
 * calculateNepalSalaryTds2083 within 1 paisa tolerance. Rejects packs whose
 * own examples contradict their slabs or rebate rate.
 */
export function verifyTaxRulePackVectors(pack: TaxRulePack): {
  valid: boolean;
  checkedCount: number;
  error?: string;
} {
  const vectors = pack.verificationVectors;
  if (!vectors || vectors.length === 0) {
    return { valid: true, checkedCount: 0 };
  }
  for (const vec of vectors) {
    const calc = calculateNepalSalaryTds2083({
      annualGrossSalary: vec.annualGrossSalary,
      isMarriedCouple: Boolean(vec.isMarriedCouple),
      isSsfEnrolled: Boolean(vec.isSsfEnrolled),
      isFemaleResident: Boolean(vec.isFemaleResident),
      annualRetirementContribution: vec.annualRetirementContribution ?? 0,
      taxSlabScheme:
        vec.taxSlabScheme ??
        (pack.effectiveFy >= '2083/84' ? 'FY_2083_84_UNIFIED' : 'FY_2082_83_CLASSIC'),
      rulePack: pack,
    });
    const diff = Math.abs(calc.netAnnualTax - vec.expectedNetAnnualTax);
    if (diff > 0.01) {
      return {
        valid: false,
        checkedCount: vectors.length,
        error: `Rule pack vector "${vec.label}" failed: expected annual tax NPR ${vec.expectedNetAnnualTax.toFixed(2)}, calculated NPR ${calc.netAnnualTax.toFixed(2)}.`,
      };
    }
  }
  return { valid: true, checkedCount: vectors.length };
}

export function postPayrollRecord(
  state: KoshLedgerState,
  input: SalaryTdsInput & {
    dateAd: string;
    employeeName: string;
    panNo?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; payroll: PayrollRecord } {
  if (!input.employeeName.trim()) {
    throw new Error('Employee name is required.');
  }
  const bsParts = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const effectiveScheme: TaxSlabScheme =
    input.taxSlabScheme ??
    state.company.taxSlabScheme ??
    (fiscalYear >= '2083/84' ? 'FY_2083_84_UNIFIED' : 'FY_2082_83_CLASSIC');

  const calc = calculateNepalSalaryTds2083({
    ...input,
    fiscalYear,
    taxSlabScheme: effectiveScheme,
    rulePack: input.rulePack ?? state.taxRulePack,
  });
  if (calc.monthlyGross <= 0) {
    throw new Error('Monthly gross salary must be greater than NPR 0.');
  }

  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const paySeqResult = nextSeq(
    state.nextPayrollSeqByFy,
    fiscalYear,
    (state.payrollRecords ?? []).filter((p) => p.fiscalYear === fiscalYear).length + 1
  );
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const payrollNo = `PAY-${fiscalYear}-${String(paySeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();

  const totalSalaryExpense = roundPaisa(calc.monthlyGross + calc.monthlyRetirementEmployer);
  const totalSsfPayable = roundPaisa(calc.monthlyRetirementEmployee + calc.monthlyRetirementEmployer);

  const payroll: PayrollRecord = {
    id: `pay_${fiscalYear.replace('/', '_')}_${paySeqResult.seq}`,
    payrollNo,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    employeeName: input.employeeName.trim(),
    panNo: input.panNo?.trim() || '',
    isSsfEnrolled: input.isSsfEnrolled,
    isFemaleResident: input.isFemaleResident,
    taxSlabScheme: effectiveScheme,
    annualGrossSalary: calc.annualGrossSalary,
    annualRetirementContribution: input.annualRetirementContribution,
    monthlyGross: calc.monthlyGross,
    monthlyRetirementEmployer: calc.monthlyRetirementEmployer,
    monthlyRetirementEmployee: calc.monthlyRetirementEmployee,
    monthlySalaryTds: calc.monthlySalaryTds,
    monthlyNetPay: calc.monthlyNetPay,
    tdsDeposited: calc.monthlySalaryTds <= 0,
    ssfDeposited: totalSsfPayable <= 0,
  };

  const jLines: JournalLine[] = [
    {
      accountCode: '5050',
      debit: totalSalaryExpense,
      credit: 0,
      narration: `Monthly payroll (${payroll.employeeName})`,
    },
    {
      accountCode: '1020',
      debit: 0,
      credit: calc.monthlyNetPay,
      narration: `Net salary bank transfer (${payrollNo})`,
    },
  ];
  if (calc.monthlySalaryTds > 0) {
    jLines.push({
      accountCode: '2200',
      debit: 0,
      credit: calc.monthlySalaryTds,
      narration: `Salary TDS (11112) ${payroll.employeeName}`,
    });
  }
  if (totalSsfPayable > 0) {
    jLines.push({
      accountCode: '2300',
      debit: 0,
      credit: totalSsfPayable,
      narration: `SSF/PF Payable (${payroll.isSsfEnrolled ? '31% SSF' : 'EPF/CIT'})`,
    });
  }
  assertBalancedJournal(jLines);

  const journal: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    sourceType: 'PAYROLL',
    sourceId: payroll.id,
    narration: `Payroll ${payrollNo} for ${payroll.employeeName} (TDS NPR ${calc.monthlySalaryTds.toFixed(2)})`,
    lines: jLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'POST_PAYROLL',
    entityType: 'PAYROLL',
    entityRef: payrollNo,
    actor: state.company.operatorName,
    summary: `Posted ${payrollNo} for ${payroll.employeeName} [${effectiveScheme}]: Net NPR ${calc.monthlyNetPay.toFixed(2)}, Salary TDS NPR ${calc.monthlySalaryTds.toFixed(2)}`,
    payloadSnapshot: JSON.stringify({
      payrollNo,
      employeeName: payroll.employeeName,
      scheme: effectiveScheme,
      monthlyGross: calc.monthlyGross,
      monthlySalaryTds: calc.monthlySalaryTds,
      totalSsfPayable,
      monthlyNetPay: calc.monthlyNetPay,
    }),
  });

  return {
    payroll,
    state: {
      ...state,
      payrollRecords: [payroll, ...(state.payrollRecords ?? [])],
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextPayrollSeqByFy: paySeqResult.updated,
      nextVoucherSeqByFy: vchSeqResult.updated,
    },
  };
}

export function depositPayrollStatutory(
  state: KoshLedgerState,
  input: {
    payrollId: string;
    depositType: 'SALARY_TDS' | 'SSF_PF' | 'BOTH';
    dateAd: string;
    challanNo?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; depositedAmount: number } {
  const record = (state.payrollRecords ?? []).find((p) => p.id === input.payrollId);
  if (!record) {
    throw new Error('Payroll record not found.');
  }

  const pendingTds = record.tdsDeposited ? 0 : record.monthlySalaryTds;
  const ssfTotal = roundPaisa(record.monthlyRetirementEmployee + record.monthlyRetirementEmployer);
  const pendingSsf = record.ssfDeposited ? 0 : ssfTotal;

  const payTds =
    (input.depositType === 'SALARY_TDS' || input.depositType === 'BOTH') ? pendingTds : 0;
  const paySsf =
    (input.depositType === 'SSF_PF' || input.depositType === 'BOTH') ? pendingSsf : 0;

  const totalDeposit = roundPaisa(payTds + paySsf);
  if (totalDeposit <= 0) {
    throw new Error('No pending Salary TDS or SSF/PF liability remaining on this payroll run.');
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const cleanChallan = input.challanNo?.trim() || `CH-${voucherNo}`;

  const jLines: JournalLine[] = [];
  if (payTds > 0) {
    jLines.push({
      accountCode: '2200',
      debit: payTds,
      credit: 0,
      narration: `Salary TDS (Heading 11112) Challan ${cleanChallan} — ${record.payrollNo}`,
    });
  }
  if (paySsf > 0) {
    jLines.push({
      accountCode: '2300',
      debit: paySsf,
      credit: 0,
      narration: `SSF/PF Remittance ${cleanChallan} — ${record.payrollNo}`,
    });
  }
  jLines.push({
    accountCode: '1020',
    debit: 0,
    credit: totalDeposit,
    narration: `Bank transfer for statutory challan ${cleanChallan}`,
  });
  assertBalancedJournal(jLines);

  const journal: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    sourceType: 'STATUTORY_DEPOSIT',
    sourceId: `${record.id}_${input.depositType}`,
    narration: `Statutory Deposit ${cleanChallan} for ${record.payrollNo} (${record.employeeName})`,
    lines: jLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };

  const updatedPayroll = (state.payrollRecords ?? []).map((p) => {
    if (p.id !== record.id) return p;
    return {
      ...p,
      tdsDeposited: p.tdsDeposited || payTds > 0,
      tdsDepositedDateBs: payTds > 0 ? bsParts.formatted : p.tdsDepositedDateBs,
      tdsChallanNo: payTds > 0 ? cleanChallan : p.tdsChallanNo,
      ssfDeposited: p.ssfDeposited || paySsf > 0,
      ssfDepositedDateBs: paySsf > 0 ? bsParts.formatted : p.ssfDepositedDateBs,
      ssfChallanNo: paySsf > 0 ? cleanChallan : p.ssfChallanNo,
    };
  });

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'DEPOSIT_PAYROLL_STATUTORY',
    entityType: 'PAYROLL',
    entityRef: record.payrollNo,
    actor: state.company.operatorName,
    summary: `Deposited NPR ${totalDeposit.toFixed(2)} (Salary TDS ${payTds.toFixed(2)}, SSF/PF ${paySsf.toFixed(2)}) via ${cleanChallan}`,
    payloadSnapshot: JSON.stringify({
      payrollNo: record.payrollNo,
      challanNo: cleanChallan,
      payTds,
      paySsf,
    }),
  });

  return {
    depositedAmount: totalDeposit,
    state: {
      ...state,
      payrollRecords: updatedPayroll,
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextVoucherSeqByFy: vchSeqResult.updated,
    },
  };
}
