import { adToBs, diffBsDays, resolvePostingFiscalYear } from '../bikramSambat';
import {
  assertBalancedJournal,
  assertFiniteAmount,
  assertFiscalYearOpen,
  roundPaisa,
} from '../doubleEntry';
import { appendAuditLog, nextSeq } from '../irdEngine';
import type {
  AdvanceDepositRecord,
  ChequePdcRecord,
  JournalEntry,
  KoshLedgerState,
  PaymentChannel,
} from '../types';
import { ensurePaymentAccounts } from './channelsAndQr';

// ---------------------------------------------------------------------------
// Post-Dated Cheque (PDC) Register & Bounce Reversal
// ---------------------------------------------------------------------------

export function recordPdcCheque(
  state: KoshLedgerState,
  input: {
    chequeNo: string;
    bankName: string;
    partyId: string;
    direction: 'RECEIVED' | 'ISSUED';
    issueDateAd: string;
    maturityDateAd: string;
    amount: number;
    linkedRef?: string;
    note?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; pdc: ChequePdcRecord } {
  const chequeNo = input.chequeNo.trim();
  const bankName = input.bankName.trim();
  if (!chequeNo) throw new Error('Cheque number is required.');
  if (!bankName) throw new Error('Bank name is required.');
  const amount = roundPaisa(assertFiniteAmount(input.amount, 'Cheque amount'));
  if (amount <= 0) throw new Error('Cheque amount must be greater than NPR 0.00.');

  const party = state.parties.find((p) => p.id === input.partyId);
  if (!party) throw new Error('Selected party does not exist.');

  const issueBs = adToBs(input.issueDateAd);
  const maturityBs = adToBs(input.maturityDateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, issueBs.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const vchSeq = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const pdcSeq = nextSeq(
    state.nextPdcSeqByFy,
    fiscalYear,
    (state.pdcCheques?.filter((c) => c.fiscalYear === fiscalYear).length ?? 0) + 1
  );
  const voucherNo = `JV-${fiscalYear}-${String(vchSeq.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const id = `pdc_${fiscalYear.replace('/', '_')}_${pdcSeq.seq}`;

  const pdc: ChequePdcRecord = {
    id,
    chequeNo,
    bankName,
    partyId: party.id,
    partyName: party.name,
    direction: input.direction,
    issueDateAd: input.issueDateAd,
    issueDateBs: issueBs.formatted,
    maturityDateAd: input.maturityDateAd,
    maturityDateBs: maturityBs.formatted,
    fiscalYear,
    amount,
    status: 'IN_HAND',
    linkedRef: input.linkedRef?.trim() || undefined,
    note: input.note?.trim() || undefined,
    voucherNo,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };

  const journalEntry: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd: input.issueDateAd,
    dateBs: issueBs.formatted,
    fiscalYear,
    sourceType: 'PDC_CHEQUE',
    sourceId: id,
    referenceNo: chequeNo,
    narration:
      input.direction === 'RECEIVED'
        ? `PDC received #${chequeNo} (${bankName}) from ${party.name} — matures ${maturityBs.formatted}`
        : `PDC issued #${chequeNo} (${bankName}) to ${party.name} — matures ${maturityBs.formatted}`,
    lines:
      input.direction === 'RECEIVED'
        ? [
            { accountCode: '1150', debit: amount, credit: 0, partyId: party.id, narration: `Cheque #${chequeNo}` },
            { accountCode: '1100', debit: 0, credit: amount, partyId: party.id, narration: `AR adjusted for PDC #${chequeNo}` },
          ]
        : [
            { accountCode: '2010', debit: amount, credit: 0, partyId: party.id, narration: `AP adjusted for PDC #${chequeNo}` },
            { accountCode: '2160', debit: 0, credit: amount, partyId: party.id, narration: `PDC issued #${chequeNo}` },
          ],
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };
  assertBalancedJournal(journalEntry.lines);

  const nextState: KoshLedgerState = {
    ...state,
    accounts: ensurePaymentAccounts(state.accounts),
    pdcCheques: [pdc, ...(state.pdcCheques ?? [])],
    journalEntries: [...state.journalEntries, journalEntry],
    nextVoucherSeqByFy: vchSeq.updated,
    nextPdcSeqByFy: pdcSeq.updated,
  };
  const auditLogs = appendAuditLog(nextState.auditLogs, {
    timestampIso: nowIso,
    dateBs: issueBs.formatted,
    action: 'RECORD_PDC',
    entityType: 'PDC',
    entityRef: chequeNo,
    actor: state.company.operatorName,
    summary: `${input.direction} PDC #${chequeNo} NPR ${amount.toFixed(2)} (${party.name})`,
    payloadSnapshot: JSON.stringify({ id, chequeNo, direction: input.direction, amount, maturityDateBs: maturityBs.formatted }),
  });

  return { state: { ...nextState, auditLogs }, pdc };
}

export function depositPdcCheque(
  state: KoshLedgerState,
  pdcId: string,
  dateAd: string,
  timestampIso?: string
): { state: KoshLedgerState; pdc: ChequePdcRecord } {
  const list = state.pdcCheques ?? [];
  const target = list.find((c) => c.id === pdcId);
  if (!target) throw new Error('Cheque record not found.');
  if (target.status !== 'IN_HAND') {
    throw new Error(`Only IN_HAND cheques can be deposited (current status: ${target.status}).`);
  }
  const bs = adToBs(dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bs.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const nowIso = timestampIso ?? new Date().toISOString();
  const updated: ChequePdcRecord = { ...target, status: 'DEPOSITED', updatedAtIso: nowIso };
  const nextState: KoshLedgerState = {
    ...state,
    pdcCheques: list.map((c) => (c.id === pdcId ? updated : c)),
  };
  return {
    state: {
      ...nextState,
      auditLogs: appendAuditLog(nextState.auditLogs, {
        timestampIso: nowIso,
        dateBs: bs.formatted,
        action: 'UPDATE_PDC_STATUS',
        entityType: 'PDC',
        entityRef: target.chequeNo,
        actor: state.company.operatorName,
        summary: `PDC #${target.chequeNo} marked DEPOSITED at bank`,
        payloadSnapshot: JSON.stringify({ id: pdcId, status: 'DEPOSITED', dateAd }),
      }),
    },
    pdc: updated,
  };
}

export function clearPdcCheque(
  state: KoshLedgerState,
  pdcId: string,
  dateAd: string,
  timestampIso?: string
): { state: KoshLedgerState; pdc: ChequePdcRecord } {
  const list = state.pdcCheques ?? [];
  const target = list.find((c) => c.id === pdcId);
  if (!target) throw new Error('Cheque record not found.');
  if (target.status !== 'IN_HAND' && target.status !== 'DEPOSITED') {
    throw new Error(`Cannot clear cheque in status ${target.status}.`);
  }
  const bs = adToBs(dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bs.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const vchSeq = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeq.seq).padStart(4, '0')}`;
  const nowIso = timestampIso ?? new Date().toISOString();

  const journalEntry: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd,
    dateBs: bs.formatted,
    fiscalYear,
    sourceType: 'PDC_CHEQUE',
    sourceId: target.id,
    referenceNo: target.chequeNo,
    narration: `PDC cleared #${target.chequeNo} (${target.bankName}) — ${target.partyName}`,
    lines:
      target.direction === 'RECEIVED'
        ? [
            { accountCode: '1020', debit: target.amount, credit: 0, partyId: target.partyId, narration: `Cheque cleared #${target.chequeNo}` },
            { accountCode: '1150', debit: 0, credit: target.amount, partyId: target.partyId, narration: `PDC receivable cleared #${target.chequeNo}` },
          ]
        : [
            { accountCode: '2160', debit: target.amount, credit: 0, partyId: target.partyId, narration: `PDC payable cleared #${target.chequeNo}` },
            { accountCode: '1020', debit: 0, credit: target.amount, partyId: target.partyId, narration: `Bank debited for cheque #${target.chequeNo}` },
          ],
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };
  assertBalancedJournal(journalEntry.lines);

  const updated: ChequePdcRecord = {
    ...target,
    status: 'CLEARED',
    clearedVoucherNo: voucherNo,
    updatedAtIso: nowIso,
  };
  const nextState: KoshLedgerState = {
    ...state,
    accounts: ensurePaymentAccounts(state.accounts),
    pdcCheques: list.map((c) => (c.id === pdcId ? updated : c)),
    journalEntries: [...state.journalEntries, journalEntry],
    nextVoucherSeqByFy: vchSeq.updated,
  };
  return {
    state: {
      ...nextState,
      auditLogs: appendAuditLog(nextState.auditLogs, {
        timestampIso: nowIso,
        dateBs: bs.formatted,
        action: 'UPDATE_PDC_STATUS',
        entityType: 'PDC',
        entityRef: target.chequeNo,
        actor: state.company.operatorName,
        summary: `PDC #${target.chequeNo} CLEARED NPR ${target.amount.toFixed(2)}`,
        payloadSnapshot: JSON.stringify({ id: pdcId, status: 'CLEARED', voucherNo }),
      }),
    },
    pdc: updated,
  };
}

