import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Building2, RefreshCw } from 'lucide-react';
import {
  adToBs,
  formatFiscalYear,
  getFiscalYearRuleNote,
  getNepalFiscalYearFromAdSafe,
  getSelectableFiscalYears,
  getTodayAdIso,
  inferTaxSlabSchemeForFy,
  isValidFiscalYearFormat,
  resolveActiveDateAd,
} from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { parseStrictAmount } from '../../core/money';
import { canPerformAction, type StaffRole } from '../../core/security';
import type { CompanyProfile, FiscalYearMode, Language, TaxSlabScheme } from '../../core/types';
import { Button, DualDateField, SelectField, Skeleton, StatusLabel, TextField, Tooltip } from '../ui';

const CounterSeriesPanel = lazy(() =>
  import('./CounterSeriesPanel').then((m) => ({ default: m.CounterSeriesPanel }))
);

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
  const [activeDateAd, setActiveDateAd] = useState(resolveActiveDateAd(company.activeDateAd));
  const [fiscalYearMode, setFiscalYearMode] = useState<FiscalYearMode>(company.fiscalYearMode ?? 'AUTO');
  const [manualFiscalYear, setManualFiscalYear] = useState(company.manualFiscalYear ?? company.fiscalYear);
  const [taxSlabScheme, setTaxSlabScheme] = useState<TaxSlabScheme>(
    company.taxSlabScheme ?? inferTaxSlabSchemeForFy(company.fiscalYear)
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
  const [freshDateAd, setFreshDateAd] = useState(() => getTodayAdIso());
  const [freshCash, setFreshCash] = useState('0');
  const [freshBank, setFreshBank] = useState('0');
  const [freshError, setFreshError] = useState('');

  useEffect(() => {
    setLegalName(company.legalName);
    setTradeName(company.tradeName);
    setPanVatNo(company.panVatNo);
    setAddress(company.address);
    setPhone(company.phone);
    setActiveDateAd(resolveActiveDateAd(company.activeDateAd));
    setFiscalYearMode(company.fiscalYearMode ?? 'AUTO');
    setManualFiscalYear(company.manualFiscalYear ?? company.fiscalYear);
    setTaxSlabScheme(company.taxSlabScheme ?? inferTaxSlabSchemeForFy(company.fiscalYear));
    setIsVatRegistered(company.isVatRegistered !== false);
    setBlockOverLimit(Boolean(company.blockOverCreditLimit));
    setUseWalletClearing(Boolean(company.useWalletClearingAccount));
    setTerminalDraft(company.terminalId ?? '');
  }, [company]);

  const canEdit = canPerformAction(activeStaffRole, 'EDIT_COMPANY');
  const canStartFresh = canPerformAction(activeStaffRole, 'START_FRESH');
  const liveFyCheck = getNepalFiscalYearFromAdSafe(activeDateAd);
  const effectivePreviewFy =
    fiscalYearMode === 'MANUAL' && isValidFiscalYearFormat(manualFiscalYear)
      ? manualFiscalYear.trim()
      : liveFyCheck.fiscalYear || company.fiscalYear;
  const selectableFys = getSelectableFiscalYears(liveFyCheck.bs?.year);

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
    if (fiscalYearMode === 'MANUAL' && !isValidFiscalYearFormat(manualFiscalYear)) {
      setMsg({
        ok: false,
        text: tx(
          language,
          'Manual Fiscal Year must use YYYY/YY format (for example 2084/85).',
          'म्यानुअल आर्थिक वर्ष YYYY/YY ढाँचामा हुनुपर्छ (जस्तै २०८४/८५)।'
        ),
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
        fiscalYearMode,
        manualFiscalYear: fiscalYearMode === 'MANUAL' ? manualFiscalYear.trim() : undefined,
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
          `Business identity saved · Active FY ${effectivePreviewFy} (${fiscalYearMode === 'MANUAL' ? 'Manual override' : 'Auto-detected from BS date'}).`,
          `व्यवसाय विवरण सुरक्षित भयो · सक्रिय आ.व. ${formatFiscalYear(effectivePreviewFy, language)} (${fiscalYearMode === 'MANUAL' ? 'म्यानुअल' : 'स्वतः पहिचान'})।`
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
      <section className="lg:col-span-7 bg-surface-panel border border-border-hairline rounded-lg p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-border-hairline pb-3">
          <Building2 className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-ink-primary">
            {tx(language, 'Business Identity & Tax Defaults', 'व्यवसाय विवरण र कर सेटिङ')}
          </h3>
          <Tooltip
            label={tx(language, 'Business identity usage', 'व्यवसाय विवरण प्रयोग')}
            text={tx(
              language,
              `Active FY ${formatFiscalYear(company.fiscalYear, language)}. Used on tax invoices, party statements, and CBMS payloads.`,
              `सक्रिय आ.व. ${formatFiscalYear(company.fiscalYear, language)}। कर बीजक, स्टेटमेन्ट र CBMS मा प्रयोग हुन्छ।`
            )}
          />
        </div>

        {msg && (
          <p
            role={msg.ok ? 'status' : 'alert'}
            className={`p-2.5 text-xs rounded border ${
              msg.ok
                ? 'bg-status-positive-soft border-status-positive-border text-status-positive'
                : 'bg-status-critical-soft border-status-critical-border text-status-critical'
            }`}
          >
            {msg.text}
          </p>
        )}

        <form onSubmit={handleSave} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TextField
              id="bt-legal"
              label={tx(language, 'Registered Legal Name', 'दर्ता भएको कानूनी नाम')}
              type="text"
              disabled={!canEdit}
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
            />
            <TextField
              id="bt-trade"
              label={tx(language, 'Shop / Trade Name', 'पसल / व्यापारिक नाम')}
              type="text"
              disabled={!canEdit}
              value={tradeName}
              onChange={(e) => setTradeName(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <TextField
              id="bt-pan"
              label={tx(language, '9-Digit PAN / VAT', '९-अंकीय प्यान / भ्याट')}
              type="text"
              maxLength={9}
              disabled={!canEdit}
              value={panVatNo}
              onChange={(e) => setPanVatNo(e.target.value.replace(/\D/g, '').slice(0, 9))}
              className="font-mono"
            />
            <TextField
              id="bt-phone"
              label={tx(language, 'Contact Phone', 'सम्पर्क फोन')}
              type="text"
              disabled={!canEdit}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="font-mono"
            />
            <TextField
              id="bt-terminal"
              label={tx(language, 'Terminal Prefix', 'टर्मिनल प्रिफिक्स')}
              type="text"
              maxLength={6}
              disabled={!canEdit}
              value={terminalDraft}
              onChange={(e) => setTerminalDraft(e.target.value.toUpperCase())}
              placeholder={tx(language, 'e.g. T1', 'जस्तै T1')}
              className="font-mono"
            />
          </div>

          <TextField
            id="bt-addr"
            label={tx(language, 'Business Address', 'व्यवसायको ठेगाना')}
            type="text"
            disabled={!canEdit}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <SelectField
              id="bt-tax-mode"
              label={tx(language, 'Tax Registration Mode', 'व्यवसाय कर प्रणाली')}
              disabled={!canEdit}
              value={isVatRegistered ? 'VAT' : 'PAN'}
              onChange={(e) => setIsVatRegistered(e.target.value === 'VAT')}
            >
              <option value="VAT">
                {tx(language, 'VAT Registered (13% VAT Tax Invoice)', 'भ्याट दर्ता (१३% भ्याट कर बीजक)')}
              </option>
              <option value="PAN">
                {tx(language, 'PAN-Only (Non-VAT Invoice)', 'पान मात्र (भ्याट नलाग्ने बीजक)')}
              </option>
            </SelectField>
            <SelectField
              id="bt-slab"
              label={tx(language, 'Payroll Income Tax Schedule', 'तलब आयकर स्ल्याब तालिका')}
              disabled={!canEdit}
              value={taxSlabScheme}
              onChange={(e) => setTaxSlabScheme(e.target.value as TaxSlabScheme)}
            >
              <option value="FY_2083_84_UNIFIED">
                {tx(language, 'FY 2083/84 Unified (10L–40L · 1%–29%)', 'आ.व. २०८३/८४ एकीकृत (१०–४० लाख · १%–२९%)')}
              </option>
              <option value="FY_2082_83_CLASSIC">
                {tx(language, 'FY 2082/83 Classic (5L/6L · 1%–39%)', 'आ.व. २०८२/८३ पुरानो (५/६ लाख · १%–३९%)')}
              </option>
            </SelectField>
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

          <div className="p-3.5 rounded-lg border border-border-hairline bg-surface-muted space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-ink-primary font-mono tabular-nums">
                  {tx(language, 'Active FY', 'सक्रिय आ.व.')} {formatFiscalYear(effectivePreviewFy, language)}
                </p>
                <p className="text-ink-muted mt-0.5">
                  {liveFyCheck.bs
                    ? getFiscalYearRuleNote(liveFyCheck.bs, liveFyCheck.fiscalYear, language)
                    : tx(language, 'Enter a valid BS/AD date to auto-detect fiscal year.', 'आर्थिक वर्ष स्वतः पहिचान गर्न मान्य मिति राख्नुहोस्।')}
                </p>
              </div>
              <StatusLabel tone={fiscalYearMode === 'MANUAL' ? 'caution' : 'positive'} showIcon={false}>
                {fiscalYearMode === 'MANUAL'
                  ? tx(language, 'Manual Override', 'म्यानुअल छनोट')
                  : tx(language, 'Auto-Detected', 'स्वतः पहिचान')}
              </StatusLabel>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SelectField
                id="bt-fy-mode"
                label={tx(language, 'Fiscal Year Detection Mode', 'आर्थिक वर्ष मोड')}
                disabled={!canEdit}
                value={fiscalYearMode}
                onChange={(e) => {
                  const next = e.target.value as FiscalYearMode;
                  setFiscalYearMode(next);
                  if (next === 'MANUAL' && !isValidFiscalYearFormat(manualFiscalYear)) {
                    setManualFiscalYear(liveFyCheck.fiscalYear || company.fiscalYear);
                  }
                }}
              >
                <option value="AUTO">
                  {tx(language, 'Auto-Detect from Business Date', 'कारोबार मितिबाट स्वतः पहिचान')}
                </option>
                <option value="MANUAL">
                  {tx(language, 'Manual Override (Audited)', 'म्यानुअल अपडेट (अडिटसहित)')}
                </option>
              </SelectField>
              {fiscalYearMode === 'MANUAL' && (
                <SelectField
                  id="bt-fy-manual"
                  label={tx(language, 'Select Fiscal Year', 'आर्थिक वर्ष छान्नुहोस्')}
                  disabled={!canEdit}
                  value={manualFiscalYear}
                  onChange={(e) => setManualFiscalYear(e.target.value)}
                  className="font-mono tabular-nums"
                >
                  {selectableFys.map((fy) => (
                    <option key={fy} value={fy}>
                      FY {formatFiscalYear(fy, language)}
                    </option>
                  ))}
                </SelectField>
              )}
            </div>
          </div>

          <label className="flex items-start gap-2.5 pt-2 text-ink-secondary cursor-pointer">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={blockOverLimit}
              onChange={(e) => setBlockOverLimit(e.target.checked)}
              className="mt-0.5 rounded border-border-strong accent-slate-900 dark:accent-slate-100"
            />
            <span>
              {tx(
                language,
                'Strictly block Udharo credit invoices when a customer exceeds their NPR credit limit.',
                'ग्राहकको उधारो सीमा नाघेमा उधारो बिल स्वतः रोक्नुहोस्।'
              )}
            </span>
          </label>

          <label className="flex items-center gap-2.5 text-ink-secondary cursor-pointer">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={useWalletClearing}
              onChange={(e) => setUseWalletClearing(e.target.checked)}
              className="rounded border-border-strong accent-slate-900 dark:accent-slate-100"
            />
            <span>{tx(language, 'Use GL 1025 Wallet Clearing', 'GL 1025 वालेट क्लियरिङ प्रयोग')}</span>
            <Tooltip
              label={tx(language, 'About wallet clearing', 'वालेट क्लियरिङ जानकारी')}
              text={tx(
                language,
                'Holds QR/wallet sales (Fonepay, eSewa, Khalti, connectIPS, Card) in GL 1025 until settled to Bank (GL 1020) net of MDR fees.',
                'डिजिटल वालेट / QR बिक्री बैंक (GL 1020) मा राफसाफ नभएसम्म GL 1025 मा राख्दछ।'
              )}
            />
          </label>

          <div className="pt-2">
            <Button type="submit" size="sm" variant="primary" disabled={!canEdit}>
              {tx(language, 'Save Business & Tax Defaults', 'व्यवसाय र कर सेटिङ सुरक्षित गर्नुहोस्')}
            </Button>
          </div>
        </form>
      </section>

      {/* Start Fresh Books Wizard */}
      <section className="lg:col-span-5 bg-surface-panel border border-border-hairline rounded-lg p-5 space-y-4">
        <div className="flex items-start gap-2.5 border-b border-border-hairline pb-3">
          <RefreshCw className="w-4 h-4 text-ink-muted mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-ink-primary">
              {tx(language, 'Start Fresh Business Books', 'नयाँ सफा खाता सुरु गर्नुहोस्')}
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              {tx(
                language,
                'Replace demo entries with clean opening balances for your real business.',
                'नमूना डेमो डेटा हटाएर वास्तविक पसल वा संस्थाको सफा खाता सुरु गर्नुहोस्।'
              )}
            </p>
          </div>
        </div>

        {!showFreshWizard ? (
          <div className="space-y-3 text-xs text-ink-secondary">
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
              <p className="text-status-caution">
                {tx(language, 'Owner PIN required to start fresh books.', 'नयाँ खाता सुरु गर्न मालिकको पिन चाहिन्छ।')}
              </p>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmitFreshBooks} className="space-y-3 text-xs">
            {freshError && (
              <p className="p-2.5 text-status-critical bg-status-critical-soft border border-status-critical-border rounded">
                {freshError}
              </p>
            )}
            <TextField
              id="fresh-name"
              label={tx(language, 'Business Legal Name', 'व्यवसायको कानूनी नाम')}
              type="text"
              value={freshName}
              onChange={(e) => setFreshName(e.target.value)}
              placeholder="e.g. Pokhara Kirana & Suppliers Pvt. Ltd."
            />
            <div className="grid grid-cols-2 gap-3">
              <TextField
                id="fresh-pan"
                label={tx(language, '9-Digit PAN / VAT', '९-अंकीय प्यान / भ्याट')}
                type="text"
                maxLength={9}
                value={freshPan}
                onChange={(e) => setFreshPan(e.target.value.replace(/\D/g, '').slice(0, 9))}
                placeholder="609876543"
                className="font-mono"
              />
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
              <TextField
                id="fresh-addr"
                label={tx(language, 'Address', 'ठेगाना')}
                type="text"
                value={freshAddress}
                onChange={(e) => setFreshAddress(e.target.value)}
              />
              <TextField
                id="fresh-op"
                label={tx(language, 'Operator Name', 'सञ्चालकको नाम')}
                type="text"
                value={freshOperator}
                onChange={(e) => setFreshOperator(e.target.value)}
              />
            </div>
            <TextField
              id="fresh-phone"
              label={tx(language, 'Business Phone', 'फोन नम्बर')}
              type="text"
              value={freshPhone}
              onChange={(e) => setFreshPhone(e.target.value)}
              placeholder="98XXXXXXXX"
              className="font-mono"
            />
            <div className="grid grid-cols-2 gap-3">
              <TextField
                id="fresh-cash"
                label={tx(language, 'Opening Cash (GL 1010)', 'सुरुवाती नगद')}
                type="number"
                min="0"
                value={freshCash}
                onChange={(e) => setFreshCash(e.target.value)}
                className="font-mono"
              />
              <TextField
                id="fresh-bank"
                label={tx(language, 'Opening Bank (GL 1020)', 'सुरुवाती बैंक')}
                type="number"
                min="0"
                value={freshBank}
                onChange={(e) => setFreshBank(e.target.value)}
                className="font-mono"
              />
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

      <div className="lg:col-span-12">
        <Suspense fallback={<Skeleton className="h-52 w-full" />}>
          <CounterSeriesPanel
            fiscalYear={effectivePreviewFy}
            activeTerminalId={company.terminalId}
            language={language}
            onApplyTerminalId={(tid) => {
              setTerminalDraft(tid);
              onUpdateTerminalId(tid);
            }}
          />
        </Suspense>
      </div>
    </div>
  );
};
