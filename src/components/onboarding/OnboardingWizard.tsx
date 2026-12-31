import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  KeyRound,
  Plus,
  Store,
  Upload,
  Users,
  Wallet,
} from 'lucide-react';
import {
  fromDevanagariDigits,
  getFiscalYearRuleNote,
  getNepalFiscalYearFromAdSafe,
  getTodayAdIso,
  inferTaxSlabSchemeForFy,
} from '../../core/bikramSambat';
import { BUSINESS_MODE_PRESETS } from '../../core/customization';
import { tx } from '../../core/i18n';
import { verifyAndPrepareRestore } from '../../core/irdEngine';
import { parseStrictAmount } from '../../core/money';
import {
  decryptBackupPayload,
  type EncryptedBackupEnvelope,
  generateRecoveryKey,
  IMPORT_LIMITS,
  isEncryptedBackupEnvelope,
  safeJsonParse,
  type StaffRole,
} from '../../core/security';
import type {
  BusinessModePreset,
  KoshLedgerState,
  Language,
  TaxSlabScheme,
} from '../../core/types';
import { Button, DualDateField, SelectField, TextField } from '../ui';
import { OnboardingSteps234 } from './OnboardingSteps234';

export interface OnboardingStaffDraft {
  id: string;
  name: string;
  role: StaffRole;
  pin: string;
}

export interface OnboardingCompleteInput {
  legalName: string;
  tradeName?: string;
  panVatNo: string;
  address: string;
  phone: string;
  activeDateAd: string;
  isVatRegistered: boolean;
  businessMode: BusinessModePreset;
  taxSlabScheme: TaxSlabScheme;
  openingCash: number;
  openingBank: number;
  ownerName: string;
  ownerPin: string;
  recoveryKey?: string;
  autoLockMinutes: number;
  lockOnHide: boolean;
  initialStaff: OnboardingStaffDraft[];
}

export interface OnboardingWizardProps {
  language: Language;
  onSetLanguage: (lang: Language) => void;
  onComplete: (input: OnboardingCompleteInput) => Promise<void>;
  onRestoreBackup: (state: KoshLedgerState) => void;
}

