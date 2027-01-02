import React from 'react';
import { AlertTriangle, Download, RefreshCw } from 'lucide-react';
import { tx } from '../../core/i18n';
import type { SyncConflictComparison } from '../../core/syncConflict';
import type { Language } from '../../core/types';
import { Button, Modal, StatusLabel } from '../ui';

export interface SyncConflictModalProps {
  open: boolean;
  onClose: () => void;
  language: Language;
  comparison: SyncConflictComparison;
  onExportSafetyCopy: () => void;
  onPullLatest: () => void;
}

export const SyncConflictModal: React.FC<SyncConflictModalProps> = ({
  open,
  onClose,
  language,
  comparison,
  onExportSafetyCopy,
  onPullLatest,
}) => {
  const { local, remote } = comparison;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tx(language, 'Resolve Sync Conflict', 'सिङ्क टकराव समाधान')}
      size="md"
    >
      <div className="space-y-4 text-xs">
        <div className="p-3 rounded-md border bg-status-caution-soft border-status-caution-border text-status-caution flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <p>{comparison.summaryText}</p>
        </div>

        <div className={`grid gap-3 ${remote || comparison.source === 'CLOUD_REVISION' ? 'sm:grid-cols-2' : 'grid-cols-1'}`}>
          <div className="p-3.5 rounded-md border border-border-hairline bg-surface-muted space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-ink-primary">
                {tx(language, local.label, 'यो यन्त्र')}
              </p>
              <StatusLabel tone="neutral" showIcon={false}>
                rev {local.revision ?? '—'}
              </StatusLabel>
            </div>
            <dl className="space-y-1 font-mono tabular-nums text-ink-secondary">
              <div className="flex justify-between gap-2">
                <dt>{tx(language, 'Invoices', 'बीजक')}</dt>
                <dd className="text-ink-primary">{local.invoiceCount}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>{tx(language, 'Purchases', 'खरिद')}</dt>
                <dd className="text-ink-primary">{local.purchaseCount}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>{tx(language, 'Journals', 'जर्नल')}</dt>
                <dd className="text-ink-primary">{local.journalCount}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>{tx(language, 'Last Bill', 'पछिल्लो बिल')}</dt>
                <dd className="text-ink-primary truncate max-w-36">{local.latestBillNo}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>{tx(language, 'Audit Seq', 'अडिट क्रम')}</dt>
                <dd className="text-ink-primary">#{local.latestAuditSeq}</dd>
              </div>
            </dl>
          </div>

          {remote ? (
            <div className="p-3.5 rounded-md border border-border-hairline bg-surface-panel space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-ink-primary">{remote.label}</p>
                <StatusLabel tone={comparison.remoteIsAheadByRevision ? 'caution' : 'neutral'} showIcon={false}>
                  rev {remote.revision ?? '—'}
                </StatusLabel>
              </div>
              <dl className="space-y-1 font-mono tabular-nums text-ink-secondary">
                <div className="flex justify-between gap-2">
                  <dt>{tx(language, 'Invoices', 'बीजक')}</dt>
                  <dd className="text-ink-primary">{remote.invoiceCount}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>{tx(language, 'Purchases', 'खरिद')}</dt>
                  <dd className="text-ink-primary">{remote.purchaseCount}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>{tx(language, 'Journals', 'जर्नल')}</dt>
                  <dd className="text-ink-primary">{remote.journalCount}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>{tx(language, 'Last Bill', 'पछिल्लो बिल')}</dt>
                  <dd className="text-ink-primary truncate max-w-36">{remote.latestBillNo}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>{tx(language, 'Audit Seq', 'अडिट क्रम')}</dt>
                  <dd className="text-ink-primary">#{remote.latestAuditSeq}</dd>
                </div>
              </dl>
            </div>
          ) : comparison.source === 'CLOUD_REVISION' ? (
            <div className="p-3.5 rounded-md border border-border-hairline bg-surface-panel space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-ink-primary">
                  {tx(language, 'Cloud Copy', 'क्लाउड प्रतिलिपि')}
                </p>
                <StatusLabel tone="caution" showIcon={false}>
                  rev {comparison.remoteRevision ?? '—'}
                </StatusLabel>
              </div>
              <p className="text-ink-secondary">
                {tx(
                  language,
                  'This revision is AES-256-GCM encrypted in Kosh Cloud. Export a safety copy of this device first, then pull and decrypt the cloud revision to review or restore.',
                  'यो संस्करण Kosh क्लाउडमा AES-256-GCM इन्क्रिप्टेड छ। पहिले सुरक्षा ब्याकअप डाउनलोड गरी क्लाउड संस्करण खोल्नुहोस्।'
                )}
              </p>
              {comparison.remoteUpdatedLabel && (
                <p className="font-mono text-ink-muted tabular-nums">
                  {comparison.remoteUpdatedLabel.slice(0, 16).replace('T', ' ')}
                </p>
              )}
            </div>
          ) : null}
        </div>

        <p className="text-ink-muted">
          {tx(
            language,
            'Recommended: export a safety JSON backup of this device before pulling the newer revision so zero entries can ever be lost.',
            'सुझाव: पछिल्लो संस्करण लोड गर्नुअघि यो यन्त्रको सुरक्षा JSON ब्याकअप डाउनलोड गर्नुहोस्।'
          )}
        </p>

        <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2 border-t border-border-hairline">
          <Button size="sm" variant="secondary" onClick={onExportSafetyCopy}>
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Export Safety Copy', 'सुरक्षा ब्याकअप')}
          </Button>
          <Button size="sm" variant="secondary" onClick={onClose}>
            {tx(language, 'Keep Working', 'अहिले यहीं राख्नुहोस्')}
          </Button>
          <Button size="sm" variant="primary" onClick={onPullLatest}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Pull Latest Copy', 'पछिल्लो लोड गर्नुहोस्')}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
