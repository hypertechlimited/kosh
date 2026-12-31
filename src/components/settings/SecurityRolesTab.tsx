import React, { useEffect, useState } from 'react';
import { Lock, Shield } from 'lucide-react';
import { fromDevanagariDigits } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import {
  canPerformAction,
  createPinLockConfig,
  getStaffUsers,
  normalizeAutoLockMinutes,
  type PinLockConfig,
  type StaffRole,
  updateStaffPinUser,
  verifyPinAttempt,
} from '../../core/security';
import type { AuditAction, Language } from '../../core/types';
import {
  getActiveWorkspaceId,
  loadWorkspaceDekBundle,
  provisionWorkspaceDekForUsers,
  wrapActiveDekForUser,
} from '../../storage/koshStore';
import { StaffRolesPanel } from '../compliance/StaffRolesPanel';
import { BiometricEnrollCard } from './BiometricEnrollCard';
import { Button, TextField } from '../ui';

const AUTO_LOCK_PRESETS = [2, 5, 10, 15, 30, 60] as const;

export interface SecurityRolesTabProps {
  language: Language;
  operatorName: string;
  pinConfig: PinLockConfig | null;
  activeStaffId?: string | null;
  activeStaffRole?: StaffRole | null;
  focusTarget?: string;
  onSavePinConfig: (config: PinLockConfig) => void;
  onClearPinConfig: () => void;
  onLockNow: () => void;
  onAuditStaffEvent?: (
    action: AuditAction,
    summary: string,
    meta?: Record<string, unknown>
  ) => void;
}

