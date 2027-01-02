import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Download } from 'lucide-react';
import { tx } from '../../core/i18n';
import { buildSyncConflictComparison } from '../../core/syncConflict';
import type { KoshLedgerState, Language } from '../../core/types';
import { Button } from '../ui';
import { SyncConflictModal } from './SyncConflictModal';

export interface WorkspaceBannersProps {
  language: Language;
  isOnline: boolean;
  offlineBannerText: string;
  backupStatus: {
    isOverdue: boolean;
    neverExported: boolean;
    daysSinceBackup: number;
  };
  dismissedBackupBanner: boolean;
  onExportBackupJson: () => void;
  onDismissBackupBanner: () => void;
  conflictBanner: string | null;
  localState?: KoshLedgerState;
  onReloadLatest: () => void;
  storageWarning: string | null;
  notice: string | null;
  showGuideReturn: boolean;
  backToEncyclopediaLabel: string;
  onBackToGuide: () => void;
  onDismissGuideReturn: () => void;
  updateAvailable?: boolean;
  onApplyUpdate?: () => void;
  onDismissUpdate?: () => void;
}

export const WorkspaceBanners: React.FC<WorkspaceBannersProps> = ({
  language,
  isOnline,
  offlineBannerText,
  backupStatus,
  dismissedBackupBanner,
  onExportBackupJson,
  onDismissBackupBanner,
  conflictBanner,
  localState,
  onReloadLatest,
  storageWarning,
  notice,
  showGuideReturn,
  backToEncyclopediaLabel,
  onBackToGuide,
  onDismissGuideReturn,
  updateAvailable,
  onApplyUpdate,
  onDismissUpdate,
}) => {
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const conflictComparison = useMemo(() => {
    if (!conflictBanner || !localState) return null;
    return buildSyncConflictComparison({
      source: 'LOCAL_TAB',
      localState,
      localRevision: null,
      fallbackMessage: conflictBanner,
    });
  }, [conflictBanner, localState]);

  return (
    <div className="shrink-0 no-print">
      {updateAvailable && onApplyUpdate && (
        <div
          role="status"
          className="bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 sm:px-6 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            {tx(language, 'A new version of Kosh is ready. Save work before reloading.', 'कोषको नयाँ संस्करण तयार छ। रिलोड गर्नुअघि काम सुरक्षित गर्नुहोस्।')}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <Button size="xs" variant="secondary" onClick={onApplyUpdate} className="whitespace-nowrap">
              {tx(language, 'Reload Now', 'अहिले रिलोड')}
            </Button>
            {onDismissUpdate && (
              <button
                type="button"
                onClick={onDismissUpdate}
                className="text-slate-300 dark:text-slate-600 hover:text-white dark:hover:text-slate-900 px-1"
                aria-label={tx(language, 'Dismiss update notice', 'अपडेट सूचना बन्द गर्नुहोस्')}
              >
                ×
              </button>
            )}
          </div>
        </div>
      )}

      {!isOnline && (
        <div className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-900 px-4 sm:px-6 py-2 text-xs text-status-caution">
          {offlineBannerText}
        </div>
      )}

      {backupStatus.isOverdue && !dismissedBackupBanner && (
        <div
          role="region"
          aria-label={tx(language, 'Offline backup reminder', 'अफलाइन ब्याकअप सम्झना')}
          className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-900 px-4 sm:px-6 py-2.5 text-xs text-amber-950 dark:text-amber-100 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-status-caution shrink-0" aria-hidden="true" />
            <span>
              {backupStatus.neverExported
                ? tx(
                    language,
                    `No offline JSON backup exported in ${backupStatus.daysSinceBackup} days. Download a backup file to protect your device ledger.`,
                    `${backupStatus.daysSinceBackup} दिनदेखि अफलाइन JSON ब्याकअप डाउनलोड गरिएको छैन। खाता सुरक्षित राख्न ब्याकअप राख्नुहोस्।`
                  )
                : tx(
                    language,
                    `Last offline JSON backup was ${backupStatus.daysSinceBackup} days ago (7+ days). Export a fresh backup copy.`,
                    `अन्तिम अफलाइन JSON ब्याकअप ${backupStatus.daysSinceBackup} दिन अघिको हो (७+ दिन)। नयाँ ब्याकअप डाउनलोड गर्नुहोस्।`
                  )}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="xs"
              variant="primary"
              onClick={onExportBackupJson}
              className="whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Export Backup JSON', 'ब्याकअप JSON डाउनलोड')}
            </Button>
            <Button
              size="xs"
              variant="secondary"
              onClick={onDismissBackupBanner}
              className="whitespace-nowrap"
            >
              {tx(language, 'Later', 'पछि')}
            </Button>
          </div>
        </div>
      )}

      {conflictBanner && (
        <div
          role="alert"
          className="bg-status-caution-soft border-b border-status-caution-border px-4 sm:px-6 py-2.5 text-xs text-ink-primary flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-status-caution shrink-0" aria-hidden="true" />
            <span>{conflictBanner}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {conflictComparison && (
              <Button
                size="xs"
                variant="secondary"
                onClick={() => setConflictModalOpen(true)}
                className="whitespace-nowrap"
              >
                {tx(language, 'Inspect & Resolve', 'जाँच र समाधान')}
              </Button>
            )}
            <Button
              size="xs"
              variant="danger"
              onClick={onReloadLatest}
              className="whitespace-nowrap"
            >
              {tx(language, 'Reload Latest', 'पछिल्लो लोड गर्नुहोस्')}
            </Button>
          </div>
        </div>
      )}

      {conflictComparison && (
        <SyncConflictModal
          open={conflictModalOpen}
          onClose={() => setConflictModalOpen(false)}
          language={language}
          comparison={conflictComparison}
          onExportSafetyCopy={onExportBackupJson}
          onPullLatest={() => {
            setConflictModalOpen(false);
            onReloadLatest();
          }}
        />
      )}

      {storageWarning && (
        <div
          role="alert"
          className="bg-status-critical-soft border-b border-rose-200 dark:border-rose-900 px-4 sm:px-6 py-2 text-xs text-status-critical flex items-center gap-2"
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{storageWarning}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="bg-slate-100 dark:bg-slate-800/90 border-b border-border-hairline px-4 sm:px-6 py-2 text-xs text-ink-primary kosh-badge-settle"
        >
          {notice}
        </div>
      )}

      {showGuideReturn && (
        <div className="bg-slate-100 dark:bg-slate-900 border-b border-border-hairline px-4 sm:px-6 py-2 flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={onBackToGuide}
            className="inline-flex items-center gap-1.5 font-medium text-ink-primary hover:underline underline-offset-4"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{backToEncyclopediaLabel}</span>
          </button>
          <button
            type="button"
            onClick={onDismissGuideReturn}
            className="text-ink-muted hover:text-slate-800 dark:hover:text-slate-100 min-w-8 min-h-8 inline-flex items-center justify-center rounded-md"
            aria-label={tx(language, 'Dismiss guide return strip', 'गाइड पट्टी बन्द गर्नुहोस्')}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
};
