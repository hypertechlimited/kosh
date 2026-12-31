import React, { useEffect, useRef, useState } from 'react';
import { Delete, Fingerprint, KeyRound, Lock, ShieldCheck, Users } from 'lucide-react';
import {
  authenticateBiometricForDek,
  biometricDekSlotId,
  loadBiometricCredentials,
  touchBiometricCredential,
} from '../core/biometricVault';
import { fromDevanagariDigits } from '../core/bikramSambat';
import { tx } from '../core/i18n';
import {
  getStaffRoleLabel,
  getStaffUsers,
  normalizeRecoveryKey,
  PinLockConfig,
  StaffRole,
  verifyPinAttempt,
  verifyRecoveryKeyAndResetOwnerPin,
} from '../core/security';
import { Language } from '../core/types';
import {
  getActiveWorkspaceId,
  loadWorkspaceDekBundle,
  unlockWorkspaceAtRestKey,
  wrapActiveDekForUser,
} from '../storage/koshStore';
import { Button, TextField, useDialogA11y } from './ui';

export interface UnlockedStaffSession {
  id: string;
  name: string;
  role: StaffRole;
}

interface PinLockScreenProps {
  config: PinLockConfig;
  companyName: string;
  language: Language;
  onUnlock: (updated: PinLockConfig, user: UnlockedStaffSession) => Promise<void> | void;
  onUpdateConfig: (updated: PinLockConfig) => void;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const;

export const PinLockScreen: React.FC<PinLockScreenProps> = ({
  config,
  companyName,
  language,
  onUnlock,
  onUpdateConfig,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogA11y({ open: true, onClose: () => {}, panelRef, closeOnEscape: false });

  const staffUsers = getStaffUsers(config);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(
    staffUsers.length === 1 ? (staffUsers[0]?.id ?? null) : null
  );
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [newOwnerPin, setNewOwnerPin] = useState('');
  const [confirmOwnerPin, setConfirmOwnerPin] = useState('');
  const [cooldownSec, setCooldownSec] = useState(() =>
    config.lockedUntilMs > Date.now()
      ? Math.ceil((config.lockedUntilMs - Date.now()) / 1000)
      : 0
  );

  const selectedUser = selectedUserId
    ? staffUsers.find((u) => u.id === selectedUserId) ?? null
    : null;

  const biometricCreds = loadBiometricCredentials(getActiveWorkspaceId());
  const activeBioCred =
    (selectedUser
      ? biometricCreds.find((c) => c.userId === selectedUser.id && c.prfEnabled)
      : biometricCreds.find((c) => c.prfEnabled)) ?? null;

  const handleBiometricUnlock = async () => {
    if (!activeBioCred || checking || cooldownSec > 0) return;
    setChecking(true);
    setError('');
    try {
      const targetUser = staffUsers.find((u) => u.id === activeBioCred.userId);
      if (!targetUser) {
        setError(tx(language, 'Account not found for biometric credential. Use PIN.', 'यस बायोमेट्रिकको खाता भेटिएन। पिन प्रयोग गर्नुहोस्।'));
        return;
      }
      const res = await authenticateBiometricForDek({ record: activeBioCred });
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      const wsId = getActiveWorkspaceId();
      const unlockRes = await unlockWorkspaceAtRestKey({
        workspaceId: wsId,
        userId: biometricDekSlotId(targetUser.id),
        secret: res.value.prfSecretBase64,
        legacySalt: config.salt,
        legacyIterations: config.iterations,
      }).catch(() => ({ ok: false as const, mode: 'UNAVAILABLE' as const }));
      if (!unlockRes.ok) {
        setError(
          tx(
            language,
            'Biometric key could not unlock this workspace. Use your PIN and re-enroll Face/Fingerprint.',
            'बायोमेट्रिक किबाट खोल्न सकिएन। पिन प्रयोग गरी पुन: जोड्नुहोस्।'
          )
        );
        return;
      }
      touchBiometricCredential(wsId, targetUser.id);
      const resetCfg: PinLockConfig = { ...config, failedAttempts: 0, lockedUntilMs: 0 };
      onUpdateConfig(resetCfg);
      setPin('');
      await onUnlock(resetCfg, { id: targetUser.id, name: targetUser.name, role: targetUser.role });
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const id = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((config.lockedUntilMs - Date.now()) / 1000));
      setCooldownSec(rem);
      if (rem === 0) setError('');
    }, 500);
    return () => window.clearInterval(id);
  }, [cooldownSec, config.lockedUntilMs]);

  const submitPin = async (candidate: string) => {
    if (candidate.length < 4 || checking || cooldownSec > 0) return;
    setChecking(true);
    setError('');
    try {
      const res = await verifyPinAttempt(
        config,
        candidate,
        Date.now(),
        selectedUserId ? { expectedUserId: selectedUserId } : undefined
      );
      onUpdateConfig(res.updated);
      if (res.ok) {
        const matchedUser = res.matchedUser ?? { id: 'owner_primary', name: 'Owner', role: 'OWNER' as const };
        const wsId = getActiveWorkspaceId();
        const unlockRes = await unlockWorkspaceAtRestKey({
          workspaceId: wsId,
          userId: matchedUser.id,
          secret: candidate,
          legacySalt: config.salt,
          legacyIterations: config.iterations,
        }).catch(() => ({ ok: false as const, mode: 'UNAVAILABLE' as const }));
        if (!unlockRes.ok && loadWorkspaceDekBundle(wsId)) {
          setPin('');
          setError(
            tx(
              language,
              'Could not unwrap encrypted workspace key for this account. Ask the Owner to reset your PIN.',
              'यस खाताको इन्क्रिप्टेड कार्यक्षेत्र कि खोल्न सकिएन। कृपया मालिकलाई पिन रिसेट गर्न भन्नुहोस्।'
            )
          );
          return;
        }
        setPin('');
        await onUnlock(res.updated, matchedUser);
      } else {
        setPin('');
        if (res.cooldownRemainingSec > 0) {
          setCooldownSec(res.cooldownRemainingSec);
          setError(
            tx(
              language,
              `Too many attempts. Try again in ${res.cooldownRemainingSec}s.`,
              `धेरै पटक गलत प्रयास। ${res.cooldownRemainingSec} सेकेन्डपछि प्रयास गर्नुहोस्।`
            )
          );
        } else if (selectedUser) {
          setError(
            tx(
              language,
              `Incorrect PIN for ${selectedUser.name}.`,
              `${selectedUser.name} को लागि गलत पिन।`
            )
          );
        } else {
          setError(tx(language, 'Incorrect PIN. Please try again.', 'गलत पिन। कृपया फेरि प्रयास गर्नुहोस्।'));
        }
      }
    } finally {
      setChecking(false);
    }
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^\d{4,6}$/.test(newOwnerPin)) {
      setError(tx(language, 'New Owner PIN must be 4 to 6 digits.', 'नयाँ पिन ४ देखि ६ अंकको हुनुपर्छ।'));
      return;
    }
    if (newOwnerPin !== confirmOwnerPin) {
      setError(tx(language, 'PIN confirmation does not match.', 'पिन पुष्टि मिलेन।'));
      return;
    }
    setChecking(true);
    try {
      const updated = await verifyRecoveryKeyAndResetOwnerPin(config, recoveryInput, newOwnerPin);
      const owner =
        getStaffUsers(updated).find((u) => u.id === 'owner_primary') ??
        getStaffUsers(updated).find((u) => u.role === 'OWNER')!;
      const wsId = getActiveWorkspaceId();
      const recoveryUnlock = await unlockWorkspaceAtRestKey({
        workspaceId: wsId,
        userId: '__recovery_key__',
        secret: normalizeRecoveryKey(recoveryInput),
        legacySalt: config.salt,
        legacyIterations: config.iterations,
      }).catch(() => ({ ok: false as const, mode: 'UNAVAILABLE' as const }));
      if (recoveryUnlock.ok) {
        await wrapActiveDekForUser({
          workspaceId: wsId,
          userId: owner.id,
          secret: newOwnerPin,
          iterations: updated.iterations,
        }).catch(() => {});
      }
      onUpdateConfig(updated);
      setRecoveryMode(false);
      setRecoveryInput('');
      setNewOwnerPin('');
      setConfirmOwnerPin('');
      await onUnlock(updated, { id: owner.id, name: owner.name, role: 'OWNER' });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tx(language, 'Recovery key verification failed.', 'रिकभरी कि मिलेन।')
      );
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (recoveryMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (cooldownSec > 0 || checking) return;
      if (/^\d$/.test(e.key)) {
        setPin((curr) => (curr.length < 6 ? `${curr}${e.key}` : curr));
      } else if (e.key === 'Backspace') {
        setPin((curr) => curr.slice(0, -1));
      } else if (e.key === 'Enter' && pin.length >= 4) {
        e.preventDefault();
        void submitPin(pin);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, cooldownSec, checking, selectedUserId, recoveryMode]);

  const handleKeyPress = (k: (typeof KEYS)[number]) => {
    if (k === '' || cooldownSec > 0 || checking) return;
    if (k === 'del') {
      setPin((curr) => curr.slice(0, -1));
      return;
    }
    setPin((curr) => (curr.length < 6 ? `${curr}${k}` : curr));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tx(language, 'Workspace PIN Lock', 'कार्यक्षेत्र पिन लक')}
      className="fixed inset-0 z-[100] bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-4 overscroll-contain"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="w-full max-w-sm bg-surface-panel border border-border-hairline rounded-xl p-6 space-y-5 focus:outline-none max-h-[95dvh] overflow-y-auto shadow-lg"
      >
        <div className="text-center space-y-1.5">
          <div className="w-11 h-11 mx-auto rounded-full bg-teal-50 dark:bg-teal-950 border border-teal-200 dark:border-teal-800 flex items-center justify-center">
            {recoveryMode ? (
              <KeyRound className="w-5 h-5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            ) : (
              <Lock className="w-5 h-5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            )}
          </div>
          <h2 className="text-base font-semibold text-ink-primary">
            {recoveryMode
              ? tx(language, 'Reset Owner PIN', 'मालिक पिन रिसेट')
              : tx(language, 'Kosh Session Locked', 'कोष सत्र लक गरिएको छ')}
          </h2>
          <p className="text-xs text-ink-muted truncate">{companyName}</p>
        </div>

        {recoveryMode ? (
          <form onSubmit={(e) => void handleRecoverySubmit(e)} className="space-y-3 text-xs">
            <TextField
              id="pin-recovery-key"
              label={tx(language, 'Owner Recovery Key', 'मालिक रिकभरी कि')}
              value={recoveryInput}
              onChange={(e) => setRecoveryInput(e.target.value.toUpperCase())}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              className="font-mono"
            />
            <TextField
              id="pin-recovery-new"
              label={tx(language, 'New Owner PIN (4–6 digits)', 'नयाँ मालिक पिन')}
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={newOwnerPin}
              onChange={(e) =>
                setNewOwnerPin(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))
              }
              placeholder="••••"
              className="font-mono"
            />
            <TextField
              id="pin-recovery-confirm"
              label={tx(language, 'Confirm New PIN', 'पिन पुष्टि')}
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={confirmOwnerPin}
              onChange={(e) =>
                setConfirmOwnerPin(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))
              }
              placeholder="••••"
              className="font-mono"
            />
            {error && (
              <p role="alert" className="text-xs text-status-critical font-medium">
                {error}
              </p>
            )}
            <div className="flex items-center justify-between gap-2 pt-1">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setRecoveryMode(false);
                  setError('');
                }}
              >
                {tx(language, 'Back to PIN', 'पिनमा फर्कनुहोस्')}
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={checking}>
                {checking
                  ? tx(language, 'Resetting...', 'रिसेट हुँदैछ...')
                  : tx(language, 'Reset & Unlock', 'रिसेट गरी खोल्नुहोस्')}
              </Button>
            </div>
          </form>
        ) : (
          <>
            {staffUsers.length > 1 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-ink-secondary flex items-center justify-center gap-1.5">
                  <Users className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Select account or use any PIN', 'खाता छान्नुहोस् वा कुनै पिन हाल्नुहोस्')}
                </p>
                <div
                  className="flex flex-wrap items-center justify-center gap-1.5"
                  role="group"
                  aria-label={tx(language, 'Staff accounts', 'कर्मचारी खाताहरू')}
                >
                  <button
                    type="button"
                    aria-pressed={selectedUserId === null}
                    onClick={() => {
                      setSelectedUserId(null);
                      setError('');
                    }}
                    className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                      selectedUserId === null
                        ? 'border-teal-600 dark:border-teal-500 bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200'
                        : 'border-border-hairline bg-surface-panel text-ink-secondary hover:bg-surface-muted'
                    }`}
                  >
                    {tx(language, 'Any PIN', 'कुनै पिन')}
                  </button>
                  {staffUsers.map((u) => {
                    const active = selectedUserId === u.id;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setSelectedUserId(u.id);
                          setError('');
                        }}
                        className={`px-2.5 py-1 rounded-md border text-xs transition-colors max-w-full truncate ${
                          active
                            ? 'border-teal-600 dark:border-teal-500 bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200 font-semibold'
                            : 'border-border-hairline bg-surface-panel text-ink-secondary hover:bg-surface-muted'
                        }`}
                      >
                        {u.name} · {getStaffRoleLabel(u.role, language)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-center gap-2.5 h-8" aria-live="polite">
              {Array.from({ length: Math.max(4, pin.length) }).map((_, idx) => (
                <span
                  key={idx}
                  className={`w-3 h-3 rounded-full border transition-colors ${
                    idx < pin.length
                      ? 'bg-teal-700 border-teal-700'
                      : 'bg-surface-muted border-border-strong'
                  }`}
                />
              ))}
            </div>

            {error && (
              <p role="alert" className="text-xs text-center text-status-critical font-medium">
                {error}
              </p>
            )}

            <div className="grid grid-cols-3 gap-2">
              {KEYS.map((k, idx) =>
                k === '' ? (
                  <div key={`empty-${idx}`} />
                ) : (
                  <button
                    key={k}
                    type="button"
                    disabled={cooldownSec > 0 || checking}
                    onClick={() => handleKeyPress(k)}
                    aria-label={k === 'del' ? 'Backspace' : k}
                    className="h-12 rounded-lg border border-border-hairline bg-surface-muted hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 font-mono text-base font-semibold text-ink-primary flex items-center justify-center"
                  >
                    {k === 'del' ? <Delete className="w-4 h-4 text-ink-secondary" aria-hidden="true" /> : k}
                  </button>
                )
              )}
            </div>

            <button
              type="button"
              disabled={pin.length < 4 || cooldownSec > 0 || checking}
              onClick={() => void submitPin(pin)}
              className="w-full h-11 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              {checking
                ? tx(language, 'Verifying...', 'जाँच हुँदैछ...')
                : selectedUser
                  ? tx(language, `Unlock as ${selectedUser.name}`, `${selectedUser.name} को रूपमा खोल्नुहोस्`)
                  : tx(language, 'Unlock Workspace', 'कार्यक्षेत्र खोल्नुहोस्')}
            </button>

            {activeBioCred && (
              <button
                type="button"
                disabled={cooldownSec > 0 || checking}
                onClick={() => void handleBiometricUnlock()}
                className="w-full h-10 rounded-lg border border-border-strong bg-surface-panel hover:bg-surface-muted disabled:opacity-50 text-ink-primary text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <Fingerprint className="w-4 h-4" aria-hidden="true" />
                {tx(language, 'Unlock with Face / Fingerprint', 'फेस / फिंगरप्रिन्टबाट खोल्नुहोस्')}
              </button>
            )}

            {config.recoveryHash && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryMode(true);
                    setError('');
                    setPin('');
                  }}
                  className="text-xs font-medium text-teal-800 dark:text-teal-300 hover:underline"
                >
                  {tx(language, 'Forgot Owner PIN? Use Recovery Key', 'पिन बिर्सनुभयो? रिकभरी कि प्रयोग गर्नुहोस्')}
                </button>
              </div>
            )}

            <p className="text-xs text-center text-ink-muted">
              {tx(
                language,
                'Zero ledger data is mounted while locked. Backups use AES-256-GCM encryption.',
                'लक हुँदा कुनै खाता विवरण लोड हुँदैन। ब्याकअप AES-256-GCM द्वारा सुरक्षित हुन्छ।'
              )}
            </p>
          </>
        )}
      </div>
    </div>
  );
};
