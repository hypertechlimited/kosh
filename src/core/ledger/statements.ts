import { fromPaisa, toPaisa } from '../money';
import type { Account, JournalEntry, KoshLedgerState, PurchaseBill } from '../types';
import { roundPaisa } from './constantsAndGuards';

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
  fromDateAd?: string;
  toDateAd?: string;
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
    if (options?.fromDateAd && entry.dateAd < options.fromDateAd) continue;
    if (options?.toDateAd && entry.dateAd > options.toDateAd) continue;
    for (const line of entry.lines) {
      const curr = totals.get(line.accountCode) ?? { debitCents: 0, creditCents: 0 };
      curr.debitCents += toPaisa(line.debit, 'Journal debit');
      curr.creditCents += toPaisa(line.credit, 'Journal credit');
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
    isBalanced: toPaisa(totalAssets, 'Total assets') === toPaisa(totalLiabilitiesAndEquity, 'Total L+E'),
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

export interface AccountLedgerOptions {
  fiscalYear?: string;
  fromDateAd?: string;
  toDateAd?: string;
}

export function computeAccountLedger(
  accountCode: string,
  accounts: Account[],
  journalEntries: JournalEntry[],
  fiscalYearOrOptions?: string | AccountLedgerOptions
): {
  account: Account | undefined;
  openingBalance: number;
  rows: AccountLedgerRow[];
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
} {
  const opts: AccountLedgerOptions =
    typeof fiscalYearOrOptions === 'string'
      ? { fiscalYear: fiscalYearOrOptions }
      : (fiscalYearOrOptions ?? {});

  const account = accounts.find((a) => a.code === accountCode);
  const matching = journalEntries
    .filter(
      (je) =>
        (!opts.fiscalYear || je.fiscalYear === opts.fiscalYear) &&
        je.lines.some((l) => l.accountCode === accountCode)
    )
    .slice()
    .sort((a, b) => a.dateAd.localeCompare(b.dateAd) || a.createdAtIso.localeCompare(b.createdAtIso));

  let openingCents = 0;
  let runningCents = 0;
  let totalDebitCents = 0;
  let totalCreditCents = 0;
  const rows: AccountLedgerRow[] = [];

  for (const je of matching) {
    if (opts.toDateAd && je.dateAd > opts.toDateAd) continue;
    const isBeforeStart = Boolean(opts.fromDateAd && je.dateAd < opts.fromDateAd);
    for (const line of je.lines) {
      if (line.accountCode !== accountCode) continue;
      const dCents = toPaisa(line.debit, 'Ledger debit');
      const cCents = toPaisa(line.credit, 'Ledger credit');
      if (isBeforeStart) {
        openingCents += dCents - cCents;
        runningCents += dCents - cCents;
        continue;
      }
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
        debit: fromPaisa(dCents),
        credit: fromPaisa(cCents),
        runningBalance: fromPaisa(runningCents),
      });
    }
  }

  return {
    account,
    openingBalance: openingCents / 100,
    rows,
    totalDebit: totalDebitCents / 100,
    totalCredit: totalCreditCents / 100,
    closingBalance: runningCents / 100,
  };
}

export interface GeneralLedgerAccountSection {
  account: Account;
  openingBalance: number;
  rows: AccountLedgerRow[];
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
}

export interface GeneralLedgerReport {
  sections: GeneralLedgerAccountSection[];
  totalDebit: number;
  totalCredit: number;
  entryCount: number;
}

/**
 * Builds the complete account-by-account General Ledger with opening balances
 * strictly prior to `fromDateAd`, chronological running lines within range,
 * and reconciled period totals.
 */
export function buildGeneralLedgerReport(
  accounts: Account[],
  journalEntries: JournalEntry[],
  options?: AccountLedgerOptions
): GeneralLedgerReport {
  const sections: GeneralLedgerAccountSection[] = [];
  let totalDebitCents = 0;
  let totalCreditCents = 0;
  let entryCount = 0;

  const sortedAccounts = accounts.slice().sort((a, b) => a.code.localeCompare(b.code));
  for (const account of sortedAccounts) {
    const ledger = computeAccountLedger(account.code, accounts, journalEntries, options);
    if (ledger.rows.length === 0 && Math.abs(ledger.openingBalance) < 0.005) continue;
    sections.push({
      account,
      openingBalance: ledger.openingBalance,
      rows: ledger.rows,
      totalDebit: ledger.totalDebit,
      totalCredit: ledger.totalCredit,
      closingBalance: ledger.closingBalance,
    });
    totalDebitCents += toPaisa(ledger.totalDebit, 'GL total debit');
    totalCreditCents += toPaisa(ledger.totalCredit, 'GL total credit');
    entryCount += ledger.rows.length;
  }

  return {
    sections,
    totalDebit: totalDebitCents / 100,
    totalCredit: totalCreditCents / 100,
    entryCount,
  };
}

