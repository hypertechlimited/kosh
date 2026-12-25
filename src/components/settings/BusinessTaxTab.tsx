import React, { useEffect, useState } from 'react';
import { Building2, RefreshCw } from 'lucide-react';
import { adToBs, formatFiscalYear } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { parseStrictAmount } from '../../core/money';
import { canPerformAction, type StaffRole } from '../../core/security';
import type { CompanyProfile, Language, TaxSlabScheme } from '../../core/types';
import { Button, DualDateField } from '../ui';

export interface BusinessTaxTabProps {
  company: CompanyProfile;
  language: Language;
  activeStaffRole?: StaffRole | null;
  focusTarget?: string;
  onUpdateCompany: (updates: Partial<CompanyProfile>) => void;
  onUpdateTerminalId: (terminalId: string) => void;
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
}

export const BusinessTaxTab: React.FC<BusinessTaxTabProps> = ({
  company,
  language,
  activeStaffRole,
  focusTarget,
  onUpdateCompany,
  onUpdateTerminalId,
  onStartFreshLedger,
}) => {
  const [legalName, setLegalName] = useState(company.legalName);
  const [tradeName, setTradeName] = useState(company.tradeName);
  const [panVatNo, setPanVatNo] = useState(company.panVatNo);
  const [address, setAddress] = useState(company.address);
  const [phone, setPhone] = useState(company.phone);
  const [activeDateAd, setActiveDateAd] = useState(company.activeDateAd ?? '2026-12-17');
  const [taxSlabScheme, setTaxSlabScheme] = useState<TaxSlabScheme>(
    company.taxSlabScheme ?? 'FY_2083_84_UNIFIED'
  );
  const [isVatRegistered, setIsVatRegistered] = useState(company.isVatRegistered !== false);
  const [blockOverLimit, setBlockOverLimit] = useState(Boolean(company.blockOverCreditLimit));
  const [useWalletClearing, setUseWalletClearing] = useState(Boolean(company.useWalletClearingAccount));
  const [terminalDraft, setTerminalDraft] = useState(company.terminalId ?? '');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Start Fresh Books Wizard
  const [showFreshWizard, setShowFreshWizard] = useState(false);
  const [freshName, setFreshName] = useState('');
  const [freshPan, setFreshPan] = useState('');
  const [freshAddress, setFreshAddress] = useState('Kathmandu, Nepal');
  const [freshPhone, setFreshPhone] = useState('');
  const [freshOperator, setFreshOperator] = useState(company.operatorName || 'Owner');
  const [freshDateAd, setFreshDateAd] = useState(new Date().toISOString().slice(0, 10));
  const [freshCash, setFreshCash] = useState('0');
  const [freshBank, setFreshBank] = useState('0');
  const [freshError, setFreshError] = useState('');

  useEffect(() => {
    setLegalName(company.legalName);
    setTradeName(company.tradeName);
    setPanVatNo(company.panVatNo);
    setAddress(company.address);
    setPhone(company.phone);
    setActiveDateAd(company.activeDateAd ?? '2026-12-17');
    setTaxSlabScheme(company.taxSlabScheme ?? 'FY_2083_84_UNIFIED');
    setIsVatRegistered(company.isVatRegistered !== false);
    setBlockOverLimit(Boolean(company.blockOverCreditLimit));
    setUseWalletClearing(Boolean(company.useWalletClearingAccount));
    setTerminalDraft(company.terminalId ?? '');
  }, [company]);

  const canEdit = canPerformAction(activeStaffRole, 'EDIT_COMPANY');
  const canStartFresh = canPerformAction(activeStaffRole, 'START_FRESH');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const cleanPan = panVatNo.trim();
    if (!/^\d{9}$/.test(cleanPan)) {
      setMsg({
        ok: false,
        text: tx(language, 'PAN / VAT number must be exactly 9 digits.', 'प्यान / भ्याट नम्बर ठ्याक्कै ९ अंकको हुनुपर्छ।'),
      });
      return;
    }
    try {
      adToBs(activeDateAd);
      onUpdateCompany({
        legalName: legalName.trim() || company.legalName,
        tradeName: tradeName.trim() || legalName.trim() || company.tradeName,
        panVatNo: cleanPan,
        address: address.trim(),
        phone: phone.trim(),
        activeDateAd,
        terminalId: terminalDraft.trim().toUpperCase(),
        taxSlabScheme,
        blockOverCreditLimit: blockOverLimit,
        useWalletClearingAccount: useWalletClearing,
        isVatRegistered,
      });
      setMsg({
        ok: true,
        text: tx(
          language,
          'Business identity, fiscal defaults, and tax rules saved.',
          'व्यवसाय विवरण, आर्थिक वर्ष र कर नियम सुरक्षित भयो।'
        ),
      });
    } catch (err) {
      setMsg({
        ok: false,
        text: err instanceof Error ? err.message : tx(language, 'Unable to save settings.', 'सेटिङ सुरक्षित गर्न सकिएन।'),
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
        operatorName: freshOperator || 'Owner',
        activeDateAd: freshDateAd,
        openingCash: cashCheck.value,
        openingBank: bankCheck.value,
        taxSlabScheme,
      });
      setShowFreshWizard(false);
    } catch (err) {
      setFreshError(err instanceof Error ? err.message : 'Invalid fresh ledger details.');
    }
  };

  return (
    <div
      id="company-profile-card"
      className={`grid grid-cols-1 lg:grid-cols-12 gap-6 items-start ${
        focusTarget === 'company-profile-card' ? 'kosh-focus-highlight rounded-lg' : ''
      }`}
    >
      <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex items-start gap-2.5 border-b border-slate-200 dark:border-slate-800 pb-3">
          <Building2 className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Business Identity & Tax Defaults', 'व्यवसाय विवरण र कर सेटिङ')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                language,
                `Active FY ${formatFiscalYear(company.fiscalYear, language)} · Printed on IRD Tax Invoices, Party Statements, and CBMS payloads.`,
                `सक्रिय आ.व. ${formatFiscalYear(company.fiscalYear, language)} · सबै कर बीजक, स्टेटमेन्ट र CBMS मा प्रयोग हुन्छ।`
              )}
            </p>
          </div>
        </div>

        {msg && (
          <p
            role={msg.ok ? 'status' : 'alert'}
            className={`p-2.5 text-xs rounded border ${
              msg.ok
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            }`}
          >
            {msg.text}
          </p>
        )}

        <form onSubmit={handleSave} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="bt-legal" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Registered Legal Name', 'दर्ता भएको कानूनी नाम')}
              </label>
              <input
                id="bt-legal"
                type="text"
                disabled={!canEdit}
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                className="w-full h-10 px-3 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md disabled:bg-slate-50 dark:disabled:bg-slate-800"
              />
            </div>
            <div>
              <label htmlFor="bt-trade" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Shop / Trade Name', 'पसल / व्यापारिक नाम')}
              </label>
              <input
                id="bt-trade"
                type="text"
                disabled={!canEdit}
                value={tradeName}
                onChange={(e) => setTradeName(e.target.value)}
                className="w-full h-10 px-3 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md disabled:bg-slate-50 dark:disabled:bg-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="bt-pan" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, '9-Digit PAN / VAT', '९-अंकीय प्यान / भ्याट')}
              </label>
              <input
                id="bt-pan"
                type="text"
                maxLength={9}
                disabled={!canEdit}
                value={panVatNo}
                onChange={(e) => setPanVatNo(e.target.value.replace(/\D/g, '').slice(0, 9))}
                className="w-full h-10 px-3 font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md disabled:bg-slate-50 dark:disabled:bg-slate-800"
              />
            </div>
            <div>
              <label htmlFor="bt-phone" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Contact Phone', 'सम्पर्क फोन')}
              </label>
              <input
                id="bt-phone"
                type="text"
                disabled={!canEdit}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full h-10 px-3 font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md disabled:bg-slate-50 dark:disabled:bg-slate-800"
              />
            </div>
            <div>
              <label htmlFor="bt-terminal" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Terminal Prefix', 'टर्मिनल प्रिफिक्स')}
              </label>
              <input
                id="bt-terminal"
                type="text"
                maxLength={6}
                disabled={!canEdit}
                value={terminalDraft}
                onChange={(e) => setTerminalDraft(e.target.value.toUpperCase())}
                placeholder={tx(language, 'e.g. T1', 'जस्तै T1')}
                className="w-full h-10 px-3 font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md disabled:bg-slate-50 dark:disabled:bg-slate-800"
              />
            </div>
          </div>

          <div>
            <label htmlFor="bt-addr" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Business Address', 'व्यवसायको ठेगाना')}
            </label>
            <input
              id="bt-addr"
              type="text"
              disabled={!canEdit}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full h-10 px-3 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md disabled:bg-slate-50 dark:disabled:bg-slate-800"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="bt-tax-mode" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Tax Registration Mode', 'व्यवसाय कर प्रणाली')}
              </label>
              <select
                id="bt-tax-mode"
                disabled={!canEdit}
                value={isVatRegistered ? 'VAT' : 'PAN'}
                onChange={(e) => setIsVatRegistered(e.target.value === 'VAT')}
                className="w-full h-10 px-3 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:bg-slate-50 dark:disabled:bg-slate-800"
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
              <label htmlFor="bt-slab" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Payroll Income Tax Schedule', 'तलब आयकर स्ल्याब तालिका')}
              </label>
              <select
                id="bt-slab"
                disabled={!canEdit}
                value={taxSlabScheme}
                onChange={(e) => setTaxSlabScheme(e.target.value as TaxSlabScheme)}
                className="w-full h-10 px-3 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:bg-slate-50 dark:disabled:bg-slate-800"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <DualDateField
                id="bt-date"
                label={tx(language, 'Active Business Date', 'सक्रिय कारोबार मिति')}
                value={activeDateAd}
                onChange={setActiveDateAd}
                disabled={!canEdit}
                language={language}
              />
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!canEdit}
                onClick={() => onUpdateTerminalId(terminalDraft)}
                className="h-10 whitespace-nowrap"
              >
                {tx(language, 'Apply Prefix Only', 'प्रिफिक्स मात्र लागू')}
              </Button>
            </div>
          </div>

          <label className="flex items-start gap-2.5 pt-2 text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={blockOverLimit}
              onChange={(e) => setBlockOverLimit(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 dark:border-slate-700 text-teal-700"
            />
            <span>
              {tx(
                language,
                'Strictly block Udharo credit invoices when a customer exceeds their NPR credit limit.',
                'ग्राहकको उधारो सीमा नाघेमा उधारो बिल स्वतः रोक्नुहोस्।'
              )}
            </span>
          </label>

          <label className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={useWalletClearing}
              onChange={(e) => setUseWalletClearing(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 dark:border-slate-700 text-teal-700"
            />
            <span>
              {tx(
                language,
                'Hold Digital Wallet / QR sales (Fonepay, eSewa, Khalti, IME Pay, connectIPS, Card) in GL 1025 clearing until settled to Bank (GL 1020) net of MDR fees.',
                'डिजिटल वालेट / QR बिक्री (फोनपे, इसेवा, खल्ती, आइएमई पे, कनेक्टIPS, कार्ड) बैंक (GL 1020) मा राफसाफ नभएसम्म GL 1025 क्लियरिङ खातामा राख्नुहोस्।'
              )}
            </span>
          </label>

          <div className="pt-2">
            <Button type="submit" size="sm" variant="primary" disabled={!canEdit}>
              {tx(language, 'Save Business & Tax Defaults', 'व्यवसाय र कर सेटिङ सुरक्षित गर्नुहोस्')}
            </Button>
          </div>
        </form>
      </section>

      {/* Start Fresh Books Wizard */}
      <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex items-start gap-2.5 border-b border-slate-200 dark:border-slate-800 pb-3">
          <RefreshCw className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Start Fresh Business Books', 'नयाँ सफा खाता सुरु गर्नुहोस्')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                language,
                'Replace demo entries with clean opening balances for your real business.',
                'नमूना डेमो डेटा हटाएर वास्तविक पसल वा संस्थाको सफा खाता सुरु गर्नुहोस्।'
              )}
            </p>
          </div>
        </div>

        {!showFreshWizard ? (
          <div className="space-y-3 text-xs text-slate-600 dark:text-slate-400">
            <p>
              {tx(
                language,
                'Export a backup from the Sync & Vault tab first if you want to keep the current ledger. The standard Nepal Chart of Accounts stays intact.',
                'हालको खाता सुरक्षित राख्न पहिले सिङ्क र ब्याकअप ट्याबबाट ब्याकअप डाउनलोड गर्नुहोस्।'
              )}
            </p>
            {onStartFreshLedger && (
              <Button
                size="sm"
                variant="secondary"
                disabled={!canStartFresh}
                onClick={() => {
                  setFreshError('');
                  setShowFreshWizard(true);
                }}
              >
                {tx(language, 'Open Fresh Books Setup', 'नयाँ खाता सेटअप खोल्नुहोस्')}
              </Button>
            )}
            {!canStartFresh && (
              <p className="text-amber-700 dark:text-amber-400">
                {tx(language, 'Owner PIN required to start fresh books.', 'नयाँ खाता सुरु गर्न मालिकको पिन चाहिन्छ।')}
              </p>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmitFreshBooks} className="space-y-3 text-xs">
            {freshError && (
              <p className="p-2.5 text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded">
                {freshError}
              </p>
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
                className="w-full h-10 px-3 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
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
                  onChange={(e) => setFreshPan(e.target.value.replace(/\D/g, '').slice(0, 9))}
                  placeholder="609876543"
                  className="w-full h-10 px-3 font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
                />
              </div>
              <div>
                <DualDateField
                  id="fresh-date"
                  label={tx(language, 'Opening Date', 'सुरुवाती मिति')}
                  value={freshDateAd}
                  onChange={setFreshDateAd}
                  language={language}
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
                  className="w-full h-10 px-3 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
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
                  className="w-full h-10 px-3 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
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
                className="w-full h-10 px-3 font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="fresh-cash" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Opening Cash (GL 1010)', 'सुरुवाती नगद')}
                </label>
                <input
                  id="fresh-cash"
                  type="number"
                  min="0"
                  value={freshCash}
                  onChange={(e) => setFreshCash(e.target.value)}
                  className="w-full h-10 px-3 font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="fresh-bank" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Opening Bank (GL 1020)', 'सुरुवाती बैंक')}
                </label>
                <input
                  id="fresh-bank"
                  type="number"
                  min="0"
                  value={freshBank}
                  onChange={(e) => setFreshBank(e.target.value)}
                  className="w-full h-10 px-3 font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button size="sm" variant="secondary" onClick={() => setShowFreshWizard(false)}>
                {tx(language, 'Cancel', 'रद्द')}
              </Button>
              <Button type="submit" size="sm" variant="primary">
                {tx(language, 'Initialize Clean Books', 'नयाँ सफा खाता खोल्नुहोस्')}
              </Button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
};
