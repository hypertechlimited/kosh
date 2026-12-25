import {
  adToBs,
  bsToAd,
  getFiscalYearEndBsDate,
  getFiscalYearStartBsDate,
  getNepalFiscalYearFromBs,
  getNextNepalFiscalYear,
} from './bikramSambat';
import {
  assertBalancedJournal,
  assertFiscalYearOpen,
  computeBalanceSheet,
  computeFinancialSummary,
  computeTrialBalance,
  roundPaisa,
} from './doubleEntry';
import { appendAuditLog, nextSeq, verifyAuditChain } from './irdEngine';
import { fromPaisa, toPaisa } from './money';
import { getDefaultTaxRulePack } from './tax/taxRulePack';
import {
  ClosedFiscalYearRecord,
  JournalEntry,
  JournalLine,
  KoshLedgerState,
} from './types';

export interface ManualJournalLineInput {
  accountCode: string;
  debit: number;
  credit: number;
  partyId?: string;
  narration?: string;
}

export interface PostManualJournalInput {
  dateAd: string;
  narration: string;
  lines: ManualJournalLineInput[];
  timestampIso?: string;
}

export function postManualJournal(
  state: KoshLedgerState,
  input: PostManualJournalInput
): { state: KoshLedgerState; journal: JournalEntry } {
  const narration = input.narration.trim();
  if (!narration) {
    throw new Error('Journal narration / explanation is required.');
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const accountCodes = new Set(state.accounts.map((a) => a.code));
  const cleanLines: JournalLine[] = [];

  for (const raw of input.lines) {
    if (!Number.isFinite(raw.debit) || raw.debit < 0 || !Number.isFinite(raw.credit) || raw.credit < 0) {
      throw new Error(`Invalid negative or non-numeric amount for account ${raw.accountCode}.`);
    }
    const debit = roundPaisa(raw.debit);
    const credit = roundPaisa(raw.credit);
    if (debit === 0 && credit === 0) continue;

    if (!accountCodes.has(raw.accountCode)) {
      throw new Error(`Unknown Chart of Accounts code: ${raw.accountCode}`);
    }
    if (debit > 0 && credit > 0) {
      throw new Error(`Line for account ${raw.accountCode} cannot have both Debit and Credit.`);
    }

    cleanLines.push({
      accountCode: raw.accountCode,
      debit,
      credit,
      partyId: raw.partyId || undefined,
      narration: raw.narration?.trim() || undefined,
    });
  }

  if (cleanLines.length < 2) {
    throw new Error('Manual journal voucher requires at least 2 non-zero Debit/Credit lines.');
  }

  const totals = assertBalancedJournal(cleanLines);

  const vchSeq = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeq.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();

  const journal: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    sourceType: 'MANUAL_JOURNAL',
    sourceId: voucherNo,
    narration,
    lines: cleanLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'POST_MANUAL_JOURNAL',
    entityType: 'JOURNAL',
    entityRef: voucherNo,
    actor: state.company.operatorName,
    summary: `Posted Manual Journal ${voucherNo} (${narration}) · Dr/Cr NPR ${totals.totalDebit.toFixed(2)}`,
    payloadSnapshot: JSON.stringify({
      voucherNo,
      fiscalYear,
      narration,
      totalDebit: totals.totalDebit,
      lines: cleanLines,
    }),
  });

  return {
    journal,
    state: {
      ...state,
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextVoucherSeqByFy: vchSeq.updated,
    },
  };
}

export interface FiscalClosePreview {
  closingFiscalYear: string;
  nextFiscalYear: string;
  closingDateBs: string;
  closingDateAd: string;
  nextOpeningDateBs: string;
  nextOpeningDateAd: string;
  alreadyClosed: boolean;
  trialBalanceBalanced: boolean;
  balanceSheetBalanced: boolean;
  auditChainValid: boolean;
  pendingCbmsCount: number;
  netSales: number;
  totalExpenses: number;
  netProfitToTransfer: number;
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  canClose: boolean;
  blockerReason: string | null;
}

