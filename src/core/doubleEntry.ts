import { diffBsDays } from './bikramSambat';
import {
  Account,
  CreditNote,
  JournalEntry,
  JournalLine,
  KoshLedgerState,
  Party,
  PurchaseBill,
  PurchaseDebitNote,
  TaxInvoice,
  TdsCategoryCode,
  TdsRule,
  UdharoSettlement,
} from './types';

export const DEFAULT_NEPAL_ACCOUNTS: Account[] = [
  { code: '1010', name: 'Cash in Hand', nameNe: 'नगद मौज्दात', type: 'ASSET', normalBalance: 'DEBIT', isSystem: true },
  { code: '1020', name: 'Bank & QR Settlement', nameNe: 'बैंक तथा क्यूआर', type: 'ASSET', normalBalance: 'DEBIT', isSystem: true },
  { code: '1100', name: 'Accounts Receivable (Udharo)', nameNe: 'असामी उधारो लिनुपर्ने', type: 'ASSET', normalBalance: 'DEBIT', isSystem: true },
  { code: '1200', name: 'Input VAT Receivable', nameNe: 'खरिद भ्याट समायोजन', type: 'ASSET', normalBalance: 'DEBIT', isSystem: true },
  { code: '1300', name: 'Merchandise Inventory', nameNe: 'मौज्दात सामान', type: 'ASSET', normalBalance: 'DEBIT', isSystem: true },
  { code: '1400', name: 'Fixed Assets (Schedule 2)', nameNe: 'स्थिर सम्पत्ति', type: 'ASSET', normalBalance: 'DEBIT', isSystem: true },
  { code: '1410', name: 'Accumulated Depreciation', nameNe: 'संचित ह्रासकट्टी', type: 'ASSET', normalBalance: 'CREDIT', isSystem: true },

  { code: '2010', name: 'Accounts Payable (Suppliers)', nameNe: 'साहु तिर्नुपर्ने', type: 'LIABILITY', normalBalance: 'CREDIT', isSystem: true },
  { code: '2100', name: 'Output VAT Payable (13%)', nameNe: 'बिक्री भ्याट तिर्नुपर्ने', type: 'LIABILITY', normalBalance: 'CREDIT', isSystem: true },
  { code: '2200', name: 'TDS Payable to IRD', nameNe: 'टीडीएस दाखिला गर्नुपर्ने', type: 'LIABILITY', normalBalance: 'CREDIT', isSystem: true },
  { code: '2300', name: 'SSF / PF Payable', nameNe: 'सामाजिक सुरक्षा कोष तिर्नुपर्ने', type: 'LIABILITY', normalBalance: 'CREDIT', isSystem: true },

  { code: '3010', name: 'Owner Capital', nameNe: 'लगानी पूँजी', type: 'EQUITY', normalBalance: 'CREDIT', isSystem: true },
  { code: '3020', name: 'Retained Earnings', nameNe: 'संचित नाफा', type: 'EQUITY', normalBalance: 'CREDIT', isSystem: true },
  { code: '3030', name: 'Owner Drawings / Dividend', nameNe: 'लगानीकर्ता फिर्ता / लाभांश', type: 'EQUITY', normalBalance: 'DEBIT' },

  { code: '4010', name: 'Sales Revenue', nameNe: 'बिक्री आम्दानी', type: 'INCOME', normalBalance: 'CREDIT', isSystem: true },
  { code: '4020', name: 'Sales Returns (Credit Notes)', nameNe: 'बिक्री फिर्ता', type: 'INCOME', normalBalance: 'DEBIT', isSystem: true },
  { code: '4030', name: 'Asset Disposal Gain (Balancing Charge)', nameNe: 'सम्पत्ति बिक्री नाफा', type: 'INCOME', normalBalance: 'CREDIT', isSystem: true },

  { code: '5010', name: 'Cost of Goods Sold (COGS)', nameNe: 'बिक्री लागत', type: 'EXPENSE', normalBalance: 'DEBIT', isSystem: true },
  { code: '5020', name: 'Commercial Rent', nameNe: 'भाडा खर्च', type: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5030', name: 'Consultancy & Professional Fees', nameNe: 'परामर्श तथा सेवा शुल्क', type: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5040', name: 'Freight & Logistics', nameNe: 'ढुवानी खर्च', type: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5050', name: 'Staff Salaries & Utilities', nameNe: 'तलब तथा प्रशासनिक खर्च', type: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5060', name: 'Inventory Shrinkage & Wastage', nameNe: 'मौज्दात नोक्सानी तथा समायोजन', type: 'EXPENSE', normalBalance: 'DEBIT', isSystem: true },
  { code: '5070', name: 'Depreciation Expense (Sch. 2)', nameNe: 'ह्रासकट्टी खर्च', type: 'EXPENSE', normalBalance: 'DEBIT', isSystem: true },
  { code: '5080', name: 'Bank & QR Settlement Charges', nameNe: 'बैंक तथा क्यूआर सेवा शुल्क', type: 'EXPENSE', normalBalance: 'DEBIT', isSystem: true },
  { code: '5090', name: 'Asset Disposal Loss / Terminal Write-off', nameNe: 'सम्पत्ति बिक्री नोक्सानी', type: 'EXPENSE', normalBalance: 'DEBIT', isSystem: true },
];

