import React, { useMemo, useState } from 'react';
import {
  LayoutTemplate,
  MessageSquare,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  BUSINESS_MODE_PRESETS,
  DEFAULT_INVOICE_DESIGN,
  DEFAULT_SHARE_TEMPLATES,
  getBusinessModeProfile,
  resolveInvoiceDesign,
  sanitizeCustomFieldDefinitions,
} from '../../core/customization';
import { tx } from '../../core/i18n';
import { buildKoshQrPayload } from '../../core/koshQr';
import { BUILT_IN_KOSH_PLUGINS } from '../../core/plugins/builtInPlugs';
import { getEnabledPluginIds } from '../../core/plugins/harness';
import {
  BusinessModePreset,
  CompanyProfile,
  CustomFieldDefinition,
  CustomFieldEntity,
  InvoiceAccentTone,
  InvoiceDesignConfig,
  InvoiceFontScale,
  InvoicePrintColumnsConfig,
  InvoicePrintLanguage,
  KoshLedgerState,
  Language,
  PrintFormatPreset,
  ShareTemplateConfig,
  StaffGuardrailsConfig,
  TaxInvoice,
} from '../../core/types';
import { InvoiceDocumentSheet } from '../invoices/InvoicePrintModal';
import { Button, SegmentedTabs } from '../ui';

interface CustomizationStudioPanelProps {
  state: KoshLedgerState;
  language: Language;
  disabled?: boolean;
  onUpdateCompany: (updates: Partial<CompanyProfile>) => void;
}

const ACCENT_OPTIONS: Array<{ id: InvoiceAccentTone; label: string; swatchClass: string }> = [
  { id: 'teal', label: 'Teal', swatchClass: 'bg-teal-700' },
  { id: 'slate', label: 'Slate', swatchClass: 'bg-slate-800' },
  { id: 'indigo', label: 'Indigo', swatchClass: 'bg-indigo-700' },
  { id: 'amber', label: 'Amber', swatchClass: 'bg-amber-700' },
  { id: 'rose', label: 'Rose', swatchClass: 'bg-rose-700' },
];