export function previewFiscalYearClose(state: KoshLedgerState): FiscalClosePreview {
  const closingFiscalYear = state.company.fiscalYear;
  const nextFiscalYear = getNextNepalFiscalYear(closingFiscalYear);
  const closingDateBs = getFiscalYearEndBsDate(closingFiscalYear);
  const closingDateAd = bsToAd(closingDateBs);
  const nextOpeningDateBs = getFiscalYearStartBsDate(nextFiscalYear);
  const nextOpeningDateAd = bsToAd(nextOpeningDateBs);

  const alreadyClosed = Boolean(
    state.closedFiscalYears?.some((c) => c.fiscalYear === closingFiscalYear)
  );
  const tb = computeTrialBalance(state.accounts, state.journalEntries);
  const bs = computeBalanceSheet(state.accounts, state.journalEntries, state.purchases);
  const summary = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);
  const auditCheck = verifyAuditChain(state.auditLogs);
  const pendingCbmsCount =
    state.invoices.filter((i) => i.cbmsStatus === 'PENDING_SYNC').length +
    state.creditNotes.filter((c) => c.cbmsStatus === 'PENDING_SYNC').length;

  let blockerReason: string | null = null;
  if (alreadyClosed) {
    blockerReason = `Fiscal Year ${closingFiscalYear} is already closed.`;
  } else if (!tb.isBalanced) {
    blockerReason = 'Trial Balance is unbalanced. Resolve ledger variance before closing.';
  } else if (!bs.isBalanced) {
    blockerReason = 'Balance Sheet equation Assets = Liabilities + Equity is unbalanced.';
  } else if (!auditCheck.valid) {
    blockerReason = 'SHA-256 audit chain integrity check failed.';
  }

  return {
    closingFiscalYear,
    nextFiscalYear,
    closingDateBs,
    closingDateAd,
    nextOpeningDateBs,
    nextOpeningDateAd,
    alreadyClosed,
    trialBalanceBalanced: tb.isBalanced,
    balanceSheetBalanced: bs.isBalanced,
    auditChainValid: auditCheck.valid,
    pendingCbmsCount,
    netSales: summary.netSales,
    totalExpenses: summary.totalExpenses,
    netProfitToTransfer: summary.netProfit,
    totalAssets: bs.totalAssets,
    totalLiabilities: bs.totalLiabilities,
    totalEquity: bs.totalEquity,
    canClose: blockerReason === null,
    blockerReason,
  };
}