export type ProfitabilityTagDimension = 'salesman' | 'area' | 'projectTag';

export interface TagProfitabilityRow {
  tag: string;
  invoiceCount: number;
  creditNoteCount: number;
  netSalesRevenue: number;
  cogsAmount: number;
  grossProfit: number;
  marginPercent: number;
  grossBilledInclTax: number;
}

export function computeTagProfitability(
  state: Pick<KoshLedgerState, 'invoices' | 'creditNotes'>,
  dimension: ProfitabilityTagDimension,
  fiscalYear?: string
): TagProfitabilityRow[] {
  const buckets = new Map<
    string,
    {
      invoiceCount: number;
      creditNoteCount: number;
      netSalesRevenue: number;
      cogsAmount: number;
      grossBilledInclTax: number;
    }
  >();

  const ensureBucket = (tag: string) => {
    const existing = buckets.get(tag);
    if (existing) return existing;
    const created = {
      invoiceCount: 0,
      creditNoteCount: 0,
      netSalesRevenue: 0,
      cogsAmount: 0,
      grossBilledInclTax: 0,
    };
    buckets.set(tag, created);
    return created;
  };

  const invTagMap = new Map<string, string>();
  for (const inv of state.invoices) {
    if (fiscalYear && fiscalYear !== 'ALL' && inv.fiscalYear !== fiscalYear) continue;
    const rawTag = inv[dimension]?.trim() || '(Unassigned)';
    invTagMap.set(inv.id, rawTag);
    const b = ensureBucket(rawTag);
    const netRev = roundPaisa(
      inv.totalAmount -
        inv.vatAmount -
        (inv.exciseAmount ?? 0) -
        (inv.hstAmount ?? 0) -
        (inv.esfAmount ?? 0)
    );
    b.invoiceCount += 1;
    b.netSalesRevenue = roundPaisa(b.netSalesRevenue + netRev);
    b.cogsAmount = roundPaisa(b.cogsAmount + (inv.cogsAmount ?? 0));
    b.grossBilledInclTax = roundPaisa(b.grossBilledInclTax + inv.totalAmount);
  }

  for (const cn of state.creditNotes) {
    if (fiscalYear && fiscalYear !== 'ALL' && cn.fiscalYear !== fiscalYear) continue;
    const tag = invTagMap.get(cn.originalInvoiceId) ?? '(Unassigned)';
    const b = ensureBucket(tag);
    const cnNetRev = roundPaisa(
      cn.totalAmount -
        cn.vatAmount -
        (cn.exciseAmount ?? 0) -
        (cn.hstAmount ?? 0) -
        (cn.esfAmount ?? 0)
    );
    b.creditNoteCount += 1;
    b.netSalesRevenue = roundPaisa(b.netSalesRevenue - cnNetRev);
    b.cogsAmount = roundPaisa(b.cogsAmount - (cn.cogsReversed ?? 0));
    b.grossBilledInclTax = roundPaisa(b.grossBilledInclTax - cn.totalAmount);
  }

  return Array.from(buckets.entries())
    .map(([tag, b]) => {
      const grossProfit = roundPaisa(b.netSalesRevenue - b.cogsAmount);
      const marginPercent =
        b.netSalesRevenue > 0 ? Math.round((grossProfit / b.netSalesRevenue) * 1000) / 10 : 0;
      return {
        tag,
        invoiceCount: b.invoiceCount,
        creditNoteCount: b.creditNoteCount,
        netSalesRevenue: b.netSalesRevenue,
        cogsAmount: b.cogsAmount,
        grossProfit,
        marginPercent,
        grossBilledInclTax: b.grossBilledInclTax,
      };
    })
    .sort((a, b) => b.netSalesRevenue - a.netSalesRevenue);
}

