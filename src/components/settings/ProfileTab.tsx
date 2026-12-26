import React, { useEffect, useState } from 'react';
import { Building2, Globe, KeyRound, Lock, Monitor, Moon, Sun, UserCheck } from 'lucide-react';
import { formatCount, formatFiscalYear, fromDevanagariDigits } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { getStaffRoleLabel, type PinLockConfig, type StaffRole } from '../../core/security';
import type { CompanyProfile, Language } from '../../core/types';
import type { ThemeMode } from '../../hooks/useTheme';
import { Button, TextField } from '../ui';

export interface ProfileTabProps {
  company: CompanyProfile;
  language: Language;
  themeMode: ThemeMode;
  activeStaffId?: string | null;
  activeStaffName?: string | null;
  activeStaffRole?: StaffRole | null;
  pinLockEnabled: boolean;
  pinConfig?: PinLockConfig | null;
  workspaceCount: number;
  focusTarget?: string;
  onSaveOperatorName: (name: string) => void;
  onSetLanguage: (lang: Language) => void;
  onSetThemeMode: (mode: ThemeMode) => void;
  onOpenWorkspaceModal: () => void;
  onLockNow?: () => void;
  onChangeOwnPin?: (currentPin: string, newPin: string) => Promise<{ ok: boolean; error?: string }>;
}

