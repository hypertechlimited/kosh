import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  ChevronDown,
  Inbox,
  KeyRound,
  Lock,
  Moon,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { fromDevanagariDigits } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import {
  changeOwnPin,
  getStaffRoleLabel,
  type PinLockConfig,
  type StaffRole,
} from '../../core/security';
import type { AuditAction, Language } from '../../core/types';
import { Button, TextField } from '../ui';

export interface ProfileMenuPopoverProps {
  language: Language;
  theme: 'light' | 'dark';
  activeStaffId?: string | null;
  activeStaffName?: string | null;
  activeStaffRole?: StaffRole | null;
  companyName: string;
  pinConfig: PinLockConfig | null;
  canAccessSettings: boolean;
  outboxCount?: number;
  onOpenOutbox?: () => void;
  onSetLanguage: (lang: Language) => void;
  onToggleTheme: () => void;
  onOpenWorkspaces: () => void;
  onOpenSettings: () => void;
  onLockNow: () => void;
  onSavePinConfig: (next: PinLockConfig) => void;
  onAuditStaffEvent?: (
    action: AuditAction,
    summary: string,
    meta?: Record<string, unknown>
  ) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'OW';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const ProfileMenuPopover: React.FC<ProfileMenuPopoverProps> = ({
  language,
  theme,
  activeStaffId,
  activeStaffName,
  activeStaffRole,
  companyName,
  pinConfig,
  canAccessSettings,
  outboxCount = 0,
  onOpenOutbox,
  onSetLanguage,
  onToggleTheme,
  onOpenWorkspaces,
  onOpenSettings,
  onLockNow,
  onSavePinConfig,
  onAuditStaffEvent,
}) => {
  const [open, setOpen] = useState(false);
  const [pinFormOpen, setPinFormOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinMsg, setPinMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const displayName =
    activeStaffName?.trim() || tx(language, 'Owner', 'मालिक');
  const displayRole = activeStaffRole
    ? getStaffRoleLabel(activeStaffRole, language)
    : tx(language, 'Owner · Unpinned', 'मालिक · पिन बिना');
  const initials = getInitials(displayName);
  const canChangeOwnPin = Boolean(pinConfig?.enabled && activeStaffId);

  const resetPinForm = () => {
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setPinError('');
    setPinMsg('');
  };

  const handleSubmitPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinConfig || !activeStaffId) return;
    setPinError('');
    setPinMsg('');
    if (!/^\d{4,6}$/.test(newPin)) {
      setPinError(tx(language, 'New PIN must be 4 to 6 digits.', 'नयाँ पिन ४ देखि ६ अंकको हुनुपर्छ।'));
      return;
    }
    if (newPin !== confirmPin) {
      setPinError(tx(language, 'New PIN confirmation does not match.', 'नयाँ पिन पुष्टि मिलेन।'));
      return;
    }
    setSaving(true);
    try {
      const next = await changeOwnPin(pinConfig, activeStaffId, currentPin, newPin);
      onSavePinConfig(next);
      onAuditStaffEvent?.(
        'STAFF_PIN_CHANGED',
        `${displayName} changed their own PIN`,
        { userId: activeStaffId, staffName: displayName, selfChange: true }
      );
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinMsg(tx(language, 'Your PIN has been updated.', 'तपाईंको पिन अपडेट भयो।'));
    } catch (err) {
      setPinError(
        err instanceof Error
          ? err.message
          : tx(language, 'Could not change PIN.', 'पिन बदल्न सकिएन।')
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={tx(language, 'Account and preferences menu', 'खाता र प्राथमिकता मेनु')}
        onClick={() => {
          setOpen((prev) => {
            const next = !prev;
            if (!next) {
              setPinFormOpen(false);
              resetPinForm();
            }
            return next;
          });
        }}
        className="h-9 pl-1.5 pr-2 inline-flex items-center gap-2 rounded-md border border-border-hairline bg-surface-panel hover:bg-surface-muted transition-colors focus-visible:outline-2 focus-visible:outline-accent-ring"
      >
        <span className="w-6 h-6 inline-flex items-center justify-center rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 font-mono text-xs font-semibold">
          {initials}
        </span>
        <span className="hidden md:flex flex-col items-start leading-none text-left max-w-28">
          <span className="text-xs font-semibold text-ink-primary truncate w-full">
            {displayName}
          </span>
          <span className="text-xs text-ink-muted truncate w-full">
            {displayRole}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-ink-muted transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={tx(language, 'Personal account menu', 'व्यक्तिगत खाता मेनु')}
          className="absolute right-0 mt-1.5 w-72 max-w-[calc(100vw-1rem)] bg-surface-panel border border-border-hairline rounded-lg shadow-sm z-50 overflow-hidden text-xs"
        >
          {/* Identity Header */}
          <div className="px-3.5 py-3 border-b border-border-hairline bg-surface-muted/60">
            <p className="font-semibold text-ink-primary truncate">{displayName}</p>
            <p className="text-ink-secondary truncate">{displayRole}</p>
            <p className="text-ink-muted truncate mt-0.5">{companyName}</p>
          </div>

          {/* Personal Preferences */}
          <div className="px-3.5 py-2.5 border-b border-border-hairline space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-secondary font-medium">
                {tx(language, 'Language', 'भाषा')}
              </span>
              <div
                className="inline-flex items-center p-0.5 bg-surface-muted border border-border-hairline rounded"
                role="group"
                aria-label={tx(language, 'Language preference', 'भाषा छनोट')}
              >
                <button
                  type="button"
                  aria-pressed={language === 'en'}
                  onClick={() => onSetLanguage('en')}
                  className={`px-2 py-0.5 text-xs font-medium rounded-xs ${
                    language === 'en'
                      ? 'bg-surface-panel text-ink-primary'
                      : 'text-ink-muted hover:text-ink-primary'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  aria-pressed={language === 'ne'}
                  onClick={() => onSetLanguage('ne')}
                  className={`px-2 py-0.5 text-xs font-medium rounded-xs ${
                    language === 'ne'
                      ? 'bg-surface-panel text-ink-primary'
                      : 'text-ink-muted hover:text-ink-primary'
                  }`}
                >
                  ने
                </button>
              </div>
            </div>

            <button
              type="button"
              role="menuitem"
              onClick={onToggleTheme}
              className="w-full min-h-9 px-2.5 py-1.5 flex items-center justify-between gap-2 rounded-md border border-border-hairline bg-surface-panel hover:bg-surface-muted text-ink-primary transition-colors"
            >
              <span className="flex items-center gap-2">
                {theme === 'dark' ? (
                  <Sun className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
                )}
                <span>
                  {theme === 'dark'
                    ? tx(language, 'Light mode', 'उज्यालो थिम')
                    : tx(language, 'Dark mode', 'अँध्यारो थिम')}
                </span>
              </span>
              <span className="text-ink-muted font-mono">
                {theme === 'dark' ? 'LIGHT' : 'DARK'}
              </span>
            </button>
          </div>

          {/* Actions */}
          <div className="p-2 space-y-1">
            {canChangeOwnPin && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  resetPinForm();
                  setPinFormOpen((prev) => !prev);
                }}
                className="w-full min-h-9 px-2.5 py-1.5 flex items-center gap-2 rounded-md text-ink-secondary hover:text-ink-primary hover:bg-surface-muted transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
                <span>{tx(language, 'Change My PIN', 'मेरो पिन बदल्नुहोस्')}</span>
              </button>
            )}

            {pinFormOpen && canChangeOwnPin && (
              <form
                onSubmit={(e) => void handleSubmitPin(e)}
                className="p-2.5 rounded-md border border-border-hairline bg-surface-muted/70 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-ink-primary">
                    {tx(language, 'Update Personal PIN', 'व्यक्तिगत पिन अपडेट')}
                  </span>
                  <button
                    type="button"
                    aria-label={tx(language, 'Close PIN form', 'पिन फारम बन्द')}
                    onClick={() => {
                      setPinFormOpen(false);
                      resetPinForm();
                    }}
                    className="p-1 text-ink-muted hover:text-ink-primary rounded"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
                <TextField
                  id="pm-current-pin"
                  label={tx(language, 'Current PIN', 'हालको पिन')}
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={currentPin}
                  onChange={(e) =>
                    setCurrentPin(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))
                  }
                  className="font-mono"
                />
                <TextField
                  id="pm-new-pin"
                  label={tx(language, 'New PIN (4–6 digits)', 'नयाँ पिन (४–६ अंक)')}
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={newPin}
                  onChange={(e) =>
                    setNewPin(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))
                  }
                  className="font-mono"
                />
                <TextField
                  id="pm-confirm-pin"
                  label={tx(language, 'Confirm New PIN', 'पिन पुष्टि')}
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={confirmPin}
                  onChange={(e) =>
                    setConfirmPin(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))
                  }
                  className="font-mono"
                />
                {pinError && (
                  <p role="alert" className="text-xs text-status-critical">
                    {pinError}
                  </p>
                )}
                {pinMsg && (
                  <p role="status" className="text-xs text-status-positive">
                    {pinMsg}
                  </p>
                )}
                <Button type="submit" size="sm" variant="primary" disabled={saving} className="w-full">
                  {saving
                    ? tx(language, 'Saving...', 'सेभ हुँदैछ...')
                    : tx(language, 'Save New PIN', 'नयाँ पिन सेभ')}
                </Button>
              </form>
            )}

            {onOpenOutbox && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onOpenOutbox();
                }}
                className="w-full min-h-9 px-2.5 py-1.5 flex items-center justify-between gap-2 rounded-md text-ink-secondary hover:text-ink-primary hover:bg-surface-muted transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Inbox className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
                  <span>{tx(language, 'Offline Outbox', 'अफलाइन आउटबक्स')}</span>
                </span>
                {outboxCount > 0 && (
                  <span className="font-mono tabular-nums text-status-caution">
                    {outboxCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenWorkspaces();
              }}
              className="w-full min-h-9 px-2.5 py-1.5 flex items-center gap-2 rounded-md text-ink-secondary hover:text-ink-primary hover:bg-surface-muted transition-colors"
            >
              <Building2 className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
              <span>{tx(language, 'Switch Workspace', 'कार्यक्षेत्र बदल्नुहोस्')}</span>
            </button>

            {canAccessSettings && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onOpenSettings();
                }}
                className="w-full min-h-9 px-2.5 py-1.5 flex items-center gap-2 rounded-md text-ink-secondary hover:text-ink-primary hover:bg-surface-muted transition-colors"
              >
                <Settings className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
                <span>{tx(language, 'Owner Settings', 'मालिक सेटिङ')}</span>
              </button>
            )}

            {pinConfig?.enabled && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onLockNow();
                }}
                className="w-full min-h-9 px-2.5 py-1.5 flex items-center gap-2 rounded-md text-ink-secondary hover:text-ink-primary hover:bg-surface-muted border-t border-border-hairline mt-1 pt-2 transition-colors"
              >
                <Lock className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
                <span>{tx(language, 'Lock Workspace', 'कार्यक्षेत्र लक गर्नुहोस्')}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
