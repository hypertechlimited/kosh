import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileCheck2, RefreshCw, XCircle } from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import type {
  Account,
  Language,
  VerticalVoucherDraft,
  VerticalVoucherDraftStatus,
} from '../../core/types';
import { Button, DataTable, StatusLabel, type DataTableColumn } from '../ui';

interface VoucherDraftsPanelProps {
  drafts: VerticalVoucherDraft[];
  unproposedCount: number;
  accounts: Account[];
  language: Language;
  canPostDraft: boolean;
  onProposeDrafts: () => number;
  onApproveDraft: (draftId: string) => string;
  onDismissDraft: (draftId: string, reason?: string) => void;
}

const SOURCE_LABELS: Record<VerticalVoucherDraft['sourceEntityType'], { en: string; ne: string }> = {
  FUEL_SHIFT: { en: 'Fuel Shift', ne: 'इन्धन सिफ्ट' },
  RESTAURANT_ORDER: { en: 'Restaurant Order', ne: 'रेस्टुरेन्ट अर्डर' },
  PROJECT_COST: { en: 'Project Cost', ne: 'परियोजना खर्च' },
  PROJECT_MUSTER: { en: 'Site Muster', ne: 'साइट ज्याला' },
  DAILY_SERVICE: { en: 'Daily Service', ne: 'दैनिक सेवा' },
};

