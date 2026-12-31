import { verifyAuditChain } from './ird/auditAndSeq';
import {
  buildGeneralLedgerReport,
  computeTrialBalance,
  type AccountLedgerOptions,
  type TrialBalanceOptions,
} from './ledger/statements';
import { aggregateAnnex13 } from './ledger/vatBooks';
import type { LedgerWorkerRequest, LedgerWorkerResponse } from './ledgerWorker.worker';
import type {
  Account,
  AuditLogEntry,
  CreditNote,
  JournalEntry,
  PurchaseBill,
  PurchaseDebitNote,
  TaxInvoice,
} from './types';

export interface LedgerIntegritySnapshot {
  trialBalance: ReturnType<typeof computeTrialBalance>;
  auditCheck: ReturnType<typeof verifyAuditChain>;
}

interface PendingJob {
  resolve: (value: LedgerWorkerResponse) => void;
  reject: (err: Error) => void;
}

let sharedWorker: Worker | null = null;
let workerUnavailable = false;
let nextRequestId = 1;
const pendingJobs = new Map<number, PendingJob>();

function getOrCreateWorker(): Worker | null {
  if (workerUnavailable || typeof Worker === 'undefined') return null;
  if (sharedWorker) return sharedWorker;
  try {
    const worker = new Worker(new URL('./ledgerWorker.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (ev: MessageEvent<LedgerWorkerResponse>) => {
      const msg = ev.data;
      const job = pendingJobs.get(msg.id);
      if (!job) return;
      pendingJobs.delete(msg.id);
      if (msg.ok) job.resolve(msg);
      else job.reject(new Error(msg.error));
    };
    worker.onerror = () => {
      workerUnavailable = true;
      for (const [, job] of pendingJobs) job.reject(new Error('Ledger worker crashed'));
      pendingJobs.clear();
      worker.terminate();
      sharedWorker = null;
    };
    sharedWorker = worker;
    return worker;
  } catch {
    workerUnavailable = true;
    return null;
  }
}

export function terminateLedgerWorker(): void {
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
  pendingJobs.clear();
}

function runSyncFallback(req: LedgerWorkerRequest): LedgerWorkerResponse {
  switch (req.kind) {
    case 'trialBalance':
      return { id: req.id, ok: true, kind: req.kind, data: computeTrialBalance(req.accounts, req.journalEntries, req.options) };
    case 'generalLedger':
      return { id: req.id, ok: true, kind: req.kind, data: buildGeneralLedgerReport(req.accounts, req.journalEntries, req.options) };
    case 'auditChain':
      return { id: req.id, ok: true, kind: req.kind, data: verifyAuditChain(req.logs) };
    case 'annex13':
      return {
        id: req.id,
        ok: true,
        kind: req.kind,
        data: aggregateAnnex13(req.invoices, req.creditNotes, req.purchases, req.debitNotes),
      };
    case 'integrity':
      return {
        id: req.id,
        ok: true,
        kind: req.kind,
        data: {
          trialBalance: computeTrialBalance(req.accounts, req.journalEntries),
          auditCheck: verifyAuditChain(req.logs),
        },
      };
  }
}

async function dispatch(req: LedgerWorkerRequest): Promise<LedgerWorkerResponse> {
  const worker = getOrCreateWorker();
  const res = worker
    ? await new Promise<LedgerWorkerResponse>((resolve, reject) => {
        pendingJobs.set(req.id, { resolve, reject });
        worker.postMessage(req);
      }).catch(() => runSyncFallback(req))
    : runSyncFallback(req);
  return res.ok && res.kind === req.kind ? res : runSyncFallback(req);
}

export async function runTrialBalanceInWorker(
  accounts: Account[],
  journalEntries: JournalEntry[],
  options?: TrialBalanceOptions
): Promise<ReturnType<typeof computeTrialBalance>> {
  const id = nextRequestId++;
  const res = await dispatch(
    options
      ? { id, kind: 'trialBalance', accounts, journalEntries, options }
      : { id, kind: 'trialBalance', accounts, journalEntries }
  );
  return res.ok && res.kind === 'trialBalance'
    ? res.data
    : computeTrialBalance(accounts, journalEntries, options);
}

export async function runGeneralLedgerInWorker(
  accounts: Account[],
  journalEntries: JournalEntry[],
  options?: AccountLedgerOptions
): Promise<ReturnType<typeof buildGeneralLedgerReport>> {
  const id = nextRequestId++;
  const res = await dispatch(
    options
      ? { id, kind: 'generalLedger', accounts, journalEntries, options }
      : { id, kind: 'generalLedger', accounts, journalEntries }
  );
  return res.ok && res.kind === 'generalLedger'
    ? res.data
    : buildGeneralLedgerReport(accounts, journalEntries, options);
}

export async function runAuditChainInWorker(
  logs: AuditLogEntry[]
): Promise<ReturnType<typeof verifyAuditChain>> {
  const res = await dispatch({ id: nextRequestId++, kind: 'auditChain', logs });
  return res.ok && res.kind === 'auditChain' ? res.data : verifyAuditChain(logs);
}

export async function runIntegrityCheckInWorker(
  accounts: Account[],
  journalEntries: JournalEntry[],
  logs: AuditLogEntry[]
): Promise<LedgerIntegritySnapshot> {
  const res = await dispatch({ id: nextRequestId++, kind: 'integrity', accounts, journalEntries, logs });
  return res.ok && res.kind === 'integrity'
    ? res.data
    : {
        trialBalance: computeTrialBalance(accounts, journalEntries),
        auditCheck: verifyAuditChain(logs),
      };
}

export async function runAnnex13InWorker(
  invoices: TaxInvoice[],
  creditNotes: CreditNote[],
  purchases: PurchaseBill[],
  debitNotes: PurchaseDebitNote[] = []
): Promise<ReturnType<typeof aggregateAnnex13>> {
  const res = await dispatch({
    id: nextRequestId++,
    kind: 'annex13',
    invoices,
    creditNotes,
    purchases,
    debitNotes,
  });
  return res.ok && res.kind === 'annex13'
    ? res.data
    : aggregateAnnex13(invoices, creditNotes, purchases, debitNotes);
}