export const NEPAL_TDS_RULES: Record<TdsCategoryCode, TdsRule> = {
  RENT_10: {
    code: 'RENT_10',
    label: 'Office / Shop Rent (10%)',
    ratePercent: 10,
    headingCode: '11131',
    description: 'House/commercial premises rent paid to resident lessor',
  },
  SERVICE_VAT_1_5: {
    code: 'SERVICE_VAT_1_5',
    label: 'Service Fee - VAT Registered (1.5%)',
    ratePercent: 1.5,
    headingCode: '11122',
    description: 'Consultancy or service fee paid to VAT-registered entity',
  },
  SERVICE_NON_VAT_15: {
    code: 'SERVICE_NON_VAT_15',
    label: 'Service Fee - Non-VAT / PAN Only (15%)',
    ratePercent: 15,
    headingCode: '11122',
    description: 'General service, commission, or consultancy without VAT invoice',
  },
  CONTRACT_1_5: {
    code: 'CONTRACT_1_5',
    label: 'Contract Payment > NPR 50,000 (1.5%)',
    ratePercent: 1.5,
    headingCode: '11123',
    description: 'Supply or works contract exceeding Rs. 50,000 in 10 days',
  },
  TRANSPORT_VAT_1_5: {
    code: 'TRANSPORT_VAT_1_5',
    label: 'Freight / Transport - VAT Registered (1.5%)',
    ratePercent: 1.5,
    headingCode: '11124',
    description: 'Goods transport or vehicle hire from VAT-registered carrier',
  },
  TRANSPORT_NON_VAT_2_5: {
    code: 'TRANSPORT_NON_VAT_2_5',
    label: 'Freight / Transport - Non-VAT (2.5%)',
    ratePercent: 2.5,
    headingCode: '11124',
    description: 'Transport service from non-VAT carrier',
  },
  DIVIDEND_5: {
    code: 'DIVIDEND_5',
    label: 'Dividend Distribution (5%)',
    ratePercent: 5,
    headingCode: '11132',
    description: 'Final withholding tax on resident company dividend',
  },
  WINDFALL_25: {
    code: 'WINDFALL_25',
    label: 'Windfall / Promotional Prize (25%)',
    ratePercent: 25,
    headingCode: '11134',
    description: 'Final withholding on prizes, lotteries, or promotional gifts',
  },
};

