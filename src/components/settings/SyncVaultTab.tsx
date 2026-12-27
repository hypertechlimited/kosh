import React, { lazy, Suspense, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  KeyRound,
  Lock,
  Upload,
} from 'lucide-react';
import { computeRetentionStatus } from '../../core/automationEngine';
import { getTodayAdIso } from '../../core/bikramSambat';
import {
  encryptFiscalYearArchive,
  formatFyArchiveFilename,
  listAvailableFiscalYears,
} from '../../core/fyArchive';
import { verifyAndPrepareRestore } from '../../core/irdEngine';
import { tx } from '../../core/i18n';
import {
  canPerformAction,
  decryptBackupPayload,
  encryptBackupPayload,
  type EncryptedBackupEnvelope,
  IMPORT_LIMITS,
  isEncryptedBackupEnvelope,
  redactSensitiveLedgerFields,
  safeJsonParse,
  type StaffRole,
} from '../../core/security';
import type { KoshLedgerState, Language } from '../../core/types';
import { TallyImportModal } from '../TallyImportModal';
import { Button, Modal, SelectField, Skeleton, StatusLabel, TextField } from '../ui';

const ServerSyncPanel = lazy(() =>
  import('../compliance/ServerSyncPanel').then((m) => ({ default: m.ServerSyncPanel }))
);

export interface SyncVaultTabProps {
  state: KoshLedgerState;
  workspaceId: string;
  language: Language;
  lastBackupIso?: string | null;
  snapshotCount: number;
  activeStaffRole?: StaffRole | null;
  focusTarget?: string;
  onBackupExported: () => void;
  onApplyRestoredState: (restoredState: KoshLedgerState) => void;
  onSaveSnapshotNow?: () => void;
}

