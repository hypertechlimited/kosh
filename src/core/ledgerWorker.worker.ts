import { verifyAuditChain } from './ird/auditAndSeq';
import {
  buildGeneralLedgerReport,
  computeTrialBalance,
  type AccountLedgerOptions,
  type TrialBalanceOptions,
} from './ledger/statements';
import { aggregateAnnex13 } from './ledger/vatBooks';
import type {
  Account,
  AuditLogEntry,
  CreditNote,
  JournalEntry,
  PurchaseBill,
  PurchaseDebitNote,
  TaxInvoice,
} from './types';

export type LedgerWorkerRequest =
  | {
      id: number;
      kind: 'trialBalance';
      accounts: Account[];
      journalEntries: JournalEntry[];
      options?: TrialBalanceOptions;
    }
  | {
      id: number;
      kind: 'generalLedger';
      accounts: Account[];
      journalEntries: JournalEntry[];
      options?: AccountLedgerOptions;
    }
  | {
      id: number;
      kind: 'auditChain';
      logs: AuditLogEntry[];
    }
  | {
      id: number;
      kind: 'integrity';
      accounts: Account[];
      journalEntries: JournalEntry[];
      logs: AuditLogEntry[];
    }
  | {
      id: number;
      kind: 'annex13';
      invoices: TaxInvoice[];
      creditNotes: CreditNote[];
      purchases: PurchaseBill[];
      debitNotes: PurchaseDebitNote[];
    };

export type LedgerWorkerResponse =
  | { id: number; ok: true; kind: 'trialBalance'; data: ReturnType<typeof computeTrialBalance> }
  | { id: number; ok: true; kind: 'generalLedger'; data: ReturnType<typeof buildGeneralLedgerReport> }
  | { id: number; ok: true; kind: 'auditChain'; data: ReturnType<typeof verifyAuditChain> }
  | { id: number; ok: true; kind: 'annex13'; data: ReturnType<typeof aggregateAnnex13> }
  | {
      id: number;
      ok: true;
      kind: 'integrity';
      data: {
        trialBalance: ReturnType<typeof computeTrialBalance>;
        auditCheck: ReturnType<typeof verifyAuditChain>;
      };
    }
  | { id: number; ok: false; error: string };

const ctx = self as unknown as {
  onmessage: ((ev: MessageEvent<LedgerWorkerRequest>) => void) | null;
  postMessage: (msg: LedgerWorkerResponse) => void;
};

ctx.onmessage = (ev: MessageEvent<LedgerWorkerRequest>) => {
  const req = ev.data;
  try {
    if (req.kind === 'trialBalance') {
      ctx.postMessage({
        id: req.id,
        ok: true,
        kind: 'trialBalance',
        data: computeTrialBalance(req.accounts, req.journalEntries, req.options),
      });
    } else if (req.kind === 'generalLedger') {
      ctx.postMessage({
        id: req.id,
        ok: true,
        kind: 'generalLedger',
        data: buildGeneralLedgerReport(req.accounts, req.journalEntries, req.options),
      });
    } else if (req.kind === 'auditChain') {
      ctx.postMessage({
        id: req.id,
        ok: true,
        kind: 'auditChain',
        data: verifyAuditChain(req.logs),
      });
    } else if (req.kind === 'annex13') {
      ctx.postMessage({
        id: req.id,
        ok: true,
        kind: 'annex13',
        data: aggregateAnnex13(req.invoices, req.creditNotes, req.purchases, req.debitNotes),
      });
    } else {
      ctx.postMessage({
        id: req.id,
        ok: true,
        kind: 'integrity',
        data: {
          trialBalance: computeTrialBalance(req.accounts, req.journalEntries),
          auditCheck: verifyAuditChain(req.logs),
        },
      });
    }
  } catch (err) {
    ctx.postMessage({
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : 'Ledger worker computation failed',
    });
  }
};