export function bouncePdcCheque(
  state: KoshLedgerState,
  pdcId: string,
  dateAd: string,
  options?: { penaltyNpr?: number; reason?: string; timestampIso?: string }
): { state: KoshLedgerState; pdc: ChequePdcRecord } {
  const list = state.pdcCheques ?? [];
  const target = list.find((c) => c.id === pdcId);
  if (!target) throw new Error('Cheque record not found.');
  if (target.status !== 'IN_HAND' && target.status !== 'DEPOSITED') {
    throw new Error(`Cannot bounce cheque in status ${target.status}.`);
  }
  const penalty = roundPaisa(assertFiniteAmount(options?.penaltyNpr ?? 0, 'Bounce penalty'));
  if (penalty < 0) throw new Error('Bounce penalty cannot be negative.');

  const bs = adToBs(dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bs.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const vchSeq = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeq.seq).padStart(4, '0')}`;
  const nowIso = options?.timestampIso ?? new Date().toISOString();

  const lines =
    target.direction === 'RECEIVED'
      ? [
          {
            accountCode: '1100',
            debit: roundPaisa(target.amount + penalty),
            credit: 0,
            partyId: target.partyId,
            narration: `Cheque bounced #${target.chequeNo}${penalty > 0 ? ' (incl. bounce charge)' : ''}`,
          },
          {
            accountCode: '1150',
            debit: 0,
            credit: target.amount,
            partyId: target.partyId,
            narration: `Reversal of bounced PDC #${target.chequeNo}`,
          },
          ...(penalty > 0
            ? [
                {
                  accountCode: '1020',
                  debit: 0,
                  credit: penalty,
                  narration: `Bank bounce charge #${target.chequeNo}`,
                },
              ]
            : []),
        ]
      : [
          {
            accountCode: '2160',
            debit: target.amount,
            credit: 0,
            partyId: target.partyId,
            narration: `Reversal of bounced issued PDC #${target.chequeNo}`,
          },
          ...(penalty > 0
            ? [
                {
                  accountCode: '5090',
                  debit: penalty,
                  credit: 0,
                  narration: `Cheque bounce fee #${target.chequeNo}`,
                },
                {
                  accountCode: '1020',
                  debit: 0,
                  credit: penalty,
                  narration: `Bank fee debited for bounced cheque #${target.chequeNo}`,
                },
              ]
            : []),
          {
            accountCode: '2010',
            debit: 0,
            credit: target.amount,
            partyId: target.partyId,
            narration: `AP restored for bounced PDC #${target.chequeNo}`,
          },
        ];

  const hasBankFeeExpense =
    penalty > 0 && target.direction === 'ISSUED' && state.accounts.some((a) => a.code === '5090');
  const adjustedLines =
    penalty > 0 && target.direction === 'ISSUED' && !hasBankFeeExpense
      ? lines.map((l) => (l.accountCode === '5090' ? { ...l, accountCode: '5010' } : l))
      : lines;

  const journalEntry: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd,
    dateBs: bs.formatted,
    fiscalYear,
    sourceType: 'PDC_CHEQUE',
    sourceId: target.id,
    referenceNo: target.chequeNo,
    narration: `PDC BOUNCED #${target.chequeNo} (${options?.reason?.trim() || 'Dishonored by bank'})`,
    lines: adjustedLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };
  assertBalancedJournal(journalEntry.lines);

  const updated: ChequePdcRecord = {
    ...target,
    status: 'BOUNCED',
    bouncePenaltyNpr: penalty || undefined,
    bouncedVoucherNo: voucherNo,
    note: options?.reason?.trim() ? `${target.note ? `${target.note} · ` : ''}Bounced: ${options.reason.trim()}` : target.note,
    updatedAtIso: nowIso,
  };
  const nextState: KoshLedgerState = {
    ...state,
    accounts: ensurePaymentAccounts(state.accounts),
    pdcCheques: list.map((c) => (c.id === pdcId ? updated : c)),
    journalEntries: [...state.journalEntries, journalEntry],
    nextVoucherSeqByFy: vchSeq.updated,
  };
  return {
    state: {
      ...nextState,
      auditLogs: appendAuditLog(nextState.auditLogs, {
        timestampIso: nowIso,
        dateBs: bs.formatted,
        action: 'UPDATE_PDC_STATUS',
        entityType: 'PDC',
        entityRef: target.chequeNo,
        actor: state.company.operatorName,
        summary: `PDC #${target.chequeNo} BOUNCED (NPR ${target.amount.toFixed(2)}, penalty ${penalty.toFixed(2)})`,
        payloadSnapshot: JSON.stringify({ id: pdcId, status: 'BOUNCED', penalty, voucherNo }),
      }),
    },
    pdc: updated,
  };
}

