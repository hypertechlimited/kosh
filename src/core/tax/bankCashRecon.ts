import { adToBs, resolvePostingFiscalYear } from '../bikramSambat';
import {
  assertBalancedJournal,
  assertFiniteAmount,
  assertFiscalYearOpen,
  computeAccountLedger,
  roundPaisa,
} from '../doubleEntry';
import { appendAuditLog, nextSeq } from '../irdEngine';
import { ensurePaymentAccounts } from '../payments/channelsAndQr';
import type {
  BankReconEntry,
  JournalEntry,
  JournalLine,
  KoshLedgerState,
} from '../types';

export function recordBankRecon(
  state: KoshLedgerState,
  input: {
    dateAd: string;
    channel: BankReconEntry['channel'];
    referenceId: string;
    grossSettlement: number;
    mdrFee: number;
    linkedDocNo?: string;
    settleFromClearingAccount?: boolean;
    timestampIso?: string;
  }
): { state: KoshLedgerState; reconEntry: BankReconEntry } {
  const gross = roundPaisa(assertFiniteAmount(input.grossSettlement, 'Gross settlement amount'));
  const mdrRaw = assertFiniteAmount(input.mdrFee, 'MDR fee');
  if (mdrRaw < 0) {
    throw new Error('MDR fee cannot be negative.');
  }
  const mdr = roundPaisa(mdrRaw);
  if (gross <= 0 || mdr >= gross) {
    throw new Error('Gross settlement must exceed MDR fee and be greater than zero.');
  }
  const netCredited = roundPaisa(gross - mdr);
  const bsParts = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const reconSeq = nextSeq(
    state.nextBankReconSeqByFy,
    fiscalYear,
    (state.bankReconEntries?.length ?? 0) + 1
  );
  const cleanRef =
    input.referenceId.trim() || `QR-${fiscalYear.replace('/', '_')}-${reconSeq.seq}`;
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

  const useClearing =
    input.settleFromClearingAccount ??
    Boolean(state.company.useWalletClearingAccount && input.channel !== 'BANK_DEPOSIT');

  let nextAccounts = state.accounts;
  let nextJournalEntries = state.journalEntries;
  let nextVoucherMap = state.nextVoucherSeqByFy;
  let voucherNo: string | undefined;

  if (useClearing) {
    const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
    voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
    nextVoucherMap = vchSeqResult.updated;
    nextAccounts = ensurePaymentAccounts(state.accounts);

    const jLines: JournalLine[] = [
      {
        accountCode: '1020',
        debit: netCredited,
        credit: 0,
        narration: `Net settlement from ${input.channel} clearing (${cleanRef})`,
      },
      ...(mdr > 0
        ? [
            {
              accountCode: '5080',
              debit: mdr,
              credit: 0,
              narration: `${input.channel} MDR / gateway settlement fee (${cleanRef})`,
            },
          ]
        : []),
      {
        accountCode: '1025',
        debit: 0,
        credit: gross,
        narration: `Clear ${input.channel} wallet transit (${cleanRef})`,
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
        narration: `Wallet/QR Clearing Settlement (${input.channel} Ref ${cleanRef})`,
        lines: jLines,
        createdAtIso: nowIso,
        createdBy: state.company.operatorName,
      },
      ...state.journalEntries,
    ];
  } else if (mdr > 0) {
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
    id: `recon_${fiscalYear.replace('/', '_')}_${reconSeq.seq}_${cleanRef}`,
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
    summary: `Reconciled ${input.channel} ${reconEntry.referenceId}: Net NPR ${netCredited.toFixed(2)} (MDR fee NPR ${mdr.toFixed(2)})${useClearing ? ' via GL 1025 clearing' : ''}`,
    payloadSnapshot: JSON.stringify(reconEntry),
  });

  return {
    reconEntry,
    state: {
      ...state,
      accounts: nextAccounts,
      bankReconEntries: [reconEntry, ...(state.bankReconEntries ?? [])],
      journalEntries: nextJournalEntries,
      auditLogs,
      nextVoucherSeqByFy: nextVoucherMap,
      nextBankReconSeqByFy: reconSeq.updated,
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
  const physical = roundPaisa(assertFiniteAmount(input.physicalCashCount, 'Physical cash count'));
  const depositRaw = assertFiniteAmount(input.depositToBankAmount ?? 0, 'Bank deposit amount');
  if (depositRaw < 0) {
    throw new Error('Bank deposit amount cannot be negative.');
  }
  const deposit = roundPaisa(depositRaw);
  if (physical < 0) {
    throw new Error('Physical cash count cannot be negative.');
  }
  if (deposit > physical + 0.005) {
    throw new Error(
      `Bank deposit (NPR ${deposit.toFixed(2)}) cannot exceed counted physical cash (NPR ${physical.toFixed(2)}).`
    );
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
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
