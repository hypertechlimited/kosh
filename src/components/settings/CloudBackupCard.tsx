import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  History,
  KeyRound,
  LogIn,
  LogOut,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import {
  acceptCloudInvite,
  deleteCloudBackupWorkspace,
  downloadAndVerifyCloudBackup,
  enableCloudWorkspace,
  fetchCloudDevices,
  fetchCloudMe,
  fetchCloudMembers,
  fetchCloudSnapshots,
  fetchCloudStatus,
  uploadEncryptedCloudBackup,
  type CloudDeviceItem,
  type CloudMemberItem,
  type CloudSnapshotItem,
  type CloudStatusResponse,
} from '../../core/cloudClient';
import { tx } from '../../core/i18n';
import { getTodayAdIso } from '../../core/bikramSambat';
import { redactSensitiveLedgerFields } from '../../core/security';
import { buildSyncConflictComparison, type SyncConflictComparison } from '../../core/syncConflict';
import type { KoshLedgerState, Language } from '../../core/types';
import {
  type CloudAuthUser,
  isCloudApiAvailable,
  loginCloudAccount,
  logoutCloudAccount,
  registerCloudAccount,
  subscribeCloudAuth,
} from '../../lib/cloudAuth';
import { SyncConflictModal } from '../shell/SyncConflictModal';
import { Button, Modal, SelectField, StatusLabel, TextField } from '../ui';
import { CloudMembersSection } from './CloudMembersSection';

export interface CloudBackupCardProps {
  state: KoshLedgerState;
  workspaceId: string;
  language: Language;
  onApplyCloudRestore: (restored: KoshLedgerState) => void;
  onExportSafetyCopy?: () => void;
}