export const SecurityRolesTab: React.FC<SecurityRolesTabProps> = ({
  language,
  operatorName,
  pinConfig,
  activeStaffId,
  activeStaffRole,
  focusTarget,
  onSavePinConfig,
  onClearPinConfig,
  onLockNow,
  onAuditStaffEvent,
}) => {
  const [pinDraft, setPinDraft] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [autoLockMinutes, setAutoLockMinutes] = useState(
    String(pinConfig?.autoLockMinutes ?? 10)
  );
  const [lockOnHide, setLockOnHide] = useState(Boolean(pinConfig?.lockOnHide));
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDisableOpen, setConfirmDisableOpen] = useState(false);
  const [disablePinDraft, setDisablePinDraft] = useState('');

  const canManage = canPerformAction(activeStaffRole, 'MANAGE_SECURITY');

  useEffect(() => {
    if (pinConfig) {
      setAutoLockMinutes(String(pinConfig.autoLockMinutes));
      setLockOnHide(Boolean(pinConfig.lockOnHide));
    }
  }, [pinConfig]);

  const handleEnableOrReplacePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMsg(null);
    if (!/^\d{4,6}$/.test(pinDraft)) {
      setError(tx(language, 'PIN must be 4 to 6 digits.', 'पिन ४ देखि ६ अंकको हुनुपर्छ।'));
      return;
    }
    if (pinDraft !== pinConfirm) {
      setError(tx(language, 'PIN confirmation does not match.', 'पिन पुष्टि मिलेन।'));
      return;
    }
    try {
      const minutes = normalizeAutoLockMinutes(Number(autoLockMinutes));
      const existingOwner = pinConfig?.enabled
        ? getStaffUsers(pinConfig).find((u) => u.role === 'OWNER')
        : undefined;
      const next: PinLockConfig =
        pinConfig?.enabled && existingOwner
          ? {
              ...(await updateStaffPinUser(pinConfig, {
                id: existingOwner.id,
                name: existingOwner.name,
                role: 'OWNER',
                newPin: pinDraft,
              })),
              autoLockMinutes: minutes,
              lockOnHide,
            }
          : await createPinLockConfig(pinDraft, minutes, operatorName, lockOnHide);
      const ownerUserId = existingOwner?.id ?? 'owner_primary';
      const wsId = getActiveWorkspaceId();
      const existingBundle = loadWorkspaceDekBundle(wsId);
      if (existingBundle) {
        await wrapActiveDekForUser({
          workspaceId: wsId,
          userId: ownerUserId,
          secret: pinDraft,
          iterations: next.iterations,
        }).catch(() => {});
      } else {
        await provisionWorkspaceDekForUsers({
          workspaceId: wsId,
          users: [{ userId: ownerUserId, secret: pinDraft }],
          iterations: next.iterations,
        }).catch(() => {});
      }
      onSavePinConfig(next);
      setPinDraft('');
      setPinConfirm('');
      setMsg(
        tx(
          language,
          `Session PIN lock saved (auto-locks after ${minutes} min idle).`,
          `सत्र पिन लक सक्रिय भयो (${minutes} मिनेट निष्क्रियपछि स्वतः लक)।`
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : tx(language, 'Could not enable PIN lock.', 'पिन लक राख्न सकिएन।'));
    }
  };

  const handleSaveTimeoutPolicy = () => {
    if (!pinConfig) return;
    setError(null);
    setMsg(null);
    const minutes = normalizeAutoLockMinutes(Number(autoLockMinutes));
    onSavePinConfig({
      ...pinConfig,
      autoLockMinutes: minutes,
      lockOnHide,
    });
    setAutoLockMinutes(String(minutes));
    setMsg(
      tx(
        language,
        `Auto-lock policy updated (${minutes} min${lockOnHide ? ' · locks when tab hidden' : ''}).`,
        `स्वतः लक नीति अपडेट भयो (${minutes} मिनेट${lockOnHide ? ' · ट्याब लुक्दा लक' : ''})।`
      )
    );
  };

  return (
    <div
      id="security-pin-card"
      className={`space-y-6 ${focusTarget === 'security-pin-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
    >
      <section className="bg-surface-panel border border-border-hairline rounded-lg p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-hairline pb-4">
          <div className="flex items-start gap-2.5">
            <Shield className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-ink-primary">
                {tx(language, 'Session PIN Lock & Auto-Lock Timeout', 'सत्र पिन लक र स्वतः लक समय')}
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                {pinConfig?.enabled
                  ? tx(
                      language,
                      `Enabled · Auto-locks after ${pinConfig.autoLockMinutes} min idle${pinConfig.lockOnHide ? ' · Locks when tab hidden' : ''}`,
                      `सक्रिय · ${pinConfig.autoLockMinutes} मिनेट निष्क्रियपछि स्वतः लक${pinConfig.lockOnHide ? ' · ट्याब लुक्दा लक' : ''}`
                    )
                  : tx(
                      language,
                      'Protect shared shop devices with a salted PBKDF2 PIN and role-gated access.',
                      'साझा पसल उपकरणलाई सुरक्षित राख्न ४–६ अंकको पिन र भूमिका नियन्त्रण सक्रिय गर्नुहोस्।'
                    )}
              </p>
            </div>
          </div>

          {pinConfig?.enabled && (
            <div className="flex items-center gap-2 shrink-0">
              <Button size="sm" variant="secondary" onClick={onLockNow}>
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Lock Now', 'अहिले लक')}
              </Button>
              {canManage && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setError(null);
                    setDisablePinDraft('');
                    setConfirmDisableOpen((v) => !v);
                  }}
                >
                  {tx(language, 'Disable PIN', 'पिन हटाउनुहोस्')}
                </Button>
              )}
            </div>
          )}
        </div>

        {confirmDisableOpen && pinConfig?.enabled && canManage && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              const res = await verifyPinAttempt(pinConfig, disablePinDraft, Date.now());
              if (!res.ok || res.matchedUser?.role !== 'OWNER') {
                setError(
                  tx(
                    language,
                    'Enter a valid Owner PIN to disable PIN lock.',
                    'पिन हटाउन मालिकको सही पिन राख्नुहोस्।'
                  )
                );
                return;
              }
              setConfirmDisableOpen(false);
              setDisablePinDraft('');
              onClearPinConfig();
              setMsg(tx(language, 'Session PIN lock disabled.', 'सत्र पिन लक बन्द गरियो।'));
            }}
            className="p-3 rounded-md border border-status-caution-border bg-amber-50/70 dark:bg-amber-950/30 flex flex-col sm:flex-row sm:items-end gap-2 text-xs"
          >
            <div className="flex-1">
              <TextField
                id="sec-disable-pin"
                label={tx(language, 'Confirm Owner PIN to disable lock', 'लक हटाउन मालिक पिन पुष्टि गर्नुहोस्')}
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={disablePinDraft}
                onChange={(e) => setDisablePinDraft(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
                placeholder="••••"
                className="font-mono"
              />
            </div>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="secondary" className="h-11" onClick={() => setConfirmDisableOpen(false)}>
                {tx(language, 'Cancel', 'रद्द')}
              </Button>
              <Button type="submit" size="sm" variant="danger" className="h-11">
                {tx(language, 'Confirm Disable', 'पिन हटाउनुहोस्')}
              </Button>
            </div>
          </form>
        )}

        {msg && (
          <p className="p-2.5 text-xs rounded border bg-status-positive-soft border-status-positive-border text-status-positive" role="status">
            {msg}
          </p>
        )}
        {error && (
          <p className="p-2.5 text-xs rounded border bg-status-critical-soft border-status-critical-border text-status-critical" role="alert">
            {error}
          </p>
        )}

        {/* Auto-lock Policy Controls */}
        <div className="space-y-3 text-xs">
          <p className="font-medium text-ink-secondary">
            {tx(language, 'Idle Auto-Lock Timeout (Minutes)', 'निष्क्रिय हुँदा स्वतः लक हुने समय (मिनेट)')}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {AUTO_LOCK_PRESETS.map((preset) => {
              const selected = Number(autoLockMinutes) === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={!canManage}
                  aria-pressed={selected}
                  onClick={() => setAutoLockMinutes(String(preset))}
                  className={`min-h-9 px-3 rounded-md border font-mono tabular-nums transition-colors ${
                    selected
                      ? 'border-teal-600 dark:border-teal-500 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200 font-semibold'
                      : 'border-border-hairline bg-surface-panel text-ink-secondary hover:bg-surface-muted'
                  } disabled:opacity-50`}
                >
                  {preset}m
                </button>
              );
            })}
            <TextField
              id="custom-auto-lock-min"
              label={tx(language, 'Custom auto-lock minutes', 'अनुकूल लक समय')}
              hideLabel
              wrapperClassName="w-20"
              type="number"
              min={1}
              max={120}
              disabled={!canManage}
              value={autoLockMinutes}
              onChange={(e) => setAutoLockMinutes(e.target.value)}
              className="min-h-9 px-2.5 py-1.5 font-mono text-xs"
            />
          </div>

          <label className="flex items-start gap-2.5 pt-1 text-ink-secondary cursor-pointer">
            <input
              type="checkbox"
              disabled={!canManage}
              checked={lockOnHide}
              onChange={(e) => setLockOnHide(e.target.checked)}
              className="mt-0.5 rounded border-border-strong text-teal-700"
            />
            <span>
              {tx(
                language,
                'Lock immediately when this browser tab is hidden or minimized (recommended for shared POS counters).',
                'ब्राउजर ट्याब लुकाउँदा वा मिनिमाइज गर्दा तुरुन्तै लक गर्नुहोस् (साझा काउन्टरको लागि सिफारिस)।'
              )}
            </span>
          </label>

          {pinConfig?.enabled && canManage && (
            <div>
              <Button size="sm" variant="secondary" onClick={handleSaveTimeoutPolicy}>
                {tx(language, 'Save Auto-Lock Policy', 'स्वतः लक नीति सेभ')}
              </Button>
            </div>
          )}
        </div>

        {/* Enable or Rotate Owner PIN */}
        {canManage && (
          <form onSubmit={handleEnableOrReplacePin} className="pt-4 border-t border-border-hairline grid grid-cols-1 sm:grid-cols-12 gap-3 items-end text-xs">
            <div className="sm:col-span-4">
              <TextField
                id="sec-pin-new"
                label={
                  pinConfig?.enabled
                    ? tx(language, 'Update Owner PIN (4–6 digits)', 'नयाँ मालिक पिन (४–६ अंक)')
                    : tx(language, 'New Owner PIN (4–6 digits)', 'मालिक पिन (४–६ अंक)')
                }
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinDraft}
                onChange={(e) => setPinDraft(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
                placeholder="••••"
                className="font-mono"
              />
            </div>
            <div className="sm:col-span-4">
              <TextField
                id="sec-pin-confirm"
                label={tx(language, 'Confirm PIN', 'पिन पुष्टि')}
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinConfirm}
                onChange={(e) => setPinConfirm(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
                placeholder="••••"
                className="font-mono"
              />
            </div>
            <div className="sm:col-span-4">
              <Button type="submit" size="sm" variant="primary" className="w-full h-11">
                {pinConfig?.enabled
                  ? tx(language, 'Update Owner PIN', 'मालिक पिन बदल्नुहोस्')
                  : tx(language, 'Enable PIN Lock', 'पिन लक सक्रिय गर्नुहोस्')}
              </Button>
            </div>
          </form>
        )}

        {pinConfig?.enabled ? (
          <>
            <BiometricEnrollCard
              language={language}
              userId={activeStaffId ?? 'owner_primary'}
              userName={operatorName}
              canManage={canManage}
              onAudit={(summary, meta) => onAuditStaffEvent?.('STAFF_UPDATED', summary, meta)}
            />
            <StaffRolesPanel
              pinConfig={pinConfig}
              language={language}
              activeStaffId={activeStaffId ?? null}
              activeStaffRole={activeStaffRole ?? null}
              onUpdateConfig={onSavePinConfig}
              {...(onAuditStaffEvent ? { onAuditStaffEvent } : {})}
            />
          </>
        ) : (
          <p className="pt-3 border-t border-border-hairline text-xs text-ink-secondary">
            {tx(
              language,
              'Enable an Owner PIN above to activate multi-staff accounts (Owner, Accountant, Cashier, Gatekeeper, Storekeeper, Dispatch Manager, Purchase Officer, and Auditor) plus a custom role permission matrix.',
              'मालिक पिन सक्रिय गरेपछि ८ कर्मचारी भूमिका (मालिक, लेखापाल, क्यासियर, गेटकिपर, स्टोरकिपर, डिस्प्याच म्यानेजर, खरिद अधिकृत र अडिटर) र अनुकूल अधिकार म्याट्रिक्स प्रयोग गर्न सकिन्छ।'
            )}
          </p>
        )}
      </section>
    </div>
  );
};