export function getMaturingPdcCheques(
  state: KoshLedgerState,
  todayAd: string,
  withinDays = 7
): Array<ChequePdcRecord & { daysUntilMaturity: number }> {
  const todayBs = adToBs(todayAd).formatted;
  return (state.pdcCheques ?? [])
    .filter((c) => c.status === 'IN_HAND' || c.status === 'DEPOSITED')
    .map((c) => ({ ...c, daysUntilMaturity: diffBsDays(todayBs, c.maturityDateBs) }))
    .filter((c) => c.daysUntilMaturity <= withinDays)
    .sort((a, b) => a.daysUntilMaturity - b.daysUntilMaturity);
}

// ---------------------------------------------------------------------------
// Customer & Supplier Advance Deposits Ledger
// ---------------------------------------------------------------------------

export function recordAdvanceDeposit(
  state: KoshLedgerState,
  input: {
    dateAd: string;
    partyId: string;
    direction: 'CUSTOMER_ADVANCE' | 'SUPPLIER_ADVANCE';
    amount: number;
    channel: PaymentChannel;
    referenceId?: string;
    note?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; advance: AdvanceDepositRecord } {
  const amount = roundPaisa(assertFiniteAmount(input.amount, 'Advance deposit amount'));
  if (amount <= 0) throw new Error('Advance amount must be greater than NPR 0.00.');
  const party = state.parties.find((p) => p.id === input.partyId);
  if (!party) throw new Error('Selected party does not exist.');

  const bs = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bs.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const advSeq = nextSeq(state.nextAdvanceSeqByFy, fiscalYear);
  const vchSeq = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const advanceNo = `ADV-${fiscalYear}-${String(advSeq.seq).padStart(4, '0')}`;
  const voucherNo = `JV-${fiscalYear}-${String(vchSeq.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const cashOrBankAcct = input.channel === 'CASH' ? '1010' : '1020';

  const advance: AdvanceDepositRecord = {
    id: `adv_${fiscalYear.replace('/', '_')}_${advSeq.seq}`,
    advanceNo,
    direction: input.direction,
    partyId: party.id,
    partyName: party.name,
    dateAd: input.dateAd,
    dateBs: bs.formatted,
    fiscalYear,
    amount,
    appliedAmount: 0,
    remainingAmount: amount,
    channel: input.channel,
    referenceId: input.referenceId?.trim() || undefined,
    note: input.note?.trim() || undefined,
    status: 'OPEN',
    voucherNo,
    createdAtIso: nowIso,
  };

  const journalEntry: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd: input.dateAd,
    dateBs: bs.formatted,
    fiscalYear,
    sourceType: 'ADVANCE_DEPOSIT',
    sourceId: advance.id,
    referenceNo: advanceNo,
    narration:
      input.direction === 'CUSTOMER_ADVANCE'
        ? `Customer advance ${advanceNo} from ${party.name} via ${input.channel}`
        : `Supplier advance ${advanceNo} to ${party.name} via ${input.channel}`,
    lines:
      input.direction === 'CUSTOMER_ADVANCE'
        ? [
            { accountCode: cashOrBankAcct, debit: amount, credit: 0, partyId: party.id, narration: `Advance received ${advanceNo}` },
            { accountCode: '2150', debit: 0, credit: amount, partyId: party.id, narration: `Customer advance liability ${advanceNo}` },
          ]
        : [
            { accountCode: '1160', debit: amount, credit: 0, partyId: party.id, narration: `Supplier advance asset ${advanceNo}` },
            { accountCode: cashOrBankAcct, debit: 0, credit: amount, partyId: party.id, narration: `Advance paid ${advanceNo}` },
          ],
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };
  assertBalancedJournal(journalEntry.lines);

  const nextState: KoshLedgerState = {
    ...state,
    accounts: ensurePaymentAccounts(state.accounts),
    advances: [advance, ...(state.advances ?? [])],
    journalEntries: [...state.journalEntries, journalEntry],
    nextAdvanceSeqByFy: advSeq.updated,
    nextVoucherSeqByFy: vchSeq.updated,
  };
  return {
    state: {
      ...nextState,
      auditLogs: appendAuditLog(nextState.auditLogs, {
        timestampIso: nowIso,
        dateBs: bs.formatted,
        action: 'RECORD_ADVANCE',
        entityType: 'ADVANCE',
        entityRef: advanceNo,
        actor: state.company.operatorName,
        summary: `${input.direction} ${advanceNo} NPR ${amount.toFixed(2)} (${party.name})`,
        payloadSnapshot: JSON.stringify({ advanceNo, direction: input.direction, amount, channel: input.channel }),
      }),
    },
    advance,
  };
}

export function applyAdvanceDeposit(
  state: KoshLedgerState,
  input: {
    advanceId: string;
    dateAd: string;
    applyAmount: number;
    linkedRef?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; advance: AdvanceDepositRecord } {
  const list = state.advances ?? [];
  const target = list.find((a) => a.id === input.advanceId);
  if (!target) throw new Error('Advance deposit record not found.');
  const applyAmount = roundPaisa(assertFiniteAmount(input.applyAmount, 'Advance apply amount'));
  if (applyAmount <= 0) throw new Error('Apply amount must be greater than NPR 0.00.');
  if (applyAmount > target.remainingAmount + 0.01) {
    throw new Error(
      `Cannot apply NPR ${applyAmount.toFixed(2)} — only NPR ${target.remainingAmount.toFixed(2)} remains on ${target.advanceNo}.`
    );
  }
  const actualApply = Math.min(applyAmount, target.remainingAmount);
  const bs = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bs.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const vchSeq = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeq.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();

  const journalEntry: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd: input.dateAd,
    dateBs: bs.formatted,
    fiscalYear,
    sourceType: 'ADVANCE_DEPOSIT',
    sourceId: target.id,
    referenceNo: input.linkedRef?.trim() || target.advanceNo,
    narration: `Applied ${target.advanceNo} (NPR ${actualApply.toFixed(2)}) ${input.linkedRef ? `to ${input.linkedRef.trim()}` : ''}`,
    lines:
      target.direction === 'CUSTOMER_ADVANCE'
        ? [
            { accountCode: '2150', debit: actualApply, credit: 0, partyId: target.partyId, narration: `Release advance ${target.advanceNo}` },
            { accountCode: '1100', debit: 0, credit: actualApply, partyId: target.partyId, narration: `Offset customer AR ${input.linkedRef ?? ''}`.trim() },
          ]
        : [
            { accountCode: '2010', debit: actualApply, credit: 0, partyId: target.partyId, narration: `Offset supplier AP ${input.linkedRef ?? ''}`.trim() },
            { accountCode: '1160', debit: 0, credit: actualApply, partyId: target.partyId, narration: `Release supplier advance ${target.advanceNo}` },
          ],
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };
  assertBalancedJournal(journalEntry.lines);

  const nextApplied = roundPaisa(target.appliedAmount + actualApply);
  const nextRemaining = roundPaisa(Math.max(0, target.amount - nextApplied));
  const updated: AdvanceDepositRecord = {
    ...target,
    appliedAmount: nextApplied,
    remainingAmount: nextRemaining,
    status: nextRemaining <= 0 ? 'APPLIED' : 'PARTIALLY_APPLIED',
  };
  const nextState: KoshLedgerState = {
    ...state,
    accounts: ensurePaymentAccounts(state.accounts),
    advances: list.map((a) => (a.id === target.id ? updated : a)),
    journalEntries: [...state.journalEntries, journalEntry],
    nextVoucherSeqByFy: vchSeq.updated,
  };
  return {
    state: {
      ...nextState,
      auditLogs: appendAuditLog(nextState.auditLogs, {
        timestampIso: nowIso,
        dateBs: bs.formatted,
        action: 'APPLY_ADVANCE',
        entityType: 'ADVANCE',
        entityRef: target.advanceNo,
        actor: state.company.operatorName,
        summary: `Applied NPR ${actualApply.toFixed(2)} from ${target.advanceNo} (remaining NPR ${nextRemaining.toFixed(2)})`,
        payloadSnapshot: JSON.stringify({ advanceNo: target.advanceNo, actualApply, nextRemaining, linkedRef: input.linkedRef }),
      }),
    },
    advance: updated,
  };
}