export const CloudBackupCard: React.FC<CloudBackupCardProps> = ({
  state,
  workspaceId,
  language,
  onApplyCloudRestore,
  onExportSafetyCopy,
}) => {
  const cloudAvailable = isCloudApiAvailable();
  const [user, setUser] = useState<CloudAuthUser | null>(null);
  const [status, setStatus] = useState<CloudStatusResponse | null>(null);
  const [snapshots, setSnapshots] = useState<CloudSnapshotItem[]>([]);
  const [members, setMembers] = useState<CloudMemberItem[]>([]);
  const [devices, setDevices] = useState<CloudDeviceItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [inviteCode, setInviteCode] = useState('');

  const [backupOpen, setBackupOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [conflictComparison, setConflictComparison] = useState<SyncConflictComparison | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [selectedRev, setSelectedRev] = useState<number | undefined>(undefined);
  const [deleteConfirm, setDeleteConfirm] = useState('');

  const loadWorkspaceCloud = useCallback(async () => {
    setErrorMsg(null);
    const me = await fetchCloudMe();
    if (!me.ok || !me.data) {
      setStatus(null);
      setSnapshots([]);
      setMembers([]);
      setDevices([]);
      if (me.status !== 401 && me.error) setErrorMsg(me.error);
      return;
    }
    const belongs = me.data.workspaces.some((w) => w.workspaceId === workspaceId);
    if (!belongs) {
      setStatus(null);
      setSnapshots([]);
      setMembers([]);
      setDevices([]);
      return;
    }
    const st = await fetchCloudStatus(workspaceId);
    if (st.status === 404 || st.status === 403) {
      setStatus(null);
      setSnapshots([]);
      setMembers([]);
      setDevices([]);
      return;
    }
    if (!st.ok || !st.data) {
      setStatus(null);
      setErrorMsg(st.error ?? 'Could not reach Kosh Cloud.');
      return;
    }
    setStatus(st.data);
    const role = st.data.role;
    const [devRes, snapRes, memRes] = await Promise.all([
      fetchCloudDevices(workspaceId),
      role !== 'CASHIER' ? fetchCloudSnapshots(workspaceId) : Promise.resolve(null),
      role !== 'CASHIER' ? fetchCloudMembers(workspaceId) : Promise.resolve(null),
    ]);
    if (devRes.ok && devRes.data) setDevices(devRes.data.devices);
    if (snapRes?.ok && snapRes.data) setSnapshots(snapRes.data.snapshots);
    if (memRes?.ok && memRes.data) setMembers(memRes.data.members);
  }, [workspaceId]);

  useEffect(() => {
    return subscribeCloudAuth((nextUser) => {
      setUser(nextUser);
    });
  }, []);

  useEffect(() => {
    if (!user) {
      setStatus(null);
      setSnapshots([]);
      setMembers([]);
      setDevices([]);
      return;
    }
    void loadWorkspaceCloud();
  }, [user, loadWorkspaceCloud]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    if (!authEmail.trim() || authPassword.length < 8) {
      setErrorMsg(
        tx(
          language,
          'Enter a valid email address and a password of at least 8 characters.',
          'मान्य इमेल र कम्तीमा ८ अक्षरको पासवर्ड राख्नुहोस्।'
        )
      );
      return;
    }
    setBusy(true);
    try {
      const res =
        authMode === 'register'
          ? await registerCloudAccount({
              email: authEmail,
              password: authPassword,
              displayName: authName,
            })
          : await loginCloudAccount({
              email: authEmail,
              password: authPassword,
            });
      if (!res.ok) {
        setErrorMsg(res.error ?? 'Authentication failed.');
        return;
      }
      setAuthPassword('');
      setAuthName('');
      setNotice(
        authMode === 'register'
          ? tx(language, 'Private cloud account created on your Kosh server.', 'निजी क्लाउड खाता तयार भयो।')
          : tx(language, 'Signed in to Kosh Cloud.', 'Kosh क्लाउडमा साइन इन भयो।')
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    await logoutCloudAccount();
    setStatus(null);
    setNotice(
      tx(
        language,
        'Signed out of Kosh Cloud. Local offline books remain intact.',
        'साइन आउट भयो। स्थानीय अफलाइन खाता सुरक्षित छ।'
      )
    );
  };

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await acceptCloudInvite(inviteCode);
      if (!res.ok || !res.data) {
        setErrorMsg(res.error ?? 'Could not accept invite code.');
        return;
      }
      setInviteCode('');
      setNotice(
        tx(
          language,
          `Joined workspace ${res.data.workspaceId} as ${res.data.role}.`,
          `${res.data.workspaceId} कार्यक्षेत्रमा ${res.data.role} को रूपमा जोडिनुभयो।`
        )
      );
      await loadWorkspaceCloud();
    } finally {
      setBusy(false);
    }
  };

  const handleEnableCloud = async () => {
    setBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await enableCloudWorkspace({
        workspaceId,
        businessName: state.company.legalName || 'My Business',
        panVatNo: state.company.panVatNo || '',
        autoBackupEnabled: true,
      });
      if (!res.ok) {
        setErrorMsg(res.error ?? 'Failed to enable cloud backup.');
        return;
      }
      setNotice(
        tx(
          language,
          'Kosh Cloud backup enabled for this workspace.',
          'यस कार्यक्षेत्रका लागि Kosh क्लाउड ब्याकअप सक्रिय भयो।'
        )
      );
      await loadWorkspaceCloud();
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAuto = async () => {
    if (!status) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await enableCloudWorkspace({
        workspaceId,
        businessName: state.company.legalName || status.workspace.businessName,
        panVatNo: state.company.panVatNo || status.workspace.panVatNo,
        autoBackupEnabled: !status.workspace.autoBackupEnabled,
      });
      if (!res.ok) {
        setErrorMsg(res.error ?? 'Could not update auto-backup setting.');
        return;
      }
      await loadWorkspaceCloud();
    } finally {
      setBusy(false);
    }
  };

  const handleUploadBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passphrase.trim().length < 8) {
      setErrorMsg(tx(language, 'Backup passphrase must be at least 8 characters.', 'पासफ्रेज कम्तीमा ८ अक्षरको हुनुपर्छ।'));
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await uploadEncryptedCloudBackup({
        workspaceId,
        state,
        passphrase,
        expectedRevision: status?.workspace.currentRevision ?? null,
      });
      if (!res.ok || !res.data) {
        if (res.status === 409) {
          setBackupOpen(false);
          setConflictComparison(
            buildSyncConflictComparison({
              source: 'CLOUD_REVISION',
              localState: state,
              localRevision: status?.workspace.currentRevision ?? null,
              remoteRevision: res.currentRevision ?? null,
              remoteUpdatedLabel: res.lastBackupAtIso ?? '',
              ...(res.error ? { fallbackMessage: res.error } : {}),
            })
          );
          void loadWorkspaceCloud();
          return;
        }
        setErrorMsg(res.error ?? 'Cloud backup upload failed.');
        return;
      }
      setPassphrase('');
      setBackupOpen(false);
      setNotice(
        tx(
          language,
          `Encrypted backup saved to Kosh Cloud (rev ${res.data.revision}).`,
          `इन्क्रिप्टेड ब्याकअप Kosh क्लाउडमा सुरक्षित भयो (rev ${res.data.revision})।`
        )
      );
      await loadWorkspaceCloud();
    } finally {
      setBusy(false);
    }
  };

  const handleSafetyExport = () => {
    if (onExportSafetyCopy) {
      onExportSafetyCopy();
      return;
    }
    const redacted = redactSensitiveLedgerFields(state);
    const blob = new Blob([JSON.stringify(redacted, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kosh-safety-copy-${state.company.panVatNo}-${getTodayAdIso()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await downloadAndVerifyCloudBackup({
        workspaceId,
        passphrase,
        ...(selectedRev !== undefined ? { revision: selectedRev } : {}),
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      if (res.restore.state) {
        onApplyCloudRestore(res.restore.state);
      }
      setPassphrase('');
      setSelectedRev(undefined);
      setRestoreOpen(false);
      setNotice(
        tx(
          language,
          `Restored verified backup rev ${res.revision} from Kosh Cloud.`,
          `प्रमाणित ब्याकअप rev ${res.revision} पुनर्स्थापित भयो।`
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCloud = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteConfirm.trim() !== 'DELETE') return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await deleteCloudBackupWorkspace(workspaceId);
      if (!res.ok) {
        setErrorMsg(res.error ?? 'Failed to delete cloud backup.');
        return;
      }
      setDeleteConfirm('');
      setDeleteOpen(false);
      setStatus(null);
      setNotice(
        tx(
          language,
          'Cloud backup deleted permanently. Your local offline books were not touched.',
          'क्लाउड ब्याकअप हटाइयो। स्थानीय अफलाइन खाता सुरक्षित छ।'
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const canUpload = status?.role === 'OWNER' || status?.role === 'ACCOUNTANT';
  const canRestore = status?.role === 'OWNER' || status?.role === 'ACCOUNTANT' || status?.role === 'AUDITOR';
  const isOwner = status?.role === 'OWNER';

  return (
    <div className="p-4 rounded-lg border border-border-hairline bg-surface space-y-4 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Cloud className="w-4 h-4 text-ink-secondary mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-ink-primary">
              {tx(language, 'Kosh Cloud Backup (Optional)', 'Kosh क्लाउड ब्याकअप (ऐच्छिक)')}
            </h3>
            <p className="text-ink-muted mt-0.5">
              {tx(
                language,
                'First-party email & password auth on your PostgreSQL server with zero third-party trackers. Your books remain offline-first and encrypted in-browser.',
                'तेस्रो-पक्ष ट्र्याकर बिना आफ्नै PostgreSQL सर्भरमा निजी इमेल र पासवर्ड लगइन। तपाईंको खाता अफलाइन र ब्राउजरमै इन्क्रिप्टेड रहन्छ।'
              )}
            </p>
          </div>
        </div>
        {status ? (
          <StatusLabel tone="positive">{status.role}</StatusLabel>
        ) : user ? (
          <StatusLabel tone="neutral">{tx(language, 'Signed In', 'लगइन छ')}</StatusLabel>
        ) : !cloudAvailable ? (
          <StatusLabel tone="neutral">{tx(language, 'Standalone Offline', 'अफलाइन मात्र')}</StatusLabel>
        ) : (
          <StatusLabel tone="neutral">{tx(language, 'Local Only', 'स्थानीय मात्र')}</StatusLabel>
        )}
      </div>

      {notice && (
        <p className="p-2.5 rounded border bg-status-positive-soft border-status-positive-border text-status-positive flex items-center gap-1.5" role="status">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {notice}
        </p>
      )}
      {errorMsg && (
        <p className="p-2.5 rounded border bg-status-critical-soft border-status-critical-border text-status-critical" role="alert">
          {errorMsg}
        </p>
      )}

      {!cloudAvailable ? (
        <div className="flex items-start gap-2.5 p-3 rounded-md border border-border-hairline bg-surface-muted text-ink-secondary">
          <CloudOff className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            {tx(
              language,
              'Running in standalone static mode (GitHub Pages). Local encrypted disk backups and self-hosted sync below work offline. Set VITE_CLOUD_API_BASE_URL at build time to connect your hosted Kosh API server.',
              'यो स्ट्याटिक अफलाइन मोडमा चलिरहेको छ। स्थानीय इन्क्रिप्टेड ब्याकअप र तलको स्व-होस्ट सिंक उपलब्ध छ। क्लाउड सर्भर जोड्न VITE_CLOUD_API_BASE_URL सेट गर्नुहोस्।'
            )}
          </p>
        </div>
      ) : !user ? (
        <form
          onSubmit={handleAuthSubmit}
          className="space-y-3 p-3.5 rounded-md border border-border-hairline bg-surface-muted"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-ink-secondary">
              <CloudOff className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {tx(
                  language,
                  'No account needed for offline disk backups. Sign in to sync with your Kosh API server.',
                  'अफलाइन ब्याकअपका लागि खाता चाहिँदैन। क्लाउड सिंकका लागि साइन इन गर्नुहोस्।'
                )}
              </span>
            </div>
            <div
              className="inline-flex items-center gap-0.5 rounded-md border border-border-hairline bg-surface p-0.5 shrink-0"
              role="group"
              aria-label="Cloud account mode"
            >
              <button
                type="button"
                aria-pressed={authMode === 'login'}
                onClick={() => {
                  setAuthMode('login');
                  setErrorMsg(null);
                }}
                className={`px-3 py-1.5 text-xs rounded transition-colors cursor-pointer ${
                  authMode === 'login'
                    ? 'bg-surface-muted text-ink-primary font-semibold'
                    : 'text-ink-muted hover:text-ink-primary'
                }`}
              >
                {tx(language, 'Sign In', 'साइन इन')}
              </button>
              <button
                type="button"
                aria-pressed={authMode === 'register'}
                onClick={() => {
                  setAuthMode('register');
                  setErrorMsg(null);
                }}
                className={`px-3 py-1.5 text-xs rounded transition-colors cursor-pointer ${
                  authMode === 'register'
                    ? 'bg-surface-muted text-ink-primary font-semibold'
                    : 'text-ink-muted hover:text-ink-primary'
                }`}
              >
                {tx(language, 'Create Account', 'नयाँ खाता')}
              </button>
            </div>
          </div>

          <div className={`grid gap-2.5 ${authMode === 'register' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
            {authMode === 'register' && (
              <TextField
                id="cloud-auth-name"
                type="text"
                autoComplete="name"
                label={tx(language, 'Name (optional)', 'नाम (ऐच्छिक)')}
                value={authName}
                onChange={(e) => setAuthName(e.target.value)}
                placeholder={tx(language, 'Business Owner', 'व्यवसायीको नाम')}
                disabled={busy}
              />
            )}
            <TextField
              id="cloud-auth-email"
              type="email"
              autoComplete="email"
              label={tx(language, 'Email', 'इमेल')}
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              placeholder="owner@example.com"
              disabled={busy}
              required
            />
            <TextField
              id="cloud-auth-password"
              type="password"
              autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
              label={tx(language, 'Password (min 8 chars)', 'पासवर्ड (कम्तीमा ८ अक्षर)')}
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              disabled={busy}
              required
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <p className="text-ink-muted">
              {tx(
                language,
                'Session stays in memory only — never stored in localStorage.',
                'सत्र मेमोरीमा मात्र रहन्छ — localStorage मा राखिँदैन।'
              )}
            </p>
            <Button type="submit" size="sm" variant="primary" disabled={busy}>
              {authMode === 'register' ? (
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {busy
                ? tx(language, 'Please wait...', 'प्रतीक्षा गर्नुहोस्...')
                : authMode === 'register'
                  ? tx(language, 'Create Account', 'खाता बनाउनुहोस्')
                  : tx(language, 'Sign In', 'साइन इन गर्नुहोस्')}
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-md border border-border-hairline bg-surface-muted">
            <p className="text-ink-primary font-medium">
              {user.displayName ? `${user.displayName} · ${user.email}` : user.email}
            </p>
            <Button size="sm" variant="secondary" onClick={() => void handleSignOut()}>
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Sign Out', 'साइन आउट')}
            </Button>
          </div>

          {!status ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-ink-secondary">
                  {tx(
                    language,
                    'Turn on encrypted cloud backup for this business workspace with one click.',
                    'यस व्यवसायका लागि एक क्लिकमा इन्क्रिप्टेड क्लाउड ब्याकअप सक्रिय गर्नुहोस्।'
                  )}
                </p>
                <Button size="sm" variant="primary" disabled={busy} onClick={() => void handleEnableCloud()}>
                  <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Enable Kosh Cloud Backup', 'क्लाउड ब्याकअप सक्रिय गर्नुहोस्')}
                </Button>
              </div>
              <form
                onSubmit={handleAcceptInvite}
                className="flex flex-col sm:flex-row sm:items-end gap-2 pt-3 border-t border-border-hairline"
              >
                <div className="flex-1">
                  <TextField
                    id="cloud-invite-code"
                    type="text"
                    label={tx(language, 'Have a staff invite code?', 'कर्मचारी निमन्त्रणा कोड छ?')}
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder="kshi_..."
                    disabled={busy}
                  />
                </div>
                <Button type="submit" size="sm" variant="secondary" className="h-11" disabled={busy || !inviteCode.trim()}>
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Join Workspace', 'जोडिनुहोस्')}
                </Button>
              </form>
            </div>
          ) : (
            <>
              <div className="grid sm:grid-cols-3 gap-2.5">
                <div className="p-2.5 rounded-md border border-border-hairline bg-surface-muted">
                  <p className="text-ink-muted">{tx(language, 'Latest Revision', 'पछिल्लो संस्करण')}</p>
                  <p className="font-mono font-semibold text-ink-primary tabular-nums mt-0.5">
                    rev {status.workspace.currentRevision}
                  </p>
                </div>
                <div className="p-2.5 rounded-md border border-border-hairline bg-surface-muted">
                  <p className="text-ink-muted">{tx(language, 'Stored Snapshots', 'सुरक्षित ब्याकअप')}</p>
                  <p className="font-mono font-semibold text-ink-primary tabular-nums mt-0.5">
                    {status.snapshotCount} / 25
                  </p>
                </div>
                <div className="p-2.5 rounded-md border border-border-hairline bg-surface-muted">
                  <p className="text-ink-muted">{tx(language, 'Active Devices', 'सक्रिय उपकरण')}</p>
                  <p className="font-mono font-semibold text-ink-primary tabular-nums mt-0.5">
                    {status.activeDeviceCount}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canUpload && (
                  <Button size="sm" variant="primary" disabled={busy} onClick={() => setBackupOpen(true)}>
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Back Up Now', 'अहिले ब्याकअप')}
                  </Button>
                )}
                {canRestore && (
                  <Button size="sm" variant="secondary" disabled={busy || status.snapshotCount === 0} onClick={() => setRestoreOpen(true)}>
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Restore from Cloud', 'क्लाउडबाट रिस्टोर')}
                  </Button>
                )}
                {isOwner && (
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleToggleAuto()}>
                    {status.workspace.autoBackupEnabled
                      ? tx(language, 'Auto-Backup: On', 'स्वत: ब्याकअप: चालु')
                      : tx(language, 'Auto-Backup: Paused', 'स्वत: ब्याकअप: रोकिएको')}
                  </Button>
                )}
                {isOwner && (
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => setDeleteOpen(true)}>
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Delete Cloud Copy', 'क्लाउड ब्याकअप मेटाउनुहोस्')}
                  </Button>
                )}
              </div>

              {snapshots.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-semibold text-ink-primary flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-ink-secondary" aria-hidden="true" />
                    {tx(language, 'Recent Encrypted Revisions', 'हालैका इन्क्रिप्टेड ब्याकअप')}
                  </p>
                  <div className="divide-y divide-border-hairline rounded-md border border-border-hairline">
                    {snapshots.slice(0, 8).map((s) => (
                      <div key={s.revision} className="p-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-ink-primary tabular-nums">
                          rev {s.revision} · {(s.sizeBytes / 1024).toFixed(1)} KB
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-ink-muted font-mono tabular-nums">
                            {s.createdAtIso.slice(0, 16).replace('T', ' ')}
                          </span>
                          {canRestore && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => {
                                setSelectedRev(s.revision);
                                setPassphrase('');
                                setErrorMsg(null);
                                setRestoreOpen(true);
                              }}
                            >
                              <Download className="w-3 h-3" aria-hidden="true" />
                              {tx(language, 'Restore', 'रिस्टोर')}
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <CloudMembersSection
                workspaceId={workspaceId}
                language={language}
                role={status.role}
                members={members}
                devices={devices}
                onRefresh={loadWorkspaceCloud}
                onNotice={(m) => { setErrorMsg(null); setNotice(m); }}
                onError={(m) => { setNotice(null); setErrorMsg(m); }}
              />
            </>
          )}
        </div>
      )}

      <Modal open={backupOpen} onClose={() => setBackupOpen(false)} title={tx(language, 'Encrypt & Back Up to Kosh Cloud', 'इन्क्रिप्ट गरेर क्लाउडमा पठाउनुहोस्')}>
        <form onSubmit={handleUploadBackup} className="space-y-3 text-xs">
          <p className="text-ink-secondary">
            {tx(
              language,
              'Your books are encrypted inside this browser with AES-256-GCM before upload. Kosh never sees your passphrase or data.',
              'तपाईंको खाता ब्राउजरमै AES-256-GCM बाट इन्क्रिप्ट हुन्छ। पासफ्रेज सर्भरमा जाँदैन।'
            )}
          </p>
          <TextField
            id="cloud-backup-pass"
            type="password"
            label={tx(language, 'Backup passphrase (min 8 characters)', 'ब्याकअप पासफ्रेज (कम्तीमा ८ अक्षर)')}
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setBackupOpen(false)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              {busy ? tx(language, 'Encrypting...', 'पठाइँदैछ...') : tx(language, 'Upload Encrypted Backup', 'सुरक्षित ब्याकअप पठाउनुहोस्')}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={restoreOpen} onClose={() => { setRestoreOpen(false); setSelectedRev(undefined); }} title={tx(language, 'Restore Verified Cloud Backup', 'क्लाउड ब्याकअप रिस्टोर')}>
        <form onSubmit={handleRestoreBackup} className="space-y-3 text-xs">
          <p className="text-ink-secondary">
            {tx(
              language,
              'Decrypted and verified locally (SHA-256 chain + Trial Balance) before replacing books.',
              'खाता बदल्नुअघि स्थानीय रूपमा SHA-256 र ट्रायल ब्यालेन्स जाँच गरिन्छ।'
            )}
          </p>
          {snapshots.length > 0 && (
            <SelectField
              id="cloud-restore-rev"
              label={tx(language, 'Snapshot Revision (point-in-time)', 'ब्याकअप संस्करण छान्नुहोस्')}
              value={selectedRev !== undefined ? String(selectedRev) : ''}
              onChange={(e) => {
                const raw = e.target.value;
                setSelectedRev(raw ? Number(raw) : undefined);
              }}
            >
              <option value="">
                {tx(
                  language,
                  `Latest (rev ${status?.workspace.currentRevision ?? 0})`,
                  `पछिल्लो (rev ${status?.workspace.currentRevision ?? 0})`
                )}
              </option>
              {snapshots.map((s) => (
                <option key={s.revision} value={String(s.revision)}>
                  rev {s.revision} · {s.createdAtIso.slice(0, 16).replace('T', ' ')} · {(s.sizeBytes / 1024).toFixed(1)} KB
                </option>
              ))}
            </SelectField>
          )}
          <TextField
            id="cloud-restore-pass"
            type="password"
            label={tx(language, 'Backup passphrase', 'ब्याकअप पासफ्रेज')}
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => { setRestoreOpen(false); setSelectedRev(undefined); }}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {busy ? tx(language, 'Verifying...', 'जाँचिँदैछ...') : tx(language, 'Decrypt & Restore', 'खोलेर रिस्टोर गर्नुहोस्')}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title={tx(language, 'Delete Kosh Cloud Copy', 'क्लाउड ब्याकअप मेटाउनुहोस्')}>
        <form onSubmit={handleDeleteCloud} className="space-y-3 text-xs">
          <p className="text-ink-secondary">
            {tx(
              language,
              'This permanently deletes all cloud snapshots, team memberships, and paired devices for this workspace. Your offline books on this device stay safe.',
              'यसले क्लाउडका सबै ब्याकअप, सदस्य र उपकरण स्थायी रूपमा हटाउँछ। स्थानीय अफलाइन खाता सुरक्षित रहन्छ।'
            )}
          </p>
          <TextField
            id="cloud-delete-confirm"
            label={tx(language, 'Type DELETE to confirm', 'पुष्टि गर्न DELETE लेख्नुहोस्')}
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDeleteOpen(false)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" variant="primary" disabled={busy || deleteConfirm.trim() !== 'DELETE'}>
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Delete Cloud Data', 'क्लाउड डाटा हटाउनुहोस्')}
            </Button>
          </div>
        </form>
      </Modal>

      {conflictComparison && (
        <SyncConflictModal
          open={Boolean(conflictComparison)}
          onClose={() => setConflictComparison(null)}
          language={language}
          comparison={conflictComparison}
          onExportSafetyCopy={handleSafetyExport}
          onPullLatest={() => {
            setConflictComparison(null);
            setPassphrase('');
            setSelectedRev(undefined);
            setRestoreOpen(true);
          }}
        />
      )}
    </div>
  );
};