export function closeFiscalYearAndRollover(
  state: KoshLedgerState,
  options?: {
    allowPendingCbms?: boolean;
    timestampIso?: string;
  }
): { state: KoshLedgerState; closedRecord: ClosedFiscalYearRecord; closingJournal: JournalEntry | null } {
  const preview = previewFiscalYearClose(state);
  if (!preview.canClose) {
    throw new Error(preview.blockerReason ?? 'Cannot close active fiscal year.');
  }
  if (preview.pendingCbmsCount > 0 && !options?.allowPendingCbms) {
    throw new Error(
      `${preview.pendingCbmsCount} offline CBMS document(s) pending sync. Sync CBMS or confirm closing with queued documents.`
    );
  }

  const nowIso = options?.timestampIso ?? new Date().toISOString();
  const tb = computeTrialBalance(state.accounts, state.journalEntries);

  const closingLines: JournalLine[] = [];
  let sumDebitsCents = 0;
  let sumCreditsCents = 0;

  for (const row of tb.rows) {
    if (row.accountType !== 'INCOME' && row.accountType !== 'EXPENSE') continue;
    const diffCents = toPaisa(row.totalDebit) - toPaisa(row.totalCredit);
    if (diffCents === 0) continue;

    if (diffCents > 0) {
      // Net debit (Expense or Sales Return 4020) -> credit to zero out
      closingLines.push({
        accountCode: row.accountCode,
        debit: 0,
        credit: fromPaisa(diffCents),
        narration: `FY ${preview.closingFiscalYear} closing transfer`,
      });
      sumCreditsCents += diffCents;
    } else {
      // Net credit (Sales Revenue 4010) -> debit to zero out
      const absCents = Math.abs(diffCents);
      closingLines.push({
        accountCode: row.accountCode,
        debit: absCents / 100,
        credit: 0,
        narration: `FY ${preview.closingFiscalYear} closing transfer`,
      });
      sumDebitsCents += absCents;
    }
  }

  const netProfitCents = sumDebitsCents - sumCreditsCents;
  if (netProfitCents > 0) {
    closingLines.push({
      accountCode: '3020',
      debit: 0,
      credit: netProfitCents / 100,
      narration: `Net Profit FY ${preview.closingFiscalYear} transferred to Retained Earnings`,
    });
  } else if (netProfitCents < 0) {
    closingLines.push({
      accountCode: '3020',
      debit: Math.abs(netProfitCents) / 100,
      credit: 0,
      narration: `Net Loss FY ${preview.closingFiscalYear} transferred to Retained Earnings`,
    });
  }

  let nextJournalEntries = state.journalEntries;
  let nextVoucherSeqByFy = { ...state.nextVoucherSeqByFy };
  let closingVoucherNo = `CLOSE-${preview.closingFiscalYear}-ZERO`;
  let closingJournal: JournalEntry | null = null;

  if (closingLines.length >= 2) {
    assertBalancedJournal(closingLines);
    const vchSeq = nextSeq(nextVoucherSeqByFy, preview.closingFiscalYear);
    closingVoucherNo = `JV-${preview.closingFiscalYear}-${String(vchSeq.seq).padStart(4, '0')}`;
    nextVoucherSeqByFy = vchSeq.updated;

    closingJournal = {
      id: `je_${closingVoucherNo}`,
      voucherNo: closingVoucherNo,
      dateAd: preview.closingDateAd,
      dateBs: preview.closingDateBs,
      fiscalYear: preview.closingFiscalYear,
      sourceType: 'FISCAL_CLOSING',
      sourceId: `FY-CLOSE-${preview.closingFiscalYear}`,
      narration: `Fiscal Year ${preview.closingFiscalYear} closing entry (P&L transferred to 3020 Retained Earnings)`,
      lines: closingLines,
      createdAtIso: nowIso,
      createdBy: state.company.operatorName,
    };
    nextJournalEntries = [closingJournal, ...nextJournalEntries];
  }

  const bsAfterClose = computeBalanceSheet(state.accounts, nextJournalEntries, state.purchases);

  const activePack = state.taxRulePack ?? getDefaultTaxRulePack(preview.closingFiscalYear);
  const closedRecord: ClosedFiscalYearRecord = {
    fiscalYear: preview.closingFiscalYear,
    nextFiscalYear: preview.nextFiscalYear,
    closedDateBs: preview.closingDateBs,
    closedDateAd: preview.closingDateAd,
    closingVoucherNo,
    netProfitTransferred: fromPaisa(netProfitCents),
    totalAssets: bsAfterClose.totalAssets,
    totalLiabilities: bsAfterClose.totalLiabilities,
    totalEquity: bsAfterClose.totalEquity,
    closedBy: state.company.operatorName,
    closedAtIso: nowIso,
    appliedTaxRulePack: {
      packId: activePack.packId,
      effectiveFy: activePack.effectiveFy,
      trustLevel: activePack.trustLevel ?? (state.taxRulePack ? 'CUSTOM_UNVERIFIED' : 'VERIFIED_BUILTIN'),
    },
  };

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: preview.closingDateBs,
    action: 'CLOSE_FISCAL_YEAR',
    entityType: 'FISCAL_YEAR',
    entityRef: preview.closingFiscalYear,
    actor: state.company.operatorName,
    summary: `Closed FY ${preview.closingFiscalYear} (${closingVoucherNo}) and rolled opening balances into FY ${preview.nextFiscalYear}`,
    payloadSnapshot: JSON.stringify(closedRecord),
  });

  const nextState: KoshLedgerState = {
    ...state,
    company: {
      ...state.company,
      fiscalYear: preview.nextFiscalYear,
      activeDateAd: preview.nextOpeningDateAd,
    },
    journalEntries: nextJournalEntries,
    closedFiscalYears: [closedRecord, ...(state.closedFiscalYears ?? [])],
    auditLogs,
    nextInvoiceSeqByFy: {
      ...state.nextInvoiceSeqByFy,
      [preview.nextFiscalYear]: state.nextInvoiceSeqByFy[preview.nextFiscalYear] ?? 1,
    },
    nextCreditNoteSeqByFy: {
      ...state.nextCreditNoteSeqByFy,
      [preview.nextFiscalYear]: state.nextCreditNoteSeqByFy[preview.nextFiscalYear] ?? 1,
    },
    nextDebitNoteSeqByFy: {
      ...state.nextDebitNoteSeqByFy,
      [preview.nextFiscalYear]: state.nextDebitNoteSeqByFy[preview.nextFiscalYear] ?? 1,
    },
    nextVoucherSeqByFy: {
      ...nextVoucherSeqByFy,
      [preview.nextFiscalYear]: nextVoucherSeqByFy[preview.nextFiscalYear] ?? 1,
    },
  };

  return { state: nextState, closedRecord, closingJournal };
}
