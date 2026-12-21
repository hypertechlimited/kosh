import type { Account, JournalEntry, PurchaseBill } from '../types';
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
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
} {
  const account = accounts.find((a) => a.code === accountCode);
  const filtered = journalEntries
    .filter((je) => (!fiscalYear || je.fiscalYear === fiscalYear) && je.lines.some((l) => l.accountCode === accountCode))
    .slice()
    .sort((a, b) => a.dateAd.localeCompare(b.dateAd) || a.createdAtIso.localeCompare(b.createdAtIso));

  let runningCents = 0;
  let totalDebitCents = 0;
  let totalCreditCents = 0;
  const rows: AccountLedgerRow[] = [];

  for (const je of filtered) {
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
        runningBalance: runningCents / 100,
      });
    }
  }

  return {
    account,
    rows,
    totalDebit: totalDebitCents / 100,
    totalCredit: totalCreditCents / 100,
    closingBalance: runningCents / 100,
  };
}
