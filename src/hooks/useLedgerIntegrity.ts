import { useEffect, useMemo, useState } from 'react';
import { computeTrialBalance } from '../core/doubleEntry';
import { verifyAuditChain } from '../core/irdEngine';
import type { Account, AuditLogEntry, JournalEntry } from '../core/types';

export function useLedgerIntegrity(
  accounts: Account[],
  journalEntries: JournalEntry[],
  auditLogs: AuditLogEntry[]
) {
  const useBulkWorker = journalEntries.length > 250 || auditLogs.length > 250;
  const syncTb = useMemo(
    () => (useBulkWorker ? null : computeTrialBalance(accounts, journalEntries)),
    [useBulkWorker, accounts, journalEntries]
  );
  const syncAudit = useMemo(
    () => (useBulkWorker ? null : verifyAuditChain(auditLogs)),
    [useBulkWorker, auditLogs]
  );
  const [workerIntegrity, setWorkerIntegrity] = useState<{
    trialBalance: ReturnType<typeof computeTrialBalance>;
    auditCheck: ReturnType<typeof verifyAuditChain>;
  } | null>(null);

  useEffect(() => {
    if (!useBulkWorker) return;
    let cancelled = false;
    void import('../core/ledgerWorkerClient').then(({ runIntegrityCheckInWorker }) =>
      runIntegrityCheckInWorker(accounts, journalEntries, auditLogs).then((snap) => {
        if (!cancelled) setWorkerIntegrity(snap);
      })
    );
    return () => {
      cancelled = true;
    };
  }, [useBulkWorker, accounts, journalEntries, auditLogs]);

  const tb = syncTb ?? workerIntegrity?.trialBalance ?? {
    rows: [],
    totalDebit: 0,
    totalCredit: 0,
    isBalanced: true,
    difference: 0,
  };
  const auditCheck = syncAudit ?? workerIntegrity?.auditCheck ?? {
    valid: true,
    checkedCount: 0,
  };

  return { tb, auditCheck };
}