export const VoucherDraftsPanel: React.FC<VoucherDraftsPanelProps> = ({
  drafts,
  unproposedCount,
  accounts,
  language,
  canPostDraft,
  onProposeDrafts,
  onApproveDraft,
  onDismissDraft,
}) => {
  const [filter, setFilter] = useState<'ALL' | VerticalVoucherDraftStatus>('PENDING');
  const [errorMsg, setErrorMsg] = useState('');

  const accountNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of accounts) {
      map.set(acc.code, language === 'ne' && acc.nameNe ? acc.nameNe : acc.name);
    }
    return map;
  }, [accounts, language]);

  const lineColumns: DataTableColumn<{
    idx: number;
    accountCode: string;
    debit: number;
    credit: number;
    narration?: string;
  }>[] = useMemo(
    () => [
      {
        key: 'account',
        header: tx(language, 'Account', 'खाता'),
        primary: true,
        cell: (line) => (
          <span>
            <span className="font-mono text-ink-muted mr-1.5">{line.accountCode}</span>
            {accountNames.get(line.accountCode) ?? line.accountCode}
          </span>
        ),
      },
      {
        key: 'memo',
        header: tx(language, 'Memo', 'विवरण'),
        cell: (line) => line.narration ?? '—',
      },
      {
        key: 'debit',
        header: tx(language, 'Debit (Dr)', 'डेबिट'),
        align: 'right',
        mono: true,
        cell: (line) => (line.debit > 0 ? formatNpr(line.debit) : '—'),
      },
      {
        key: 'credit',
        header: tx(language, 'Credit (Cr)', 'क्रेडिट'),
        align: 'right',
        mono: true,
        cell: (line) => (line.credit > 0 ? formatNpr(line.credit) : '—'),
      },
    ],
    [accountNames, language]
  );

  const counts = useMemo(() => {
    let pending = 0;
    let posted = 0;
    let dismissed = 0;
    for (const d of drafts) {
      if (d.status === 'PENDING') pending += 1;
      else if (d.status === 'POSTED') posted += 1;
      else dismissed += 1;
    }
    return { pending, posted, dismissed, total: drafts.length };
  }, [drafts]);

  const visible = useMemo(() => {
    const base = filter === 'ALL' ? drafts : drafts.filter((d) => d.status === filter);
    return [...base].reverse();
  }, [drafts, filter]);

  const handleScan = () => {
    setErrorMsg('');
    try {
      onProposeDrafts();
      setFilter('PENDING');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tx(language, 'Could not propose drafts.', 'ड्राफ्ट तयार गर्न सकिएन।'));
    }
  };

  const handleApprove = (draftId: string) => {
    setErrorMsg('');
    try {
      onApproveDraft(draftId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tx(language, 'Could not post voucher.', 'भौचर पोस्ट गर्न सकिएन।'));
    }
  };

  const handleDismiss = (draftId: string) => {
    setErrorMsg('');
    try {
      onDismissDraft(draftId, 'Reviewed and skipped');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tx(language, 'Could not dismiss draft.', 'ड्राफ्ट हटाउन सकिएन।'));
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border-hairline bg-surface-panel p-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-ink-primary flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
            {tx(language, 'Propose → Review → Post GL Bridge', 'प्रस्ताव → समीक्षा → भौचर पोस्ट')}
          </h3>
          <p className="text-xs text-ink-muted mt-0.5">
            {tx(
              language,
              'Vertical records never auto-post. Generate balanced Dr = Cr drafts and explicitly approve each one into your sealed ledger.',
              'कुनै पनि अभिलेख स्वतः खातामा पोस्ट हुँदैन। पहिले सन्तुलित Dr = Cr ड्राफ्ट तयार गरी समीक्षापछि मात्र स्वीकृत गर्नुहोस्।'
            )}
          </p>
        </div>
        <Button
          size="sm"
          variant="primary"
          disabled={!canPostDraft}
          onClick={handleScan}
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          {unproposedCount > 0
            ? tx(language, `Scan & Propose (${unproposedCount})`, `ड्राफ्ट तयार (${unproposedCount})`)
            : tx(language, 'Scan & Propose Drafts', 'नयाँ ड्राफ्ट खोज्नुहोस्')}
        </Button>
      </div>

      {!canPostDraft ? (
        <div className="rounded-md border border-border-hairline bg-surface-muted px-3 py-2 text-xs text-ink-secondary">
          {tx(
            language,
            'Read-only queue for your role. Only Owner or Accountant (or roles granted VERTICAL_POST_DRAFT) can propose, approve, or dismiss GL vouchers.',
            'तपाईंको भूमिकाबाट केवल हेर्न मिल्छ। मालिक वा लेखापालले मात्र भौचर पोस्ट वा अस्वीकृत गर्न सक्छन्।'
          )}
        </div>
      ) : null}

      {errorMsg ? (
        <div role="alert" className="rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
          {errorMsg}
        </div>
      ) : null}

      {/* Compact summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {(
          [
            { key: 'PENDING' as const, label: tx(language, 'Pending Review', 'समीक्षा बाँकी'), count: counts.pending },
            { key: 'POSTED' as const, label: tx(language, 'Posted to GL', 'पोस्ट भएका'), count: counts.posted },
            { key: 'DISMISSED' as const, label: tx(language, 'Dismissed', 'अस्वीकृत'), count: counts.dismissed },
            { key: 'ALL' as const, label: tx(language, 'Total Drafts', 'जम्मा ड्राफ्ट'), count: counts.total },
          ]
        ).map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={() => setFilter(card.key)}
            aria-pressed={filter === card.key}
            className={`rounded-lg border p-3 text-left transition-colors ${
              filter === card.key
                ? 'border-slate-900 dark:border-slate-200 bg-surface-panel'
                : 'border-border-hairline bg-surface-panel hover:bg-surface-muted/60'
            }`}
          >
            <span className="block text-xs text-ink-muted">{card.label}</span>
            <span className="block text-lg font-semibold font-mono text-ink-primary mt-0.5 tabular-nums">
              {card.count}
            </span>
          </button>
        ))}
      </div>

      {/* Draft list */}
      {visible.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border-hairline bg-surface-panel p-8 text-center space-y-1.5">
          <p className="text-sm font-medium text-ink-primary">
            {tx(language, 'No draft vouchers in this view', 'यस सूचीमा ड्राफ्ट भौचर छैन')}
          </p>
          <p className="text-xs text-ink-muted">
            {unproposedCount > 0
              ? tx(
                  language,
                  `${unproposedCount} operational record(s) are ready to propose above.`,
                  `${unproposedCount} संचालन अभिलेख ड्राफ्ट बन्न तयार छन्।`
                )
              : tx(
                  language,
                  'Log a fuel shift, billed restaurant order, project cost, muster roll, or completed service record first.',
                  'पहिले इन्धन सिफ्ट, बिल भएको अर्डर, परियोजना खर्च वा पूरा भएको सेवा दर्ता गर्नुहोस्।'
                )}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((draft) => {
            const totalDr = draft.lines.reduce((s, l) => s + l.debit, 0);
            const totalCr = draft.lines.reduce((s, l) => s + l.credit, 0);
            const balanced = Math.abs(totalDr - totalCr) < 0.01;
            const srcLabel = SOURCE_LABELS[draft.sourceEntityType];
            return (
              <div
                key={draft.id}
                className="rounded-lg border border-border-hairline bg-surface-panel p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-ink-primary">{draft.draftNo}</span>
                      <span className="text-xs text-ink-muted">
                        {tx(language, srcLabel.en, srcLabel.ne)} · {draft.sourceEntityRef}
                      </span>
                      <span className="text-xs font-mono text-ink-muted">{draft.dateBs}</span>
                    </div>
                    <p className="text-sm font-medium text-ink-primary mt-0.5">{draft.narration}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusLabel
                      tone={
                        draft.status === 'POSTED'
                          ? 'positive'
                          : draft.status === 'DISMISSED'
                            ? 'neutral'
                            : 'caution'
                      }
                      showIcon
                    >
                      {draft.status === 'POSTED' && draft.postedVoucherNo
                        ? draft.postedVoucherNo
                        : draft.status === 'POSTED'
                          ? tx(language, 'Posted', 'पोस्ट भयो')
                          : draft.status === 'DISMISSED'
                            ? tx(language, 'Dismissed', 'अस्वीकृत')
                            : tx(language, 'Pending Review', 'समीक्षा बाँकी')}
                    </StatusLabel>
                  </div>
                </div>

                <DataTable
                  columns={lineColumns}
                  rows={draft.lines.map((line, idx) => ({ ...line, idx }))}
                  rowKey={(row) => `${draft.id}_${row.idx}`}
                  caption={tx(language, `Draft voucher ${draft.draftNo} lines`, `ड्राफ्ट भौचर ${draft.draftNo} विवरण`)}
                  emptyTitle={tx(language, 'No voucher lines', 'कुनै लाइन छैन')}
                  emptyDescription={tx(language, 'Balanced lines appear here.', 'सन्तुलित लाइन यहाँ देखिनेछ।')}
                />

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-ink-secondary">
                    <span>Dr/Cr: {formatNpr(draft.totalAmount)}</span>
                    <StatusLabel tone={balanced ? 'positive' : 'critical'} showIcon={false}>
                      {balanced
                        ? tx(language, 'Balanced (Dr = Cr)', 'सन्तुलित (Dr = Cr)')
                        : tx(language, 'Unbalanced', 'असन्तुलित')}
                    </StatusLabel>
                    {draft.reviewedBy ? (
                      <span className="text-ink-muted font-sans">
                        {tx(language, `By ${draft.reviewedBy}`, `${draft.reviewedBy} द्वारा`)}
                      </span>
                    ) : null}
                  </div>
                  {draft.status === 'PENDING' ? (
                    <div className="flex items-center gap-2">
                      <Button
                        size="xs"
                        variant="ghost"
                        disabled={!canPostDraft}
                        onClick={() => handleDismiss(draft.id)}
                      >
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        {tx(language, 'Dismiss', 'अस्वीकार')}
                      </Button>
                      <Button
                        size="xs"
                        variant="primary"
                        disabled={!canPostDraft || !balanced}
                        onClick={() => handleApprove(draft.id)}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        {tx(language, 'Approve & Post to GL', 'स्वीकृत गरी पोस्ट')}
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
