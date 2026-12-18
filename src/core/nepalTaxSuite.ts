import { adToBs, getNepalFiscalYearFromBs } from './bikramSambat';
import { assertBalancedJournal, assertFiniteAmount, assertFiscalYearOpen, computeAccountLedger, roundPaisa } from './doubleEntry';
import { appendAuditLog, nextSeq } from './irdEngine';
import {
  BankReconEntry,
  FixedAsset,
  JournalEntry,
  JournalLine,
  KoshLedgerState,
  PayrollRecord,
  TaxAssetPool,
  TaxSlabScheme,
} from './types';

export interface SalaryTdsInput {
  annualGrossSalary: number;
  isMarriedCouple: boolean;
  isSsfEnrolled: boolean;
  isFemaleResident: boolean;
  annualRetirementContribution: number; // Combined Employee + Employer SSF or EPF/CIT
  annualLifeInsurancePremium?: number;
  annualHealthInsurancePremium?: number;
  taxSlabScheme?: TaxSlabScheme;
}

export interface SalaryTdsBreakdown {
  taxSlabScheme: TaxSlabScheme;
  annualGrossSalary: number;
  retirementDeduction: number;
  lifeInsuranceDeduction: number;
  healthInsuranceDeduction: number;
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

/**
 * Deterministic Nepal Income Tax Act Resident Employment TDS Engine.
 * Supports two statutory schedules:
 * 1) FY_2083_84_UNIFIED (Finance Act 2083/84 Unified Schedule):
 *    - Up to NPR 10,00,000 @ 1% SST (0% if enrolled in SSF)
 *    - Next NPR 5,00,000 (10L–15L) @ 10%
 *    - Next NPR 10,00,000 (15L–25L) @ 20%
 *    - Next NPR 15,00,000 (25L–40L) @ 27%
 *    - Above NPR 40,00,000 @ 29%
 * 2) FY_2082_83_CLASSIC (Legacy Single 5L / Couple 6L Schedule):
 *    - First NPR 5,00,000 (Single) / 6,00,000 (Couple) @ 1% SST (0% if SSF)
 *    - Next NPR 2,00,000 @ 10%
 *    - Next NPR 3,00,000 @ 20%
 *    - Next NPR 10,00,000 @ 30%
 *    - Up to 50L @ 36%, above 50L @ 39%
 */
export function calculateNepalSalaryTds2083(input: SalaryTdsInput): SalaryTdsBreakdown {
  const scheme: TaxSlabScheme = input.taxSlabScheme ?? 'FY_2082_83_CLASSIC';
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

  const taxableIncome = roundPaisa(
    Math.max(0, gross - retirementDeduction - lifeInsuranceDeduction - healthInsuranceDeduction)
  );

  let remaining = taxableIncome;
  let sstOrFirstSlabTax = 0;
  let slab10Tax = 0;
  let slab20Tax = 0;
  let slab30Tax = 0;
  let surchargeTax = 0;

  if (scheme === 'FY_2083_84_UNIFIED') {
    const s1 = Math.min(remaining, 1000000);
    remaining = Math.max(0, remaining - s1);
    sstOrFirstSlabTax = input.isSsfEnrolled ? 0 : roundPaisa(s1 * 0.01);

    const s2 = Math.min(remaining, 500000); // 10L - 15L @ 10%
    remaining = Math.max(0, remaining - s2);
    slab10Tax = roundPaisa(s2 * 0.1);

    const s3 = Math.min(remaining, 1000000); // 15L - 25L @ 20%
    remaining = Math.max(0, remaining - s3);
    slab20Tax = roundPaisa(s3 * 0.2);

    const s4 = Math.min(remaining, 1500000); // 25L - 40L @ 27%
    remaining = Math.max(0, remaining - s4);
    slab30Tax = roundPaisa(s4 * 0.27);

    const s5 = remaining; // Above 40L @ 29%
    surchargeTax = roundPaisa(s5 * 0.29);
  } else {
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
  const femaleRebate = input.isFemaleResident ? roundPaisa(grossAnnualTax * 0.1) : 0;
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
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const effectiveScheme: TaxSlabScheme =
    input.taxSlabScheme ??
    state.company.taxSlabScheme ??
    (fiscalYear >= '2083/84' ? 'FY_2083_84_UNIFIED' : 'FY_2082_83_CLASSIC');

  const calc = calculateNepalSalaryTds2083({ ...input, taxSlabScheme: effectiveScheme });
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
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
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

export const SCHEDULE_2_POOL_RATES: Record<TaxAssetPool, { ratePercent: number; label: string }> = {
  A: { ratePercent: 5, label: 'Pool A — Buildings & Structures (5% WDV)' },
  B: { ratePercent: 25, label: 'Pool B — Computers, Office Equipment & Furniture (25% WDV)' },
  C: { ratePercent: 20, label: 'Pool C — Automobiles, Buses & Vans (20% WDV)' },
  D: { ratePercent: 15, label: 'Pool D — Machinery & Equipment (15% WDV)' },
  E: { ratePercent: 0, label: 'Pool E — Intangible Assets (Straight-Line Useful Life)' },
};

export function getSchedule2AbsorptionFactor(acquiredDateBs: string, currentFy: string): number {
  const assetFy = getNepalFiscalYearFromBs(acquiredDateBs);
  if (assetFy !== currentFy) {
    return 1; // Prior year opening asset -> 100% absorption
  }
  const month = Number(acquiredDateBs.split('-')[1]);
  if (month >= 4 && month <= 9) return 1; // Shrawan - Poush: 100%
  if (month >= 10 && month <= 12) return 2 / 3; // Magh - Chaitra: 2/3
  return 1 / 3; // Baisakh - Ashadh: 1/3
}

export interface AssetDepreciationRow {
  asset: FixedAsset;
  wdvOpening: number;
  absorptionFactor: number;
  depreciationBase: number;
  annualDepreciation: number;
  closingWdv: number;
  lowPoolWriteOffApplied?: boolean;
}

export function calculateSchedule2Depreciation(
  assets: FixedAsset[],
  currentFy: string
): { rows: AssetDepreciationRow[]; totalDepreciation: number } {
  const activeAssets = assets.filter((a) => !a.isDisposed);
  const rawRows: AssetDepreciationRow[] = activeAssets.map((asset) => {
    const wdvOpening = roundPaisa(Math.max(0, asset.costBasis - asset.accumulatedDepreciation));
    const factor = getSchedule2AbsorptionFactor(asset.acquiredDateBs, currentFy);
    const depBase = roundPaisa(wdvOpening * factor);

    let annualDep = 0;
    if (asset.pool === 'E') {
      const life = Math.max(1, asset.usefulLifeYears ?? 5);
      annualDep = roundPaisa(Math.min(wdvOpening, (asset.costBasis / life) * factor));
    } else {
      annualDep = roundPaisa(Math.min(wdvOpening, depBase * (asset.ratePercent / 100)));
    }

    return {
      asset,
      wdvOpening,
      absorptionFactor: factor,
      depreciationBase: depBase,
      annualDepreciation: annualDep,
      closingWdv: roundPaisa(wdvOpening - annualDep),
    };
  });

  // Schedule 2 Low Pool Balance Rule: if ending WDV of any non-E pool < NPR 2,000, write off entirely
  const poolClosingTotals = new Map<TaxAssetPool, number>();
  for (const r of rawRows) {
    if (r.asset.pool === 'E') continue;
    poolClosingTotals.set(
      r.asset.pool,
      roundPaisa((poolClosingTotals.get(r.asset.pool) ?? 0) + r.closingWdv)
    );
  }

  let totalDepCents = 0;
  const rows = rawRows.map((row) => {
    const poolClosing = poolClosingTotals.get(row.asset.pool) ?? 0;
    if (row.asset.pool !== 'E' && poolClosing > 0 && poolClosing < 2000 && row.closingWdv > 0) {
      const fullWriteOffDep = row.wdvOpening;
      totalDepCents += Math.round(fullWriteOffDep * 100);
      return {
        ...row,
        annualDepreciation: fullWriteOffDep,
        closingWdv: 0,
        lowPoolWriteOffApplied: true,
      };
    }
    totalDepCents += Math.round(row.annualDepreciation * 100);
    return row;
  });

  return {
    rows,
    totalDepreciation: totalDepCents / 100,
  };
}

export function addFixedAsset(
  state: KoshLedgerState,
  input: {
    name: string;
    pool: TaxAssetPool;
    acquiredDateAd: string;
    costBasis: number;
    usefulLifeYears?: number;
    paymentMethod?: 'BANK_QR' | 'CAPITAL';
    timestampIso?: string;
  }
): { state: KoshLedgerState; asset: FixedAsset } {
  if (!input.name.trim() || input.costBasis <= 0) {
    throw new Error('Asset name and positive cost basis are required.');
  }
  const bsParts = adToBs(input.acquiredDateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const assetNum = state.nextAssetSeq ?? (state.fixedAssets?.length ?? 0) + 1;
  const assetCode = `FA-${input.pool}-${String(assetNum).padStart(3, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const costBasis = roundPaisa(input.costBasis);

  const asset: FixedAsset = {
    id: `fa_${assetCode}_${assetNum}`,
    assetCode,
    name: input.name.trim(),
    pool: input.pool,
    ratePercent: input.pool === 'E' ? roundPaisa(100 / Math.max(1, input.usefulLifeYears ?? 5)) : SCHEDULE_2_POOL_RATES[input.pool].ratePercent,
    acquiredDateAd: input.acquiredDateAd,
    acquiredDateBs: bsParts.formatted,
    costBasis,
    accumulatedDepreciation: 0,
    usefulLifeYears: input.pool === 'E' ? Math.max(1, input.usefulLifeYears ?? 5) : undefined,
    isDisposed: false,
  };

  const creditAcc = input.paymentMethod === 'CAPITAL' ? '3010' : '1020';
  const jLines: JournalLine[] = [
    { accountCode: '1400', debit: costBasis, credit: 0, narration: `Capitalized ${assetCode} (${asset.name})` },
    { accountCode: creditAcc, debit: 0, credit: costBasis, narration: `Asset acquisition ${assetCode}` },
  ];
  assertBalancedJournal(jLines);

  const journal: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd: input.acquiredDateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    sourceType: 'DEPRECIATION',
    sourceId: asset.id,
    narration: `Acquired Fixed Asset ${assetCode}: ${asset.name} (Pool ${asset.pool})`,
    lines: jLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'ADD_FIXED_ASSET',
    entityType: 'FIXED_ASSET',
    entityRef: assetCode,
    actor: state.company.operatorName,
    summary: `Capitalized Fixed Asset ${assetCode} (${asset.name}, Pool ${asset.pool}) for NPR ${costBasis.toFixed(2)}`,
    payloadSnapshot: JSON.stringify({
      assetCode,
      name: asset.name,
      pool: asset.pool,
      costBasis,
      acquiredDateBs: bsParts.formatted,
    }),
  });

  return {
    asset,
    state: {
      ...state,
      fixedAssets: [...(state.fixedAssets ?? []), asset],
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextAssetSeq: assetNum + 1,
      nextVoucherSeqByFy: vchSeqResult.updated,
    },
  };
}

export function runSchedule2Depreciation(
  state: KoshLedgerState,
  dateAd: string,
  timestampIso?: string
): { state: KoshLedgerState; totalDepreciation: number } {
  const assets = state.fixedAssets ?? [];
  const activeAssets = assets.filter((a) => !a.isDisposed);
  if (activeAssets.length === 0) {
    throw new Error('No active Fixed Assets registered to depreciate.');
  }
  const bsParts = adToBs(dateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  if (
    state.journalEntries.some(
      (je) => je.sourceType === 'DEPRECIATION' && je.sourceId === `DEP-${fiscalYear}`
    )
  ) {
    throw new Error(`Schedule 2 depreciation for FY ${fiscalYear} has already been posted.`);
  }

  const calc = calculateSchedule2Depreciation(assets, fiscalYear);
  if (calc.totalDepreciation <= 0) {
    throw new Error('All registered assets have zero depreciable value remaining.');
  }

  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const nowIso = timestampIso ?? new Date().toISOString();

  const jLines: JournalLine[] = [
    {
      accountCode: '5070',
      debit: calc.totalDepreciation,
      credit: 0,
      narration: `Schedule 2 Tax Depreciation FY ${fiscalYear}`,
    },
    {
      accountCode: '1410',
      debit: 0,
      credit: calc.totalDepreciation,
      narration: `Accumulated Depreciation Pools A-E`,
    },
  ];
  assertBalancedJournal(jLines);

  const journal: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    sourceType: 'DEPRECIATION',
    sourceId: `DEP-${fiscalYear}`,
    narration: `Schedule 2 Income Tax Depreciation (${activeAssets.length} active assets) FY ${fiscalYear}`,
    lines: jLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };

  const depById = new Map(calc.rows.map((r) => [r.asset.id, r.annualDepreciation]));
  const updatedAssets = assets.map((asset) => {
    const dep = depById.get(asset.id) ?? 0;
    return dep > 0
      ? {
          ...asset,
          accumulatedDepreciation: roundPaisa(asset.accumulatedDepreciation + dep),
        }
      : asset;
  });

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'POST_DEPRECIATION',
    entityType: 'FIXED_ASSET',
    entityRef: voucherNo,
    actor: state.company.operatorName,
    summary: `Posted Schedule 2 depreciation of NPR ${calc.totalDepreciation.toFixed(2)} across ${activeAssets.length} fixed asset(s)`,
    payloadSnapshot: JSON.stringify({
      voucherNo,
      fiscalYear,
      totalDepreciation: calc.totalDepreciation,
    }),
  });

  return {
    totalDepreciation: calc.totalDepreciation,
    state: {
      ...state,
      fixedAssets: updatedAssets,
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextVoucherSeqByFy: vchSeqResult.updated,
    },
  };
}

export function disposeFixedAsset(
  state: KoshLedgerState,
  input: {
    assetId: string;
    dateAd: string;
    disposalProceeds: number;
    paymentMethod?: 'CASH' | 'BANK_QR';
    reasonDetail: string;
    timestampIso?: string;
  }
): {
  state: KoshLedgerState;
  gainOrLoss: number; // positive = balancing charge / gain; negative = terminal deduction / loss
  poolDissolved: boolean;
} {
  const assets = state.fixedAssets ?? [];
  const target = assets.find((a) => a.id === input.assetId);
  if (!target) {
    throw new Error('Fixed Asset not found.');
  }
  if (target.isDisposed) {
    throw new Error(`Asset ${target.assetCode} is already disposed.`);
  }
  const proceeds = roundPaisa(Math.max(0, input.disposalProceeds));
  if (!input.reasonDetail.trim()) {
    throw new Error('Disposal reason is required for audit trail.');
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();

  const bookWdv = roundPaisa(Math.max(0, target.costBasis - target.accumulatedDepreciation));
  const gainOrLoss = roundPaisa(proceeds - bookWdv);
  const remainingInSamePool = assets.filter(
    (a) => !a.isDisposed && a.id !== target.id && a.pool === target.pool
  );
  const poolDissolved = remainingInSamePool.length === 0;

  const cashOrBankAcc = input.paymentMethod === 'CASH' ? '1010' : '1020';
  const jLines: JournalLine[] = [
    {
      accountCode: '1400',
      debit: 0,
      credit: target.costBasis,
      narration: `Derecognize cost of ${target.assetCode}`,
    },
  ];
  if (proceeds > 0) {
    jLines.push({
      accountCode: cashOrBankAcc,
      debit: proceeds,
      credit: 0,
      narration: `Disposal proceeds for ${target.assetCode}`,
    });
  }
  if (target.accumulatedDepreciation > 0) {
    jLines.push({
      accountCode: '1410',
      debit: target.accumulatedDepreciation,
      credit: 0,
      narration: `Clear accumulated depreciation on ${target.assetCode}`,
    });
  }
  if (gainOrLoss > 0) {
    jLines.push({
      accountCode: '4030',
      debit: 0,
      credit: gainOrLoss,
      narration: `Schedule 2 Balancing Charge / Disposal Gain (${target.assetCode})`,
    });
  } else if (gainOrLoss < 0) {
    jLines.push({
      accountCode: '5090',
      debit: Math.abs(gainOrLoss),
      credit: 0,
      narration: poolDissolved
        ? `Schedule 2 Pool ${target.pool} Dissolution Terminal Allowance (${target.assetCode})`
        : `Loss on Disposal of ${target.assetCode}`,
    });
  }
  assertBalancedJournal(jLines);

  const journal: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    sourceType: 'DEPRECIATION',
    sourceId: `DISP-${target.id}`,
    narration: `Disposed Fixed Asset ${target.assetCode} (${target.name}): Proceeds NPR ${proceeds.toFixed(2)}`,
    lines: jLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };

  const updatedAssets = assets.map((a) =>
    a.id === target.id
      ? {
          ...a,
          isDisposed: true,
          disposedDateAd: input.dateAd,
          disposedDateBs: bsParts.formatted,
          disposalProceeds: proceeds,
        }
      : a
  );

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'DISPOSE_FIXED_ASSET',
    entityType: 'FIXED_ASSET',
    entityRef: target.assetCode,
    actor: state.company.operatorName,
    summary: `Disposed ${target.assetCode} for NPR ${proceeds.toFixed(2)} (WDV ${bookWdv.toFixed(2)}, ${gainOrLoss >= 0 ? 'Gain' : 'Loss'} NPR ${Math.abs(gainOrLoss).toFixed(2)}${poolDissolved ? ', Pool Dissolved' : ''})`,
    payloadSnapshot: JSON.stringify({
      assetCode: target.assetCode,
      proceeds,
      bookWdv,
      gainOrLoss,
      poolDissolved,
      reason: input.reasonDetail,
    }),
  });

  return {
    gainOrLoss,
    poolDissolved,
    state: {
      ...state,
      fixedAssets: updatedAssets,
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextVoucherSeqByFy: vchSeqResult.updated,
    },
  };
}

export function recordBankRecon(
  state: KoshLedgerState,
  input: {
    dateAd: string;
    channel: BankReconEntry['channel'];
    referenceId: string;
    grossSettlement: number;
    mdrFee: number;
    linkedDocNo?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; reconEntry: BankReconEntry } {
  const gross = roundPaisa(input.grossSettlement);
  const mdr = roundPaisa(Math.max(0, input.mdrFee));
  if (gross <= 0 || mdr >= gross) {
    throw new Error('Gross settlement must exceed MDR fee and be greater than zero.');
  }
  const netCredited = roundPaisa(gross - mdr);
  const bsParts = adToBs(input.dateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const cleanRef =
    input.referenceId.trim() || `QR-${(state.bankReconEntries?.length ?? 0) + 1}`;
  if (
    (state.bankReconEntries ?? []).some(
      (e) =>
        e.channel === input.channel &&
        e.referenceId.trim().toLowerCase() === cleanRef.toLowerCase()
    )
  ) {
    throw new Error(
      `Duplicate reconciliation entry: ${input.channel} reference "${cleanRef}" is already logged.`
    );
  }
  const nowIso = input.timestampIso ?? new Date().toISOString();

  let nextJournalEntries = state.journalEntries;
  let nextVoucherMap = state.nextVoucherSeqByFy;
  let voucherNo: string | undefined;

  if (mdr > 0) {
    const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
    voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
    nextVoucherMap = vchSeqResult.updated;

    const jLines: JournalLine[] = [
      {
        accountCode: '5080',
        debit: mdr,
        credit: 0,
        narration: `${input.channel} MDR / gateway settlement fee (${cleanRef})`,
      },
      {
        accountCode: '1020',
        debit: 0,
        credit: mdr,
        narration: `Net bank clearing deduction for ${cleanRef}`,
      },
    ];
    assertBalancedJournal(jLines);

    nextJournalEntries = [
      {
        id: `je_${voucherNo}`,
        voucherNo,
        dateAd: input.dateAd,
        dateBs: bsParts.formatted,
        fiscalYear,
        sourceType: 'BANK_RECON',
        sourceId: cleanRef,
        narration: `Bank/QR Settlement Fee (${input.channel} Ref ${cleanRef})`,
        lines: jLines,
        createdAtIso: nowIso,
        createdBy: state.company.operatorName,
      },
      ...state.journalEntries,
    ];
  }

  const reconEntry: BankReconEntry = {
    id: `recon_${(state.bankReconEntries?.length ?? 0) + 1}_${cleanRef}`,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    channel: input.channel,
    referenceId: cleanRef,
    grossSettlement: gross,
    mdrFee: mdr,
    netCredited,
    matchedVoucherNo: voucherNo,
    linkedDocNo: input.linkedDocNo?.trim() || undefined,
  };

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'BANK_RECON',
    entityType: 'BANK',
    entityRef: reconEntry.referenceId,
    actor: state.company.operatorName,
    summary: `Reconciled ${input.channel} ${reconEntry.referenceId}: Net NPR ${netCredited.toFixed(2)} (MDR fee NPR ${mdr.toFixed(2)})`,
    payloadSnapshot: JSON.stringify(reconEntry),
  });

  return {
    reconEntry,
    state: {
      ...state,
      bankReconEntries: [reconEntry, ...(state.bankReconEntries ?? [])],
      journalEntries: nextJournalEntries,
      auditLogs,
      nextVoucherSeqByFy: nextVoucherMap,
    },
  };
}

export interface CashDrawerReconcileResult {
  state: KoshLedgerState;
  glCashBefore: number;
  physicalCashCount: number;
  variance: number;
  depositToBankAmount: number;
  closingCashInHand: number;
  voucherNo: string;
}

export function reconcileCashDrawer(
  state: KoshLedgerState,
  input: {
    dateAd: string;
    physicalCashCount: number;
    depositToBankAmount?: number;
    note?: string;
    timestampIso?: string;
  }
): CashDrawerReconcileResult {
  const physical = roundPaisa(input.physicalCashCount);
  const deposit = roundPaisa(Math.max(0, input.depositToBankAmount ?? 0));
  if (physical < 0) {
    throw new Error('Physical cash count cannot be negative.');
  }
  if (deposit > physical + 0.005) {
    throw new Error(
      `Bank deposit (NPR ${deposit.toFixed(2)}) cannot exceed counted physical cash (NPR ${physical.toFixed(2)}).`
    );
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const glCashBefore = roundPaisa(
    computeAccountLedger('1010', state.accounts, state.journalEntries).closingBalance
  );
  const variance = roundPaisa(physical - glCashBefore);

  if (Math.abs(variance) < 0.01 && deposit <= 0) {
    throw new Error('Physical cash already matches GL 1010 and no bank deposit was entered.');
  }

  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const cleanNote = input.note?.trim() || 'End-of-day physical cash drawer count';

  const jLines: JournalLine[] = [];
  if (variance < -0.005) {
    const shortage = Math.abs(variance);
    jLines.push(
      {
        accountCode: '5060',
        debit: shortage,
        credit: 0,
        narration: `Cash drawer shortage (${cleanNote})`,
      },
      {
        accountCode: '1010',
        debit: 0,
        credit: shortage,
        narration: `Adjust GL 1010 down to physical count`,
      }
    );
  } else if (variance > 0.005) {
    jLines.push(
      {
        accountCode: '1010',
        debit: variance,
        credit: 0,
        narration: `Adjust GL 1010 up to physical count`,
      },
      {
        accountCode: '5060',
        debit: 0,
        credit: variance,
        narration: `Cash drawer surplus (${cleanNote})`,
      }
    );
  }

  if (deposit > 0) {
    jLines.push(
      {
        accountCode: '1020',
        debit: deposit,
        credit: 0,
        narration: `Daily cash deposited to Bank (${cleanNote})`,
      },
      {
        accountCode: '1010',
        debit: 0,
        credit: deposit,
        narration: `Cash removed from drawer for bank deposit`,
      }
    );
  }

  assertBalancedJournal(jLines);

  const journal: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    sourceType: 'CASH_RECON',
    sourceId: `CASH-${bsParts.formatted}`,
    narration: `Cash Drawer Reconciliation (${bsParts.display})${deposit > 0 ? ` · Bank Deposit NPR ${deposit.toFixed(2)}` : ''}`,
    lines: jLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };

  const closingCashInHand = roundPaisa(physical - deposit);
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'RECONCILE_CASH',
    entityType: 'BANK',
    entityRef: voucherNo,
    actor: state.company.operatorName,
    summary: `Reconciled Cash Drawer: Count NPR ${physical.toFixed(2)} (Variance ${variance >= 0 ? '+' : ''}${variance.toFixed(2)}), Deposited NPR ${deposit.toFixed(2)} to Bank 1020`,
    payloadSnapshot: JSON.stringify({
      voucherNo,
      glCashBefore,
      physicalCashCount: physical,
      variance,
      depositToBankAmount: deposit,
      closingCashInHand,
      note: cleanNote,
    }),
  });

  return {
    glCashBefore,
    physicalCashCount: physical,
    variance,
    depositToBankAmount: deposit,
    closingCashInHand,
    voucherNo,
    state: {
      ...state,
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextVoucherSeqByFy: vchSeqResult.updated,
    },
  };
}
