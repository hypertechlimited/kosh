import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  ShieldCheck,
  Download,
  RotateCcw,
  Code2,
  Upload,
  Building2,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Lock,
  KeyRound,
} from 'lucide-react';
import { computeRetentionStatus } from '../core/automationEngine';
import { adToBs, formatBsDisplay, formatNpr, fromDevanagariDigits } from '../core/bikramSambat';
import {
  buildCbmsPayload,
  buildMaterializedView,
  verifyAndPrepareRestore,
  verifyAuditChain,
} from '../core/irdEngine';
import { loadCbmsQueue, manualFallbackSheet } from '../core/cbmsQueue';
import { tx } from '../core/i18n';
import { parseStrictAmount } from '../core/money';
import { GuideTopicId } from '../core/navigation';
import { buildAnnex3ReadinessPack, type Annex3ReadinessPack } from '../core/paymentsEngine';
import {
  canPerformAction,
  createPinLockConfig,
  decryptBackupPayload,
  encryptBackupPayload,
  EncryptedBackupEnvelope,
  IMPORT_LIMITS,
  isEncryptedBackupEnvelope,
  isReadOnlyRole,
  PinLockConfig,
  redactSensitiveLedgerFields,
  safeJsonParse,
  StaffRole,
} from '../core/security';
import {
  AuditLogEntry,
  CbmPayloadPreview,
  CompanyProfile,
  KoshLedgerState,
  Language,
  PrintFormatPreset,
  TaxSlabScheme,
} from '../core/types';
import { BrandingSettingsPanel } from './compliance/BrandingSettingsPanel';
import { CbmsModals } from './compliance/CbmsModals';
import { StaffRolesPanel } from './compliance/StaffRolesPanel';
import { HowItWorksLink } from './HowItWorksLink';
import { TallyImportModal } from './TallyImportModal';
import { Button, DataTable, Modal, SegmentedTabs, Skeleton, StatusLabel, type DataTableColumn } from './ui';

const CustomizationStudioPanel = lazy(() =>
  import('./compliance/CustomizationStudioPanel').then((m) => ({ default: m.CustomizationStudioPanel }))
);
const PlugHarnessPanel = lazy(() =>
  import('./compliance/PlugHarnessPanel').then((m) => ({ default: m.PlugHarnessPanel }))
);
const ServerSyncPanel = lazy(() =>
  import('./compliance/ServerSyncPanel').then((m) => ({ default: m.ServerSyncPanel }))
);

interface IrdComplianceViewProps {
  state: KoshLedgerState;
  workspaceId?: string;
  pendingCbmsCount: number;
  language?: Language;
  requestedSubTab?: string;
  focusTarget?: string;
  lastBackupIso?: string | null;
  onBackupExported?: () => void;
  onOpenGuide?: (topic: GuideTopicId) => void;
  onOpenAuditReport?: () => void;
  onSyncCbms: () => void;
  onResetDemo: () => void;
  onUpdateTerminalId: (terminalId: string) => void;
  onUpdateCompany?: (updates: Partial<CompanyProfile>) => void;
  onStartFreshLedger?: (input: {
    legalName: string;
    tradeName?: string;
    panVatNo: string;
    address: string;
    phone: string;
    operatorName: string;
    activeDateAd: string;
    openingCash?: number;
    openingBank?: number;
    taxSlabScheme?: TaxSlabScheme;
  }) => void;
  onApplyRestoredState?: (restoredState: KoshLedgerState) => void;
  onTogglePlugin?: (pluginId: string, enabled: boolean) => void;
  pinConfig?: PinLockConfig | null;
  activeStaffRole?: StaffRole | null;
  onSavePinConfig?: (config: PinLockConfig) => void;
  onClearPinConfig?: () => void;
  onLockNow?: () => void;
}

type ComplianceSubTab = 'materialized' | 'audit' | 'company' | 'studio' | 'plugs' | 'backup';

function mapComplianceSubTab(req?: string): ComplianceSubTab {
  if (req === 'audit') return 'audit';
  if (req === 'company') return 'company';
  if (req === 'studio') return 'studio';
  if (req === 'plugs') return 'plugs';
  if (req === 'backup') return 'backup';
  return 'materialized';
}