export const CustomizationStudioPanel: React.FC<CustomizationStudioPanelProps> = ({
  state,
  language,
  disabled = false,
  onUpdateCompany,
}) => {
  const company = state.company;
  const [studioTab, setStudioTab] = useState<'preset' | 'designer' | 'fields' | 'share' | 'guardrails'>('preset');
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const [businessMode, setBusinessMode] = useState<BusinessModePreset>(company.businessMode ?? 'ALL');
  const [defaultPrintFormat, setDefaultPrintFormat] = useState<PrintFormatPreset>(
    company.defaultPrintFormat ?? 'a4'
  );
  const [previewFormat, setPreviewFormat] = useState<PrintFormatPreset>(
    company.defaultPrintFormat ?? 'a4'
  );
  const [design, setDesign] = useState<InvoiceDesignConfig>(() => resolveInvoiceDesign(company));
  const [customFields, setCustomFields] = useState<CustomFieldDefinition[]>(
    () => company.customFields ?? []
  );
  const [newFieldEntity, setNewFieldEntity] = useState<CustomFieldEntity>('INVOICE');
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldLabelNe, setNewFieldLabelNe] = useState('');
  const [newFieldPlaceholder, setNewFieldPlaceholder] = useState('');
  const [newFieldPrint, setNewFieldPrint] = useState(true);

  const [shareTemplates, setShareTemplates] = useState<ShareTemplateConfig>(() => ({
    invoiceEn: company.shareTemplates?.invoiceEn ?? DEFAULT_SHARE_TEMPLATES.invoiceEn,
    invoiceNe: company.shareTemplates?.invoiceNe ?? DEFAULT_SHARE_TEMPLATES.invoiceNe,
    udharoEn: company.shareTemplates?.udharoEn ?? DEFAULT_SHARE_TEMPLATES.udharoEn,
    udharoNe: company.shareTemplates?.udharoNe ?? DEFAULT_SHARE_TEMPLATES.udharoNe,
  }));

  const [guardrails, setGuardrails] = useState<StaffGuardrailsConfig>(() => ({
    maxCashierDiscountPercent: company.staffGuardrails?.maxCashierDiscountPercent,
    hideCostAndMarginFromCashier: company.staffGuardrails?.hideCostAndMarginFromCashier ?? false,
    blockCashierBackdate: company.staffGuardrails?.blockCashierBackdate ?? false,
  }));

  const notifySaved = (msg: string) => {
    setSaveNotice(msg);
    window.setTimeout(() => setSaveNotice((prev) => (prev === msg ? null : prev)), 3000);
  };

  const previewInvoice: TaxInvoice = useMemo(() => {
    if (state.invoices.length > 0) return state.invoices[0];
    return {
      id: 'preview_sample',
      billNo: `INV-${company.fiscalYear}-0001`,
      fiscalYear: company.fiscalYear,
      dateAd: company.activeDateAd ?? '2026-12-17',
      dateBs: '2083-09-02',
      partyId: 'p_sample',
      customerName: 'Himalayan Traders Pvt. Ltd.',
      customerPan: '601234567',
      paymentMode: 'BANK_QR',
      paymentChannel: 'FONEPAY_QR',
      lines: [
        {
          id: 'LINE-1',
          itemCode: 'SKU-101',
          hsCode: '1006.30',
          description: 'Premium Jeera Masino Rice (25kg)',
          unit: 'Sack',
          quantity: 2,
          unitPrice: 2400,
          discountAmount: 100,
          isVatExempt: false,
          taxableAmount: 4700,
          vatAmount: 611,
          lineTotal: 5311,
          batchNo: 'LOT-83B',
          batchExpiryAd: '2027-08-30',
        },
      ],
      grossAmount: 4800,
      discountAmount: 100,
      taxableAmount: 4700,
      nonTaxableAmount: 0,
      vatAmount: 611,
      totalAmount: 5311,
      salesman: 'Bikash Thapa',
      area: 'New Road',
      status: 'ISSUED',
      printCount: 1,
      cbmsStatus: 'PENDING_SYNC',
      enteredBy: company.operatorName,
      createdAtIso: new Date().toISOString(),
    };
  }, [state.invoices, company]);

  const previewQrPayload = useMemo(() => {
    try {
      return buildKoshQrPayload({
        v: 2,
        pan: company.panVatNo,
        seller: company.legalName,
        bill: previewInvoice.billNo,
        dateAd: previewInvoice.dateAd,
        dateBs: previewInvoice.dateBs,
        taxable: previewInvoice.taxableAmount,
        vat: previewInvoice.vatAmount,
        total: previewInvoice.totalAmount,
        lineCount: previewInvoice.lines.length,
      });
    } catch {
      return null;
    }
  }, [company.panVatNo, company.legalName, previewInvoice]);

  const updateColumn = (key: keyof InvoicePrintColumnsConfig, val: boolean) => {
    setDesign((prev) => ({
      ...prev,
      columns: { ...prev.columns, [key]: val },
    }));
  };

  const handleApplyBusinessMode = (mode: BusinessModePreset, alsoUpdatePrintSize: boolean) => {
    setBusinessMode(mode);
    const preset = getBusinessModeProfile(mode);
    const nextFormat = alsoUpdatePrintSize ? preset.recommendedPrintFormat : defaultPrintFormat;
    if (alsoUpdatePrintSize) {
      setDefaultPrintFormat(nextFormat);
      setPreviewFormat(nextFormat);
    }
    const recommendedSet = new Set(preset.recommendedPluginIds);
    const nextPluginSet = new Set(getEnabledPluginIds(company));
    for (const plug of BUILT_IN_KOSH_PLUGINS) {
      if (!plug.manifest.businessModes || plug.manifest.businessModes.length === 0) continue;
      if (recommendedSet.has(plug.manifest.id)) nextPluginSet.add(plug.manifest.id);
      else nextPluginSet.delete(plug.manifest.id);
    }
    preset.recommendedPluginIds.forEach((id) => nextPluginSet.add(id));

    onUpdateCompany({
      businessMode: mode,
      enabledPluginIds: Array.from(nextPluginSet).sort(),
      ...(alsoUpdatePrintSize ? { defaultPrintFormat: nextFormat } : {}),
    });
    notifySaved(
      tx(
        language,
        `Applied "${preset.labelEn}" workspace layout & synced ${preset.recommendedPluginIds.length} recommended plug(s).`,
        `"${preset.labelNe}" कार्यक्षेत्र मोड र ${preset.recommendedPluginIds.length} सिफारिस प्लग लागू गरियो।`
      )
    );
  };

  const handleSaveDesigner = () => {
    onUpdateCompany({
      defaultPrintFormat,
      invoiceDesign: {
        ...design,
        headerTagline: design.headerTagline?.trim() || '',
        footerTerms: design.footerTerms?.trim() || '',
      },
    });
    notifySaved(
      tx(
        language,
        `Saved Invoice Designer (${defaultPrintFormat.toUpperCase()} default).`,
        `बीजक डिजाइन सुरक्षित गरियो (${defaultPrintFormat.toUpperCase()})।`
      )
    );
  };

  const handleAddCustomField = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFieldLabel.trim()) return;
    const next = sanitizeCustomFieldDefinitions([
      ...customFields,
      {
        id: `cf_${newFieldEntity.toLowerCase()}_${Date.now().toString(36)}`,
        entity: newFieldEntity,
        label: newFieldLabel.trim(),
        labelNe: newFieldLabelNe.trim() || undefined,
        placeholder: newFieldPlaceholder.trim() || undefined,
        showOnPrint: newFieldEntity === 'INVOICE' ? newFieldPrint : false,
      },
    ]);
    setCustomFields(next);
    onUpdateCompany({ customFields: next });
    setNewFieldLabel('');
    setNewFieldLabelNe('');
    setNewFieldPlaceholder('');
    notifySaved(tx(language, 'Added custom field.', 'कस्टम फिल्ड थपियो।'));
  };

  const handleRemoveCustomField = (id: string) => {
    const next = customFields.filter((f) => f.id !== id);
    setCustomFields(next);
    onUpdateCompany({ customFields: next });
    notifySaved(tx(language, 'Removed custom field.', 'कस्टम फिल्ड हटाइयो।'));
  };

  const handleSaveShareTemplates = () => {
    onUpdateCompany({ shareTemplates });
    notifySaved(tx(language, 'Saved WhatsApp/SMS share templates.', 'WhatsApp/SMS सन्देश टेम्प्लेट सुरक्षित गरियो।'));
  };

  const handleResetShareTemplates = () => {
    setShareTemplates({ ...DEFAULT_SHARE_TEMPLATES });
    onUpdateCompany({ shareTemplates: undefined });
    notifySaved(tx(language, 'Restored default share templates.', 'डिफल्ट सन्देश टेम्प्लेट पुनर्स्थापित गरियो।'));
  };

  const handleSaveGuardrails = () => {
    const cap =
      typeof guardrails.maxCashierDiscountPercent === 'number' &&
      Number.isFinite(guardrails.maxCashierDiscountPercent)
        ? Math.min(100, Math.max(0, guardrails.maxCashierDiscountPercent))
        : undefined;
    const clean: StaffGuardrailsConfig = {
      ...(cap !== undefined ? { maxCashierDiscountPercent: cap } : {}),
      hideCostAndMarginFromCashier: Boolean(guardrails.hideCostAndMarginFromCashier),
      blockCashierBackdate: Boolean(guardrails.blockCashierBackdate),
    };
    setGuardrails(clean);
    onUpdateCompany({ staffGuardrails: clean });
    notifySaved(tx(language, 'Saved Cashier & Staff Guardrails.', 'क्यासियर र कर्मचारी सुरक्षा नियम सुरक्षित गरियो।'));
  };

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-start gap-2.5">
            <Sliders className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tx(
                  language,
                  'Kosh Customization Studio — IRD-Locked Core, User-Owned Shell',
                  'कोश कस्टमाइजेसन स्टुडियो — IRD नियम सुरक्षित, तपाईंको शैली अनुसार'
                )}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tx(
                  language,
                  'Tailor business mode, invoice layouts (A4/A5/80mm/58mm), custom fields, WhatsApp templates, and cashier guardrails. Statutory tax & sequence rules stay protected.',
                  'व्यवसाय मोड, बीजक डिजाइन (A4/A5/80mm/58mm), कस्टम फिल्ड, सन्देश र क्यासियर सीमा मिलाउनुहोस्। कर तथा बिल क्रम नियम स्वतः सुरक्षित रहन्छन्।'
                )}
              </p>
            </div>
          </div>
          {saveNotice && (
            <span className="text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 rounded shrink-0">
              {saveNotice}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <SegmentedTabs
            value={studioTab}
            onChange={setStudioTab}
            size="xs"
            ariaLabel={tx(language, 'Customization sections', 'कस्टमाइजेसन खण्डहरू')}
            items={[
              { id: 'preset', label: tx(language, 'Business Mode', 'व्यवसाय मोड') },
              { id: 'designer', label: tx(language, 'Invoice Designer', 'बीजक डिजाइनर') },
              { id: 'fields', label: tx(language, `Custom Fields (${customFields.length})`, `कस्टम फिल्ड (${customFields.length})`) },
              { id: 'share', label: tx(language, 'Share Templates', 'सन्देश टेम्प्लेट') },
              { id: 'guardrails', label: tx(language, 'Cashier Guardrails', 'क्यासियर सीमा') },
            ]}
          />
        </div>
      </section>

      {studioTab === 'preset' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Choose Your Business Mode Preset', 'आफ्नो व्यवसायको प्रकार छान्नुहोस्')}
            </h4>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {tx(
              language,
              'Switching modes tailors UI columns and workflows (batches, price tiers, quotations, godowns) without deleting any ledger data.',
              'मोड परिवर्तन गर्दा कुनै पनि पुरानो डेटा नहटाई आवश्यक स्तम्भ र सुविधा मात्र प्राथमिकतामा देखिन्छन्।'
            )}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {(Object.keys(BUSINESS_MODE_PRESETS) as BusinessModePreset[]).map((key) => {
              const p = BUSINESS_MODE_PRESETS[key];
              const isSelected = businessMode === key;
              return (
                <div
                  key={key}
                  className={`p-4 rounded-lg border flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'border-teal-700 dark:border-teal-500 bg-teal-50/40 dark:bg-teal-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h5 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {language === 'ne' ? p.labelNe : p.labelEn}
                      </h5>
                      <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {p.recommendedPrintFormat.toUpperCase()}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {language === 'ne' ? p.summaryNe : p.summaryEn}
                    </p>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {tx(
                        language,
                        `Syncs ${p.recommendedPluginIds.length} built-in plug(s)`,
                        `${p.recommendedPluginIds.length} आन्तरिक प्लग सक्रिय`
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <Button
                      size="xs"
                      variant={isSelected ? 'primary' : 'secondary'}
                      disabled={disabled}
                      onClick={() => handleApplyBusinessMode(key, true)}
                    >
                      {isSelected
                        ? tx(language, 'Active Mode', 'सक्रिय मोड')
                        : tx(language, 'Activate Preset', 'यो मोड लागू गर्नुहोस्')}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {studioTab === 'designer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <LayoutTemplate className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {tx(language, 'Invoice & Receipt Controls', 'बीजक र रसिद सेटिङ')}
                </h4>
              </div>
              <Button
                size="xs"
                variant="ghost"
                disabled={disabled}
                onClick={() => setDesign({ ...DEFAULT_INVOICE_DESIGN })}
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                {tx(language, 'Reset', 'पहिलेकै')}
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="studio-default-format" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Default Paper Format', 'डिफल्ट प्रिन्ट साइज')}
                </label>
                <select
                  id="studio-default-format"
                  value={defaultPrintFormat}
                  onChange={(e) => {
                    const fmt = e.target.value as PrintFormatPreset;
                    setDefaultPrintFormat(fmt);
                    setPreviewFormat(fmt);
                  }}
                  className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="a4">{tx(language, 'A4 B2B Standard', 'A4 B2B पूरा पाना')}</option>
                  <option value="a5">{tx(language, 'A5 Half-Sheet', 'A5 आधा पाना')}</option>
                  <option value="80mm">{tx(language, '80mm Thermal POS', '८० मिमी थर्मल')}</option>
                  <option value="58mm">{tx(language, '58mm Pocket Thermal', '५८ मिमी सानो थर्मल')}</option>
                </select>
              </div>
              <div>
                <label htmlFor="studio-print-lang" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Print Language', 'प्रिन्ट भाषा')}
                </label>
                <select
                  id="studio-print-lang"
                  value={design.printLanguage}
                  onChange={(e) =>
                    setDesign((prev) => ({
                      ...prev,
                      printLanguage: e.target.value as InvoicePrintLanguage,
                    }))
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="bilingual">{tx(language, 'Bilingual (EN + नेपाली)', 'द्विभाषी (EN + नेपाली)')}</option>
                  <option value="en">{tx(language, 'English Only', 'अङ्ग्रेजी मात्र')}</option>
                  <option value="ne">{tx(language, 'Nepali Only (नेपाली)', 'नेपाली मात्र')}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {tx(language, 'Accent Color', 'रङ छनौट')}
                </span>
                <div className="flex items-center gap-2">
                  {ACCENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={design.ecoBwMode}
                      onClick={() => setDesign((prev) => ({ ...prev, accentTone: opt.id }))}
                      aria-label={opt.label}
                      className={`w-7 h-7 rounded-md ${opt.swatchClass} ${
                        design.accentTone === opt.id && !design.ecoBwMode
                          ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-slate-100 dark:ring-offset-slate-900'
                          : 'opacity-75 hover:opacity-100'
                      } disabled:opacity-30`}
                    />
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="studio-font-scale" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Font Density', 'अक्षर साइज')}
                </label>
                <select
                  id="studio-font-scale"
                  value={design.fontScale}
                  onChange={(e) =>
                    setDesign((prev) => ({ ...prev, fontScale: e.target.value as InvoiceFontScale }))
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="compact">{tx(language, 'Compact (More Lines)', 'सानो (धेरै लाइन)')}</option>
                  <option value="normal">{tx(language, 'Normal (Balanced)', 'सामान्य')}</option>
                  <option value="large">{tx(language, 'Large (High Readability)', 'ठूलो (स्पष्ट)')}</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-slate-800 dark:text-slate-200 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={design.ecoBwMode}
                onChange={(e) => setDesign((prev) => ({ ...prev, ecoBwMode: e.target.checked }))}
              />
              <span>
                {tx(
                  language,
                  'Eco Ink-Saver B&W Mode (grayscale borders & logos for laser/dot-matrix printers)',
                  'इको B&W मोड (लेजर/थर्मल प्रिन्टरमा मसी बचत गर्ने कालो-सेतो डिजाइन)'
                )}
              </span>
            </label>

            <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <p className="font-semibold text-slate-800 dark:text-slate-200">
                {tx(language, 'Optional Columns & Blocks', 'ऐच्छिक स्तम्भ र भागहरू')}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['showSku', tx(language, 'Item SKU Code', 'SKU कोड')],
                    ['showHsCode', tx(language, 'HS Code', 'HS कोड')],
                    ['showBatchExpiry', tx(language, 'Batch & Expiry', 'ब्याच र म्याद')],
                    ['showDiscount', tx(language, 'Line Discount', 'छुट स्तम्भ')],
                    ['showUnit', tx(language, 'Unit Labels', 'एकाइ नाम')],
                    ['showAmountInWords', tx(language, 'Amount in Words', 'अक्षरेपी रकम')],
                    ['showQr', tx(language, 'Kosh Import QR', 'Kosh QR कोड')],
                    ['showStamp', tx(language, 'Signatory & Stamp', 'सही र छाप')],
                    ['showBankDetails', tx(language, 'Bank Account Info', 'बैंक विवरण')],
                  ] as const
                ).map(([colKey, colLabel]) => (
                  <label key={colKey} className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={design.columns[colKey]}
                      onChange={(e) => updateColumn(colKey, e.target.checked)}
                    />
                    <span>{colLabel}</span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                {tx(
                  language,
                  'Locked IRD core fields (Legal Name, Seller PAN, BS Date, Sequential Bill No, Taxable/Exempt/13% VAT split, Net Total) always print.',
                  'IRD अनिवार्य विवरण (नाम, PAN, मिति, बिल नं., करयोग्य/१३% भ्याट, कुल रकम) सधैं प्रिन्ट हुन्छन्।'
                )}
              </p>
            </div>

            <div>
              <label htmlFor="studio-tagline" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Header Tagline (Optional)', 'शीर्षक नारा (ऐच्छिक)')}
              </label>
              <input
                id="studio-tagline"
                type="text"
                value={design.headerTagline ?? ''}
                onChange={(e) => setDesign((prev) => ({ ...prev, headerTagline: e.target.value }))}
                placeholder={tx(language, 'e.g. Authorized Wholesale Distributor — Bagmati', 'उदा. अधिकृत थोक बिक्रेता — काठमाडौं')}
                className="w-full px-2.5 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>

            <div>
              <label htmlFor="studio-terms" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Footer Terms & Declaration', 'शर्त तथा घोषणा (तल भाग)')}
              </label>
              <textarea
                id="studio-terms"
                rows={2}
                value={design.footerTerms ?? ''}
                onChange={(e) => setDesign((prev) => ({ ...prev, footerTerms: e.target.value }))}
                className="w-full px-2.5 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>

            <Button size="sm" variant="primary" disabled={disabled} onClick={handleSaveDesigner}>
              {tx(language, 'Save Invoice Design', 'बीजक डिजाइन सुरक्षित गर्नुहोस्')}
            </Button>
          </section>

          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tx(language, 'Live Print Preview', 'प्रत्यक्ष प्रिन्ट पूर्वावलोकन')}
              </h4>
              <SegmentedTabs
                size="xs"
                value={previewFormat}
                onChange={setPreviewFormat}
                ariaLabel={tx(language, 'Preview paper size', 'पूर्वावलोकन कागज साइज')}
                items={[
                  { id: 'a4', label: 'A4' },
                  { id: 'a5', label: 'A5' },
                  { id: '80mm', label: '80mm' },
                  { id: '58mm', label: '58mm' },
                ]}
              />
            </div>
            <div className="bg-slate-100 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-md p-4 overflow-x-auto flex justify-center">
              <div
                className={`bg-white text-slate-900 border border-slate-300 rounded shadow-xs w-full ${
                  previewFormat === '58mm'
                    ? 'max-w-[260px] p-3'
                    : previewFormat === '80mm'
                      ? 'max-w-sm p-4'
                      : previewFormat === 'a5'
                        ? 'max-w-xl p-5'
                        : 'max-w-2xl p-5'
                }`}
              >
                <InvoiceDocumentSheet
                  invoice={previewInvoice}
                  company={company}
                  printFormat={previewFormat}
                  uiLanguage={language}
                  designOverride={design}
                  qrPayload={previewQrPayload}
                />
              </div>
            </div>
          </section>
        </div>
      )}

      {studioTab === 'fields' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 text-xs">
          <div>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Custom Fields (No-Code Schema Extensions)', 'कस्टम फिल्डहरू (अतिरिक्त विवरण)')}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                language,
                'Add fields like Vehicle No., Site Name, Doctor Ref, Rack No, or Route. Invoice fields marked "Show on Print" appear automatically on A4/A5/Thermal receipts.',
                'गाडी नं., साइट नाम, डाक्टर नाम, र‍्याक नं. वा रूट जस्ता अतिरिक्त फिल्ड थप्नुहोस्। "प्रिन्टमा देखाउनुहोस्" छानिएका फिल्ड बिलमा स्वतः छापिन्छन्।'
              )}
            </p>
          </div>

          <form onSubmit={handleAddCustomField} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 rounded-md">
            <div className="sm:col-span-2">
              <label htmlFor="cf-entity" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Attach To', 'कहाँ जोड्ने')}
              </label>
              <select
                id="cf-entity"
                value={newFieldEntity}
                onChange={(e) => setNewFieldEntity(e.target.value as CustomFieldEntity)}
                className="w-full px-2 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                <option value="INVOICE">{tx(language, 'Tax Invoice', 'कर बीजक')}</option>
                <option value="PARTY">{tx(language, 'Party / Customer', 'पार्टी / ग्राहक')}</option>
                <option value="INVENTORY">{tx(language, 'Inventory SKU', 'सामान (SKU)')}</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="cf-label" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Field Label (EN)', 'फिल्ड नाम (EN)')}
              </label>
              <input
                id="cf-label"
                type="text"
                value={newFieldLabel}
                onChange={(e) => setNewFieldLabel(e.target.value)}
                placeholder="e.g. Vehicle No"
                className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="cf-label-ne" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Label (NE)', 'नेपाली नाम')}
              </label>
              <input
                id="cf-label-ne"
                type="text"
                value={newFieldLabelNe}
                onChange={(e) => setNewFieldLabelNe(e.target.value)}
                placeholder="गाडी नं."
                className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="cf-ph" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Placeholder', 'उदाहरण पाठ')}
              </label>
              <input
                id="cf-ph"
                type="text"
                value={newFieldPlaceholder}
                onChange={(e) => setNewFieldPlaceholder(e.target.value)}
                placeholder="Ba 2 Kha 1234"
                className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-2 flex flex-col gap-1.5">
              {newFieldEntity === 'INVOICE' && (
                <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newFieldPrint}
                    onChange={(e) => setNewFieldPrint(e.target.checked)}
                  />
                  <span>{tx(language, 'On Print', 'प्रिन्टमा')}</span>
                </label>
              )}
              <Button type="submit" size="sm" variant="primary" disabled={disabled || !newFieldLabel.trim()}>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Add Field', 'थप्नुहोस्')}
              </Button>
            </div>
          </form>

          {customFields.length === 0 ? (
            <p className="text-slate-500 dark:text-slate-400 py-3">
              {tx(language, 'No custom fields configured yet.', 'अहिलेसम्म कुनै कस्टम फिल्ड राखिएको छैन।')}
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
              {customFields.map((f) => (
                <div key={f.id} className="px-3 py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-slate-100">
                      {f.label} {f.labelNe ? `· ${f.labelNe}` : ''}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 font-mono">
                      {f.entity}
                      {f.showOnPrint ? ' · Printed on Invoice' : ''}
                      {f.placeholder ? ` · e.g. ${f.placeholder}` : ''}
                    </p>
                  </div>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={disabled}
                    onClick={() => handleRemoveCustomField(f.id)}
                    aria-label={`Remove custom field ${f.label}`}
                    className="text-slate-400 dark:text-slate-500 hover:text-rose-700 dark:hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {studioTab === 'share' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {tx(language, 'Editable WhatsApp & SMS Share Templates', 'WhatsApp र SMS सन्देश टेम्प्लेट')}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tx(
                    language,
                    'Supported variables: {party}, {billNo}, {amount}, {dateBs}, {company}, {pan}, {bank}',
                    'प्रयोग गर्न मिल्ने संकेतहरू: {party}, {billNo}, {amount}, {dateBs}, {company}, {pan}, {bank}'
                  )}
                </p>
              </div>
            </div>
            <Button size="xs" variant="secondary" disabled={disabled} onClick={handleResetShareTemplates}>
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              {tx(language, 'Reset Defaults', 'डिफल्ट राख्नुहोस्')}
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="tpl-inv-en" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Invoice Share Message (English)', 'कर बीजक सन्देश (English)')}
              </label>
              <textarea
                id="tpl-inv-en"
                rows={5}
                value={shareTemplates.invoiceEn ?? ''}
                onChange={(e) => setShareTemplates((prev) => ({ ...prev, invoiceEn: e.target.value }))}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
              />
            </div>
            <div>
              <label htmlFor="tpl-inv-ne" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Invoice Share Message (Nepali)', 'कर बीजक सन्देश (नेपाली)')}
              </label>
              <textarea
                id="tpl-inv-ne"
                rows={5}
                value={shareTemplates.invoiceNe ?? ''}
                onChange={(e) => setShareTemplates((prev) => ({ ...prev, invoiceNe: e.target.value }))}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
              />
            </div>
            <div>
              <label htmlFor="tpl-ud-en" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Udharo Reminder (English)', 'उधारो स्मरण सन्देश (English)')}
              </label>
              <textarea
                id="tpl-ud-en"
                rows={5}
                value={shareTemplates.udharoEn ?? ''}
                onChange={(e) => setShareTemplates((prev) => ({ ...prev, udharoEn: e.target.value }))}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
              />
            </div>
            <div>
              <label htmlFor="tpl-ud-ne" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Udharo Reminder (Nepali)', 'उधारो स्मरण सन्देश (नेपाली)')}
              </label>
              <textarea
                id="tpl-ud-ne"
                rows={5}
                value={shareTemplates.udharoNe ?? ''}
                onChange={(e) => setShareTemplates((prev) => ({ ...prev, udharoNe: e.target.value }))}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
              />
            </div>
          </div>

          <Button size="sm" variant="primary" disabled={disabled} onClick={handleSaveShareTemplates}>
            {tx(language, 'Save Share Templates', 'सन्देश टेम्प्लेट सुरक्षित गर्नुहोस्')}
          </Button>
        </section>
      )}

      {studioTab === 'guardrails' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 text-xs">
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <ShieldAlert className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tx(language, 'Cashier & Staff Policy Guardrails', 'क्यासियर र कर्मचारी सुरक्षा सीमा')}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  language,
                  'Enforced automatically whenever a staff member unlocks Kosh with a Cashier PIN.',
                  'क्यासियर पिन प्रयोग गरी बिल काट्दा यी नियम स्वतः लागू हुन्छन्।'
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="guard-max-disc" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Max Cashier Discount % (blank = unlimited)', 'अधिकतम क्यासियर छुट % (खाली = असीमित)')}
              </label>
              <input
                id="guard-max-disc"
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={guardrails.maxCashierDiscountPercent ?? ''}
                onChange={(e) =>
                  setGuardrails((prev) => ({
                    ...prev,
                    maxCashierDiscountPercent:
                      e.target.value === '' ? undefined : Number(e.target.value),
                  }))
                }
                placeholder="e.g. 10"
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <label className="flex items-start gap-2 text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(guardrails.hideCostAndMarginFromCashier)}
                onChange={(e) =>
                  setGuardrails((prev) => ({
                    ...prev,
                    hideCostAndMarginFromCashier: e.target.checked,
                  }))
                }
                className="mt-0.5"
              />
              <span>
                {tx(
                  language,
                  'Hide Purchase Cost Price & Valuation columns from Cashier staff role.',
                  'क्यासियर भूमिकाबाट खरिद लागत (Cost) र नाफा विवरण लुकाउनुहोस्।'
                )}
              </span>
            </label>
            <label className="flex items-start gap-2 text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(guardrails.blockCashierBackdate)}
                onChange={(e) =>
                  setGuardrails((prev) => ({ ...prev, blockCashierBackdate: e.target.checked }))
                }
                className="mt-0.5"
              />
              <span>
                {tx(
                  language,
                  'Block Cashiers from issuing invoices dated before the Active Business Date.',
                  'सक्रिय कारोबार मितिभन्दा अघिल्लो मितिको बिल क्यासियरले काट्न नपाउने बनाउनुहोस्।'
                )}
              </span>
            </label>
          </div>

          <Button size="sm" variant="primary" disabled={disabled} onClick={handleSaveGuardrails}>
            {tx(language, 'Save Guardrail Policies', 'सुरक्षा नीति सुरक्षित गर्नुहोस्')}
          </Button>
        </section>
      )}
    </div>
  );
};
