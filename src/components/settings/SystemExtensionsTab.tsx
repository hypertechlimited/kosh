import React, { lazy, Suspense, useState } from 'react';
import { Download, RotateCcw, ShieldCheck } from 'lucide-react';
import { createSignedAuditCheckpoint } from '../../core/auditCheckpoint';
import { fromDevanagariDigits, getTodayAdIso } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { verifyAuditChain } from '../../core/irdEngine';
import { type PinLockConfig, type StaffRole, verifyPinAttempt } from '../../core/security';
import type { OutboxItemKind } from '../../core/offlineOutbox';
import type { KoshLedgerState, Language } from '../../core/types';
import { PWAInstallButton } from '../PWAInstallButton';
import { Button, Modal, Skeleton, TextField, Tooltip } from '../ui';

const PlugHarnessPanel = lazy(() =>
  import('../compliance/PlugHarnessPanel').then((m) => ({ default: m.PlugHarnessPanel }))
);
const BsCalendarRegistryPanel = lazy(() =>
  import('./BsCalendarRegistryPanel').then((m) => ({ default: m.BsCalendarRegistryPanel }))
);
const OcrPackCard = lazy(() =>
  import('./OcrPackCard').then((m) => ({ default: m.OcrPackCard }))
);

export interface SystemExtensionsTabProps {
  state: KoshLedgerState;
  language: Language;
  pinConfig?: PinLockConfig | null;
  activeStaffRole?: StaffRole | null;
  onTogglePlugin?: (pluginId: string, enabled: boolean) => void;
  onSaveCustomBankParser?: (spec: import('../../core/plugins/types').CustomBankParserSpec) => void;
  onRemoveCustomBankParser?: (parserId: string) => void;
  onInstallSignedPack?: (verified: import('../../core/plugins/signedPacks').VerifyPluginPackResult) => void;
  onRemoveSignedPack?: (packId: string) => void;
  onPinPublisherKey?: (input: { keyId: string; label: string; publicKeySpkiBase64: string }) => void;
  onRevokePublisherKey?: (keyId: string) => void;
  onOpenAuditReport?: () => void;
  onEnqueueOutbox?: (input: {
    idempotencyKey: string;
    kind: OutboxItemKind;
    label: string;
    targetUrl?: string;
    payload: unknown;
  }) => { enqueued: boolean; reason?: string };
  onExportBackup?: () => void;
  onResetDemo: () => void;
  onFactoryWipe?: () => void;
}