export function roundPaisa(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function assertFiniteAmount(value: number, label: string): number {
  if (!Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number (got ${String(value)}).`);
  }
  return value;
}

export function assertBalancedJournal(lines: JournalLine[]): { totalDebit: number; totalCredit: number } {
  if (!lines.length) {
    throw new Error('Journal entry must contain at least two lines.');
  }
  let debitCents = 0;
  let creditCents = 0;
  for (const line of lines) {
    if (line.debit < 0 || line.credit < 0) {
      throw new Error('Journal line debit and credit must be non-negative.');
    }
    if (line.debit > 0 && line.credit > 0) {
      throw new Error(`Account ${line.accountCode} cannot have both debit and credit on the same line.`);
    }
    debitCents += Math.round(line.debit * 100);
    creditCents += Math.round(line.credit * 100);
  }
  if (debitCents <= 0 || debitCents !== creditCents) {
    throw new Error(
      `Unbalanced double-entry journal: Debit ${(debitCents / 100).toFixed(2)} != Credit ${(creditCents / 100).toFixed(2)}`
    );
  }
  return {
    totalDebit: debitCents / 100,
    totalCredit: creditCents / 100,
  };
}

export function assertFiscalYearOpen(
  closedFiscalYears: { fiscalYear: string }[] | undefined,
  fiscalYear: string
): void {
  if (closedFiscalYears?.some((c) => c.fiscalYear === fiscalYear)) {
    throw new Error(
      `Fiscal Year ${fiscalYear} is closed and locked. Post transactions in the active fiscal year.`
    );
  }
}

export function calculateTdsBreakdown(params: {
  baseAmount: number;
  hasVatInvoice: boolean;
  tdsCategory: TdsCategoryCode | 'NONE';
}): {
  baseAmount: number;
  vatAmount: number;
  grossAmount: number;
  tdsRatePercent: number;
  tdsAmount: number;
  netPayable: number;
} {
  const base = roundPaisa(params.baseAmount);
  if (base <= 0) {
    throw new Error('Base purchase/expense amount must be greater than 0.');
  }
  const vatAmount = params.hasVatInvoice ? roundPaisa(base * 0.13) : 0;
  const grossAmount = roundPaisa(base + vatAmount);
  const rule = params.tdsCategory === 'NONE' ? null : NEPAL_TDS_RULES[params.tdsCategory];
  const tdsRatePercent = rule ? rule.ratePercent : 0;
  // In Nepal, TDS is always calculated on the base (excluding 13% VAT)
  const tdsAmount = roundPaisa(base * (tdsRatePercent / 100));
  const netPayable = roundPaisa(grossAmount - tdsAmount);

  return {
    baseAmount: base,
    vatAmount,
    grossAmount,
    tdsRatePercent,
    tdsAmount,
    netPayable,
  };
}

export interface TrialBalanceRow {
  accountCode: string;
  accountName: string;
  accountNameNe: string;
  accountType: Account['type'];
  totalDebit: number;
  totalCredit: number;
  netDebit: number;
  netCredit: number;
}

export interface TrialBalanceOptions {
  fiscalYear?: string;
  excludeClosingEntries?: boolean;
}

export function computeTrialBalance(
  accounts: Account[],
  journalEntries: JournalEntry[],
  options?: TrialBalanceOptions
): {
  rows: TrialBalanceRow[];
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
} {
  const totals = new Map<string, { debitCents: number; creditCents: number }>();
  for (const acc of accounts) {
    totals.set(acc.code, { debitCents: 0, creditCents: 0 });
  }

  for (const entry of journalEntries) {
    if (options?.fiscalYear && entry.fiscalYear !== options.fiscalYear) continue;
    if (options?.excludeClosingEntries && entry.sourceType === 'FISCAL_CLOSING') continue;
    for (const line of entry.lines) {
      const curr = totals.get(line.accountCode) ?? { debitCents: 0, creditCents: 0 };
      curr.debitCents += Math.round(line.debit * 100);
      curr.creditCents += Math.round(line.credit * 100);
      totals.set(line.accountCode, curr);
    }
  }

  const rows: TrialBalanceRow[] = [];
  let sumNetDebitCents = 0;
  let sumNetCreditCents = 0;

  for (const acc of accounts) {
    const t = totals.get(acc.code) ?? { debitCents: 0, creditCents: 0 };
    if (t.debitCents === 0 && t.creditCents === 0) continue;
    const diff = t.debitCents - t.creditCents;
    const netDebit = diff > 0 ? diff / 100 : 0;
    const netCredit = diff < 0 ? Math.abs(diff) / 100 : 0;
    sumNetDebitCents += diff > 0 ? diff : 0;
    sumNetCreditCents += diff < 0 ? Math.abs(diff) : 0;

    rows.push({
      accountCode: acc.code,
      accountName: acc.name,
      accountNameNe: acc.nameNe || acc.name,
      accountType: acc.type,
      totalDebit: t.debitCents / 100,
      totalCredit: t.creditCents / 100,
      netDebit,
      netCredit,
    });
  }

  return {
    rows,
    totalDebit: sumNetDebitCents / 100,
    totalCredit: sumNetCreditCents / 100,
    isBalanced: sumNetDebitCents === sumNetCreditCents,
  };
}

export interface FinancialSummary {
  totalRevenue: number;
  salesReturns: number;
  netSales: number;
  totalExpenses: number;
  netProfit: number;
  cashAndBank: number;
  receivablesUdharo: number;
  payablesSuppliers: number;
  outputVat: number;
  inputVat: number;
  netVatPayable: number;
  tdsPayable: number;
  ssfPayable: number;
  inventoryGlBalance: number;
  fixedAssetsNet: number;
}

export function computeFinancialSummary(
  accounts: Account[],
  journalEntries: JournalEntry[],
  purchases: PurchaseBill[],
  options?: TrialBalanceOptions
): FinancialSummary {
  const tb = computeTrialBalance(accounts, journalEntries, options);
  const byCode = new Map(tb.rows.map((r) => [r.accountCode, r]));

  const netBal = (code: string): number => {
    const row = byCode.get(code);
    if (!row) return 0;
    return roundPaisa(row.totalDebit - row.totalCredit);
  };

  const creditBal = (code: string): number => {
    const row = byCode.get(code);
    if (!row) return 0;
    return roundPaisa(row.totalCredit - row.totalDebit);
  };

  let totalRevenue = creditBal('4010');
  for (const row of tb.rows) {
    if (row.accountType === 'INCOME' && row.accountCode !== '4010' && row.accountCode !== '4020') {
      totalRevenue = roundPaisa(totalRevenue + (row.totalCredit - row.totalDebit));
    }
  }
  const salesReturns = netBal('4020');
  const netSales = roundPaisa(totalRevenue - salesReturns);

  let totalExpenses = 0;
  for (const row of tb.rows) {
    if (row.accountType === 'EXPENSE') {
      totalExpenses += row.totalDebit - row.totalCredit;
    }
  }
  totalExpenses = roundPaisa(totalExpenses);

  const outputVat = creditBal('2100');
  const inputVat = netBal('1200');
  const netVatPayable = roundPaisa(outputVat - inputVat);

  const tdsPayableFromBills = purchases
    .filter((p) => !p.tdsDeposited && p.tdsAmount > 0)
    .reduce((sum, p) => roundPaisa(sum + Math.max(0, p.tdsAmount - (p.tdsReversedAmount ?? 0))), 0);
  const tdsGl = creditBal('2200');

  return {
    totalRevenue,
    salesReturns,
    netSales,
    totalExpenses,
    netProfit: roundPaisa(netSales - totalExpenses),
    cashAndBank: roundPaisa(netBal('1010') + netBal('1020')),
    receivablesUdharo: netBal('1100'),
    payablesSuppliers: creditBal('2010'),
    outputVat,
    inputVat,
    netVatPayable,
    tdsPayable: tdsGl > 0 ? tdsGl : tdsPayableFromBills,
    ssfPayable: creditBal('2300'),
    inventoryGlBalance: netBal('1300'),
    fixedAssetsNet: roundPaisa(netBal('1400') + netBal('1410')),
  };
}

export interface BalanceSheetLine {
  code: string;
  name: string;
  nameNe: string;
  amount: number;
  isContra?: boolean;
}

export interface BalanceSheetReport {
  assets: BalanceSheetLine[];
  liabilities: BalanceSheetLine[];
  equity: BalanceSheetLine[];
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  isBalanced: boolean;
}

export function computeBalanceSheet(
  accounts: Account[],
  journalEntries: JournalEntry[],
  purchases: PurchaseBill[]
): BalanceSheetReport {
  const tb = computeTrialBalance(accounts, journalEntries);
  const summary = computeFinancialSummary(accounts, journalEntries, purchases);
  const rowMap = new Map(tb.rows.map((r) => [r.accountCode, r]));

  const assets: BalanceSheetLine[] = [];
  const liabilities: BalanceSheetLine[] = [];
  const equity: BalanceSheetLine[] = [];

  for (const acc of accounts) {
    const row = rowMap.get(acc.code);
    if (!row) continue;

    if (acc.type === 'ASSET') {
      const amount = roundPaisa(row.totalDebit - row.totalCredit);
      if (Math.abs(amount) > 0.001) {
        assets.push({
          code: acc.code,
          name: acc.name,
          nameNe: acc.nameNe,
          amount,
          isContra: acc.normalBalance === 'CREDIT',
        });
      }
    } else if (acc.type === 'LIABILITY') {
      const amount = roundPaisa(row.totalCredit - row.totalDebit);
      if (Math.abs(amount) > 0.001) {
        liabilities.push({
          code: acc.code,
          name: acc.name,
          nameNe: acc.nameNe,
          amount,
        });
      }
    } else if (acc.type === 'EQUITY') {
      const amount = roundPaisa(row.totalCredit - row.totalDebit);
      if (Math.abs(amount) > 0.001) {
        equity.push({
          code: acc.code,
          name: acc.name,
          nameNe: acc.nameNe,
          amount,
        });
      }
    }
  }

  equity.push({
    code: 'P&L',
    name: 'Current Period Net Profit / (Loss)',
    nameNe: 'चालु आव खुद नाफा / (नोक्सान)',
    amount: summary.netProfit,
  });

  const totalAssets = roundPaisa(assets.reduce((s, a) => s + a.amount, 0));
  const totalLiabilities = roundPaisa(liabilities.reduce((s, l) => s + l.amount, 0));
  const totalEquity = roundPaisa(equity.reduce((s, e) => s + e.amount, 0));
  const totalLiabilitiesAndEquity = roundPaisa(totalLiabilities + totalEquity);

  return {
    assets,
    liabilities,
    equity,
    totalAssets,
    totalLiabilities,
    totalEquity,
    totalLiabilitiesAndEquity,
    isBalanced: Math.round(totalAssets * 100) === Math.round(totalLiabilitiesAndEquity * 100),
  };
}

export interface PartyUdharoBalance {
  party: Party;
  receivableBalance: number;
  payableBalance: number;
  lastActivityBs: string;
}

export function computePartyBalances(
  parties: Party[],
  invoices: TaxInvoice[],
  creditNotes: CreditNote[],
  purchases: PurchaseBill[],
  settlements: UdharoSettlement[],
  debitNotes: PurchaseDebitNote[] = []
): PartyUdharoBalance[] {
  return parties.map((party) => {
    let recCents = 0;
    let payCents = 0;
    let lastActivityBs = '2083-04-01';

    for (const inv of invoices) {
      if (inv.partyId === party.id && inv.paymentMode === 'UDHARO_CREDIT') {
        recCents += Math.round(inv.totalAmount * 100);
        if (inv.dateBs > lastActivityBs) lastActivityBs = inv.dateBs;
      }
    }

    for (const cn of creditNotes) {
      if (cn.partyId === party.id) {
        const orig = invoices.find((i) => i.id === cn.originalInvoiceId);
        if (orig && orig.paymentMode === 'UDHARO_CREDIT') {
          recCents -= Math.round(cn.totalAmount * 100);
        }
        if (cn.dateBs > lastActivityBs) lastActivityBs = cn.dateBs;
      }
    }

    for (const p of purchases) {
      if (p.partyId === party.id && p.paymentStatus === 'PAYABLE') {
        payCents += Math.round(p.netPayable * 100);
        if (p.dateBs > lastActivityBs) lastActivityBs = p.dateBs;
      }
    }

    for (const dn of debitNotes) {
      if (dn.partyId === party.id) {
        const origPurchase = purchases.find((p) => p.id === dn.originalPurchaseId);
        if (origPurchase && origPurchase.paymentStatus === 'PAYABLE') {
          const payableReversed = roundPaisa(dn.totalAmount - (dn.reversedTdsAmount ?? 0));
          payCents -= Math.round(payableReversed * 100);
        }
        if (dn.dateBs > lastActivityBs) lastActivityBs = dn.dateBs;
      }
    }

    for (const s of settlements) {
      if (s.partyId === party.id) {
        if (s.direction === 'RECEIPT_FROM_CUSTOMER') {
          recCents -= Math.round(s.amount * 100);
        } else {
          payCents -= Math.round(s.amount * 100);
        }
        if (s.dateBs > lastActivityBs) lastActivityBs = s.dateBs;
      }
    }

    return {
      party,
      receivableBalance: recCents / 100,
      payableBalance: payCents / 100,
      lastActivityBs,
    };
  });
}

export interface UdharoAgingRow {
  party: Party;
  receivableTotal: number;
  rec0to30: number;
  rec31to60: number;
  rec61to90: number;
  rec90Plus: number;
  payableTotal: number;
  pay0to30: number;
  pay31to60: number;
  pay61to90: number;
  pay90Plus: number;
}

export function computeUdharoAging(
  state: KoshLedgerState,
  asOfBs: string
): UdharoAgingRow[] {
  return state.parties.map((party) => {
    // FIFO receivable buckets from oldest UDHARO_CREDIT invoice after CN + Receipts
    const creditInvs = state.invoices
      .filter((i) => i.partyId === party.id && i.paymentMode === 'UDHARO_CREDIT')
      .map((inv) => {
        const cnSum = state.creditNotes
          .filter((cn) => cn.originalInvoiceId === inv.id)
          .reduce((s, cn) => roundPaisa(s + cn.totalAmount), 0);
        return {
          dateBs: inv.dateBs,
          openAmount: roundPaisa(Math.max(0, inv.totalAmount - cnSum)),
        };
      })
      .filter((x) => x.openAmount > 0)
      .sort((a, b) => a.dateBs.localeCompare(b.dateBs));

    let receiptsRem = state.udharoSettlements
      .filter((s) => s.partyId === party.id && s.direction === 'RECEIPT_FROM_CUSTOMER')
      .reduce((sum, s) => roundPaisa(sum + s.amount), 0);

    let rec0to30 = 0;
    let rec31to60 = 0;
    let rec61to90 = 0;
    let rec90Plus = 0;

    for (const item of creditInvs) {
      const applied = Math.min(item.openAmount, receiptsRem);
      receiptsRem = roundPaisa(receiptsRem - applied);
      const rem = roundPaisa(item.openAmount - applied);
      if (rem <= 0) continue;
      const age = Math.max(0, diffBsDays(item.dateBs, asOfBs));
      if (age <= 30) rec0to30 = roundPaisa(rec0to30 + rem);
      else if (age <= 60) rec31to60 = roundPaisa(rec31to60 + rem);
      else if (age <= 90) rec61to90 = roundPaisa(rec61to90 + rem);
      else rec90Plus = roundPaisa(rec90Plus + rem);
    }

    // FIFO payable buckets from oldest PAYABLE purchase after DN + Payments
    const payableBills = state.purchases
      .filter((p) => p.partyId === party.id && p.paymentStatus === 'PAYABLE')
      .map((p) => {
        const dnSum = (state.debitNotes ?? [])
          .filter((dn) => dn.originalPurchaseId === p.id)
          .reduce((s, dn) => roundPaisa(s + dn.totalAmount - (dn.reversedTdsAmount ?? 0)), 0);
        return {
          dateBs: p.dateBs,
          openAmount: roundPaisa(Math.max(0, p.netPayable - dnSum)),
        };
      })
      .filter((x) => x.openAmount > 0)
      .sort((a, b) => a.dateBs.localeCompare(b.dateBs));

    let paymentsRem = state.udharoSettlements
      .filter((s) => s.partyId === party.id && s.direction === 'PAYMENT_TO_SUPPLIER')
      .reduce((sum, s) => roundPaisa(sum + s.amount), 0);

    let pay0to30 = 0;
    let pay31to60 = 0;
    let pay61to90 = 0;
    let pay90Plus = 0;

    for (const item of payableBills) {
      const applied = Math.min(item.openAmount, paymentsRem);
      paymentsRem = roundPaisa(paymentsRem - applied);
      const rem = roundPaisa(item.openAmount - applied);
      if (rem <= 0) continue;
      const age = Math.max(0, diffBsDays(item.dateBs, asOfBs));
      if (age <= 30) pay0to30 = roundPaisa(pay0to30 + rem);
      else if (age <= 60) pay31to60 = roundPaisa(pay31to60 + rem);
      else if (age <= 90) pay61to90 = roundPaisa(pay61to90 + rem);
      else pay90Plus = roundPaisa(pay90Plus + rem);
    }

    return {
      party,
      receivableTotal: roundPaisa(rec0to30 + rec31to60 + rec61to90 + rec90Plus),
      rec0to30,
      rec31to60,
      rec61to90,
      rec90Plus,
      payableTotal: roundPaisa(pay0to30 + pay31to60 + pay61to90 + pay90Plus),
      pay0to30,
      pay31to60,
      pay61to90,
      pay90Plus,
    };
  });
}

export interface PartyStatementRow {
  id: string;
  dateBs: string;
  dateAd: string;
  docNo: string;
  type: 'TAX_INVOICE' | 'CREDIT_NOTE' | 'PURCHASE_BILL' | 'DEBIT_NOTE' | 'SETTLEMENT';
  description: string;
  debitReceivableOrPayableChange: number;
  creditReceivableOrPayableChange: number;
  runningNetReceivable: number; // positive = customer owes us; negative = we owe supplier
}

export interface PartyStatement {
  rows: PartyStatementRow[];
  openingBalance: number;
  closingBalance: number;
}

export function computePartyStatement(partyId: string, state: KoshLedgerState): PartyStatement {
  const events: Array<{
    id: string;
    dateBs: string;
    dateAd: string;
    createdAtIso: string;
    docNo: string;
    type: PartyStatementRow['type'];
    description: string;
    deltaReceivable: number; // + increases customer due / reduces supplier payable
  }> = [];

  for (const inv of state.invoices) {
    if (inv.partyId !== partyId) continue;
    events.push({
      id: inv.id,
      dateBs: inv.dateBs,
      dateAd: inv.dateAd,
      createdAtIso: inv.createdAtIso,
      docNo: inv.billNo,
      type: 'TAX_INVOICE',
      description: `Sales Invoice (${inv.paymentMode})`,
      deltaReceivable: inv.paymentMode === 'UDHARO_CREDIT' ? inv.totalAmount : 0,
    });
  }

  for (const cn of state.creditNotes) {
    if (cn.partyId !== partyId) continue;
    const orig = state.invoices.find((i) => i.id === cn.originalInvoiceId);
    events.push({
      id: cn.id,
      dateBs: cn.dateBs,
      dateAd: cn.dateAd,
      createdAtIso: cn.createdAtIso,
      docNo: cn.creditNoteNo,
      type: 'CREDIT_NOTE',
      description: `Credit Note vs ${cn.originalBillNo} (${cn.reasonCode})`,
      deltaReceivable: orig?.paymentMode === 'UDHARO_CREDIT' ? -cn.totalAmount : 0,
    });
  }

  for (const pur of state.purchases) {
    if (pur.partyId !== partyId) continue;
    events.push({
      id: pur.id,
      dateBs: pur.dateBs,
      dateAd: pur.dateAd,
      createdAtIso: pur.createdAtIso,
      docNo: pur.billRefNo,
      type: 'PURCHASE_BILL',
      description: `Purchase Bill ${pur.supplierInvoiceNo} (${pur.paymentStatus})`,
      deltaReceivable: pur.paymentStatus === 'PAYABLE' ? -pur.netPayable : 0,
    });
  }

  for (const dn of state.debitNotes ?? []) {
    if (dn.partyId !== partyId) continue;
    const orig = state.purchases.find((p) => p.id === dn.originalPurchaseId);
    const payableReversed = roundPaisa(dn.totalAmount - (dn.reversedTdsAmount ?? 0));
    events.push({
      id: dn.id,
      dateBs: dn.dateBs,
      dateAd: dn.dateAd,
      createdAtIso: dn.createdAtIso,
      docNo: dn.debitNoteNo,
      type: 'DEBIT_NOTE',
      description: `Debit Note vs ${dn.originalBillRefNo}`,
      deltaReceivable: orig?.paymentStatus === 'PAYABLE' ? payableReversed : 0,
    });
  }

  for (const s of state.udharoSettlements) {
    if (s.partyId !== partyId) continue;
    events.push({
      id: s.id,
      dateBs: s.dateBs,
      dateAd: s.dateAd,
      createdAtIso: s.createdAtIso,
      docNo: s.receiptNo,
      type: 'SETTLEMENT',
      description: `${s.direction === 'RECEIPT_FROM_CUSTOMER' ? 'Receipt' : 'Payment'} via ${s.method}: ${s.referenceNote}`,
      deltaReceivable: s.direction === 'RECEIPT_FROM_CUSTOMER' ? -s.amount : s.amount,
    });
  }

  events.sort(
    (a, b) =>
      a.dateAd.localeCompare(b.dateAd) || a.createdAtIso.localeCompare(b.createdAtIso)
  );

  let running = 0;
  const rows = events.map((ev) => {
    running = roundPaisa(running + ev.deltaReceivable);
    return {
      id: ev.id,
      dateBs: ev.dateBs,
      dateAd: ev.dateAd,
      docNo: ev.docNo,
      type: ev.type,
      description: ev.description,
      debitReceivableOrPayableChange: ev.deltaReceivable > 0 ? ev.deltaReceivable : 0,
      creditReceivableOrPayableChange: ev.deltaReceivable < 0 ? Math.abs(ev.deltaReceivable) : 0,
      runningNetReceivable: running,
    };
  });
  return {
    rows,
    openingBalance: 0,
    closingBalance: rows.length ? rows[rows.length - 1].runningNetReceivable : 0,
  };
}

export interface AccountLedgerRow {
  entryId: string;
  voucherNo: string;
  dateBs: string;
  dateAd: string;
  sourceType: JournalEntry['sourceType'];
  narration: string;
  debit: number;
  credit: number;
  runningBalance: number; // positive = debit, negative = credit
}

export function computeAccountLedger(
  accountCode: string,
  accounts: Account[],
  journalEntries: JournalEntry[],
  fiscalYear?: string
): {
  account: Account | undefined;
  rows: AccountLedgerRow[];
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
} {
  const account = accounts.find((a) => a.code === accountCode);
  const sorted = journalEntries
    .filter((je) => je.lines.some((l) => l.accountCode === accountCode))
    .slice()
    .sort((a, b) => a.dateAd.localeCompare(b.dateAd) || a.createdAtIso.localeCompare(b.createdAtIso));
  const inScope = (je: JournalEntry) => !fiscalYear || je.fiscalYear === fiscalYear;

  let runningCents = 0;
  let openingCents = 0;
  let totalDebitCents = 0;
  let totalCreditCents = 0;
  const rows: AccountLedgerRow[] = [];
  let scopeStarted = false;

  for (const je of sorted) {
    if (!inScope(je)) {
      if (!scopeStarted) {
        for (const line of je.lines) {
          if (line.accountCode !== accountCode) continue;
          openingCents += Math.round(line.debit * 100) - Math.round(line.credit * 100);
        }
      }
      continue;
    }
    scopeStarted = true;
    for (const line of je.lines) {
      if (line.accountCode !== accountCode) continue;
      const dCents = Math.round(line.debit * 100);
      const cCents = Math.round(line.credit * 100);
      totalDebitCents += dCents;
      totalCreditCents += cCents;
      runningCents += dCents - cCents;
      rows.push({
        entryId: je.id,
        voucherNo: je.voucherNo,
        dateBs: je.dateBs,
        dateAd: je.dateAd,
        sourceType: je.sourceType,
        narration: line.narration || je.narration,
        debit: dCents / 100,
        credit: cCents / 100,
        runningBalance: (openingCents + runningCents) / 100,
      });
    }
  }

  return {
    account,
    rows,
    openingBalance: openingCents / 100,
    totalDebit: totalDebitCents / 100,
    totalCredit: totalCreditCents / 100,
    closingBalance: (openingCents + runningCents) / 100,
  };
}

export interface MonthlyVatMaskebariReport {
  fiscalYear: string;
  bsMonthPrefix: string | 'ALL';
  salesTaxable: number;
  salesExempt: number;
  outputVatGross: number;
  creditNotesTaxable: number;
  creditNotesVat: number;
  netTaxableSales: number;
  netOutputVat: number;
  purchasesTaxable: number;
  purchasesNonVatOrExempt: number;
  inputVatGross: number;
  debitNotesBaseVat: number;
  debitNotesVat: number;
  netTaxablePurchases: number;
  netInputVat: number;
  netVatPayable: number;
  invoiceCount: number;
  creditNoteCount: number;
  purchaseCount: number;
  debitNoteCount: number;
}

export function computeMonthlyVatMaskebari(
  state: KoshLedgerState,
  fiscalYear: string,
  bsMonthPrefix?: string
): MonthlyVatMaskebariReport {
  const matchPeriod = (fy: string, dateBs: string) =>
    fy === fiscalYear && (!bsMonthPrefix || bsMonthPrefix === 'ALL' || dateBs.startsWith(bsMonthPrefix));

  const invs = state.invoices.filter((i) => matchPeriod(i.fiscalYear, i.dateBs));
  const cns = state.creditNotes.filter((c) => matchPeriod(c.fiscalYear, c.dateBs));
  const purs = state.purchases.filter((p) => matchPeriod(p.fiscalYear, p.dateBs));
  const dns = (state.debitNotes ?? []).filter((d) => matchPeriod(d.fiscalYear, d.dateBs));

  const salesTaxable = roundPaisa(invs.reduce((s, i) => s + i.taxableAmount, 0));
  const salesExempt = roundPaisa(invs.reduce((s, i) => s + i.nonTaxableAmount, 0));
  const outputVatGross = roundPaisa(invs.reduce((s, i) => s + i.vatAmount, 0));

  const creditNotesTaxable = roundPaisa(cns.reduce((s, c) => s + c.taxableAmount, 0));
  const creditNotesExempt = roundPaisa(cns.reduce((s, c) => s + c.nonTaxableAmount, 0));
  const creditNotesVat = roundPaisa(cns.reduce((s, c) => s + c.vatAmount, 0));

  const netTaxableSales = roundPaisa(salesTaxable - creditNotesTaxable);
  const netOutputVat = roundPaisa(outputVatGross - creditNotesVat);

  const purchasesTaxable = roundPaisa(purs.filter((p) => p.vatAmount > 0).reduce((s, p) => s + p.baseAmount, 0));
  const purchasesNonVatOrExempt = roundPaisa(purs.filter((p) => p.vatAmount === 0).reduce((s, p) => s + p.baseAmount, 0));
  const inputVatGross = roundPaisa(purs.reduce((s, p) => s + p.vatAmount, 0));

  const debitNotesBaseVat = roundPaisa(dns.filter((d) => d.vatAmount > 0).reduce((s, d) => s + d.baseAmount, 0));
  const debitNotesVat = roundPaisa(dns.reduce((s, d) => s + d.vatAmount, 0));

  const netTaxablePurchases = roundPaisa(purchasesTaxable - debitNotesBaseVat);
  const netInputVat = roundPaisa(inputVatGross - debitNotesVat);
  const netVatPayable = roundPaisa(netOutputVat - netInputVat);

  return {
    fiscalYear,
    bsMonthPrefix: bsMonthPrefix || 'ALL',
    salesTaxable,
    salesExempt: roundPaisa(salesExempt - creditNotesExempt),
    outputVatGross,
    creditNotesTaxable,
    creditNotesVat,
    netTaxableSales,
    netOutputVat,
    purchasesTaxable,
    purchasesNonVatOrExempt,
    inputVatGross,
    debitNotesBaseVat,
    debitNotesVat,
    netTaxablePurchases,
    netInputVat,
    netVatPayable,
    invoiceCount: invs.length,
    creditNoteCount: cns.length,
    purchaseCount: purs.length,
    debitNoteCount: dns.length,
  };
}

export interface Annex13Row {
  panVatNo: string;
  partyName: string;
  type: 'CUSTOMER' | 'SUPPLIER';
  taxableSalesOrPurchase: number;
  exemptAmount: number;
  vatAmount: number;
  totalAmount: number;
  txCount: number;
}

export function buildAnnex13Summary(
  invoices: TaxInvoice[],
  creditNotes: CreditNote[],
  purchases: PurchaseBill[],
  debitNotes: PurchaseDebitNote[] = [],
  fiscalYear?: string
): Annex13Row[] {
  const inScope = (doc: { fiscalYear: string }) => !fiscalYear || doc.fiscalYear === fiscalYear;
  const map = new Map<string, Annex13Row>();

  for (const inv of invoices) {
    if (!inScope(inv)) continue;
    const key = `C::${inv.customerPan || inv.customerName}`;
    const row = map.get(key) ?? {
      panVatNo: inv.customerPan || 'Unregistered',
      partyName: inv.customerName,
      type: 'CUSTOMER' as const,
      taxableSalesOrPurchase: 0,
      exemptAmount: 0,
      vatAmount: 0,
      totalAmount: 0,
      txCount: 0,
    };
    row.taxableSalesOrPurchase = roundPaisa(row.taxableSalesOrPurchase + inv.taxableAmount);
    row.exemptAmount = roundPaisa(row.exemptAmount + inv.nonTaxableAmount);
    row.vatAmount = roundPaisa(row.vatAmount + inv.vatAmount);
    row.totalAmount = roundPaisa(row.totalAmount + inv.totalAmount);
    row.txCount += 1;
    map.set(key, row);
  }

  for (const cn of creditNotes) {
    if (!inScope(cn)) continue;
    const key = `C::${cn.customerPan || cn.customerName}`;
    const row = map.get(key);
    if (row) {
      row.taxableSalesOrPurchase = roundPaisa(row.taxableSalesOrPurchase - cn.taxableAmount);
      row.exemptAmount = roundPaisa(row.exemptAmount - cn.nonTaxableAmount);
      row.vatAmount = roundPaisa(row.vatAmount - cn.vatAmount);
      row.totalAmount = roundPaisa(row.totalAmount - cn.totalAmount);
    }
  }

  for (const p of purchases) {
    if (!inScope(p)) continue;
    const key = `S::${p.supplierPan || p.supplierName}`;
    const row = map.get(key) ?? {
      panVatNo: p.supplierPan || 'PAN-Only',
      partyName: p.supplierName,
      type: 'SUPPLIER' as const,
      taxableSalesOrPurchase: 0,
      exemptAmount: 0,
      vatAmount: 0,
      totalAmount: 0,
      txCount: 0,
    };
    if (p.vatAmount > 0) {
      row.taxableSalesOrPurchase = roundPaisa(row.taxableSalesOrPurchase + p.baseAmount);
      row.vatAmount = roundPaisa(row.vatAmount + p.vatAmount);
    } else {
      row.exemptAmount = roundPaisa(row.exemptAmount + p.baseAmount);
    }
    row.totalAmount = roundPaisa(row.totalAmount + p.grossAmount);
    row.txCount += 1;
    map.set(key, row);
  }

  for (const dn of debitNotes) {
    if (!inScope(dn)) continue;
    const key = `S::${dn.supplierPan || dn.supplierName}`;
    const row = map.get(key);
    if (row) {
      if (dn.vatAmount > 0) {
        row.taxableSalesOrPurchase = roundPaisa(row.taxableSalesOrPurchase - dn.baseAmount);
        row.vatAmount = roundPaisa(row.vatAmount - dn.vatAmount);
      } else {
        row.exemptAmount = roundPaisa(row.exemptAmount - dn.baseAmount);
      }
      row.totalAmount = roundPaisa(row.totalAmount - dn.totalAmount);
    }
  }

  return Array.from(map.values()).sort((a, b) => b.totalAmount - a.totalAmount);
}

export interface IrdSalesVatBookRow {
  id: string;
  dateBs: string;
  dateAd: string;
  documentType: 'TAX_INVOICE' | 'CREDIT_NOTE';
  billNo: string;
  customerName: string;
  customerPan: string;
  totalSales: number;
  nonTaxableSales: number;
  taxableSales: number;
  vatAmount: number;
  originalRef?: string;
  status: string;
}

export interface IrdSalesVatBook {
  fiscalYear: string;
  bsMonthPrefix: string | 'ALL';
  rows: IrdSalesVatBookRow[];
  totals: {
    totalSales: number;
    nonTaxableSales: number;
    taxableSales: number;
    vatAmount: number;
    invoiceCount: number;
    creditNoteCount: number;
  };
}

export function buildIrdSalesVatBook(
  invoices: TaxInvoice[],
  creditNotes: CreditNote[],
  fiscalYear?: string,
  bsMonthPrefix?: string
): IrdSalesVatBook {
  const matchPeriod = (fy: string, dateBs: string) =>
    (!fiscalYear || fiscalYear === 'ALL' || fy === fiscalYear) &&
    (!bsMonthPrefix || bsMonthPrefix === 'ALL' || dateBs.startsWith(bsMonthPrefix));

  const invRows: IrdSalesVatBookRow[] = invoices
    .filter((i) => matchPeriod(i.fiscalYear, i.dateBs))
    .map((inv) => ({
      id: inv.id,
      dateBs: inv.dateBs,
      dateAd: inv.dateAd,
      documentType: 'TAX_INVOICE',
      billNo: inv.billNo,
      customerName: inv.customerName,
      customerPan: inv.customerPan || '-',
      totalSales: inv.totalAmount,
      nonTaxableSales: inv.nonTaxableAmount,
      taxableSales: inv.taxableAmount,
      vatAmount: inv.vatAmount,
      status: inv.status,
    }));

  const cnRows: IrdSalesVatBookRow[] = creditNotes
    .filter((c) => matchPeriod(c.fiscalYear, c.dateBs))
    .map((cn) => ({
      id: cn.id,
      dateBs: cn.dateBs,
      dateAd: cn.dateAd,
      documentType: 'CREDIT_NOTE',
      billNo: cn.creditNoteNo,
      customerName: cn.customerName,
      customerPan: cn.customerPan || '-',
      totalSales: -cn.totalAmount,
      nonTaxableSales: -cn.nonTaxableAmount,
      taxableSales: -cn.taxableAmount,
      vatAmount: -cn.vatAmount,
      originalRef: cn.originalBillNo,
      status: 'CREDIT_NOTE',
    }));

  const rows = [...invRows, ...cnRows].sort(
    (a, b) => a.dateBs.localeCompare(b.dateBs) || a.billNo.localeCompare(b.billNo)
  );

  return {
    fiscalYear: fiscalYear || 'ALL',
    bsMonthPrefix: bsMonthPrefix || 'ALL',
    rows,
    totals: {
      totalSales: roundPaisa(rows.reduce((s, r) => s + r.totalSales, 0)),
      nonTaxableSales: roundPaisa(rows.reduce((s, r) => s + r.nonTaxableSales, 0)),
      taxableSales: roundPaisa(rows.reduce((s, r) => s + r.taxableSales, 0)),
      vatAmount: roundPaisa(rows.reduce((s, r) => s + r.vatAmount, 0)),
      invoiceCount: invRows.length,
      creditNoteCount: cnRows.length,
    },
  };
}

export interface IrdPurchaseVatBookRow {
  id: string;
  dateBs: string;
  dateAd: string;
  documentType: 'PURCHASE_BILL' | 'DEBIT_NOTE';
  internalRef: string;
  supplierInvoiceNo: string;
  supplierName: string;
  supplierPan: string;
  totalPurchase: number;
  nonTaxablePurchase: number;
  taxablePurchase: number;
  vatAmount: number;
  originalRef?: string;
}

export interface IrdPurchaseVatBook {
  fiscalYear: string;
  bsMonthPrefix: string | 'ALL';
  rows: IrdPurchaseVatBookRow[];
  totals: {
    totalPurchase: number;
    nonTaxablePurchase: number;
    taxablePurchase: number;
    vatAmount: number;
    purchaseCount: number;
    debitNoteCount: number;
  };
}

export function buildIrdPurchaseVatBook(
  purchases: PurchaseBill[],
  debitNotes: PurchaseDebitNote[] = [],
  fiscalYear?: string,
  bsMonthPrefix?: string
): IrdPurchaseVatBook {
  const matchPeriod = (fy: string, dateBs: string) =>
    (!fiscalYear || fiscalYear === 'ALL' || fy === fiscalYear) &&
    (!bsMonthPrefix || bsMonthPrefix === 'ALL' || dateBs.startsWith(bsMonthPrefix));

  const purRows: IrdPurchaseVatBookRow[] = purchases
    .filter((p) => matchPeriod(p.fiscalYear, p.dateBs))
    .map((p) => {
      const isTaxable = p.vatAmount > 0;
      return {
        id: p.id,
        dateBs: p.dateBs,
        dateAd: p.dateAd,
        documentType: 'PURCHASE_BILL',
        internalRef: p.billRefNo,
        supplierInvoiceNo: p.supplierInvoiceNo,
        supplierName: p.supplierName,
        supplierPan: p.supplierPan || '-',
        totalPurchase: p.grossAmount,
        nonTaxablePurchase: isTaxable ? 0 : p.baseAmount,
        taxablePurchase: isTaxable ? p.baseAmount : 0,
        vatAmount: p.vatAmount,
      };
    });

  const dnRows: IrdPurchaseVatBookRow[] = debitNotes
    .filter((dn) => matchPeriod(dn.fiscalYear, dn.dateBs))
    .map((dn) => {
      const isTaxable = dn.vatAmount > 0;
      return {
        id: dn.id,
        dateBs: dn.dateBs,
        dateAd: dn.dateAd,
        documentType: 'DEBIT_NOTE',
        internalRef: dn.debitNoteNo,
        supplierInvoiceNo: dn.originalBillRefNo,
        supplierName: dn.supplierName,
        supplierPan: dn.supplierPan || '-',
        totalPurchase: -dn.totalAmount,
        nonTaxablePurchase: isTaxable ? 0 : -dn.baseAmount,
        taxablePurchase: isTaxable ? -dn.baseAmount : 0,
        vatAmount: -dn.vatAmount,
        originalRef: dn.originalBillRefNo,
      };
    });

  const rows = [...purRows, ...dnRows].sort(
    (a, b) => a.dateBs.localeCompare(b.dateBs) || a.internalRef.localeCompare(b.internalRef)
  );

  return {
    fiscalYear: fiscalYear || 'ALL',
    bsMonthPrefix: bsMonthPrefix || 'ALL',
    rows,
    totals: {
      totalPurchase: roundPaisa(rows.reduce((s, r) => s + r.totalPurchase, 0)),
      nonTaxablePurchase: roundPaisa(rows.reduce((s, r) => s + r.nonTaxablePurchase, 0)),
      taxablePurchase: roundPaisa(rows.reduce((s, r) => s + r.taxablePurchase, 0)),
      vatAmount: roundPaisa(rows.reduce((s, r) => s + r.vatAmount, 0)),
      purchaseCount: purRows.length,
      debitNoteCount: dnRows.length,
    },
  };
}

