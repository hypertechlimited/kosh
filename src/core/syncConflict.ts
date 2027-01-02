/**
 * Deterministic Sync Conflict Descriptor & Comparison Helpers.
 * Powers the interactive side-by-side Conflict Resolution Sheet so operators
 * never have to blindly overwrite local or remote accounting records.
 */
import type { KoshLedgerState } from './types';

export type SyncConflictSource = 'LOCAL_TAB' | 'CLOUD_REVISION';

export interface LedgerSnapshotMetrics {
  readonly label: string;
  readonly revision: number | null;
  readonly companyName: string;
  readonly fiscalYear: string;
  readonly invoiceCount: number;
  readonly purchaseCount: number;
  readonly journalCount: number;
  readonly creditNoteCount: number;
  readonly partyCount: number;
  readonly latestBillNo: string;
  readonly latestAuditSeq: number;
  readonly lastUpdatedLabel: string;
}

export interface SyncConflictComparison {
  readonly source: SyncConflictSource;
  readonly local: LedgerSnapshotMetrics;
  readonly remote: LedgerSnapshotMetrics | null;
  readonly remoteRevision: number | null;
  readonly remoteUpdatedLabel: string;
  readonly invoiceDelta: number | null;
  readonly journalDelta: number | null;
  readonly remoteIsAheadByRevision: boolean;
  readonly summaryText: string;
}

export function extractLedgerSnapshotMetrics(
  state: KoshLedgerState,
  label: string,
  revision: number | null,
  lastUpdatedLabel: string
): LedgerSnapshotMetrics {
  const sortedBills = [...state.invoices]
    .map((i) => i.billNo)
    .filter(Boolean)
    .sort();
  const latestAuditSeq = state.auditLogs.reduce(
    (max, entry) => (entry.seq > max ? entry.seq : max),
    0
  );
  return {
    label,
    revision,
    companyName: state.company.legalName || state.company.tradeName || 'Workspace',
    fiscalYear: state.company.fiscalYear,
    invoiceCount: state.invoices.length,
    purchaseCount: state.purchases.length,
    journalCount: state.journalEntries.length,
    creditNoteCount: state.creditNotes.length,
    partyCount: state.parties.length,
    latestBillNo: sortedBills[sortedBills.length - 1] ?? '—',
    latestAuditSeq,
    lastUpdatedLabel,
  };
}

export function buildSyncConflictComparison(params: {
  source: SyncConflictSource;
  localState: KoshLedgerState;
  localRevision: number | null;
  localUpdatedLabel?: string;
  remoteState?: KoshLedgerState | null;
  remoteRevision?: number | null;
  remoteUpdatedLabel?: string;
  fallbackMessage?: string;
}): SyncConflictComparison {
  const local = extractLedgerSnapshotMetrics(
    params.localState,
    'This Device',
    params.localRevision,
    params.localUpdatedLabel ?? params.localState.company.activeDateAd ?? ''
  );

  const remote = params.remoteState
    ? extractLedgerSnapshotMetrics(
        params.remoteState,
        params.source === 'CLOUD_REVISION' ? 'Cloud Copy' : 'Other Tab',
        params.remoteRevision ?? null,
        params.remoteUpdatedLabel ?? params.remoteState.company.activeDateAd ?? ''
      )
    : null;

  const remoteRev = params.remoteRevision ?? null;
  const remoteUpdated = params.remoteUpdatedLabel ?? '';
  const invoiceDelta = remote ? remote.invoiceCount - local.invoiceCount : null;
  const journalDelta = remote ? remote.journalCount - local.journalCount : null;
  const remoteIsAheadByRevision =
    remoteRev !== null && params.localRevision !== null
      ? remoteRev > params.localRevision
      : false;

  let summaryText = params.fallbackMessage ?? 'Another session updated this workspace.';
  if (remote) {
    const invNote =
      invoiceDelta === 0
        ? 'same invoice count'
        : invoiceDelta !== null && invoiceDelta > 0
          ? `+${invoiceDelta} invoice(s) on remote`
          : `${Math.abs(invoiceDelta ?? 0)} more invoice(s) on this device`;
    summaryText = `${remote.label} is at rev ${remote.revision ?? '—'} vs local rev ${local.revision ?? '—'} (${invNote}).`;
  } else if (params.source === 'CLOUD_REVISION' && remoteRev !== null) {
    summaryText = `Kosh Cloud is at encrypted rev ${remoteRev} while this device based its upload on rev ${local.revision ?? '—'}.`;
  }

  return {
    source: params.source,
    local,
    remote,
    remoteRevision: remoteRev,
    remoteUpdatedLabel: remoteUpdated,
    invoiceDelta,
    journalDelta,
    remoteIsAheadByRevision,
    summaryText,
  };
}