export const SystemExtensionsTab: React.FC<SystemExtensionsTabProps> = ({
  state,
  language,
  pinConfig,
  activeStaffRole,
  onTogglePlugin,
  onSaveCustomBankParser,
  onRemoveCustomBankParser,
  onInstallSignedPack,
  onRemoveSignedPack,
  onPinPublisherKey,
  onRevokePublisherKey,
  onOpenAuditReport,
  onEnqueueOutbox,
  onExportBackup,
  onResetDemo,
  onFactoryWipe,
}) => {
  const [chainReport, setChainReport] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [wipePhrase, setWipePhrase] = useState('');
  const [ownerPinDraft, setOwnerPinDraft] = useState('');
  const [wipeError, setWipeError] = useState('');
  const [signing, setSigning] = useState(false);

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

  const handleExportCheckpoint = async () => {
    setSigning(true);
    try {
      const checkpoint = await createSignedAuditCheckpoint(state);
      const blob = new Blob([JSON.stringify(checkpoint, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kosh-audit-checkpoint-${state.company.panVatNo || 'ledger'}-${getTodayAdIso()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setChainReport(
        tx(
          language,
          'Signed Ed25519 audit checkpoint exported.',
          'Ed25519 हस्ताक्षरित अडिट चेकपोइन्ट डाउनलोड भयो।'
        )
      );
    } catch {
      setChainReport(
        tx(
          language,
          'Ed25519 signing is not supported in this browser.',
          'यो ब्राउजरमा Ed25519 हस्ताक्षर उपलब्ध छैन।'
        )
      );
    } finally {
      setSigning(false);
    }
  };

  const executeWipe = async (mode: 'workspace' | 'device') => {
    setWipeError('');
    if (wipePhrase.trim().toUpperCase() !== 'WIPE') {
      setWipeError(tx(language, 'Type WIPE to confirm.', 'पुष्टि गर्न WIPE लेख्नुहोस्।'));
      return;
    }
    if (pinConfig?.enabled) {
      const res = await verifyPinAttempt(pinConfig, ownerPinDraft, Date.now());
      if (!res.ok || res.matchedUser?.role !== 'OWNER') {
        setWipeError(tx(language, 'Valid Owner PIN required to wipe data.', 'डेटा हटाउन मालिकको सही पिन चाहिन्छ।'));
        return;
      }
    }
    setConfirmResetOpen(false);
    setWipePhrase('');
    setOwnerPinDraft('');
    if (mode === 'device' && onFactoryWipe) {
      onFactoryWipe();
    } else {
      onResetDemo();
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-surface-panel border border-border-hairline rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-hairline pb-3">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-ink-primary">
              {tx(language, 'Device App & Ledger Integrity', 'यन्त्र एप र खाता शुद्धता जाँच')}
            </h3>
            <Tooltip
              label={tx(language, 'Integrity tools info', 'शुद्धता जाँच जानकारी')}
              text={tx(
                language,
                'Install offline, verify the SHA-256 audit chain, export an Ed25519 checkpoint, or reset local device data.',
                'अफलाइन इन्स्टल, SHA-256 जाँच, Ed25519 चेकपोइन्ट निर्यात वा सुरक्षित वाइप गर्नुहोस्।'
              )}
            />
          </div>
          <PWAInstallButton language={language} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={handleVerifyIntegrity}>
            <ShieldCheck className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
            {tx(language, 'Verify Audit Chain', 'अडिट चेन जाँच्नुहोस्')}
          </Button>
          <Button size="sm" variant="secondary" disabled={signing} onClick={() => void handleExportCheckpoint()}>
            <Download className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
            {tx(language, 'Export Signed Checkpoint', 'हस्ताक्षरित चेकपोइन्ट')}
          </Button>
          <Button
            size="sm"
            variant="danger"
            disabled={activeStaffRole === 'AUDITOR' || activeStaffRole === 'CASHIER'}
            onClick={() => {
              setWipePhrase('');
              setOwnerPinDraft('');
              setWipeError('');
              setConfirmResetOpen(true);
            }}
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Wipe / Start Over', 'डेटा खाली / फेरि सुरु')}
          </Button>
        </div>

        {chainReport && (
          <p
            role="status"
            className="p-3 rounded-md border border-status-positive-border bg-status-positive-soft text-xs text-status-positive"
          >
            {chainReport}
          </p>
        )}
      </section>

      <Suspense fallback={<Skeleton className="h-44 w-full" />}>
        <OcrPackCard language={language} isOnline={typeof navigator !== 'undefined' ? navigator.onLine : true} />
      </Suspense>

      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <BsCalendarRegistryPanel language={language} />
      </Suspense>

      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <PlugHarnessPanel
          state={state}
          language={language}
          activeStaffRole={activeStaffRole}
          onTogglePlugin={onTogglePlugin}
          onSaveCustomBankParser={onSaveCustomBankParser}
          onRemoveCustomBankParser={onRemoveCustomBankParser}
          onInstallSignedPack={onInstallSignedPack}
          onRemoveSignedPack={onRemoveSignedPack}
          onPinPublisherKey={onPinPublisherKey}
          onRevokePublisherKey={onRevokePublisherKey}
          onOpenAuditReport={onOpenAuditReport}
          onEnqueueOutbox={onEnqueueOutbox}
        />
      </Suspense>

      <Modal
        open={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        title={tx(language, 'Safe Reset & Device Wipe', 'सुरक्षित रिसेट र यन्त्र वाइप')}
        size="sm"
      >
        <div className="space-y-3 text-xs">
          <p className="text-ink-secondary">
            {tx(
              language,
              'Export a backup first if you need to keep current records. Choose active workspace reset or full device wipe.',
              'हालको विवरण राख्न पहिले ब्याकअप डाउनलोड गर्नुहोस्। सक्रिय कार्यक्षेत्र वा पूर्ण यन्त्र वाइप छान्नुहोस्।'
            )}
          </p>
          {onExportBackup && (
            <Button size="sm" variant="secondary" onClick={onExportBackup}>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Export Backup First', 'पहिले ब्याकअप डाउनलोड')}
            </Button>
          )}
          <TextField
            id="wipe-confirm-phrase"
            label={tx(language, 'Type WIPE to unlock actions', 'पुष्टि गर्न WIPE लेख्नुहोस्')}
            value={wipePhrase}
            onChange={(e) => setWipePhrase(e.target.value.toUpperCase())}
            placeholder="WIPE"
            className="font-mono"
          />
          {pinConfig?.enabled && (
            <TextField
              id="wipe-owner-pin"
              label={tx(language, 'Owner PIN', 'मालिक पिन')}
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={ownerPinDraft}
              onChange={(e) => setOwnerPinDraft(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
              placeholder="••••"
              className="font-mono"
            />
          )}
          {wipeError && (
            <p role="alert" className="text-status-critical">
              {wipeError}
            </p>
          )}
          <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2 border-t border-border-hairline">
            <Button size="sm" variant="secondary" onClick={() => setConfirmResetOpen(false)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button size="sm" variant="danger" onClick={() => void executeWipe('workspace')}>
              {tx(language, 'Reset Active Workspace', 'सक्रिय कार्यक्षेत्र रिसेट')}
            </Button>
            {onFactoryWipe && (
              <Button size="sm" variant="danger" onClick={() => void executeWipe('device')}>
                {tx(language, 'Factory Wipe Device', 'पूर्ण यन्त्र वाइप')}
              </Button>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
};