export const IrdComplianceView: React.FC<IrdComplianceViewProps> = ({
  state,
  workspaceId,
  pendingCbmsCount,
  language = 'en',
  requestedSubTab,
  focusTarget,
  lastBackupIso,
  onBackupExported,
  onOpenGuide,
  onOpenAuditReport,
  onSyncCbms,
  onResetDemo,
  onUpdateTerminalId,
  onUpdateCompany,
  onStartFreshLedger,
  onApplyRestoredState,
  onTogglePlugin,
  pinConfig,
  activeStaffRole,
  onSavePinConfig,
  onClearPinConfig,
  onLockNow,
}) => {
  const [subTab, setSubTab] = useState<ComplianceSubTab>(
    mapComplianceSubTab(requestedSubTab)
  );
  useEffect(() => {
    if (requestedSubTab) {
      setSubTab(mapComplianceSubTab(requestedSubTab));
    }
  }, [requestedSubTab]);

  const readOnlyAuditor = isReadOnlyRole(activeStaffRole);
  const [chainReport, setChainReport] = useState<string | null>(null);
  const [terminalDraft, setTerminalDraft] = useState(state.company.terminalId ?? '');
  const [cbmsPreview, setCbmsPreview] = useState<{
    ref: string;
    json: CbmPayloadPreview;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  // Business Profile editor state
  const [legalName, setLegalName] = useState(state.company.legalName);
  const [tradeName, setTradeName] = useState(state.company.tradeName);
  const [panVatNo, setPanVatNo] = useState(state.company.panVatNo);
  const [address, setAddress] = useState(state.company.address);
  const [phone, setPhone] = useState(state.company.phone);
  const [operatorName, setOperatorName] = useState(state.company.operatorName);
  const [activeDateAd, setActiveDateAd] = useState(
    state.company.activeDateAd ?? '2026-12-17'
  );
  const [taxSlabScheme, setTaxSlabScheme] = useState<TaxSlabScheme>(
    state.company.taxSlabScheme ?? 'FY_2083_84_UNIFIED'
  );
  const [blockOverLimit, setBlockOverLimit] = useState(
    Boolean(state.company.blockOverCreditLimit)
  );
  const [isVatRegistered, setIsVatRegistered] = useState(
    state.company.isVatRegistered !== false
  );
  const [defaultPrintFormat, setDefaultPrintFormat] = useState<PrintFormatPreset>(
    state.company.defaultPrintFormat ?? 'a4'
  );
  const [companyMsg, setCompanyMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setLegalName(state.company.legalName);
    setTradeName(state.company.tradeName);
    setPanVatNo(state.company.panVatNo);
    setAddress(state.company.address);
    setPhone(state.company.phone);
    setOperatorName(state.company.operatorName);
    setActiveDateAd(state.company.activeDateAd ?? '2026-12-17');
    setTaxSlabScheme(state.company.taxSlabScheme ?? 'FY_2083_84_UNIFIED');
    setBlockOverLimit(Boolean(state.company.blockOverCreditLimit));
    setIsVatRegistered(state.company.isVatRegistered !== false);
    setDefaultPrintFormat(state.company.defaultPrintFormat ?? 'a4');
    setTerminalDraft(state.company.terminalId ?? '');
  }, [state.company]);

  // Start Fresh Business Books wizard state
  const [showFreshWizard, setShowFreshWizard] = useState(false);
  const [freshName, setFreshName] = useState('');
  const [freshPan, setFreshPan] = useState('');
  const [freshAddress, setFreshAddress] = useState('Kathmandu, Nepal');
  const [freshPhone, setFreshPhone] = useState('');
  const [freshOperator, setFreshOperator] = useState('Owner');
  const [showTallyImport, setShowTallyImport] = useState(false);
  const [fallbackSheetText, setFallbackSheetText] = useState<string | null>(null);
  const [annex3Pack, setAnnex3Pack] = useState<Annex3ReadinessPack | null>(null);
  const [freshDateAd, setFreshDateAd] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [freshCash, setFreshCash] = useState('0');
  const [freshBank, setFreshBank] = useState('0');
  const [freshError, setFreshError] = useState('');

  // Backup restore state
  const [restoreCandidate, setRestoreCandidate] = useState<
    ReturnType<typeof verifyAndPrepareRestore> | null
  >(null);
  const [restoreStatus, setRestoreStatus] = useState<string | null>(null);
  const [pendingEncrypted, setPendingEncrypted] = useState<EncryptedBackupEnvelope | null>(null);
  const [decryptPass, setDecryptPass] = useState('');
  const [decryptError, setDecryptError] = useState('');
  const [showEncryptModal, setShowEncryptModal] = useState(false);
  const [encryptPass, setEncryptPass] = useState('');
  const [encryptPassConfirm, setEncryptPassConfirm] = useState('');
  const [encryptError, setEncryptError] = useState('');
  const [encryptBusy, setEncryptBusy] = useState(false);

  // Session PIN lock setup state
  const [pinDraft, setPinDraft] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinAutoLockMin, setPinAutoLockMin] = useState(String(pinConfig?.autoLockMinutes ?? 10));
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);

  const materializedRows = useMemo(
    () => buildMaterializedView(state.invoices, state.creditNotes),
    [state.invoices, state.creditNotes]
  );

  const auditCheck = useMemo(() => verifyAuditChain(state.auditLogs), [state.auditLogs]);
  const retention = useMemo(() => computeRetentionStatus(state), [state]);

  const activeBsPreview = useMemo(() => {
    try {
      return adToBs(activeDateAd).formatted;
    } catch {
      return 'Invalid AD Date';
    }
  }, [activeDateAd]);

  const handleVerifyChain = () => {
    const check = verifyAuditChain(state.auditLogs);
    if (check.valid) {
      setChainReport(
        tx(
          language,
          `All ${check.checkedCount} audit log records passed SHA-256 hash-chain verification.`,
          `सबै ${check.checkedCount} अडिट अभिलेखहरू SHA-256 ह्यास जाँचमा सफल भए।`
        )
      );
    } else {
      setChainReport(
        tx(
          language,
          `Tamper alert at sequence #${check.brokenAtSeq}.`,
          `क्रम संख्या #${check.brokenAtSeq} मा डेटा परिवर्तन भएको शंका छ।`
        )
      );
    }
  };

  const handleDownloadBackup = () => {
    const redacted = redactSensitiveLedgerFields(state);
    const blob = new Blob([JSON.stringify(redacted, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kosh-backup-${state.company.panVatNo}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onBackupExported?.();
    setRestoreStatus(
      tx(
        language,
        'Plain JSON backup exported (CBMS bearer tokens automatically redacted).',
        'JSON ब्याकअप डाउनलोड भयो (CBMS टोकन स्वतः हटाइएको छ)।'
      )
    );
  };

  const handleDownloadEncryptedBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setEncryptError('');
    if (encryptPass.trim().length < 8) {
      setEncryptError(
        tx(language, 'Passphrase must be at least 8 characters.', 'पासफ्रेज कम्तीमा ८ अक्षरको हुनुपर्छ।')
      );
      return;
    }
    if (encryptPass !== encryptPassConfirm) {
      setEncryptError(
        tx(language, 'Passphrases do not match.', 'पासफ्रेज मिलेन।')
      );
      return;
    }
    setEncryptBusy(true);
    try {
      const envelope = await encryptBackupPayload(state, encryptPass);
      const blob = new Blob([JSON.stringify(envelope, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kosh-backup-${state.company.panVatNo}-${new Date().toISOString().slice(0, 10)}.kosh.enc.json`;
      a.click();
      URL.revokeObjectURL(url);
      onBackupExported?.();
      setShowEncryptModal(false);
      setEncryptPass('');
      setEncryptPassConfirm('');
      setRestoreStatus(
        tx(
          language,
          'AES-256 encrypted backup exported successfully.',
          'AES-256 इन्क्रिप्टेड ब्याकअप सफलतापूर्वक डाउनलोड भयो।'
        )
      );
    } catch (err) {
      setEncryptError(err instanceof Error ? err.message : 'Encryption failed.');
    } finally {
      setEncryptBusy(false);
    }
  };

  const handleBackupFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setRestoreStatus(null);
    setPendingEncrypted(null);
    setDecryptPass('');
    setDecryptError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > IMPORT_LIMITS.MAX_BACKUP_BYTES) {
      setRestoreCandidate({
        valid: false,
        error: 'Backup file exceeds the 10 MB safety limit.',
      });
      return;
    }
    try {
      const text = await file.text();
      if (isEncryptedBackupEnvelope(text)) {
        const env = safeJsonParse<EncryptedBackupEnvelope>(text, IMPORT_LIMITS.MAX_BACKUP_BYTES);
        setRestoreCandidate(null);
        setPendingEncrypted(env);
        return;
      }
      const result = verifyAndPrepareRestore(text);
      setRestoreCandidate(result);
    } catch {
      setRestoreCandidate({
        valid: false,
        error: 'Unable to read selected backup file.',
      });
    }
  };

  const handleDecryptRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingEncrypted) return;
    setDecryptError('');
    try {
      const decryptedJson = await decryptBackupPayload(pendingEncrypted, decryptPass);
      const result = verifyAndPrepareRestore(decryptedJson);
      setRestoreCandidate(result);
      setPendingEncrypted(null);
      setDecryptPass('');
    } catch (err) {
      setDecryptError(err instanceof Error ? err.message : 'Decryption failed.');
    }
  };

  const handleApplyRestore = () => {
    if (!restoreCandidate?.valid || !restoreCandidate.state || !onApplyRestoredState) {
      return;
    }
    onApplyRestoredState(restoreCandidate.state);
    setRestoreStatus(
      `Restored verified books for ${restoreCandidate.summary?.companyName ?? 'company'} (${restoreCandidate.summary?.voucherCount ?? 0} vouchers).`
    );
    setRestoreCandidate(null);
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSavePinConfig) return;
    setPinError(null);
    setPinMsg(null);
    if (!/^\d{4,6}$/.test(pinDraft)) {
      setPinError(tx(language, 'PIN must be 4 to 6 digits.', 'पिन ४ देखि ६ अंकको हुनुपर्छ।'));
      return;
    }
    if (pinDraft !== pinConfirm) {
      setPinError(tx(language, 'PIN confirmation does not match.', 'पिन पुष्टि मिलेन।'));
      return;
    }
    try {
      const cfg = await createPinLockConfig(
        pinDraft,
        Number(pinAutoLockMin) || 10,
        state.company.operatorName
      );
      onSavePinConfig(cfg);
      setPinDraft('');
      setPinConfirm('');
      setPinMsg(
        tx(
          language,
          `Session PIN lock enabled (auto-lock after ${cfg.autoLockMinutes} min idle).`,
          `सत्र पिन लक सक्रिय भयो (${cfg.autoLockMinutes} मिनेटपछि स्वतः लक)।`
        )
      );
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Could not enable PIN lock.');
    }
  };

  const handleSaveCompany = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateCompany) return;
    setCompanyMsg(null);
    try {
      adToBs(activeDateAd); // validate AD date range
      onUpdateCompany({
        legalName,
        tradeName,
        panVatNo,
        address,
        phone,
        operatorName,
        activeDateAd,
        terminalId: terminalDraft.trim().toUpperCase(),
        taxSlabScheme,
        blockOverCreditLimit: blockOverLimit,
        isVatRegistered,
        defaultPrintFormat,
      });
      setCompanyMsg({
        ok: true,
        text: tx(language, 'Business profile & accounting preferences updated.', 'व्यवसाय विवरण र लेखा सेटिङ अपडेट भयो।'),
      });
    } catch (err) {
      setCompanyMsg({
        ok: false,
        text: err instanceof Error ? err.message : tx(language, 'Unable to save business profile.', 'व्यवसाय विवरण सुरक्षित गर्न सकिएन।'),
      });
    }
  };

  const handleSubmitFreshBooks = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onStartFreshLedger) return;
    setFreshError('');
    try {
      adToBs(freshDateAd);
      const cashCheck = parseStrictAmount(freshCash, {
        label: tx(language, 'Opening cash', 'प्रारम्भिक नगद'),
        allowEmpty: true,
        emptyValue: 0,
      });
      if (!cashCheck.ok) {
        setFreshError(cashCheck.error ?? 'Invalid opening cash amount.');
        return;
      }
      const bankCheck = parseStrictAmount(freshBank, {
        label: tx(language, 'Opening bank', 'प्रारम्भिक बैंक'),
        allowEmpty: true,
        emptyValue: 0,
      });
      if (!bankCheck.ok) {
        setFreshError(bankCheck.error ?? 'Invalid opening bank amount.');
        return;
      }
      onStartFreshLedger({
        legalName: freshName,
        tradeName: freshName,
        panVatNo: freshPan,
        address: freshAddress,
        phone: freshPhone || '-',
        operatorName: freshOperator || 'Administrator',
        activeDateAd: freshDateAd,
        openingCash: cashCheck.value,
        openingBank: bankCheck.value,
        taxSlabScheme,
      });
      setShowFreshWizard(false);
    } catch (err) {
      setFreshError(
        err instanceof Error ? err.message : 'Invalid fresh ledger details.'
      );
    }
  };

  const handleInspectCbmsJson = (
    billNo: string,
    docType: 'TAX_INVOICE' | 'CREDIT_NOTE'
  ) => {
    setCopied(false);
    if (docType === 'TAX_INVOICE') {
      const inv = state.invoices.find((i) => i.billNo === billNo);
      if (inv) {
        setCbmsPreview({
          ref: billNo,
          json: buildCbmsPayload(state, { type: 'INVOICE', invoice: inv }),
        });
      }
    } else {
      const cn = state.creditNotes.find((c) => c.creditNoteNo === billNo);
      if (cn) {
        setCbmsPreview({
          ref: billNo,
          json: buildCbmsPayload(state, { type: 'CREDIT_NOTE', creditNote: cn }),
        });
      }
    }
  };

  const handleCopyJson = async () => {
    if (!cbmsPreview) return;
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(cbmsPreview.json, null, 2)
      );
      setCopied(true);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-6">
      {/* CBMS & Local Backup Control Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {tx(
                language,
                'IRD Electronic Billing, Company Setup & Backup Console',
                'IRD इलेक्ट्रोनिक बिलिङ, व्यवसाय सेटअप र ब्याकअप'
              )}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {tx(language, 'Auth Ref:', 'स्वीकृति नं:')} <span className="font-mono">{state.company.irdAuthorizationRef}</span> ·{' '}
              {tx(language, 'Pending Offline Queue:', 'बाँकी अफलाइन लाम:')}{' '}
              <span className="font-semibold text-slate-900 dark:text-slate-100">{pendingCbmsCount}</span> ·{' '}
              {tx(language, 'Audit Hash Chain:', 'अडिट ह्यास चेन:')}{' '}
              <span
                className={
                  auditCheck.valid
                    ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                    : 'text-rose-700 dark:text-rose-400 font-medium'
                }
              >
                {auditCheck.valid ? tx(language, 'Intact', 'सुरक्षित') : tx(language, 'Broken', 'बिग्रिएको')}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="primary"
              onClick={onSyncCbms}
              disabled={pendingCbmsCount === 0 || readOnlyAuditor}
              className="whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              {pendingCbmsCount > 0
                ? tx(language, `Sync CBMS (${pendingCbmsCount})`, `CBMS सिंक (${pendingCbmsCount})`)
                : tx(language, 'CBMS Synced', 'CBMS सिंक भयो')}
            </Button>

            <Button
              size="sm"
              variant="secondary"
              onClick={handleVerifyChain}
              className="whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
              {tx(language, 'Verify Audit', 'अडिट जाँच')}
            </Button>

            <Button
              size="sm"
              variant="secondary"
              onClick={handleDownloadBackup}
              className="whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Backup', 'ब्याकअप')}
            </Button>

            <Button
              size="sm"
              variant="secondary"
              onClick={onResetDemo}
              disabled={readOnlyAuditor}
              className="whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Reset Demo', 'डेमो रिसेट')}
            </Button>
          </div>
        </div>

        {/* Multi-Terminal Prefix Setting */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-slate-600 dark:text-slate-400">
            {tx(
              language,
              'Offline Multi-Device Terminal Prefix (prevents duplicate invoice numbers across devices):',
              'अफलाइन बहु-उपकरण टर्मिनल प्रिफिक्स (फरक उपकरणमा उही बिल नम्बर नदोहोरिन):'
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              maxLength={6}
              aria-label="Terminal ID Prefix"
              disabled={readOnlyAuditor}
              value={terminalDraft}
              onChange={(e) => setTerminalDraft(e.target.value.toUpperCase())}
              placeholder={tx(language, 'e.g. T1 (optional)', 'जस्तै T1 (ऐच्छिक)')}
              className="w-32 px-2.5 py-1 text-xs font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded disabled:bg-slate-50 dark:disabled:bg-slate-800"
            />
            <Button
              size="xs"
              variant="secondary"
              disabled={readOnlyAuditor}
              onClick={() => onUpdateTerminalId(terminalDraft)}
            >
              {tx(language, 'Save Terminal', 'टर्मिनल राख्नुहोस्')}
            </Button>
          </div>
        </div>
      </section>

      {chainReport && (
        <div className="p-3 bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 rounded-md text-xs text-teal-900 dark:text-teal-200">
          {chainReport}
        </div>
      )}

      {/* Sub-Tabs + Guide Link */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <SegmentedTabs
          value={subTab}
          onChange={setSubTab}
          ariaLabel={tx(language, 'IRD compliance sections', 'IRD अनुपालन खण्डहरू')}
          items={[
            {
              id: 'materialized',
              label: `${tx(language, 'IRD Materialized View', 'IRD मटेरियलाइज्ड भ्यू')} (${materializedRows.length})`,
            },
            {
              id: 'audit',
              label: `${tx(language, 'SHA-256 Audit Trail', 'SHA-256 अडिट लग')} (${state.auditLogs.length})`,
            },
            {
              id: 'company',
              label: tx(language, 'Business Profile & Start Fresh', 'व्यवसाय विवरण र नयाँ खाता'),
            },
            {
              id: 'studio',
              label: tx(language, 'Customization Studio', 'कस्टमाइजेशन स्टुडियो'),
            },
            {
              id: 'plugs',
              label: tx(language, 'Plug Harness & CA Audit', 'प्लग हार्नेस र CA अडिट'),
            },
            {
              id: 'backup',
              label: tx(language, 'Backup & Verified Restore', 'ब्याकअप र प्रमाणित रिस्टोर'),
            },
          ]}
        />

        {onOpenGuide && (
          <HowItWorksLink
            topic={subTab === 'company' || subTab === 'studio' ? 'start' : 'safety'}
            language={language}
            onOpenGuide={onOpenGuide}
          />
        )}
      </div>

      {subTab === 'materialized' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Invoice Materialized View & CBMS API Payload Inspector', 'बीजक मटेरियलाइज्ड भ्यू र CBMS JSON जाँच')}
            </h3>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setAnnex3Pack(buildAnnex3ReadinessPack(state))}
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Annex 3 Pack', 'अनुसूची ३ प्याक')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  const queue = loadCbmsQueue(window.localStorage, workspaceId);
                  setFallbackSheetText(manualFallbackSheet(queue));
                }}
              >
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'CBMS Manual Fallback Sheet', 'CBMS म्यानुअल सिट')}
              </Button>
            </div>
          </div>
          <div className="p-3 sm:p-4">
            <DataTable
              rows={materializedRows}
              rowKey={(row) => row.billNo}
              columns={[
                {
                  key: 'fy',
                  header: tx(language, 'FY', 'आ.व.'),
                  cell: (row) => <span className="font-mono text-slate-600 dark:text-slate-400">{row.fiscalYear}</span>,
                },
                {
                  key: 'billNo',
                  header: tx(language, 'Bill No', 'बिल नं'),
                  primary: true,
                  cell: (row) => <span className="font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">{row.billNo}</span>,
                },
                {
                  key: 'customer',
                  header: tx(language, 'Customer / PAN', 'ग्राहक / प्यान'),
                  cell: (row) => (
                    <span>
                      <span className="text-slate-900 dark:text-slate-100">{row.customerName}</span>
                      <span className="text-slate-400 dark:text-slate-500 font-mono ml-1.5">({row.customerPan})</span>
                    </span>
                  ),
                },
                {
                  key: 'date',
                  header: tx(language, 'Date (BS / AD)', 'मिति (वि.सं. / AD)'),
                  cell: (row) => (
                    <span className="whitespace-nowrap text-slate-600 dark:text-slate-400">
                      {formatBsDisplay(row.billDateBs, language)} · <span className="font-mono text-xs">{row.billDateAd}</span>
                    </span>
                  ),
                },
                {
                  key: 'taxable',
                  header: tx(language, 'Taxable', 'करयोग्य'),
                  align: 'right',
                  numeric: true,
                  cell: (row) => formatNpr(row.taxableAmount, false, language),
                },
                {
                  key: 'vat',
                  header: tx(language, 'VAT', 'भ्याट'),
                  align: 'right',
                  numeric: true,
                  cell: (row) => formatNpr(row.taxAmount, false, language),
                },
                {
                  key: 'total',
                  header: tx(language, 'Total', 'जम्मा'),
                  align: 'right',
                  numeric: true,
                  cell: (row) => <span className="font-medium">{formatNpr(row.totalAmount, false, language)}</span>,
                },
                {
                  key: 'synced',
                  header: tx(language, 'Synced', 'सिंक'),
                  cell: (row) => (
                    <StatusLabel tone={row.syncedWithIrd ? 'positive' : 'caution'}>
                      {row.syncedWithIrd ? tx(language, 'Yes', 'छ') : tx(language, 'Queued', 'लाममा')}
                    </StatusLabel>
                  ),
                },
                {
                  key: 'active',
                  header: tx(language, 'Active', 'सक्रिय'),
                  cell: (row) =>
                    row.isActive ? (
                      <StatusLabel tone="neutral" showIcon={false}>
                        {tx(language, 'Yes', 'सक्रिय')}
                      </StatusLabel>
                    ) : (
                      <StatusLabel tone="critical">
                        {tx(language, 'No (CN)', 'रद्द (CN)')}
                      </StatusLabel>
                    ),
                },
                {
                  key: 'json',
                  header: 'CBMS JSON',
                  align: 'right',
                  cell: (row) => (
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => handleInspectCbmsJson(row.billNo, row.documentType)}
                      className="font-mono"
                    >
                      <Code2 className="w-3 h-3" aria-hidden="true" />
                      JSON
                    </Button>
                  ),
                },
              ]}
            />
          </div>
        </section>
      )}

      {subTab === 'audit' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Tamper-Evident Forensic Activity Log', 'अपरिवर्तनीय फरेन्सिक गतिविधि लग')}
            </h3>
          </div>
          <div className="p-3 sm:p-4">
            <DataTable
              columns={[
                {
                  key: 'seq',
                  header: tx(language, 'Seq', 'क्रम'),
                  numeric: true,
                  muted: true,
                  hideOnMobile: true,
                  cell: (log: AuditLogEntry) => `#${log.seq}`,
                },
                {
                  key: 'action',
                  header: tx(language, 'Action & Ref', 'कार्य र सन्दर्भ'),
                  primary: true,
                  cell: (log: AuditLogEntry) => (
                    <div>
                      <p className="font-mono font-medium text-slate-900 dark:text-slate-100">{log.entityRef}</p>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400">{log.action}</p>
                    </div>
                  ),
                },
                {
                  key: 'time',
                  header: tx(language, 'Date (BS)', 'मिति (बि.सं.)'),
                  muted: true,
                  cell: (log: AuditLogEntry) => (
                    <div>
                      <div>{formatBsDisplay(log.dateBs, language)}</div>
                      <div className="font-mono text-xs text-slate-400 dark:text-slate-500">
                        {log.timestampIso.slice(0, 19).replace('T', ' ')}
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'summary',
                  header: tx(language, 'Summary', 'विवरण'),
                  cell: (log: AuditLogEntry) => <span className="text-slate-700 dark:text-slate-300">{log.summary}</span>,
                },
                {
                  key: 'hash',
                  header: tx(language, 'SHA-256 Chain', 'SHA-256 ह्यास'),
                  hideOnMobile: true,
                  numeric: true,
                  muted: true,
                  cell: (log: AuditLogEntry) => `${log.entryHash.slice(0, 14)}…`,
                },
              ] satisfies DataTableColumn<AuditLogEntry>[]}
              rows={[...state.auditLogs].reverse()}
              rowKey={(log) => log.id}
              caption={tx(language, 'Forensic audit trail', 'अडिट लग')}
              size="xs"
            />
          </div>
        </section>
      )}

      {/* Company Profile & Start Fresh Ledger */}
      {subTab === 'company' && (
        <div
          id="company-profile-card"
          className={`grid grid-cols-1 lg:grid-cols-12 gap-6 items-start ${focusTarget === 'company-profile-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
        >
          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <Building2 className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {tx(language, 'Business Profile & Accounting Controls', 'व्यवसाय विवरण र लेखा नियन्त्रण')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tx(language, 'Printed on all A4/80mm IRD Tax Invoices, Party Statements, and CBMS payloads.', 'सबै A4/80mm कर बीजक, पार्टी स्टेटमेन्ट र CBMS मा छापिन्छ।')}
                </p>
              </div>
            </div>

            {companyMsg && (
              <div
                className={`p-2.5 text-xs rounded border ${
                  companyMsg.ok
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                }`}
              >
                {companyMsg.text}
              </div>
            )}

            <form onSubmit={handleSaveCompany} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="comp-legal" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Registered Legal Name', 'दर्ता भएको कानूनी नाम')}
                  </label>
                  <input
                    id="comp-legal"
                    type="text"
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="comp-trade" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Shop / Trade Name', 'पसल / व्यापारिक नाम')}
                  </label>
                  <input
                    id="comp-trade"
                    type="text"
                    value={tradeName}
                    onChange={(e) => setTradeName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="comp-tax-mode" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Business Tax Mode', 'व्यवसाय कर प्रणाली')}
                  </label>
                  <select
                    id="comp-tax-mode"
                    value={isVatRegistered ? 'VAT' : 'PAN'}
                    onChange={(e) => setIsVatRegistered(e.target.value === 'VAT')}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="VAT">
                      {tx(language, 'VAT Registered (13% VAT Tax Invoice)', 'भ्याट दर्ता (१३% भ्याट कर बीजक)')}
                    </option>
                    <option value="PAN">
                      {tx(language, 'PAN-Only (Non-VAT Invoice)', 'पान मात्र (भ्याट नलाग्ने बीजक)')}
                    </option>
                  </select>
                </div>
                <div>
                  <label htmlFor="comp-print-format" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Default Print Layout', 'डिफल्ट प्रिन्ट साइज')}
                  </label>
                  <select
                    id="comp-print-format"
                    value={defaultPrintFormat}
                    onChange={(e) => setDefaultPrintFormat(e.target.value as PrintFormatPreset)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="a4">{tx(language, 'A4 B2B Invoice', 'A4 B2B बीजक')}</option>
                    <option value="a5">{tx(language, 'A5 Half-Sheet Bill', 'A5 आधा पाना बीजक')}</option>
                    <option value="80mm">{tx(language, '80mm Thermal POS', '८० मिमी थर्मल POS')}</option>
                    <option value="58mm">{tx(language, '58mm Compact Thermal', '५८ मिमी कम्प्याक्ट थर्मल')}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="comp-pan" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, '9-Digit PAN / VAT', '९-अंकीय प्यान / भ्याट')}
                  </label>
                  <input
                    id="comp-pan"
                    type="text"
                    maxLength={9}
                    value={panVatNo}
                    onChange={(e) => setPanVatNo(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="comp-phone" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Contact Phone', 'सम्पर्क फोन')}
                  </label>
                  <input
                    id="comp-phone"
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="comp-operator" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Operator / Cashier', 'सञ्चालक / क्यासियर')}
                  </label>
                  <input
                    id="comp-operator"
                    type="text"
                    value={operatorName}
                    onChange={(e) => setOperatorName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="comp-addr" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Business Address', 'व्यवसायको ठेगाना')}
                </label>
                <input
                  id="comp-addr"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="comp-date" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Active Business Date (AD)', 'सक्रिय कारोबार मिति (AD)')} → {tx(language, 'BS:', 'वि.सं.:')} {formatBsDisplay(activeBsPreview, language)}
                  </label>
                  <input
                    id="comp-date"
                    type="date"
                    value={activeDateAd}
                    onChange={(e) => setActiveDateAd(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="comp-slab" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Payroll Income Tax Schedule', 'तलब आयकर स्ल्याब तालिका')}
                  </label>
                  <select
                    id="comp-slab"
                    value={taxSlabScheme}
                    onChange={(e) =>
                      setTaxSlabScheme(e.target.value as TaxSlabScheme)
                    }
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="FY_2083_84_UNIFIED">
                      {tx(language, 'FY 2083/84 Unified (10L–40L · 1%–29%)', 'आ.व. २०८३/८४ एकीकृत (१०–४० लाख · १%–२९%)')}
                    </option>
                    <option value="FY_2082_83_CLASSIC">
                      {tx(language, 'FY 2082/83 Classic (5L/6L · 1%–39%)', 'आ.व. २०८२/८३ पुरानो (५/६ लाख · १%–३९%)')}
                    </option>
                  </select>
                </div>
              </div>

              <label className="flex items-start gap-2 pt-1 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={blockOverLimit}
                  onChange={(e) => setBlockOverLimit(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  {tx(
                    language,
                    'Strictly block Udharo credit invoices when a customer exceeds their NPR credit limit (otherwise allow supervised override).',
                    'ग्राहकको उधारो सीमा नाघेमा उधारो बिल रोक्नुहोस् (अन्यथा अनुमति लिएर जारी गर्न मिल्छ)।'
                  )}
                </span>
              </label>

              {onUpdateCompany && (
                <div className="pt-2">
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    disabled={!canPerformAction(activeStaffRole, 'EDIT_COMPANY')}
                  >
                    {tx(language, 'Save Business Profile', 'व्यवसाय विवरण सुरक्षित गर्नुहोस्')}
                  </Button>
                </div>
              )}
            </form>
            {onUpdateCompany && (
              <BrandingSettingsPanel
                company={state.company}
                language={language}
                disabled={!canPerformAction(activeStaffRole, 'EDIT_COMPANY')}
                onUpdateCompany={onUpdateCompany}
              />
            )}
          </section>

          <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <Sparkles className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {tx(language, 'Start Fresh Business Books', 'नयाँ सफा खाता सुरु गर्नुहोस्')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tx(
                    language,
                    'Replace sample demo data with a clean opening ledger for your real shop or firm.',
                    'नमूना डेमो डेटा हटाएर तपाईंको वास्तविक पसल वा संस्थाको सफा खाता सुरु गर्नुहोस्।'
                  )}
                </p>
              </div>
            </div>

            {!showFreshWizard ? (
              <div className="space-y-3 text-xs text-slate-600 dark:text-slate-400">
                <p>
                  {tx(
                    language,
                    'Tip: Download a JSON backup first if you want to keep your current test ledger. Starting fresh resets invoices, purchases, and parties while keeping the standard Nepal Chart of Accounts intact.',
                    'सुझाव: हालको परीक्षण डेटा राख्न चाहनुहुन्छ भने पहिले JSON ब्याकअप डाउनलोड गर्नुहोस्। नयाँ खाता सुरु गर्दा नेपाल चार्ट अफ एकाउन्ट्स यथावत रहनेछ।'
                  )}
                </p>
                {onStartFreshLedger && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!canPerformAction(activeStaffRole, 'START_FRESH')}
                    onClick={() => {
                      setFreshError('');
                      setShowFreshWizard(true);
                    }}
                  >
                    {tx(language, 'Open Fresh Books Setup', 'नयाँ खाता सेटअप खोल्नुहोस्')}
                  </Button>
                )}
                {!canPerformAction(activeStaffRole, 'START_FRESH') && (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    {tx(language, 'Owner PIN required to start fresh books.', 'नयाँ खाता सुरु गर्न मालिकको पिन चाहिन्छ।')}
                  </p>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmitFreshBooks} className="space-y-3 text-xs">
                {freshError && (
                  <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded">
                    {freshError}
                  </div>
                )}
                <div>
                  <label htmlFor="fresh-name" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Business Legal Name', 'व्यवसायको कानूनी नाम')}
                  </label>
                  <input
                    id="fresh-name"
                    type="text"
                    value={freshName}
                    onChange={(e) => setFreshName(e.target.value)}
                    placeholder="e.g. Pokhara Kirana & Suppliers Pvt. Ltd."
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="fresh-pan" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, '9-Digit PAN / VAT', '९-अंकीय प्यान / भ्याट')}
                    </label>
                    <input
                      id="fresh-pan"
                      type="text"
                      maxLength={9}
                      value={freshPan}
                      onChange={(e) => setFreshPan(e.target.value)}
                      placeholder="609876543"
                      className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="fresh-date" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Opening Date (AD)', 'सुरुवाती मिति (AD)')}
                    </label>
                    <input
                      id="fresh-date"
                      type="date"
                      value={freshDateAd}
                      onChange={(e) => setFreshDateAd(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="fresh-addr" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Address', 'ठेगाना')}
                    </label>
                    <input
                      id="fresh-addr"
                      type="text"
                      value={freshAddress}
                      onChange={(e) => setFreshAddress(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="fresh-op" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Operator Name', 'सञ्चालकको नाम')}
                    </label>
                    <input
                      id="fresh-op"
                      type="text"
                      value={freshOperator}
                      onChange={(e) => setFreshOperator(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="fresh-phone" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Business Phone', 'फोन नम्बर')}
                  </label>
                  <input
                    id="fresh-phone"
                    type="text"
                    value={freshPhone}
                    onChange={(e) => setFreshPhone(e.target.value)}
                    placeholder="98XXXXXXXX"
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="fresh-cash" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Opening Cash (GL 1010)', 'सुरुवाती नगद (GL 1010)')}
                    </label>
                    <input
                      id="fresh-cash"
                      type="number"
                      min="0"
                      value={freshCash}
                      onChange={(e) => setFreshCash(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="fresh-bank" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Opening Bank (GL 1020)', 'सुरुवाती बैंक (GL 1020)')}
                    </label>
                    <input
                      id="fresh-bank"
                      type="number"
                      min="0"
                      value={freshBank}
                      onChange={(e) => setFreshBank(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md font-mono"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setShowFreshWizard(false)}
                  >
                    {tx(language, 'Cancel', 'रद्द गर्नुहोस्')}
                  </Button>
                  <Button type="submit" size="sm" variant="primary">
                    {tx(language, 'Initialize Clean Books', 'नयाँ सफा खाता खोल्नुहोस्')}
                  </Button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}

      {subTab === 'studio' && (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <CustomizationStudioPanel
            state={state}
            language={language}
            disabled={!canPerformAction(activeStaffRole, 'EDIT_COMPANY')}
            onUpdateCompany={(updates) => onUpdateCompany?.(updates)}
          />
        </Suspense>
      )}

      {subTab === 'plugs' && (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <PlugHarnessPanel
            state={state}
            language={language}
            activeStaffRole={activeStaffRole}
            onTogglePlugin={onTogglePlugin}
            onOpenAuditReport={onOpenAuditReport}
          />
        </Suspense>
      )}

      {/* Offline Backup Export & Verified Restore */}
      {subTab === 'backup' && (
        <section
          id="backup-restore-card"
          className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5 ${focusTarget === 'backup-restore-card' ? 'kosh-focus-highlight' : ''}`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {tx(language, 'Offline JSON Backup & Verified Ledger Restore', 'अफलाइन JSON ब्याकअप र प्रमाणित रिस्टोर')}
              </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                language,
                'Every imported backup is checked for SHA-256 hash-chain integrity, Trial Balance equality, and Balance Sheet balance before replacing your device ledger.',
                'ब्याकअप रिस्टोर गर्नु अघि SHA-256 ह्यास चेन, ट्रायल ब्यालेन्स र वासलात सन्तुलन स्वतः प्रमाणित हुन्छ।'
              )}
            </p>
            <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 mt-1">
              {tx(language, 'Last Backup:', 'अन्तिम ब्याकअप:')}{' '}
              {lastBackupIso
                ? lastBackupIso.slice(0, 16).replace('T', ' ')
                : tx(language, 'Never', 'छैन')}{' '}
              · {tx(language, 'Retention:', 'संरक्षण:')} {retention.spanYears}/{retention.targetYears} yrs ·{' '}
              {retention.totalAuditRecords} {tx(language, 'audit logs', 'अडिट अभिलेख')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setShowTallyImport(true)}
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Import Tally XML', 'Tally XML आयात')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={handleDownloadBackup}
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Plain JSON (Redacted)', 'JSON ब्याकअप')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setEncryptError('');
                setShowEncryptModal(true);
              }}
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Encrypted Backup', 'इन्क्रिप्टेड ब्याकअप')}
            </Button>
          </div>
        </div>

        {restoreStatus && (
          <div className="p-3 text-xs bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 rounded-md flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>{restoreStatus}</span>
          </div>
        )}

        <div className="p-4 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800/60 space-y-3 text-xs">
          <label
            htmlFor="restore-json-file"
            className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
          >
            <Upload className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <span>
              {tx(
                language,
                'Select a Kosh `.json` or `.kosh.enc.json` Backup File (max 10 MB)',
                'जाँच र रिस्टोर गर्न `.json` वा `.kosh.enc.json` ब्याकअप छान्नुहोस्'
              )}
            </span>
          </label>
          <input
            id="restore-json-file"
            type="file"
            accept=".json,application/json"
            onChange={handleBackupFileSelected}
            className="block w-full text-xs text-slate-600 dark:text-slate-400 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border file:border-slate-300 dark:file:border-slate-700 file:text-xs file:font-medium file:bg-white dark:file:bg-slate-900 file:text-slate-700 dark:file:text-slate-200 hover:file:bg-slate-100 dark:hover:file:bg-slate-800"
          />
        </div>

        {pendingEncrypted && (
          <form
            onSubmit={handleDecryptRestore}
            className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-lg space-y-3 text-xs"
          >
            <div className="flex items-start gap-2 text-slate-800 dark:text-slate-200">
              <KeyRound className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  {tx(language, 'Encrypted Backup Detected (AES-256-GCM)', 'इन्क्रिप्टेड ब्याकअप भेटियो')}
                </p>
                <p className="text-slate-600 dark:text-slate-400 font-mono mt-0.5">
                  {pendingEncrypted.meta.companyName} · PAN {pendingEncrypted.meta.panVatNo} · FY {pendingEncrypted.meta.fiscalYear}
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                value={decryptPass}
                onChange={(e) => setDecryptPass(e.target.value)}
                placeholder={tx(language, 'Enter backup passphrase', 'पासफ्रेज राख्नुहोस्')}
                aria-label={tx(language, 'Backup passphrase', 'ब्याकअप पासफ्रेज')}
                className="flex-1 h-10 px-3 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs"
              />
              <Button type="submit" size="sm" variant="primary">
                {tx(language, 'Decrypt & Verify', 'खोल्नुहोस् र जाँच्नुहोस्')}
              </Button>
            </div>
            {decryptError && <p className="text-rose-700 dark:text-rose-400">{decryptError}</p>}
          </form>
        )}

        {restoreCandidate && (
          <div
            className={`p-4 rounded-lg border text-xs space-y-3 ${
              restoreCandidate.valid
                ? 'bg-emerald-50/50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800'
            }`}
          >
            {!restoreCandidate.valid ? (
              <div className="flex items-start gap-2 text-rose-800 dark:text-rose-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {tx(language, 'Backup Verification Failed', 'ब्याकअप प्रमाणीकरण असफल')}
                  </p>
                  <p className="mt-0.5">{restoreCandidate.error}</p>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-start gap-2 text-emerald-900 dark:text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="w-full space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">
                        {tx(
                          language,
                          'Backup Passed SHA-256 Chain, Trial Balance & Balance Sheet Verification',
                          'ब्याकअपले SHA-256 चेन, ट्रायल ब्यालेन्स र वासलात जाँच पास गर्यो'
                        )}
                      </p>
                      {restoreCandidate.summary?.panVatNo &&
                      restoreCandidate.summary.panVatNo !== state.company.panVatNo ? (
                        <StatusLabel tone="caution">
                          {tx(language, 'Different PAN / Business', 'फरक PAN / व्यवसाय')}
                        </StatusLabel>
                      ) : (
                        <StatusLabel tone="positive">
                          {tx(language, 'Same PAN Matched', 'उही PAN मिल्यो')}
                        </StatusLabel>
                      )}
                    </div>

                    {/* Side-by-Side Comparison Preview: Current Device vs Incoming Sync Bundle */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 rounded-md p-3 text-slate-700 dark:text-slate-300">
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Company & PAN', 'व्यवसाय र PAN')}</p>
                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {restoreCandidate.summary?.companyName}
                        </p>
                        <p className="font-mono text-slate-600 dark:text-slate-400">
                          {restoreCandidate.summary?.panVatNo} · {tx(language, 'Current:', 'हाल:')} {state.company.panVatNo}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Fiscal Year', 'आर्थिक वर्ष')}</p>
                        <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {restoreCandidate.summary?.fiscalYear}
                        </p>
                        <p className="font-mono text-slate-500 dark:text-slate-400">
                          {tx(language, 'Current:', 'हाल:')} {state.company.fiscalYear}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Invoices (Incoming vs Current)', 'बीजक तुलना')}</p>
                        <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {restoreCandidate.summary?.invoiceCount ?? 0}{' '}
                          <span className="text-slate-500 dark:text-slate-400 font-normal">
                            ({(() => {
                              const d = (restoreCandidate.summary?.invoiceCount ?? 0) - state.invoices.length;
                              return d >= 0 ? `+${d}` : String(d);
                            })()})
                          </span>
                        </p>
                        <p className="font-mono text-slate-500 dark:text-slate-400">
                          {tx(language, 'Current:', 'हाल:')} {state.invoices.length}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Vouchers & Audit', 'भौचर र अडिट')}</p>
                        <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {restoreCandidate.summary?.voucherCount ?? 0} JV · {restoreCandidate.summary?.auditEntries ?? 0} logs
                        </p>
                        <p className="font-mono text-slate-500 dark:text-slate-400">
                          {tx(language, 'Current:', 'हाल:')} {state.journalEntries.length} JV · {state.auditLogs.length} logs
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
                {onApplyRestoredState && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={!canPerformAction(activeStaffRole, 'RESTORE_BACKUP')}
                      onClick={handleApplyRestore}
                    >
                      {tx(language, 'Confirm & Restore Verified Books', 'प्रमाणित खाता रिस्टोर गर्नुहोस्')}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setRestoreCandidate(null)}
                    >
                      {tx(language, 'Discard', 'हटाउनुहोस्')}
                    </Button>
                    {!canPerformAction(activeStaffRole, 'RESTORE_BACKUP') && (
                      <span className="text-xs text-amber-700 dark:text-amber-400">
                        {tx(language, 'Owner PIN required to restore backups.', 'ब्याकअप रिस्टोर गर्न मालिकको पिन चाहिन्छ।')}
                      </span>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
        {onSavePinConfig && (
          <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                  {tx(language, 'Session PIN Lock (Shared Counter Protection)', 'सत्र पिन लक')}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {pinConfig?.enabled
                    ? tx(
                        language,
                        `Enabled · Auto-locks after ${pinConfig.autoLockMinutes} min idle`,
                        `सक्रिय · ${pinConfig.autoLockMinutes} मिनेट निष्क्रियपछि स्वतः लक`
                      )
                    : tx(
                        language,
                        'Optional 4–6 digit PIN to lock this device screen when stepping away from the shop.',
                        'पसलबाट बाहिर जाँदा स्क्रिन सुरक्षित राख्न ऐच्छिक ४–६ अंकको पिन सेट गर्नुहोस्।'
                      )}
                </p>
              </div>
              {pinConfig?.enabled && (
                <div className="flex items-center gap-2">
                  {onLockNow && (
                    <Button size="sm" variant="secondary" onClick={onLockNow}>
                      {tx(language, 'Lock Now', 'अहिले लक')}
                    </Button>
                  )}
                  {onClearPinConfig && canPerformAction(activeStaffRole, 'MANAGE_SECURITY') && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        onClearPinConfig();
                        setPinMsg(tx(language, 'Session PIN lock disabled.', 'पिन लक बन्द गरियो।'));
                      }}
                    >
                      {tx(language, 'Disable PIN', 'पिन हटाउनुहोस्')}
                    </Button>
                  )}
                </div>
              )}
            </div>

            {canPerformAction(activeStaffRole, 'MANAGE_SECURITY') ? (
              <form onSubmit={handleSavePin} className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs items-end">
                <div>
                  <label htmlFor="pin-new" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {pinConfig?.enabled
                      ? tx(language, 'New Owner PIN (4–6 digits)', 'नयाँ मालिक पिन')
                      : tx(language, 'Owner PIN (4–6 digits)', 'मालिक पिन (४–६ अंक)')}
                  </label>
                  <input
                    id="pin-new"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinDraft}
                    onChange={(e) =>
                      setPinDraft(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))
                    }
                    className="w-full h-10 px-3 font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="pin-confirm" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Confirm PIN', 'पिन पुष्टि')}
                  </label>
                  <input
                    id="pin-confirm"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinConfirm}
                    onChange={(e) =>
                      setPinConfirm(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))
                    }
                    className="w-full h-10 px-3 font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="pin-timeout" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Auto-Lock (min)', 'स्वतः लक (मिनेट)')}
                  </label>
                  <input
                    id="pin-timeout"
                    type="number"
                    min={1}
                    max={120}
                    value={pinAutoLockMin}
                    onChange={(e) => setPinAutoLockMin(e.target.value)}
                    className="w-full h-10 px-3 font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
                  />
                </div>
                <Button type="submit" size="sm" variant="primary" className="h-10">
                  {pinConfig?.enabled
                    ? tx(language, 'Update Owner PIN', 'मालिक पिन बदल्नुहोस्')
                    : tx(language, 'Enable PIN Lock', 'पिन लक राख्नुहोस्')}
                </Button>
              </form>
            ) : (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                {tx(language, 'Only an Owner PIN can change security settings or disable PIN lock.', 'सुरक्षा सेटिङ परिवर्तन गर्न मालिकको पिन चाहिन्छ।')}
              </p>
            )}
            {pinError && <p className="text-xs text-rose-700 dark:text-rose-400">{pinError}</p>}
            {pinMsg && <p className="text-xs text-emerald-700 dark:text-emerald-400">{pinMsg}</p>}
            {pinConfig?.enabled && (
              <StaffRolesPanel
                pinConfig={pinConfig}
                language={language}
                activeStaffRole={activeStaffRole}
                onUpdateConfig={onSavePinConfig}
              />
            )}
          </div>
        )}

        <Suspense fallback={<Skeleton className="h-36 w-full" />}>
          <ServerSyncPanel
            state={state}
            workspaceId={workspaceId ?? 'default'}
            language={language}
            activeStaffRole={activeStaffRole}
            onApplyRemoteRestore={(restored) => onApplyRestoredState?.(restored)}
          />
        </Suspense>
      </section>
    )}

    <Modal
      open={showEncryptModal}
      onClose={() => {
        setShowEncryptModal(false);
        setEncryptError('');
      }}
      title={tx(language, 'Export AES-256 Encrypted Backup', 'AES-256 इन्क्रिप्टेड ब्याकअप निर्यात')}
      size="md"
    >
      <form onSubmit={handleDownloadEncryptedBackup} className="space-y-3 text-xs">
        <p className="text-slate-600 dark:text-slate-400">
          {tx(
            language,
            'Your ledger is encrypted locally in your browser with PBKDF2-SHA256 and AES-256-GCM. Keep this passphrase safe — it cannot be recovered if lost.',
            'तपाईंको खाता ब्राउजरमै AES-256-GCM बाट इन्क्रिप्ट हुन्छ। पासफ्रेज सुरक्षित राख्नुहोस् — हराएमा पुन: प्राप्ति हुँदैन।'
          )}
        </p>
        <div>
          <label htmlFor="enc-pass" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            {tx(language, 'Passphrase (min 8 chars)', 'पासफ्रेज (कम्तीमा ८ अक्षर)')}
          </label>
          <input
            id="enc-pass"
            type="password"
            value={encryptPass}
            onChange={(e) => setEncryptPass(e.target.value)}
            className="w-full h-11 px-3 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
          />
        </div>
        <div>
          <label htmlFor="enc-pass-confirm" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            {tx(language, 'Confirm Passphrase', 'पासफ्रेज पुष्टि')}
          </label>
          <input
            id="enc-pass-confirm"
            type="password"
            value={encryptPassConfirm}
            onChange={(e) => setEncryptPassConfirm(e.target.value)}
            className="w-full h-11 px-3 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
          />
        </div>
        {encryptError && <p className="text-rose-700 dark:text-rose-400">{encryptError}</p>}
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <Button type="button" variant="secondary" onClick={() => setShowEncryptModal(false)}>
            {tx(language, 'Cancel', 'रद्द')}
          </Button>
          <Button type="submit" variant="primary" disabled={encryptBusy}>
            {encryptBusy
              ? tx(language, 'Encrypting...', 'इन्क्रिप्ट हुँदैछ...')
              : tx(language, 'Encrypt & Download', 'इन्क्रिप्ट गरी डाउनलोड')}
          </Button>
        </div>
      </form>
    </Modal>

      <CbmsModals
        state={state}
        language={language}
        cbmsPreview={cbmsPreview}
        copied={copied}
        onCopyJson={handleCopyJson}
        onCloseCbmsPreview={() => setCbmsPreview(null)}
        annex3Pack={annex3Pack}
        onCloseAnnex3Pack={() => setAnnex3Pack(null)}
        fallbackSheetText={fallbackSheetText}
        onCloseFallbackSheet={() => setFallbackSheetText(null)}
      />

      {/* Tally XML Import Wizard */}
      <TallyImportModal
        open={showTallyImport}
        onClose={() => setShowTallyImport(false)}
        state={state}
        language={language}
        onApplyImportedState={(nextState) => {
          onApplyRestoredState?.(nextState);
        }}
      />
    </div>
  );
};