export const ProfileTab: React.FC<ProfileTabProps> = ({
  company,
  language,
  themeMode,
  activeStaffId,
  activeStaffName,
  activeStaffRole,
  pinLockEnabled,
  pinConfig,
  workspaceCount,
  focusTarget,
  onSaveOperatorName,
  onSetLanguage,
  onSetThemeMode,
  onOpenWorkspaceModal,
  onLockNow,
  onChangeOwnPin,
}) => {
  const [operatorDraft, setOperatorDraft] = useState(company.operatorName || '');
  const [savedNotice, setSavedNotice] = useState('');
  const [currPin, setCurrPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinMsg, setPinMsg] = useState('');
  const [pinErr, setPinErr] = useState('');
  const [pinBusy, setPinBusy] = useState(false);

  const effectiveRole: StaffRole = activeStaffRole ?? 'OWNER';
  const effectiveName = activeStaffName || company.operatorName || tx(language, 'Owner', 'मालिक');
  const canEditOperator = !activeStaffRole || activeStaffRole === 'OWNER' || activeStaffRole === 'ACCOUNTANT';
  const showChangePin = Boolean(pinConfig?.enabled && activeStaffId && onChangeOwnPin);

  useEffect(() => {
    setOperatorDraft(company.operatorName || '');
  }, [company.operatorName]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = operatorDraft.trim();
    if (!trimmed) return;
    onSaveOperatorName(trimmed);
    setSavedNotice(tx(language, 'Operator display name saved.', 'अपरेटर नाम सुरक्षित भयो।'));
    window.setTimeout(() => setSavedNotice(''), 2500);
  };

  const handleChangePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onChangeOwnPin) return;
    setPinErr('');
    setPinMsg('');
    if (!/^\d{4,6}$/.test(currPin)) {
      setPinErr(tx(language, 'Enter your current 4–6 digit PIN.', 'हालको ४–६ अंकको पिन राख्नुहोस्।'));
      return;
    }
    if (!/^\d{4,6}$/.test(newPin)) {
      setPinErr(tx(language, 'New PIN must be 4 to 6 digits.', 'नयाँ पिन ४ देखि ६ अंकको हुनुपर्छ।'));
      return;
    }
    if (newPin !== confirmPin) {
      setPinErr(tx(language, 'New PIN confirmation does not match.', 'नयाँ पिन पुष्टि मिलेन।'));
      return;
    }
    setPinBusy(true);
    try {
      const res = await onChangeOwnPin(currPin, newPin);
      if (!res.ok) {
        setPinErr(res.error || tx(language, 'Could not change PIN.', 'पिन बदल्न सकिएन।'));
      } else {
        setCurrPin('');
        setNewPin('');
        setConfirmPin('');
        setPinMsg(tx(language, 'Your PIN has been updated.', 'तपाईंको पिन अपडेट भयो।'));
      }
    } finally {
      setPinBusy(false);
    }
  };

  return (
    <div
      id="account-profile-card"
      className={`grid grid-cols-1 lg:grid-cols-12 gap-6 items-start ${
        focusTarget === 'account-profile-card' ? 'kosh-focus-highlight rounded-lg' : ''
      }`}
    >
      {/* Active Session Identity */}
      <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-teal-50 dark:bg-teal-950/70 border border-teal-200 dark:border-teal-800 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                {effectiveName}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {getStaffRoleLabel(effectiveRole, language)} ·{' '}
                {pinLockEnabled
                  ? tx(language, 'PIN lock active', 'PIN लक सक्रिय')
                  : tx(language, 'Single-operator mode', 'एकल अपरेटर मोड')}
              </p>
            </div>
          </div>

          {pinLockEnabled && onLockNow && (
            <Button size="sm" variant="secondary" onClick={onLockNow} className="whitespace-nowrap shrink-0">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Switch User / Lock', 'खाता बदल्नुहोस् / लक')}
            </Button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <p className="text-slate-500 dark:text-slate-400">
            {tx(
              language,
              'Default operator name stamped on newly issued invoices, receipts, and audit log entries when unlocked in single-operator mode.',
              'एकल अपरेटर मोडमा जारी भएका नयाँ बीजक, रसिद र अडिट लगमा यो नाम रहन्छ।'
            )}
          </p>
          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <div className="flex-1">
              <TextField
                id="profile-operator-name"
                label={tx(language, 'Default Operator / Cashier Name', 'डिफल्ट अपरेटर / क्यासियर नाम')}
                disabled={!canEditOperator}
                value={operatorDraft}
                onChange={(e) => setOperatorDraft(e.target.value)}
                placeholder={tx(language, 'e.g. Saroj Poudel', 'उदा. सरोज पौडेल')}
              />
            </div>
            <Button
              type="submit"
              size="sm"
              variant="primary"
              disabled={!canEditOperator || !operatorDraft.trim()}
              className="h-11 whitespace-nowrap"
            >
              {tx(language, 'Save Name', 'नाम सेभ')}
            </Button>
          </div>
          {savedNotice && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400" role="status">
              {savedNotice}
            </p>
          )}
          {!canEditOperator && (
            <p className="text-xs text-amber-800 dark:text-amber-300">
              {tx(
                language,
                'Your active role cannot modify the workspace operator name.',
                'तपाईंको भूमिकाबाट अपरेटर नाम परिवर्तन गर्न मिल्दैन।'
              )}
            </p>
          )}
        </form>

        {/* Change My PIN */}
        {showChangePin && (
          <form
            onSubmit={(e) => void handleChangePinSubmit(e)}
            className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs"
          >
            <p className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
              {tx(language, 'Change My PIN', 'मेरो पिन बदल्नुहोस्')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <TextField
                id="profile-curr-pin"
                label={tx(language, 'Current PIN', 'हालको पिन')}
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={currPin}
                onChange={(e) =>
                  setCurrPin(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))
                }
                placeholder="••••"
                className="font-mono"
              />
              <TextField
                id="profile-new-pin"
                label={tx(language, 'New PIN', 'नयाँ पिन')}
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={newPin}
                onChange={(e) =>
                  setNewPin(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))
                }
                placeholder="••••"
                className="font-mono"
              />
              <TextField
                id="profile-confirm-pin"
                label={tx(language, 'Confirm PIN', 'पिन पुष्टि')}
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={confirmPin}
                onChange={(e) =>
                  setConfirmPin(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))
                }
                placeholder="••••"
                className="font-mono"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" size="sm" variant="secondary" disabled={pinBusy}>
                {pinBusy
                  ? tx(language, 'Updating...', 'अपडेट हुँदैछ...')
                  : tx(language, 'Update My PIN', 'पिन अपडेट गर्नुहोस्')}
              </Button>
              {pinErr && (
                <p role="alert" className="text-xs text-rose-700 dark:text-rose-400">
                  {pinErr}
                </p>
              )}
              {pinMsg && (
                <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400">
                  {pinMsg}
                </p>
              )}
            </div>
          </form>
        )}

        {/* Workspace Summary */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {company.legalName}
                {company.branchName ? ` · ${company.branchName}` : ''}
              </span>
            </p>
            <p className="font-mono tabular-nums text-slate-500 dark:text-slate-400 pl-5">
              {tx(language, 'PAN', 'प्यान')} {formatCount(company.panVatNo, language)} ·{' '}
              {tx(language, 'FY', 'आ.व.')} {formatFiscalYear(company.fiscalYear, language)} ·{' '}
              {tx(
                language,
                `${workspaceCount} workspace(s)`,
                `${formatCount(workspaceCount, language)} कार्यक्षेत्र`
              )}
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={onOpenWorkspaceModal} className="whitespace-nowrap">
            {tx(language, 'Switch Workspace', 'कार्यक्षेत्र बदल्नुहोस्')}
          </Button>
        </div>
      </section>

      {/* Personal Display Preferences */}
      <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5 text-xs">
        <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {tx(language, 'Display Preferences', 'भाषा र रूपरंग')}
          </h3>
          <p className="text-slate-500 dark:text-slate-400 mt-0.5">
            {tx(
              language,
              'Stored locally on this device only. Does not alter accounting books.',
              'यस उपकरणमा मात्र सुरक्षित हुन्छ। लेखा खातामा कुनै असर पर्दैन।'
            )}
          </p>
        </div>

        <div className="space-y-2">
          <p className="font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            {tx(language, 'Interface Language', 'इन्टरफेस भाषा')}
          </p>
          <div
            className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
            role="group"
            aria-label={tx(language, 'Interface language', 'इन्टरफेस भाषा')}
          >
            <button
              type="button"
              aria-pressed={language === 'en'}
              onClick={() => onSetLanguage('en')}
              className={`min-h-10 rounded font-medium whitespace-nowrap transition-colors ${
                language === 'en'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              English (EN)
            </button>
            <button
              type="button"
              aria-pressed={language === 'ne'}
              onClick={() => onSetLanguage('ne')}
              className={`min-h-10 rounded font-medium whitespace-nowrap transition-colors ${
                language === 'ne'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              नेपाली (ने)
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <p className="font-medium text-slate-700 dark:text-slate-300">
            {tx(language, 'Color Theme', 'थिम छनोट')}
          </p>
          <div
            className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
            role="group"
            aria-label={tx(language, 'Color theme', 'थिम छनोट')}
          >
            {(
              [
                { id: 'light', label: tx(language, 'Light', 'उज्यालो'), Icon: Sun },
                { id: 'dark', label: tx(language, 'Dark', 'गाढा'), Icon: Moon },
                { id: 'system', label: tx(language, 'System', 'प्रणाली'), Icon: Monitor },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={themeMode === id}
                onClick={() => onSetThemeMode(id)}
                className={`min-h-10 inline-flex items-center justify-center gap-1.5 rounded font-medium whitespace-nowrap transition-colors ${
                  themeMode === id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
