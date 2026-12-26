import React, { lazy, Suspense, useState } from 'react';
import { RotateCcw, ShieldCheck } from 'lucide-react';
import { tx } from '../../core/i18n';
import { verifyAuditChain } from '../../core/irdEngine';
import type { StaffRole } from '../../core/security';
import type { KoshLedgerState, Language } from '../../core/types';
import { PWAInstallButton } from '../PWAInstallButton';
import { Button, Modal, Skeleton } from '../ui';

const PlugHarnessPanel = lazy(() =>
  import('../compliance/PlugHarnessPanel').then((m) => ({ default: m.PlugHarnessPanel }))
);

export interface SystemExtensionsTabProps {
  state: KoshLedgerState;
  language: Language;
  activeStaffRole?: StaffRole | null;
  onTogglePlugin?: (pluginId: string, enabled: boolean) => void;
  onSaveCustomBankParser?: (spec: import('../../core/plugins/types').CustomBankParserSpec) => void;
  onRemoveCustomBankParser?: (parserId: string) => void;
  onOpenAuditReport?: () => void;
  onResetDemo: () => void;
}

export const SystemExtensionsTab: React.FC<SystemExtensionsTabProps> = ({
  state,
  language,
  activeStaffRole,
  onTogglePlugin,
  onSaveCustomBankParser,
  onRemoveCustomBankParser,
  onOpenAuditReport,
  onResetDemo,
}) => {
  const [chainReport, setChainReport] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const handleVerifyIntegrity = () => {
    const check = verifyAuditChain(state.auditLogs);
    setChainReport(
      check.valid
        ? tx(
            language,
            `All ${check.checkedCount} audit log records passed SHA-256 hash-chain verification.`,
            `सबै ${check.checkedCount} अडिट अभिलेखहरू SHA-256 ह्यास जाँचमा सफल भए।`
          )
        : tx(
            language,
            `Hash chain mismatch detected at sequence #${check.brokenAtSeq}.`,
            `क्रम संख्या #${check.brokenAtSeq} मा डेटा परिवर्तन भएको शंका छ।`
          )
    );
  };

  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Device App & Ledger Integrity', 'यन्त्र एप र खाता शुद्धता जाँच')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                language,
                'Install Kosh offline on this device, verify SHA-256 integrity, or clear this workspace to start over.',
                'यो उपकरणमा अफलाइन एप इन्स्टल गर्नुहोस्, SHA-256 शुद्धता जाँच्नुहोस् वा कार्यक्षेत्र खाली गरी फेरि सुरु गर्नुहोस्।'
              )}
            </p>
          </div>
          <PWAInstallButton language={language} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={handleVerifyIntegrity}>
            <ShieldCheck className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            {tx(language, 'Verify Audit Chain', 'अडिट चेन जाँच्नुहोस्')}
          </Button>
          <Button
            size="sm"
            variant="danger"
            disabled={activeStaffRole === 'AUDITOR' || activeStaffRole === 'CASHIER'}
            onClick={() => setConfirmResetOpen(true)}
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Reset Workspace / Start Over', 'कार्यक्षेत्र खाली गरी फेरि सुरु')}
          </Button>
        </div>

        {chainReport && (
          <p
            role="status"
            className="p-3 rounded-md border border-teal-200 dark:border-teal-800 bg-teal-50/50 dark:bg-teal-950/40 text-xs text-teal-900 dark:text-teal-200"
          >
            {chainReport}
          </p>
        )}
      </section>

      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <PlugHarnessPanel
          state={state}
          language={language}
          activeStaffRole={activeStaffRole}
          onTogglePlugin={onTogglePlugin}
          onSaveCustomBankParser={onSaveCustomBankParser}
          onRemoveCustomBankParser={onRemoveCustomBankParser}
          onOpenAuditReport={onOpenAuditReport}
        />
      </Suspense>

      <Modal
        open={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        title={tx(language, 'Reset Workspace & Start Over?', 'कार्यक्षेत्र खाली गरी फेरि सुरु गर्ने?')}
        size="sm"
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-600 dark:text-slate-300">
            {tx(
              language,
              'This permanently clears all records in the active workspace and returns to the Business & Owner registration setup. Export a backup from Sync & Vault first if you want to keep current entries.',
              'यसले सक्रिय कार्यक्षेत्रका सबै विवरण हटाएर व्यवसाय र मालिक दर्ता चरणमा फर्काउनेछ। हालको विवरण राख्न पहिले ब्याकअप डाउनलोड गर्नुहोस्।'
            )}
          </p>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setConfirmResetOpen(false)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                setConfirmResetOpen(false);
                onResetDemo();
              }}
            >
              {tx(language, 'Reset Now', 'अहिले रिसेट गर्नुहोस्')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
