import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Download,
  History,
  Lock,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import {
  checkSyncServerHealth,
  compareLedgerSnapshots,
  listSyncSnapshotHistory,
  loadServerSyncConfig,
  pullEncryptedLedgerFromServer,
  pullSyncHistorySnapshot,
  pushEncryptedLedgerToServer,
  saveServerSyncConfig,
  triggerSafetyBackupDownload,
  type RestoreValidationResult,
  type SyncHealthCheckResult,
  type SyncSnapshotSummary,
} from '../../core/serverSync';
import { canPerformAction, type StaffRole } from '../../core/security';
import type { KoshLedgerState, Language } from '../../core/types';
import { Button } from '../ui';

export interface ServerSyncPanelProps {
  state: KoshLedgerState;
  workspaceId: string;
  language: Language;
  activeStaffRole?: StaffRole | null;
  onApplyRemoteRestore: (restored: KoshLedgerState) => void;
}

export const ServerSyncPanel: React.FC<ServerSyncPanelProps> = ({
  state,
  workspaceId,
  language,
  activeStaffRole,
  onApplyRemoteRestore,
}) => {
  const [config, setConfig] = useState(() => loadServerSyncConfig(workspaceId));
  const [endpointDraft, setEndpointDraft] = useState(() => config.endpointUrl);
  const [allowLanHttp, setAllowLanHttp] = useState(() => config.allowLocalLanHttp);
  const [passphrase, setPassphrase] = useState('');
  const [bearerToken, setBearerToken] = useState('');
  const [busy, setBusy] = useState<'push' | 'pull' | 'health' | 'history' | 'history-pull' | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [healthResult, setHealthResult] = useState<SyncHealthCheckResult | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyItems, setHistoryItems] = useState<SyncSnapshotSummary[]>([]);
  const [conflictInfo, setConflictInfo] = useState<{
    serverRevision: number;
    updatedAtIso?: string;
    message: string;
  } | null>(null);
  const [pendingPull, setPendingPull] = useState<{
    serverRevision: number;
    updatedAtIso?: string;
    fromHistory?: boolean;
    restore: RestoreValidationResult;
  } | null>(null);

  useEffect(() => {
    const loaded = loadServerSyncConfig(workspaceId);
    setConfig(loaded);
    setEndpointDraft(loaded.endpointUrl);
    setAllowLanHttp(loaded.allowLocalLanHttp);
    setPassphrase('');
    setBearerToken('');
    setConflictInfo(null);
    setPendingPull(null);
    setHealthResult(null);
    setHistoryItems([]);
    setHistoryOpen(false);
    setStatusMsg(null);
    setErrorMsg(null);
  }, [workspaceId]);

  const persistEndpoint = (patch?: Partial<typeof config>) => {
    const next = {
      ...config,
      endpointUrl: endpointDraft.trim(),
      allowLocalLanHttp: allowLanHttp,
      ...patch,
    };
    setConfig(next);
    saveServerSyncConfig(workspaceId, next);
  };

  const handleCheckHealth = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setHealthResult(null);
    setBusy('health');
    try {
      persistEndpoint();
      const result = await checkSyncServerHealth({
        workspaceId,
        endpointUrl: endpointDraft,
        allowLocalLanHttp: allowLanHttp,
        bearerToken,
      });
      setHealthResult(result);
      if (result.ok && typeof result.serverRevision === 'number') {
        persistEndpoint({ lastServerRevision: result.serverRevision });
      }
    } finally {
      setBusy(null);
    }
  };

  const handleLoadHistory = async (forceOpen = false) => {
    if (historyOpen && !forceOpen) {
      setHistoryOpen(false);
      return;
    }
    setErrorMsg(null);
    setBusy('history');
    try {
      persistEndpoint();
      const res = await listSyncSnapshotHistory({
        workspaceId,
        endpointUrl: endpointDraft,
        allowLocalLanHttp: allowLanHttp,
        bearerToken,
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setHistoryItems(res.snapshots);
      setHistoryOpen(true);
    } finally {
      setBusy(null);
    }
  };

  const handlePullHistoryRevision = async (revision: number) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setPendingPull(null);
    setBusy('history-pull');
    try {
      const result = await pullSyncHistorySnapshot({
        workspaceId,
        endpointUrl: endpointDraft,
        revision,
        allowLocalLanHttp: allowLanHttp,
        passphrase,
        bearerToken,
      });
      if (result.status === 'OK') {
        if (!result.restore.valid) {
          setErrorMsg(result.restore.error ?? 'Archived snapshot failed integrity verification.');
          return;
        }
        setConflictInfo(null);
        setPendingPull({
          serverRevision: result.serverRevision,
          updatedAtIso: result.updatedAtIso,
          fromHistory: true,
          restore: result.restore,
        });
      } else {
        setErrorMsg(result.message);
      }
    } finally {
      setBusy(null);
    }
  };

  const handlePush = async (forceOverwrite = false) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy('push');
    try {
      persistEndpoint();
      const result = await pushEncryptedLedgerToServer({
        state,
        workspaceId,
        endpointUrl: endpointDraft,
        allowLocalLanHttp: allowLanHttp,
        passphrase,
        bearerToken,
        baseRevision: config.lastServerRevision ?? 0,
        forceOverwrite,
      });

      if (result.status === 'SYNCED') {
        setConflictInfo(null);
        persistEndpoint({
          lastServerRevision: result.serverRevision,
          lastSyncedAtIso: result.savedAtIso,
        });
        setStatusMsg(
          tx(
            language,
            `Encrypted snapshot synced to server (revision ${result.serverRevision}).`,
            `इन्क्रिप्टेड खाता सर्भरमा सिङ्क भयो (संस्करण ${result.serverRevision})।`
          )
        );
        if (historyOpen) {
          void handleLoadHistory(true);
        }
      } else if (result.status === 'CONFLICT') {
        setConflictInfo({
          serverRevision: result.serverRevision,
          updatedAtIso: result.updatedAtIso,
          message: result.message,
        });
      } else {
        setErrorMsg(result.message);
      }
    } finally {
      setBusy(null);
    }
  };

  const handlePull = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setPendingPull(null);
    setBusy('pull');
    try {
      persistEndpoint();
      const result = await pullEncryptedLedgerFromServer({
        workspaceId,
        endpointUrl: endpointDraft,
        allowLocalLanHttp: allowLanHttp,
        passphrase,
        bearerToken,
      });

      if (result.status === 'OK') {
        if (!result.restore.valid) {
          setErrorMsg(result.restore.error ?? 'Remote snapshot failed verification.');
          return;
        }
        setConflictInfo(null);
        setPendingPull({
          serverRevision: result.serverRevision,
          updatedAtIso: result.updatedAtIso,
          fromHistory: false,
          restore: result.restore,
        });
      } else if (result.status === 'NOT_FOUND') {
        setStatusMsg(
          tx(
            language,
            'No snapshot exists on this server for this workspace yet. Push to create revision 1.',
            'यस कार्यक्षेत्रको लागि सर्भरमा अझै कुनै स्न्यापसट छैन। पहिलो संस्करण पठाउन Push गर्नुहोस्।'
          )
        );
      } else {
        setErrorMsg(result.message);
      }
    } finally {
      setBusy(null);
    }
  };

  const handleConfirmApplyPull = () => {
    if (!pendingPull?.restore.valid || !pendingPull.restore.state) return;
    const savedFilename = triggerSafetyBackupDownload(state, workspaceId);
    onApplyRemoteRestore(pendingPull.restore.state);
    if (!pendingPull.fromHistory) {
      persistEndpoint({
        lastServerRevision: pendingPull.serverRevision,
        lastSyncedAtIso: pendingPull.updatedAtIso ?? new Date().toISOString(),
      });
    }
    setStatusMsg(
      tx(
        language,
        `Saved local safety backup (${savedFilename}) and restored verified books from server revision ${pendingPull.serverRevision}.`,
        `स्थानीय सुरक्षा ब्याकअप (${savedFilename}) सेभ गरी सर्भर संस्करण ${pendingPull.serverRevision} बाट खाता पुनर्स्थापित भयो।`
      )
    );
    setPendingPull(null);
  };

  const comparison = useMemo(() => {
    if (!pendingPull?.restore.valid || !pendingPull.restore.state) return null;
    return compareLedgerSnapshots(state, pendingPull.restore.state);
  }, [state, pendingPull]);

  const canRestore = canPerformAction(activeStaffRole, 'RESTORE_BACKUP');

  return (
    <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <Cloud className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            {tx(
              language,
              'Own-Server Encrypted Sync (Zero-Knowledge REST + Revision Check)',
              'आफ्नै सर्भरमा इन्क्रिप्टेड सिङ्क (Zero-Knowledge + Revision जाँच)'
            )}
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tx(
              language,
              'Your browser encrypts the ledger with PBKDF2-SHA256 + AES-256-GCM before upload. Your server only stores opaque ciphertext and checks revisions so offline devices never silently overwrite each other.',
              'तपाईंको खाता अपलोड हुनुअघि नै ब्राउजरमा AES-256-GCM द्वारा इन्क्रिप्ट हुन्छ। सर्भरले केवल इन्क्रिप्टेड डेटा र संस्करण नम्बर मात्र जाँच्छ।'
            )}
          </p>
          <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 mt-1">
            {tx(language, 'Workspace:', 'कार्यक्षेत्र:')} {workspaceId} ·{' '}
            {tx(language, 'Server Rev:', 'सर्भर संस्करण:')} {config.lastServerRevision ?? 0} ·{' '}
            {tx(language, 'Last Synced:', 'अन्तिम सिङ्क:')}{' '}
            {config.lastSyncedAtIso
              ? config.lastSyncedAtIso.slice(0, 16).replace('T', ' ')
              : tx(language, 'Never', 'छैन')}
          </p>
        </div>
        <Button
          size="xs"
          variant="secondary"
          onClick={() => setEndpointDraft('/api/sync')}
          className="whitespace-nowrap"
        >
          {tx(language, 'Use Built-in /api/sync', 'बिल्ट-इन /api/sync प्रयोग गर्नुहोस्')}
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div>
          <label
            htmlFor="sync-endpoint-url"
            className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            {tx(language, 'Server Sync Endpoint', 'सर्भर सिङ्क ठेगाना')}
          </label>
          <input
            id="sync-endpoint-url"
            type="text"
            value={endpointDraft}
            onChange={(e) => setEndpointDraft(e.target.value)}
            placeholder="/api/sync or https://sync.example.com/api/sync"
            className="w-full h-10 px-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
          />
        </div>
        <div>
          <label
            htmlFor="sync-passphrase"
            className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            {tx(language, 'Encryption Passphrase (Client-Only)', 'इन्क्रिप्सन पासफ्रेज')}
          </label>
          <input
            id="sync-passphrase"
            type="password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder={tx(language, 'Min 8 chars (never sent to server)', 'कम्तीमा ८ अक्षर')}
            className="w-full h-10 px-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
          />
        </div>
        <div>
          <label
            htmlFor="sync-bearer-token"
            className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            {tx(language, 'Server Bearer Token (Session Memory)', 'सर्भर Bearer टोकन')}
          </label>
          <input
            id="sync-bearer-token"
            type="password"
            value={bearerToken}
            onChange={(e) => setBearerToken(e.target.value)}
            placeholder={tx(language, 'Matches KOSH_SYNC_TOKEN on server', 'सर्भरको KOSH_SYNC_TOKEN')}
            className="w-full h-10 px-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
          <input
            type="checkbox"
            checked={allowLanHttp}
            onChange={(e) => setAllowLanHttp(e.target.checked)}
            className="rounded border-slate-300 dark:border-slate-700 text-teal-700"
          />
          <span>
            {tx(
              language,
              'Allow local shop LAN HTTP (192.168.x.x / 10.x.x.x / .local)',
              'स्थानीय पसल LAN HTTP अनुमति दिनुहोस्'
            )}
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={busy !== null}
            onClick={() => void handleCheckHealth()}
          >
            <Activity className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            {busy === 'health'
              ? tx(language, 'Checking...', 'जाँचिँदैछ...')
              : tx(language, 'Test Connection', 'जडान जाँच')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy !== null}
            onClick={() => void handleLoadHistory()}
          >
            <History className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            {busy === 'history'
              ? tx(language, 'Loading...', 'खुल्दैछ...')
              : tx(language, 'History', 'इतिहास')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy !== null || !canRestore}
            onClick={() => void handlePull()}
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {busy === 'pull'
              ? tx(language, 'Pulling...', 'तानिँदैछ...')
              : tx(language, 'Pull & Verify', 'सर्भरबाट तान्नुहोस्')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={busy !== null}
            onClick={() => void handlePush(false)}
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            {busy === 'push'
              ? tx(language, 'Encrypting & Pushing...', 'पठाइँदैछ...')
              : tx(language, 'Encrypt & Push', 'इन्क्रिप्ट गरी पठाउनुहोस्')}
          </Button>
        </div>
      </div>

      {healthResult && (
        <div
          role={healthResult.ok ? 'status' : 'alert'}
          className={`p-3 rounded-md border text-xs flex items-center gap-2 ${
            healthResult.ok
              ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-teal-900 dark:text-teal-200'
              : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200'
          }`}
        >
          {healthResult.ok ? (
            <Activity className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" aria-hidden="true" />
          )}
          <span>{healthResult.message}</span>
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          className="p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-md bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-xs text-rose-900 dark:text-rose-200 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {historyOpen && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 overflow-hidden text-xs">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
              {tx(language, 'Server Snapshot History (Last 10 Revisions)', 'सर्भर स्न्यापसट इतिहास (पछिल्ला १०)')}
            </span>
            <button
              type="button"
              onClick={() => setHistoryOpen(false)}
              className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 font-medium"
            >
              {tx(language, 'Hide', 'लुकाउनुहोस्')}
            </button>
          </div>
          {historyItems.length === 0 ? (
            <p className="px-4 py-3 text-slate-500 dark:text-slate-400">
              {tx(language, 'No snapshots stored yet for this workspace.', 'यस कार्यक्षेत्रको लागि अझै स्न्यापसट छैन।')}
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {historyItems.map((snap) => (
                <div
                  key={snap.serverRevision}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {tx(language, 'Rev', 'संस्करण')} {snap.serverRevision}
                      {snap.isCurrent && (
                        <span className="ml-2 text-teal-700 dark:text-teal-400 font-sans font-medium">
                          · {tx(language, 'Current', 'हालको')}
                        </span>
                      )}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 font-mono">
                      {snap.updatedAtIso.slice(0, 19).replace('T', ' ')} ·{' '}
                      {(snap.byteSize / 1024).toFixed(1)} KB
                      {snap.meta?.fiscalYear ? ` · FY ${snap.meta.fiscalYear}` : ''}
                    </p>
                  </div>
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={busy !== null || !canRestore}
                    onClick={() => void handlePullHistoryRevision(snap.serverRevision)}
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    {busy === 'history-pull'
                      ? tx(language, 'Decrypting...', 'खुलिँदै...')
                      : tx(language, 'Load & Compare', 'हेरेर तुलना गर्नुहोस्')}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {conflictInfo && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-xs space-y-3"
        >
          <div className="flex items-start gap-2 text-amber-950 dark:text-amber-100">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">
                {tx(
                  language,
                  `Revision Conflict Detected (Server is at Rev ${conflictInfo.serverRevision})`,
                  `संस्करण द्वन्द्व भेटियो (सर्भर संस्करण ${conflictInfo.serverRevision})`
                )}
              </p>
              <p className="text-amber-900 dark:text-amber-200">{conflictInfo.message}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="xs"
              variant="secondary"
              disabled={busy !== null || !canRestore}
              onClick={() => void handlePull()}
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Pull & Compare Remote First', 'पहिले सर्भरको खाता तुलना गर्नुहोस्')}
            </Button>
            <Button
              size="xs"
              variant="danger"
              disabled={busy !== null}
              onClick={() => void handlePush(true)}
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Keep Local & Force Push', 'स्थानीय राखी बलपूर्वक पठाउनुहोस्')}
            </Button>
          </div>
        </div>
      )}

      {pendingPull && pendingPull.restore.valid && comparison && (
        <div className="p-4 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 text-xs space-y-3">
          <div className="flex items-start gap-2 text-emerald-950 dark:text-emerald-100">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5 min-w-0">
              <p className="font-semibold">
                {pendingPull.fromHistory
                  ? tx(
                      language,
                      `Archived Snapshot Verified (Rev ${pendingPull.serverRevision}) — Compare Before Restoring`,
                      `पुरानो स्न्यापसट प्रमाणित भयो (संस्करण ${pendingPull.serverRevision}) — तुलना गर्नुहोस्`
                    )
                  : tx(
                      language,
                      `Remote Snapshot Verified (Rev ${pendingPull.serverRevision}) — Compare Before Applying`,
                      `सर्भर स्न्यापसट प्रमाणित भयो (संस्करण ${pendingPull.serverRevision}) — तुलना गर्नुहोस्`
                    )}
              </p>
              <p className="text-emerald-900 dark:text-emerald-200">
                {tx(
                  language,
                  'A timestamped local safety backup JSON will download automatically before replacing this device.',
                  'लागू गर्नुअघि हालको स्थानीय खाताको सुरक्षा ब्याकअप JSON स्वतः डाउनलोड हुनेछ।'
                )}
              </p>
            </div>
          </div>

          <div className="rounded-md border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="grid grid-cols-12 gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-800/70 font-semibold text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <span className="col-span-5">{tx(language, 'Metric', 'विवरण')}</span>
              <span className="col-span-3 text-right">{tx(language, 'Local', 'स्थानीय')}</span>
              <span className="col-span-2 text-right">{tx(language, 'Server', 'सर्भर')}</span>
              <span className="col-span-2 text-right">{tx(language, 'Delta', 'फरक')}</span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <div className="grid grid-cols-12 gap-2 px-3 py-1.5 text-slate-700 dark:text-slate-300">
                <span className="col-span-5 font-medium">{tx(language, 'Latest Entry (BS)', 'पछिल्लो मिति (वि.सं.)')}</span>
                <span className="col-span-3 text-right font-mono">{comparison.localLatestBs}</span>
                <span className="col-span-2 text-right font-mono">{comparison.remoteLatestBs}</span>
                <span className="col-span-2 text-right font-mono text-slate-400">
                  {comparison.localLatestBs === comparison.remoteLatestBs ? '=' : '≠'}
                </span>
              </div>
              {comparison.rows.map((row) => {
                const formatVal = (val: number) =>
                  row.isCurrency ? formatNpr(val, false, language) : String(val);
                const deltaStr =
                  row.delta === 0
                    ? '0'
                    : row.delta > 0
                      ? `+${formatVal(row.delta)}`
                      : formatVal(row.delta);
                const deltaClass =
                  row.delta > 0
                    ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                    : row.delta < 0
                      ? 'text-amber-700 dark:text-amber-400 font-semibold'
                      : 'text-slate-400 dark:text-slate-500';
                return (
                  <div key={row.key} className="grid grid-cols-12 gap-2 px-3 py-1.5 text-slate-700 dark:text-slate-300">
                    <span className="col-span-5 font-medium truncate">
                      {tx(language, row.labelEn, row.labelNe)}
                    </span>
                    <span className="col-span-3 text-right font-mono tabular-nums">{formatVal(row.localValue)}</span>
                    <span className="col-span-2 text-right font-mono tabular-nums">{formatVal(row.remoteValue)}</span>
                    <span className={`col-span-2 text-right font-mono tabular-nums ${deltaClass}`}>
                      {deltaStr}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs" variant="primary" disabled={!canRestore} onClick={handleConfirmApplyPull}>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Backup Local & Apply Snapshot', 'ब्याकअप सेभ गरी लागू गर्नुहोस्')}
            </Button>
            <Button size="xs" variant="secondary" onClick={() => setPendingPull(null)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