const STEPS = [
  { id: 1, en: 'Business', ne: 'व्यवसाय', Icon: Building2 },
  { id: 2, en: 'Opening', ne: 'सुरु मौज्दात', Icon: Wallet },
  { id: 3, en: 'Owner & PIN', ne: 'मालिक र पिन', Icon: KeyRound },
  { id: 4, en: 'Staff & Launch', ne: 'कर्मचारी र सुरु', Icon: Users },
] as const;

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  language,
  onSetLanguage,
  onComplete,
  onRestoreBackup,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Step 1: Business Profile
  const [legalName, setLegalName] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [panVatNo, setPanVatNo] = useState('');
  const [isVatRegistered, setIsVatRegistered] = useState(true);
  const [businessMode, setBusinessMode] = useState<BusinessModePreset>('ALL');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [activeDateAd, setActiveDateAd] = useState(() => getTodayAdIso());

  // Step 2: Fiscal Year & Opening Balances
  const initialFySafe = getNepalFiscalYearFromAdSafe(getTodayAdIso());
  const [taxSlabScheme, setTaxSlabScheme] = useState<TaxSlabScheme>(() =>
    inferTaxSlabSchemeForFy(initialFySafe.fiscalYear || '2083/84')
  );
  const [slabTouched, setSlabTouched] = useState(false);
  const [openingCash, setOpeningCash] = useState('0');
  const [openingBank, setOpeningBank] = useState('0');

  // Step 3: Owner Account & Security PIN
  const [ownerName, setOwnerName] = useState('');
  const [ownerPin, setOwnerPin] = useState('');
  const [ownerPinConfirm, setOwnerPinConfirm] = useState('');
  const [autoLockMinutes, setAutoLockMinutes] = useState('10');
  const [lockOnHide, setLockOnHide] = useState(true);
  const [recoveryKey, setRecoveryKey] = useState('');
  const [recoveryCopied, setRecoveryCopied] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);

  // Step 4: Optional Initial Staff Accounts
  const [staffList, setStaffList] = useState<OnboardingStaffDraft[]>([]);
  const [staffNameDraft, setStaffNameDraft] = useState('');
  const [staffRoleDraft, setStaffRoleDraft] = useState<StaffRole>('CASHIER');
  const [staffPinDraft, setStaffPinDraft] = useState('');

  // Backup restore state (returning users)
  const [pendingEncrypted, setPendingEncrypted] = useState<EncryptedBackupEnvelope | null>(null);
  const [decryptPass, setDecryptPass] = useState('');
  const [restoreMsg, setRestoreMsg] = useState('');

  const bsInfo = useMemo(() => {
    const safe = getNepalFiscalYearFromAdSafe(activeDateAd);
    if (safe.valid && safe.bs) {
      return { valid: true, bs: safe.bs, fy: safe.fiscalYear };
    }
    const fallback = getNepalFiscalYearFromAdSafe(getTodayAdIso());
    return {
      valid: false,
      bs: fallback.bs,
      fy: fallback.fiscalYear || '2083/84',
    };
  }, [activeDateAd]);

  const parsedOpening = useMemo(() => {
    const cash = parseStrictAmount(openingCash, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const bank = parseStrictAmount(openingBank, { allowEmpty: true, emptyValue: 0, allowZero: true });
    return {
      cashVal: cash.ok ? cash.value : 0,
      bankVal: bank.ok ? bank.value : 0,
      total: (cash.ok ? cash.value : 0) + (bank.ok ? bank.value : 0),
      cashOk: cash.ok,
      bankOk: bank.ok,
    };
  }, [openingCash, openingBank]);

  const validateAndAdvance = () => {
    setError('');
    if (step === 1) {
      if (!legalName.trim()) {
        setError(tx(language, 'Enter your legal business name.', 'कम्पनी/व्यवसायको कानुनी नाम राख्नुहोस्।'));
        return;
      }
      if (!/^\d{9}$/.test(panVatNo.trim())) {
        setError(tx(language, 'Nepal PAN/VAT number must be exactly 9 digits.', 'नेपाल PAN/VAT नम्बर ठीक ९ अंकको हुनुपर्छ।'));
        return;
      }
      if (!bsInfo.valid) {
        setError(tx(language, 'Please choose a valid business start date (2070–2100 BS).', 'कृपया मान्य कारोबार मिति छान्नुहोस् (२०७०–२१०० वि.सं.)।'));
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!parsedOpening.cashOk || parsedOpening.cashVal < 0) {
        setError(tx(language, 'Enter a valid non-negative opening cash balance.', 'मान्य सुरुको नगद रकम राख्नुहोस्।'));
        return;
      }
      if (!parsedOpening.bankOk || parsedOpening.bankVal < 0) {
        setError(tx(language, 'Enter a valid non-negative opening bank balance.', 'मान्य सुरुको बैंक रकम राख्नुहोस्।'));
        return;
      }
      if (!recoveryKey) {
        setRecoveryKey(generateRecoveryKey());
      }
      setStep(3);
      return;
    }
    if (step === 3) {
      if (!ownerName.trim()) {
        setError(tx(language, 'Enter the owner full name.', 'मालिकको पूरा नाम राख्नुहोस्।'));
        return;
      }
      if (!/^\d{4,6}$/.test(ownerPin)) {
        setError(tx(language, 'Owner PIN must be 4 to 6 digits.', 'मालिकको पिन ४ देखि ६ अंकको हुनुपर्छ।'));
        return;
      }
      if (ownerPin !== ownerPinConfirm) {
        setError(tx(language, 'Owner PIN confirmation does not match.', 'मालिकको पिन पुष्टि मिलेन।'));
        return;
      }
      if (staffList.some((s) => s.pin === ownerPin)) {
        setError(tx(language, 'Owner PIN matches one of the added staff PINs. Choose a unique PIN.', 'मालिकको पिन कर्मचारीको पिनसँग मिल्न हुँदैन।'));
        return;
      }
      setStep(4);
    }
  };

  const handleAddStaffDraft = () => {
    setError('');
    const cleanName = staffNameDraft.trim();
    if (!cleanName) {
      setError(tx(language, 'Enter the staff member name.', 'कर्मचारीको नाम राख्नुहोस्।'));
      return;
    }
    if (!/^\d{4,6}$/.test(staffPinDraft)) {
      setError(tx(language, 'Staff PIN must be 4 to 6 digits.', 'कर्मचारीको पिन ४ देखि ६ अंकको हुनुपर्छ।'));
      return;
    }
    if (staffPinDraft === ownerPin || staffList.some((s) => s.pin === staffPinDraft)) {
      setError(tx(language, 'Each staff member must have a unique PIN.', 'प्रत्येक कर्मचारीको पिन फरक हुनुपर्छ।'));
      return;
    }
    setStaffList((prev) => [
      ...prev,
      {
        id: `staff_init_${Date.now()}_${prev.length + 1}`,
        name: cleanName,
        role: staffRoleDraft,
        pin: staffPinDraft,
      },
    ]);
    setStaffNameDraft('');
    setStaffPinDraft('');
  };

  const handleFinish = async () => {
    setError('');
    setSubmitting(true);
    try {
      await onComplete({
        legalName: legalName.trim(),
        tradeName: tradeName.trim() || undefined,
        panVatNo: panVatNo.trim(),
        address: address.trim() || 'Nepal',
        phone: phone.trim(),
        activeDateAd,
        isVatRegistered,
        businessMode,
        taxSlabScheme,
        openingCash: parsedOpening.cashVal,
        openingBank: parsedOpening.bankVal,
        ownerName: ownerName.trim(),
        ownerPin,
        recoveryKey: recoveryKey || undefined,
        autoLockMinutes: (() => {
          const parsedLock = parseStrictAmount(autoLockMinutes, { allowEmpty: true, emptyValue: 10, allowZero: false, maxDecimals: 0 });
          return parsedLock.ok ? Math.min(120, Math.max(1, parsedLock.value)) : 10;
        })(),
        lockOnHide,
        initialStaff: staffList,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : tx(language, 'Could not complete registration.', 'दर्ता पूरा हुन सकेन।'));
      setSubmitting(false);
    }
  };

  const handlePickRestoreFile = () => {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = '.json,application/json';
    picker.onchange = async () => {
      const file = picker.files?.[0];
      if (!file) return;
      setError('');
      setRestoreMsg('');
      setPendingEncrypted(null);
      if (file.size > IMPORT_LIMITS.MAX_BACKUP_BYTES) {
        setError(tx(language, 'Backup file exceeds the 10 MB safety limit.', 'ब्याकअप फाइल १० MB भन्दा ठूलो छ।'));
        return;
      }
      try {
        const text = await file.text();
        if (isEncryptedBackupEnvelope(text)) {
          const env = safeJsonParse<EncryptedBackupEnvelope>(text, IMPORT_LIMITS.MAX_BACKUP_BYTES);
          setPendingEncrypted(env);
          setRestoreMsg(
            tx(
              language,
              `Encrypted backup detected for ${env.meta.companyName}. Enter passphrase below to restore.`,
              `${env.meta.companyName} को इन्क्रिप्टेड ब्याकअप भेटियो। तल पासफ्रेज राख्नुहोस्।`
            )
          );
          return;
        }
        const checked = verifyAndPrepareRestore(text);
        if (!checked.valid || !checked.state) {
          setError(checked.error || tx(language, 'Backup verification failed.', 'ब्याकअप प्रमाणीकरण असफल भयो।'));
          return;
        }
        onRestoreBackup(checked.state);
      } catch {
        setError(tx(language, 'Unable to read selected backup file.', 'ब्याकअप फाइल पढ्न सकिएन।'));
      }
    };
    picker.click();
  };

  const handleDecryptAndRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingEncrypted) return;
    setError('');
    try {
      const decrypted = await decryptBackupPayload(pendingEncrypted, decryptPass);
      const checked = verifyAndPrepareRestore(decrypted);
      if (!checked.valid || !checked.state) {
        setError(checked.error || tx(language, 'Backup verification failed.', 'ब्याकअप प्रमाणीकरण असफल भयो।'));
        return;
      }
      onRestoreBackup(checked.state);
    } catch (err) {
      setError(err instanceof Error ? err.message : tx(language, 'Decryption failed.', 'खोल्न सकिएन।'));
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-2xl space-y-6">
        {/* Top brand bar */}
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={`${import.meta.env.BASE_URL}icon.svg`}
              alt="Kosh"
              className="w-9 h-9 rounded-lg shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0">
              <h1 className="text-lg font-bold tracking-tight text-ink-primary">
                {tx(language, 'Set up Kosh', 'कोष सुरु गर्नुहोस्')}
              </h1>
              <p className="text-xs text-ink-muted">
                {tx(
                  language,
                  'Offline-first Nepal accounting · Zero sample data · Stored only on this device',
                  'अफलाइन नेपाल लेखा प्रणाली · शून्य नमूना डेटा · यस उपकरणमा मात्र सुरक्षित'
                )}
              </p>
            </div>
          </div>

          <div
            className="inline-flex rounded-md border border-border-hairline bg-surface-panel p-0.5 shrink-0"
            role="group"
            aria-label={tx(language, 'Language switcher', 'भाषा छनोट')}
          >
            <button
              type="button"
              aria-pressed={language === 'en'}
              onClick={() => onSetLanguage('en')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                language === 'en'
                  ? 'bg-teal-700 text-white'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              aria-pressed={language === 'ne'}
              onClick={() => onSetLanguage('ne')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                language === 'ne'
                  ? 'bg-teal-700 text-white'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              ने
            </button>
          </div>
        </header>

        {/* Stepper */}
        <nav aria-label={tx(language, 'Registration steps', 'दर्ता चरणहरू')} className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {STEPS.map(({ id, en, ne, Icon }) => {
            const active = step === id;
            const done = step > id;
            return (
              <div
                key={id}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border text-xs transition-colors ${
                  active
                    ? 'bg-surface-panel border-teal-600 dark:border-teal-500 text-teal-900 dark:text-teal-200 font-semibold'
                    : done
                      ? 'bg-teal-50/60 dark:bg-teal-950/30 border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-300'
                      : 'bg-white/60 dark:bg-slate-900/60 border-border-hairline text-ink-muted'
                }`}
              >
                {done ? (
                  <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                ) : (
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">
                  {id}. {tx(language, en, ne)}
                </span>
              </div>
            );
          })}
        </nav>

        {/* Main Card */}
        <main className="bg-surface-panel border border-border-hairline rounded-xl p-5 sm:p-6 space-y-5">
          {step === 1 && (
            <div className="space-y-4">
              {/* Step 0 quick start choice strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setShowTemplates(false)}
                  className={`p-3 rounded-lg border text-left text-xs transition-colors flex items-center gap-2 ${
                    !showTemplates
                      ? 'border-teal-600 dark:border-teal-500 bg-teal-50/60 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200 font-semibold'
                      : 'border-border-hairline bg-surface-panel text-ink-secondary hover:bg-surface-muted/50'
                  }`}
                >
                  <Building2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{tx(language, 'New Business', 'नयाँ व्यवसाय')}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePickRestoreFile}
                  className="p-3 rounded-lg border border-border-hairline bg-surface-panel text-ink-secondary hover:bg-surface-muted/50 text-left text-xs transition-colors flex items-center gap-2"
                >
                  <Upload className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                  <span>{tx(language, 'Restore Backup', 'ब्याकअप रिस्टोर')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowTemplates((v) => !v)}
                  className={`p-3 rounded-lg border text-left text-xs transition-colors flex items-center gap-2 ${
                    showTemplates
                      ? 'border-teal-600 dark:border-teal-500 bg-teal-50/60 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200 font-semibold'
                      : 'border-border-hairline bg-surface-panel text-ink-secondary hover:bg-surface-muted/50'
                  }`}
                >
                  <Store className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{tx(language, 'Pick Template', 'टेम्पलेट छान्नुहोस्')}</span>
                </button>
              </div>

              {showTemplates && (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 text-xs">
                  {(Object.keys(BUSINESS_MODE_PRESETS) as BusinessModePreset[]).map((key) => {
                    const tpl = BUSINESS_MODE_PRESETS[key];
                    const defaultVat = key !== 'KIRANA_RETAIL';
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          setBusinessMode(tpl.id);
                          setIsVatRegistered(defaultVat);
                          setShowTemplates(false);
                        }}
                        className={`px-3 py-2 rounded-md border text-left transition-colors ${
                          businessMode === tpl.id
                            ? 'border-teal-600 dark:border-teal-500 bg-teal-50/60 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200 font-medium'
                            : 'border-border-hairline bg-surface-muted/40 text-ink-secondary'
                        }`}
                      >
                        <span className="block truncate">{tx(language, tpl.labelEn, tpl.labelNe)}</span>
                        <span className="text-xs font-mono text-ink-muted">
                          {defaultVat ? 'VAT 13%' : 'PAN'} · {tpl.recommendedPluginIds.length}p
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="border-b border-border-hairline pb-3">
                <h2 className="text-base font-semibold text-ink-primary">
                  {tx(language, 'Step 1 · Register Your Business', 'चरण १ · व्यवसाय दर्ता विवरण')}
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  {tx(
                    language,
                    'These legal details appear on your IRD tax invoices, VAT books, and audit logs.',
                    'यी विवरण तपाईंको कर बीजक, भ्याट खाता र अडिट अभिलेखमा रहनेछन्।'
                  )}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <TextField
                    id="onb-legal-name"
                    label={tx(language, 'Legal Business Name *', 'व्यवसायको कानुनी नाम *')}
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    placeholder={tx(language, 'e.g. Pokhara Traders Pvt. Ltd.', 'उदा. पोखरा ट्रेडर्स प्रा.लि.')}
                  />
                </div>
                <TextField
                  id="onb-trade-name"
                  label={tx(language, 'Trade / Shop Name (Optional)', 'पसलको नाम (ऐच्छिक)')}
                  value={tradeName}
                  onChange={(e) => setTradeName(e.target.value)}
                  placeholder={tx(language, 'Shown on receipts', 'रसिदमा देखिने नाम')}
                />
                <TextField
                  id="onb-pan"
                  label={tx(language, '9-Digit PAN / VAT Number *', '९ अंकको PAN/VAT नम्बर *')}
                  inputMode="numeric"
                  maxLength={9}
                  value={panVatNo}
                  onChange={(e) => setPanVatNo(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 9))}
                  placeholder="600123456"
                  className="font-mono"
                />
                <SelectField
                  id="onb-tax-mode"
                  label={tx(language, 'Tax Registration Mode', 'कर दर्ता प्रणाली')}
                  value={isVatRegistered ? 'VAT' : 'PAN'}
                  onChange={(e) => setIsVatRegistered(e.target.value === 'VAT')}
                >
                  <option value="VAT">
                    {tx(language, 'VAT Registered (13% Tax Invoice)', 'भ्याट दर्ता (१३% कर बीजक)')}
                  </option>
                  <option value="PAN">
                    {tx(language, 'PAN-Only (Non-VAT Invoice)', 'पान मात्र (भ्याट नलाग्ने बीजक)')}
                  </option>
                </SelectField>
                <SelectField
                  id="onb-biz-mode"
                  label={tx(language, 'Business Type Preset', 'व्यवसाय प्रकार')}
                  value={businessMode}
                  onChange={(e) => setBusinessMode(e.target.value as BusinessModePreset)}
                >
                  {(Object.keys(BUSINESS_MODE_PRESETS) as BusinessModePreset[]).map((key) => {
                    const tpl = BUSINESS_MODE_PRESETS[key];
                    return (
                      <option key={key} value={key}>
                        {tx(language, tpl.labelEn, tpl.labelNe)}
                      </option>
                    );
                  })}
                </SelectField>
                <TextField
                  id="onb-address"
                  label={tx(language, 'Business Address', 'ठेगाना')}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={tx(language, 'City, Ward, District', 'शहर, वडा, जिल्ला')}
                />
                <TextField
                  id="onb-phone"
                  label={tx(language, 'Phone Number', 'फोन नम्बर')}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+977-98XXXXXXXX"
                  className="font-mono"
                />
                <div className="sm:col-span-2 space-y-1.5">
                  <DualDateField
                    id="onb-start-date"
                    label={tx(language, 'Start Business Date (BS / AD)', 'सुरु कारोबार मिति (वि.सं. / ई.सं.)')}
                    value={activeDateAd}
                    onChange={(nextAd) => {
                      setActiveDateAd(nextAd);
                      const checked = getNepalFiscalYearFromAdSafe(nextAd);
                      if (checked.valid && !slabTouched) {
                        setTaxSlabScheme(inferTaxSlabSchemeForFy(checked.fiscalYear));
                      }
                    }}
                    language={language}
                  />
                  {bsInfo.valid && bsInfo.bs && (
                    <p className="text-xs text-ink-muted">
                      {getFiscalYearRuleNote(bsInfo.bs, bsInfo.fy, language)}
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-border-hairline space-y-2">
                <button
                  type="button"
                  onClick={handlePickRestoreFile}
                  className="inline-flex items-center gap-2 text-left leading-snug text-xs font-medium text-ink-secondary hover:text-ink-primary hover:underline"
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {tx(
                      language,
                      'Already have a Kosh backup? Restore .json or .kosh.enc.json',
                      'पहिलेको कोष ब्याकअप छ? .json वा .kosh.enc.json रिस्टोर गर्नुहोस्'
                    )}
                  </span>
                </button>
                {restoreMsg && (
                  <p className="text-xs text-ink-secondary">{restoreMsg}</p>
                )}
                {pendingEncrypted && (
                  <form onSubmit={handleDecryptAndRestore} className="flex flex-col sm:flex-row sm:items-end gap-2 pt-1">
                    <div className="flex-1">
                      <TextField
                        id="onb-restore-pass"
                        label={tx(language, 'Backup Passphrase', 'ब्याकअप पासफ्रेज')}
                        type="password"
                        value={decryptPass}
                        onChange={(e) => setDecryptPass(e.target.value)}
                        placeholder={tx(language, 'Enter passphrase', 'पासफ्रेज राख्नुहोस्')}
                      />
                    </div>
                    <Button type="submit" size="sm" variant="primary" className="h-11 shrink-0">
                      {tx(language, 'Decrypt & Restore', 'खोल्नुहोस् र रिस्टोर')}
                    </Button>
                  </form>
                )}
              </div>
            </div>
          )}

          {(step === 2 || step === 3 || step === 4) && (
            <OnboardingSteps234
              step={step}
              language={language}
              bsInfo={bsInfo}
              activeDateAd={activeDateAd}
              taxSlabScheme={taxSlabScheme}
              onSelectTaxSlab={(scheme) => {
                setSlabTouched(true);
                setTaxSlabScheme(scheme);
              }}
              openingCash={openingCash}
              onChangeOpeningCash={setOpeningCash}
              openingBank={openingBank}
              onChangeOpeningBank={setOpeningBank}
              parsedOpeningTotal={parsedOpening.total}
              ownerName={ownerName}
              onChangeOwnerName={setOwnerName}
              ownerPin={ownerPin}
              onChangeOwnerPin={setOwnerPin}
              ownerPinConfirm={ownerPinConfirm}
              onChangeOwnerPinConfirm={setOwnerPinConfirm}
              autoLockMinutes={autoLockMinutes}
              onChangeAutoLockMinutes={setAutoLockMinutes}
              lockOnHide={lockOnHide}
              onToggleLockOnHide={() => setLockOnHide((v) => !v)}
              recoveryKey={recoveryKey}
              recoveryCopied={recoveryCopied}
              onCopyRecoveryKey={() => {
                void navigator.clipboard?.writeText(recoveryKey).then(() => {
                  setRecoveryCopied(true);
                  window.setTimeout(() => setRecoveryCopied(false), 2000);
                });
              }}
              legalName={legalName}
              panVatNo={panVatNo}
              isVatRegistered={isVatRegistered}
              staffNameDraft={staffNameDraft}
              onChangeStaffNameDraft={setStaffNameDraft}
              staffRoleDraft={staffRoleDraft}
              onChangeStaffRoleDraft={setStaffRoleDraft}
              staffPinDraft={staffPinDraft}
              onChangeStaffPinDraft={setStaffPinDraft}
              staffList={staffList}
              onAddStaffDraft={handleAddStaffDraft}
              onRemoveStaffDraft={(id) => setStaffList((prev) => prev.filter((item) => item.id !== id))}
            />
          )}

          {error && (
            <p role="alert" className="p-2.5 rounded-md border border-status-critical-border bg-status-critical-soft text-xs text-status-critical">
              {error}
            </p>
          )}

          {/* Navigation Footer */}
          <div className="flex items-center justify-between gap-3 pt-3 border-t border-border-hairline">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={step === 1 || submitting}
              onClick={() => {
                setError('');
                setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s));
              }}
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Back', 'पछाडि')}
            </Button>

            {step < 4 ? (
              <Button type="button" variant="primary" size="sm" onClick={validateAndAdvance}>
                {tx(language, 'Continue', 'अगाडि बढ्नुहोस्')}
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
            ) : (
              <Button type="button" variant="primary" size="sm" disabled={submitting} onClick={() => void handleFinish()}>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {submitting
                  ? tx(language, 'Creating Workspace...', 'बन्दैछ...')
                  : tx(language, 'Register & Open Kosh', 'दर्ता गरी कोष खोल्नुहोस्')}
              </Button>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};
