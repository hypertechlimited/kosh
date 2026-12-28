import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Plus,
  Store,
  Trash2,
  Upload,
  UserPlus,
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
import { tx } from '../../core/i18n';
import { verifyAndPrepareRestore } from '../../core/irdEngine';
import { parseStrictAmount } from '../../core/money';
import {
  ALL_STAFF_ROLES,
  decryptBackupPayload,
  type EncryptedBackupEnvelope,
  generateRecoveryKey,
  getStaffRoleLabel,
  getStaffRoleSummary,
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
import { Button, DualDateField, SelectField, StatusLabel, TextField } from '../ui';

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
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {(
                    [
                      { id: 'KIRANA_RETAIL', en: 'Kirana / Retail', ne: 'किराना पसल', vat: false },
                      { id: 'PHARMACY', en: 'Pharmacy', ne: 'फार्मेसी', vat: true },
                      { id: 'WHOLESALE_HARDWARE', en: 'Wholesale', ne: 'होलसेल', vat: true },
                      { id: 'SERVICE_CONTRACTOR', en: 'Service / Agency', ne: 'सेवा / एजेन्सी', vat: true },
                    ] as const
                  ).map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        setBusinessMode(tpl.id);
                        setIsVatRegistered(tpl.vat);
                        setShowTemplates(false);
                      }}
                      className={`px-3 py-2 rounded-md border text-left transition-colors ${
                        businessMode === tpl.id
                          ? 'border-teal-600 dark:border-teal-500 bg-teal-50/60 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200 font-medium'
                          : 'border-border-hairline bg-surface-muted/40 text-ink-secondary'
                      }`}
                    >
                      <span className="block truncate">{tx(language, tpl.en, tpl.ne)}</span>
                      <span className="text-xs font-mono text-ink-muted">
                        {tpl.vat ? 'VAT 13%' : 'PAN'}
                      </span>
                    </button>
                  ))}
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
                  <option value="ALL">{tx(language, 'General / All Modules', 'सामान्य / सबै मोड्युल')}</option>
                  <option value="KIRANA_RETAIL">{tx(language, 'Retail / Kirana Store', 'खुद्रा / किराना पसल')}</option>
                  <option value="WHOLESALE_HARDWARE">{tx(language, 'Wholesale / Hardware', 'होलसेल / हार्डवेयर')}</option>
                  <option value="PHARMACY">{tx(language, 'Pharmacy / Medical', 'फार्मेसी / औषधि पसल')}</option>
                  <option value="SERVICE_CONTRACTOR">{tx(language, 'Service / Contractor / Agency', 'सेवा / ठेकेदार / एजेन्सी')}</option>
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

          {step === 2 && (
            <div className="space-y-4">
              <div className="border-b border-border-hairline pb-3">
                <h2 className="text-base font-semibold text-ink-primary">
                  {tx(language, 'Step 2 · Fiscal Year & Opening Balances', 'चरण २ · आर्थिक वर्ष र सुरु मौज्दात')}
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  {tx(
                    language,
                    'Enter opening Cash and Bank amounts only if migrating existing balances. Leave at 0 to start completely empty.',
                    'पहिलेको मौज्दात भए मात्र नगद/बैंक रकम राख्नुहोस्। शून्यबाट सुरु गर्न ० छोड्नुहोस्।'
                  )}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-lg border border-border-hairline bg-surface-muted space-y-1 text-xs">
                  <p className="text-ink-muted">{tx(language, 'Detected Fiscal Year', 'आर्थिक वर्ष')}</p>
                  <p className="text-base font-semibold font-mono tabular-nums text-ink-primary">
                    FY {bsInfo.fy}
                  </p>
                  <p className="text-ink-muted font-mono">{bsInfo.bs?.display ?? activeDateAd}</p>
                  {bsInfo.bs && (
                    <p className="text-ink-secondary pt-0.5 leading-snug">
                      {getFiscalYearRuleNote(bsInfo.bs, bsInfo.fy, language)}
                    </p>
                  )}
                </div>
                <SelectField
                  id="onb-slab"
                  label={tx(language, 'Payroll Tax Schedule', 'तलब आयकर तालिका')}
                  value={taxSlabScheme}
                  onChange={(e) => {
                    setSlabTouched(true);
                    setTaxSlabScheme(e.target.value as TaxSlabScheme);
                  }}
                >
                  <option value="FY_2083_84_UNIFIED">
                    {tx(language, 'FY 2083/84 Unified (10L–40L · 1%–29%)', 'आ.व. २०८३/८४ एकीकृत (१०–४० लाख)')}
                  </option>
                  <option value="FY_2082_83_CLASSIC">
                    {tx(language, 'FY 2082/83 Classic (5L/6L · 1%–39%)', 'आ.व. २०८२/८३ पुरानो (५/६ लाख)')}
                  </option>
                </SelectField>
                <TextField
                  id="onb-open-cash"
                  label={tx(language, 'Opening Cash in Hand (NPR)', 'सुरुको नगद मौज्दात (रु)')}
                  inputMode="decimal"
                  value={openingCash}
                  onChange={(e) => setOpeningCash(fromDevanagariDigits(e.target.value))}
                  className="font-mono tabular-nums"
                />
                <TextField
                  id="onb-open-bank"
                  label={tx(language, 'Opening Bank Balance (NPR)', 'सुरुको बैंक मौज्दात (रु)')}
                  inputMode="decimal"
                  value={openingBank}
                  onChange={(e) => setOpeningBank(fromDevanagariDigits(e.target.value))}
                  className="font-mono tabular-nums"
                />
              </div>

              <div className="p-3.5 rounded-lg border border-border-hairline bg-surface-muted flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-ink-secondary">
                  {tx(language, 'Opening Owner Capital (GL 3010)', 'सुरुको पुँजी (GL 3010)')}
                </span>
                <span className="font-mono font-semibold tabular-nums text-ink-primary">
                  NPR {parsedOpening.total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
              <p className="text-xs text-ink-muted">
                {tx(
                  language,
                  'Starting clean: 0 invoices, 0 purchases, 0 inventory items, standard Nepal Chart of Accounts ready.',
                  'सफा सुरुवात: ० बीजक, ० खरिद, ० सामान, मानक नेपाल खाता सूची तयार।'
                )}
              </p>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="border-b border-border-hairline pb-3">
                <h2 className="text-base font-semibold text-ink-primary">
                  {tx(language, 'Step 3 · Register Owner & Security PIN', 'चरण ३ · मालिक खाता र सुरक्षा पिन')}
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  {tx(
                    language,
                    'Your PIN is hashed locally using salted PBKDF2-SHA256 (120,000 iterations) and activates multi-staff role protection.',
                    'तपाईंको पिन PBKDF2-SHA256 द्वारा सुरक्षित गरी कर्मचारी भूमिका नियन्त्रण सक्रिय गरिन्छ।'
                  )}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <TextField
                    id="onb-owner-name"
                    label={tx(language, 'Owner Full Name *', 'मालिकको पूरा नाम *')}
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder={tx(language, 'e.g. Saroj Poudel', 'उदा. सरोज पौडेल')}
                  />
                </div>
                <TextField
                  id="onb-owner-pin"
                  label={tx(language, 'Owner PIN (4–6 digits) *', 'मालिक पिन (४–६ अंक) *')}
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={ownerPin}
                  onChange={(e) => setOwnerPin(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••"
                  className="font-mono"
                />
                <TextField
                  id="onb-owner-pin-confirm"
                  label={tx(language, 'Confirm Owner PIN *', 'पिन पुष्टि *')}
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={ownerPinConfirm}
                  onChange={(e) => setOwnerPinConfirm(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••"
                  className="font-mono"
                />
                <SelectField
                  id="onb-autolock"
                  label={tx(language, 'Auto-Lock Timeout', 'स्वतः लक समय')}
                  value={autoLockMinutes}
                  onChange={(e) => setAutoLockMinutes(e.target.value)}
                >
                  <option value="2">{tx(language, '2 minutes idle', '२ मिनेट')}</option>
                  <option value="5">{tx(language, '5 minutes idle', '५ मिनेट')}</option>
                  <option value="10">{tx(language, '10 minutes idle (Recommended)', '१० मिनेट (सिफारिस)')}</option>
                  <option value="15">{tx(language, '15 minutes idle', '१५ मिनेट')}</option>
                  <option value="30">{tx(language, '30 minutes idle', '३० मिनेट')}</option>
                  <option value="60">{tx(language, '60 minutes idle', '६० मिनेट')}</option>
                </SelectField>
                <div className="flex items-end">
                  <button
                    type="button"
                    aria-pressed={lockOnHide}
                    onClick={() => setLockOnHide((v) => !v)}
                    className={`w-full min-h-11 px-3 rounded-md border text-xs font-medium text-left transition-colors ${
                      lockOnHide
                        ? 'border-teal-600 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200'
                        : 'border-border-strong bg-surface-panel text-ink-secondary'
                    }`}
                  >
                    {lockOnHide
                      ? tx(language, 'Lock on tab hide: ON', 'ट्याब लुक्दा लक: सक्रिय')
                      : tx(language, 'Lock on tab hide: OFF', 'ट्याब लुक्दा लक: बन्द')}
                  </button>
                </div>
              </div>

              {recoveryKey && (
                <div className="p-3.5 rounded-lg border border-status-caution-border bg-amber-50/70 dark:bg-amber-950/30 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-status-caution">
                      {tx(language, 'One-Time Owner Recovery Key', 'एकपटक मात्र देखिने रिकभरी की')}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          void navigator.clipboard?.writeText(recoveryKey).then(() => {
                            setRecoveryCopied(true);
                            window.setTimeout(() => setRecoveryCopied(false), 2000);
                          });
                        }}
                      >
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        {recoveryCopied ? tx(language, 'Copied', 'कपी भयो') : tx(language, 'Copy', 'कपी')}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          const content = `Kosh Owner Recovery Key\nBusiness: ${legalName || 'Kosh'}\nPAN: ${panVatNo || '-'}\nKey: ${recoveryKey}\nKeep offline to reset a forgotten Owner PIN.`;
                          const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `kosh-recovery-${panVatNo || 'key'}.txt`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        .txt
                      </Button>
                    </div>
                  </div>
                  <p className="font-mono text-sm font-bold tracking-wide text-ink-primary select-all">
                    {recoveryKey}
                  </p>
                  <p className="text-status-caution">
                    {tx(
                      language,
                      'Saved only as a salted hash. Keep this offline to reset a forgotten Owner PIN.',
                      'ह्यास मात्र सुरक्षित हुन्छ। मालिक पिन बिर्सिएमा रिसेट गर्न सुरक्षित राख्नुहोस्।'
                    )}
                  </p>
                </div>
              )}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div className="border-b border-border-hairline pb-3">
                <h2 className="text-base font-semibold text-ink-primary">
                  {tx(language, 'Step 4 · Add Staff (Optional) & Launch', 'चरण ४ · कर्मचारी थप्नुहोस् (ऐच्छिक) र सुरु')}
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  {tx(
                    language,
                    'Add Cashier, Accountant, or Auditor PIN accounts now, or skip and manage them anytime under Settings → Security & Roles.',
                    'अहिले क्यासियर, लेखापाल वा अडिटर थप्नुहोस्, वा पछि सेटिङ → सुरक्षा र भूमिका बाट थप्नुहोस्।'
                  )}
                </p>
              </div>

              {/* Add staff inline */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-4">
                  <TextField
                    id="onb-staff-name"
                    label={tx(language, 'Staff Name', 'कर्मचारीको नाम')}
                    value={staffNameDraft}
                    onChange={(e) => setStaffNameDraft(e.target.value)}
                    placeholder={tx(language, 'e.g. Sita Rai', 'उदा. सीता राई')}
                  />
                </div>
                <div className="sm:col-span-3">
                  <SelectField
                    id="onb-staff-role"
                    label={tx(language, 'Role', 'भूमिका')}
                    value={staffRoleDraft}
                    onChange={(e) => setStaffRoleDraft(e.target.value as StaffRole)}
                  >
                    {ALL_STAFF_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {getStaffRoleLabel(r, language)}
                      </option>
                    ))}
                  </SelectField>
                </div>
                <div className="sm:col-span-3">
                  <TextField
                    id="onb-staff-pin"
                    label={tx(language, 'Unique PIN', 'फरक पिन')}
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={staffPinDraft}
                    onChange={(e) => setStaffPinDraft(fromDevanagariDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
                    placeholder="4–6 digits"
                    className="font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button type="button" size="sm" variant="secondary" className="w-full h-11" onClick={handleAddStaffDraft}>
                    <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Add', 'थप')}
                  </Button>
                </div>
              </div>

              <p className="text-xs text-ink-muted">
                {getStaffRoleSummary(staffRoleDraft, language)}
              </p>

              {/* Team preview */}
              <div className="divide-y divide-border-hairline border border-border-hairline rounded-lg overflow-hidden text-xs">
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-teal-50/40 dark:bg-teal-950/20">
                  <div>
                    <p className="font-semibold text-ink-primary">{ownerName}</p>
                    <p className="text-ink-muted">{getStaffRoleLabel('OWNER', language)}</p>
                  </div>
                  <StatusLabel tone="positive" showIcon={false}>
                    {tx(language, 'Primary Owner', 'मुख्य मालिक')}
                  </StatusLabel>
                </div>
                {staffList.map((s) => (
                  <div key={s.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-ink-primary">{s.name}</p>
                      <p className="text-ink-muted">{getStaffRoleLabel(s.role, language)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStaffList((prev) => prev.filter((item) => item.id !== s.id))}
                      aria-label={`Remove ${s.name}`}
                      className="p-1.5 text-slate-400 hover:text-rose-700 dark:hover:text-rose-400 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Final summary */}
              <div className="p-3.5 rounded-lg border border-border-hairline bg-surface-muted grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div>
                  <p className="text-ink-muted">{tx(language, 'Business', 'व्यवसाय')}</p>
                  <p className="font-semibold text-ink-primary">{legalName}</p>
                  <p className="font-mono text-ink-secondary">
                    PAN {panVatNo} · {isVatRegistered ? 'VAT 13%' : 'PAN-Only'} · FY {bsInfo.fy}
                  </p>
                </div>
                <div>
                  <p className="text-ink-muted">{tx(language, 'Opening Capital', 'सुरुको पुँजी')}</p>
                  <p className="font-semibold font-mono tabular-nums text-ink-primary">
                    NPR {parsedOpening.total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                  <p className="text-ink-secondary tabular-nums">
                    {1 + staffList.length} {tx(language, 'account(s) ready', 'खाता तयार')}
                  </p>
                </div>
              </div>
            </div>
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