export const SyncVaultTab: React.FC<SyncVaultTabProps> = ({
  state,
  workspaceId,
  language,
  lastBackupIso,
  snapshotCount,
  activeStaffRole,
  focusTarget,
  onBackupExported,
  onApplyRestoredState,
  onSaveSnapshotNow,
}) => {
  const [restoreCandidate, setRestoreCandidate] = useState<
    ReturnType<typeof verifyAndPrepareRestore> | null
  >(null);
  const [restoreStatus, setRestoreStatus] = useState<string | null>(null);
  const [pendingEncrypted, setPendingEncrypted] = useState<EncryptedBackupEnvelope | null>(null);
  const [decryptPass, setDecryptPass] = useState('');
  const [decryptError, setDecryptError] = useState('');
  const [showEncryptModal, setShowEncryptModal] = useState(false);
  const [exportMode, setExportMode] = useState<'FULL_BACKUP' | 'FY_ARCHIVE'>('FULL_BACKUP');
  const availableYears = useMemo(() => listAvailableFiscalYears(state), [state]);
  const [selectedFy, setSelectedFy] = useState<string>(state.company.fiscalYear);
  const [encryptPass, setEncryptPass] = useState('');
  const [encryptPassConfirm, setEncryptPassConfirm] = useState('');
  const [encryptError, setEncryptError] = useState('');
  const [encryptBusy, setEncryptBusy] = useState(false);
  const [showTallyImport, setShowTallyImport] = useState(false);

  const retention = useMemo(() => computeRetentionStatus(state), [state]);
  const canRestore = canPerformAction(activeStaffRole, 'RESTORE_BACKUP');
  const canImportTally = canPerformAction(activeStaffRole, 'IMPORT_TALLY');

  const handleDownloadBackup = () => {
    const redacted = redactSensitiveLedgerFields(state);
    const blob = new Blob([JSON.stringify(redacted, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kosh-backup-${state.company.panVatNo}-${getTodayAdIso()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onBackupExported();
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
      setEncryptError(tx(language, 'Passphrase must be at least 8 characters.', 'पासफ्रेज कम्तीमा ८ अक्षरको हुनुपर्छ।'));
      return;
    }
    if (encryptPass !== encryptPassConfirm) {
      setEncryptError(tx(language, 'Passphrases do not match.', 'पासफ्रेज मिलेन।'));
      return;
    }
    setEncryptBusy(true);
    try {
      if (exportMode === 'FY_ARCHIVE') {
        const archive = await encryptFiscalYearArchive(state, selectedFy, encryptPass);
        const blob = new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = formatFyArchiveFilename(state.company.panVatNo, selectedFy);
        a.click();
        URL.revokeObjectURL(url);
        setRestoreStatus(
          tx(
            language,
            `Encrypted FY ${selectedFy} BYOS archive exported (${archive.summary.invoiceCount} bills, CBMS token redacted).`,
            `आ.व. ${selectedFy} को इन्क्रिप्टेड BYOS आर्काइभ डाउनलोड भयो।`
          )
        );
      } else {
        const envelope = await encryptBackupPayload(state, encryptPass);
        const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `kosh-backup-${state.company.panVatNo}-${getTodayAdIso()}.kosh.enc.json`;
        a.click();
        URL.revokeObjectURL(url);
        setRestoreStatus(
          tx(language, 'AES-256 encrypted backup exported successfully.', 'AES-256 इन्क्रिप्टेड ब्याकअप डाउनलोड भयो।')
        );
      }
      onBackupExported();
      setShowEncryptModal(false);
      setEncryptPass('');
      setEncryptPassConfirm('');
    } catch (err) {
      setEncryptError(err instanceof Error ? err.message : 'Encryption failed.');
    } finally {
      setEncryptBusy(false);
    }
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setRestoreStatus(null);
    setPendingEncrypted(null);
    setDecryptPass('');
    setDecryptError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > IMPORT_LIMITS.MAX_BACKUP_BYTES) {
      setRestoreCandidate({ valid: false, error: 'Backup file exceeds the 10 MB safety limit.' });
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
      setRestoreCandidate(verifyAndPrepareRestore(text));
    } catch {
      setRestoreCandidate({ valid: false, error: 'Unable to read selected backup file.' });
    }
  };

  const handleDecryptRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingEncrypted) return;
    setDecryptError('');
    try {
      const decryptedJson = await decryptBackupPayload(pendingEncrypted, decryptPass);
      setRestoreCandidate(verifyAndPrepareRestore(decryptedJson));
      setPendingEncrypted(null);
      setDecryptPass('');
    } catch (err) {
      setDecryptError(err instanceof Error ? err.message : 'Decryption failed.');
    }
  };

  const handleApplyRestore = () => {
    if (!restoreCandidate?.valid || !restoreCandidate.state) return;
    onApplyRestoredState(restoreCandidate.state);
    setRestoreStatus(
      tx(
        language,
        `Restored verified books for ${restoreCandidate.summary?.companyName ?? 'company'} (${restoreCandidate.summary?.voucherCount ?? 0} vouchers).`,
        `${restoreCandidate.summary?.companyName ?? 'कम्पनी'} को प्रमाणित खाता पुनर्स्थापित भयो।`
      )
    );
    setRestoreCandidate(null);
  };

  return (
    <div className="space-y-6">
      <section
        id="backup-restore-card"
        className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 sm:p-6 space-y-5 ${
          focusTarget === 'backup-restore-card' ? 'kosh-focus-highlight' : ''
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Local Vault, Backups & Verified Restore', 'स्थानीय भल्ट, ब्याकअप र प्रमाणित रिस्टोर')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tx(
                language,
                'Every backup is verified for SHA-256 hash-chain integrity, Trial Balance equality, and Balance Sheet balance before replacing local books.',
                'ब्याकअप रिस्टोर गर्नुअघि SHA-256 ह्यास चेन, ट्रायल ब्यालेन्स र वासलात सन्तुलन स्वतः जाँचिन्छ।'
              )}
            </p>
            <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 pt-1">
              {tx(language, 'Last Backup:', 'अन्तिम ब्याकअप:')}{' '}
              {lastBackupIso ? lastBackupIso.slice(0, 16).replace('T', ' ') : tx(language, 'Never', 'छैन')} ·{' '}
              {tx(language, 'Vault Snapshots:', 'भल्ट स्न्यापसट:')} {snapshotCount} ·{' '}
              {tx(language, 'Retention:', 'संरक्षण:')} {retention.spanYears}/{retention.targetYears} yrs
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onSaveSnapshotNow && canRestore && (
              <Button size="sm" variant="secondary" onClick={onSaveSnapshotNow}>
                {tx(language, 'Save Snapshot', 'स्न्यापसट सेभ')}
              </Button>
            )}
            {canImportTally && (
              <Button size="sm" variant="secondary" onClick={() => setShowTallyImport(true)}>
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Import Tally XML', 'Tally XML आयात')}
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={handleDownloadBackup}>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'JSON Backup', 'JSON ब्याकअप')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setExportMode('FY_ARCHIVE');
                setSelectedFy(availableYears[0] ?? state.company.fiscalYear);
                setEncryptError('');
                setShowEncryptModal(true);
              }}
            >
              <Lock className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
              {tx(language, 'FY Archive', 'आ.व. आर्काइभ')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setExportMode('FULL_BACKUP');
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
          <div
            role="status"
            className="p-3 text-xs bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 rounded-md flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <span>{restoreStatus}</span>
          </div>
        )}

        <div className="p-4 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800/50 space-y-2.5 text-xs">
          <label
            htmlFor="settings-restore-file"
            className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
          >
            <Upload className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <span>
              {tx(
                language,
                'Select a Kosh .json or .kosh.enc.json backup file to verify and restore (max 10 MB)',
                'जाँच र रिस्टोर गर्न .json वा .kosh.enc.json ब्याकअप फाइल छान्नुहोस् (अधिकतम १० MB)'
              )}
            </span>
          </label>
          <input
            id="settings-restore-file"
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
            <div className="flex flex-col sm:flex-row sm:items-end gap-2">
              <div className="flex-1">
                <TextField
                  id="decrypt-pass"
                  label={tx(language, 'Backup Passphrase', 'ब्याकअप पासफ्रेज')}
                  type="password"
                  value={decryptPass}
                  onChange={(e) => setDecryptPass(e.target.value)}
                  placeholder={tx(language, 'Enter backup passphrase', 'पासफ्रेज राख्नुहोस्')}
                />
              </div>
              <Button type="submit" size="sm" variant="primary" className="h-11 shrink-0">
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
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold">
                    {tx(language, 'Backup Verification Failed', 'ब्याकअप प्रमाणीकरण असफल')}
                  </p>
                  <p className="mt-0.5">{restoreCandidate.error}</p>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-emerald-900 dark:text-emerald-200">
                  <p className="font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    {tx(language, 'SHA-256 Chain, Trial Balance & Balance Sheet Verified', 'ब्याकअप प्रमाणीकरण सफल')}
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
                <p className="font-mono text-slate-700 dark:text-slate-300">
                  {restoreCandidate.summary?.companyName} · PAN {restoreCandidate.summary?.panVatNo} ·{' '}
                  {restoreCandidate.summary?.invoiceCount ?? 0} bills · {restoreCandidate.summary?.voucherCount ?? 0} JV
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="primary" disabled={!canRestore} onClick={handleApplyRestore}>
                    {tx(language, 'Confirm & Restore Books', 'प्रमाणित खाता रिस्टोर गर्नुहोस्')}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setRestoreCandidate(null)}>
                    {tx(language, 'Discard', 'हटाउनुहोस्')}
                  </Button>
                  {!canRestore && (
                    <span className="text-amber-700 dark:text-amber-400">
                      {tx(language, 'Owner PIN required to restore.', 'रिस्टोर गर्न मालिकको पिन चाहिन्छ।')}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        <Suspense fallback={<Skeleton className="h-44 w-full" />}>
          <ServerSyncPanel
            state={state}
            workspaceId={workspaceId}
            language={language}
            activeStaffRole={activeStaffRole}
            onApplyRemoteRestore={(restored) => {
              onApplyRestoredState(restored);
              setRestoreStatus(
                tx(
                  language,
                  'Restored verified ledger snapshot from your encrypted sync server.',
                  'इन्क्रिप्टेड सर्भरबाट प्रमाणित खाता पुनर्स्थापित भयो।'
                )
              );
            }}
          />
        </Suspense>
      </section>

      <Modal
        open={showEncryptModal}
        onClose={() => {
          setShowEncryptModal(false);
          setEncryptPass('');
          setEncryptPassConfirm('');
          setEncryptError('');
        }}
        title={
          exportMode === 'FY_ARCHIVE'
            ? tx(language, 'Export Encrypted FY Archive (BYOS)', 'इन्क्रिप्टेड आ.व. आर्काइभ डाउनलोड')
            : tx(language, 'Export AES-256 Encrypted Backup', 'AES-256 इन्क्रिप्टेड ब्याकअप डाउनलोड')
        }
        size="sm"
      >
        <form onSubmit={handleDownloadEncryptedBackup} className="space-y-3 text-xs">
          <p className="text-slate-600 dark:text-slate-400">
            {exportMode === 'FY_ARCHIVE'
              ? tx(
                  language,
                  'Packages one fiscal year with CBMS tokens redacted, SHA-256 integrity hash, and AES-256-GCM encryption for USB/cloud cold storage or CA handoff.',
                  'CBMS टोकन हटाई, SHA-256 जाँच र AES-256-GCM इन्क्रिप्सन सहित एक आर्थिक वर्षको आर्काइभ बनाउँछ।'
                )
              : tx(
                  language,
                  'Choose a passphrase (at least 8 characters). You will need this exact passphrase to restore the backup.',
                  'कम्तीमा ८ अक्षरको पासफ्रेज राख्नुहोस्। रिस्टोर गर्दा यही पासफ्रेज आवश्यक पर्छ।'
                )}
          </p>
          {exportMode === 'FY_ARCHIVE' && (
            <SelectField
              id="enc-fy-select"
              label={tx(language, 'Fiscal Year (BS)', 'आर्थिक वर्ष (वि.सं.)')}
              value={selectedFy}
              onChange={(e) => setSelectedFy(e.target.value)}
            >
              {availableYears.map((fy) => (
                <option key={fy} value={fy}>
                  FY {fy}
                </option>
              ))}
            </SelectField>
          )}
          <TextField
            id="enc-pass"
            label={tx(language, 'Passphrase', 'पासफ्रेज')}
            type="password"
            value={encryptPass}
            onChange={(e) => setEncryptPass(e.target.value)}
          />
          <TextField
            id="enc-pass-confirm"
            label={tx(language, 'Confirm Passphrase', 'पासफ्रेज पुष्टि')}
            type="password"
            value={encryptPassConfirm}
            onChange={(e) => setEncryptPassConfirm(e.target.value)}
          />
          {encryptError && <p className="text-rose-700 dark:text-rose-400">{encryptError}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setShowEncryptModal(false)}
            >
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" size="sm" variant="primary" disabled={encryptBusy}>
              {encryptBusy
                ? tx(language, 'Encrypting...', 'इन्क्रिप्ट हुँदै...')
                : tx(language, 'Encrypt & Download', 'इन्क्रिप्ट गरी डाउनलोड')}
            </Button>
          </div>
        </form>
      </Modal>

      {showTallyImport && (
        <TallyImportModal
          open={showTallyImport}
          onClose={() => setShowTallyImport(false)}
          state={state}
          language={language}
          onApplyImportedState={(mergedState) => {
            onApplyRestoredState(mergedState);
            setShowTallyImport(false);
            setRestoreStatus(
              tx(language, 'Tally XML vouchers imported and verified.', 'Tally XML भौचर आयात र प्रमाणित भयो।')
            );
          }}
        />
      )}
    </div>
  );
};
