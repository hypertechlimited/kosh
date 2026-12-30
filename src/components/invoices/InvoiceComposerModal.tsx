import React, { useState } from 'react';
import { ChevronDown, ChevronUp, PackagePlus, Trash2, Truck, UserPlus } from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import {
  getBusinessModeProfile,
  getCustomFieldsForEntity,
  resolveItemPriceForParty,
} from '../../core/customization';
import { tx } from '../../core/i18n';
import { getGodownList, type CreateInvoiceLineInput } from '../../core/irdEngine';
import { getPaymentChannelMeta, PAYMENT_CHANNELS } from '../../core/paymentsEngine';
import type { PreIssueFinding } from '../../core/plugins/types';
import { parseStrictAmount } from '../../core/money';
import type {
  DeliveryInfo,
  InventoryItem,
  KoshLedgerState,
  Language,
  MerchantQrChannel,
  Party,
  PaymentChannel,
  TaxInvoice,
} from '../../core/types';
import { InvoiceComposerQuickModals } from './InvoiceComposerQuickModals';
import type { QuickSkuInput } from '../shared/QuickCreateSkuModal';
import { Button, DualDateField, Modal, SegmentedTabs, SelectField, StatusLabel, TextField } from '../ui';

export interface InvoiceComposerModalProps {
  open: boolean;
  onClose: () => void;
  state: KoshLedgerState;
  language: Language;
  customers: Party[];
  isPanOnlyCompany: boolean;
  canCreateQuotation: boolean;
  composerMode: 'INVOICE' | 'QUOTATION';
  onSetComposerMode: (mode: 'INVOICE' | 'QUOTATION') => void;
  partyId: string;
  onSetPartyId: (id: string) => void;
  dateAd: string;
  onSetDateAd: (d: string) => void;
  validUntilAd: string;
  onSetValidUntilAd: (d: string) => void;
  quoteNote: string;
  onSetQuoteNote: (n: string) => void;
  paymentMode: TaxInvoice['paymentMode'];
  onSetPaymentMode: (m: TaxInvoice['paymentMode']) => void;
  paymentChannel: PaymentChannel;
  onSetPaymentChannel: (c: PaymentChannel) => void;
  paymentReferenceId: string;
  onSetPaymentReferenceId: (r: string) => void;
  showCheckoutQr: boolean;
  onSetShowCheckoutQr: (open: boolean) => void;
  salesman: string;
  onSetSalesman: (s: string) => void;
  area: string;
  onSetArea: (a: string) => void;
  projectTag: string;
  onSetProjectTag: (p: string) => void;
  dispatchGodownId?: string;
  onSetDispatchGodownId?: (id: string) => void;
  deliveryInfo?: DeliveryInfo;
  onSetDeliveryInfo?: (info: DeliveryInfo) => void;
  isAbbreviatedTaxInvoice?: boolean;
  onSetIsAbbreviatedTaxInvoice?: (v: boolean) => void;
  customFieldValues: Record<string, string>;
  onSetCustomFieldValues: (vals: Record<string, string>) => void;
  lines: CreateInvoiceLineInput[];
  onSetLines: (lines: CreateInvoiceLineInput[]) => void;
  defaultLine: CreateInvoiceLineInput;
  liveTotals: {
    taxableAmount: number;
    nonTaxableAmount: number;
    vatAmount: number;
    exciseAmount?: number;
    hstAmount?: number;
    esfAmount?: number;
    exportSalesAmount?: number;
    totalAmount: number;
  } | null;
  preIssueFindings?: PreIssueFinding[];
  formError: string;
  creditLimitWarning: string;
  onAddParty?: ((party: Omit<Party, 'id'>) => Party) | undefined;
  onAddSku?: ((input: QuickSkuInput) => InventoryItem) | undefined;
  onSubmit: (e: React.FormEvent) => void;
  onOverridePost: () => void;
}

export function InvoiceComposerModal({
  open,
  onClose,
  state,
  language,
  customers,
  isPanOnlyCompany,
  canCreateQuotation,
  composerMode,
  onSetComposerMode,
  partyId,
  onSetPartyId,
  dateAd,
  onSetDateAd,
  validUntilAd,
  onSetValidUntilAd,
  quoteNote,
  onSetQuoteNote,
  paymentMode,
  onSetPaymentMode,
  paymentChannel,
  onSetPaymentChannel,
  paymentReferenceId,
  onSetPaymentReferenceId,
  showCheckoutQr,
  onSetShowCheckoutQr,
  salesman,
  onSetSalesman,
  area,
  onSetArea,
  projectTag,
  onSetProjectTag,
  dispatchGodownId = '',
  onSetDispatchGodownId,
  deliveryInfo,
  onSetDeliveryInfo,
  isAbbreviatedTaxInvoice = false,
  onSetIsAbbreviatedTaxInvoice,
  customFieldValues,
  onSetCustomFieldValues,
  lines,
  onSetLines,
  defaultLine,
  liveTotals,
  preIssueFindings = [],
  formError,
  creditLimitWarning,
  onAddParty,
  onAddSku,
  onSubmit,
  onOverridePost,
}: InvoiceComposerModalProps) {
  const [showDelivery, setShowDelivery] = useState(false);
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [quickSkuOpen, setQuickSkuOpen] = useState(false);
  const selectedParty = customers.find((c) => c.id === partyId) ?? null;
  const godowns = getGodownList(state);
  const invoiceCustomFields = getCustomFieldsForEntity(state.company, 'INVOICE');
  const modeProfile = getBusinessModeProfile(state.company.businessMode);
  const showTagFields =
    modeProfile.features.showProjectTags || Boolean(selectedParty?.salesman || selectedParty?.area);
  const eligibleAbbreviated =
    !isPanOnlyCompany && liveTotals !== null && liveTotals.totalAmount > 0 && liveTotals.totalAmount < 10_000;
  const hasDeliveryInput = Boolean(
    deliveryInfo?.vehicleNo ||
      deliveryInfo?.driverName ||
      deliveryInfo?.transporterName ||
      deliveryInfo?.ewayOrRefNo ||
      deliveryInfo?.destinationAddress ||
      (godowns.length > 1 && dispatchGodownId)
  );

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        labelledBy="new-invoice-title"
        maxWidthClass="max-w-3xl"
        title={
          composerMode === 'QUOTATION'
            ? tx(language, 'Create Proforma Quotation (Non-Posting)', 'प्रोफर्मा कोटेसन बनाउनुहोस्')
            : tx(language, 'Issue IRD Tax Invoice', 'IRD कर बीजक जारी गर्नुहोस्')
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2 -mt-2">
          <p className="text-xs text-ink-muted">
            {composerMode === 'QUOTATION'
              ? tx(
                  language,
                  'Saves QT-FY estimate for customer approval; converts in 1 click',
                  'ग्राहक स्वीकृतिको लागि QT अनुमान सुरक्षित हुन्छ; १ क्लिकमा बीजक बन्छ'
                )
              : tx(
                  language,
                  'Sequential FY numbering with Multi-UoM & automatic 13% VAT',
                  'क्रमानुसार बिल नं., बहु-एकाइ र १३% भ्याट सहित'
                )}
          </p>
          {canCreateQuotation && (
            <SegmentedTabs
              size="xs"
              value={composerMode}
              onChange={onSetComposerMode}
              ariaLabel={tx(language, 'Document type', 'कागजातको प्रकार')}
              items={[
                { id: 'INVOICE', label: tx(language, 'Tax Invoice', 'कर बीजक') },
                { id: 'QUOTATION', label: tx(language, 'Quotation', 'कोटेसन') },
              ]}
            />
          )}
        </div>

        <form onSubmit={onSubmit} className="space-y-5">
          {formError && (
            <div role="alert" className="p-3 text-xs text-status-critical bg-status-critical-soft border border-status-critical-border rounded-md">
              {formError}
            </div>
          )}
          {creditLimitWarning && (
            <div className="p-3 text-xs text-amber-950 dark:text-amber-200 bg-status-caution-soft border border-amber-300 dark:border-amber-800 rounded-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="font-semibold">
                  {tx(language, 'Credit Limit Warning', 'उधारो सीमा चेतावनी')}
                </p>
                <p className="mt-0.5 text-amber-900 dark:text-amber-300">{creditLimitWarning}</p>
              </div>
              <Button size="xs" variant="danger" onClick={onOverridePost} className="whitespace-nowrap shrink-0">
                {tx(language, 'Proceed Override & Post', 'सीमा नाघेर पनि जारी गर्नुहोस्')}
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="inv-customer" className="text-xs font-medium text-ink-secondary">
                  {tx(language, 'Customer Party', 'ग्राहक / असामी')}
                </label>
                {onAddParty && (
                  <button
                    type="button"
                    onClick={() => setQuickCustomerOpen(true)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    <UserPlus className="w-3 h-3" aria-hidden="true" />
                    {tx(language, 'New Customer', 'नयाँ ग्राहक')}
                  </button>
                )}
              </div>
              <SelectField
                id="inv-customer"
                label={tx(language, 'Customer Party', 'ग्राहक / असामी')}
                hideLabel
                value={partyId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  onSetPartyId(nextId);
                  const nextParty = customers.find((c) => c.id === nextId) ?? null;
                  if (nextParty?.salesman) onSetSalesman(nextParty.salesman);
                  if (nextParty?.area) onSetArea(nextParty.area);
                  if (lines.some((l) => l.itemId)) {
                    onSetLines(
                      lines.map((l) => {
                        if (!l.itemId) return l;
                        const inv = state.inventory.find((i) => i.id === l.itemId);
                        return inv
                          ? { ...l, unitPrice: resolveItemPriceForParty(inv, nextParty, l.unit) }
                          : l;
                      })
                    );
                  }
                }}
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}{' '}
                    {c.panVatNo ? `(PAN ${c.panVatNo})` : tx(language, '(Retail)', '(खुद्रा)')}
                    {c.priceTier && c.priceTier !== 'RETAIL' ? ` · ${c.priceTier}` : ''}
                  </option>
                ))}
              </SelectField>
            </div>

            <div>
              <DualDateField
                id="inv-date"
                label={tx(language, 'Document Date', 'कागजात मिति')}
                value={dateAd}
                onChange={onSetDateAd}
                language={language}
              />
            </div>

            {composerMode === 'QUOTATION' ? (
              <div>
                <DualDateField
                  id="qt-valid-until"
                  label={tx(language, 'Valid Until (Optional)', 'मान्य मिति (ऐच्छिक)')}
                  value={validUntilAd}
                  onChange={onSetValidUntilAd}
                  language={language}
                  allowEmpty
                />
              </div>
            ) : (
              <SelectField
                id="inv-mode"
                label={tx(language, 'Payment Mode', 'भुक्तानी माध्यम')}
                value={paymentMode}
                onChange={(e) => onSetPaymentMode(e.target.value as TaxInvoice['paymentMode'])}
              >
                <option value="UDHARO_CREDIT">{tx(language, 'Udharo (Credit Ledger)', 'उधारो (खातामा)')}</option>
                <option value="CASH">{tx(language, 'Cash', 'नगद')}</option>
                <option value="BANK_QR">{tx(language, 'QR / Wallet / Bank Transfer', 'QR / वालेट / बैंक ट्रान्सफर')}</option>
              </SelectField>
            )}
          </div>

          {composerMode === 'INVOICE' && isPanOnlyCompany && (
            <div className="px-3 py-2 text-xs bg-status-caution-soft border border-status-caution-border rounded-md text-status-caution">
              {tx(
                language,
                'PAN-Only Mode Active — 0% VAT will be charged and this bill will print as an ORIGINAL PAN INVOICE.',
                'पान-मात्र मोड सक्रिय छ — ०% भ्याट लाग्नेछ र पान बीजकको रूपमा प्रिन्ट हुनेछ।'
              )}
            </div>
          )}

          {composerMode === 'INVOICE' && paymentMode === 'BANK_QR' && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 p-3 bg-surface-muted border border-border-hairline rounded-md items-end">
              <div className="sm:col-span-4">
                <SelectField
                  id="inv-channel"
                  label={tx(language, 'Payment Sub-Channel', 'भुक्तानी च्यानल')}
                  value={paymentChannel}
                  onChange={(e) => onSetPaymentChannel(e.target.value as PaymentChannel)}
                >
                  {PAYMENT_CHANNELS.filter((c) => c.settlementAccountCode === '1020').map((c) => (
                    <option key={c.code} value={c.code}>
                      {language === 'ne' ? c.labelNe : c.labelEn}
                    </option>
                  ))}
                </SelectField>
              </div>
              <div className="sm:col-span-5">
                <TextField
                  id="inv-prn"
                  type="text"
                  label={tx(language, 'PRN / Txn ID (Optional)', 'PRN / कारोबार नं. (ऐच्छिक)')}
                  value={paymentReferenceId}
                  onChange={(e) => onSetPaymentReferenceId(e.target.value)}
                  placeholder={getPaymentChannelMeta(paymentChannel).referencePlaceholder || 'Ref / Trace ID'}
                  className="font-mono"
                />
              </div>
              <div className="sm:col-span-3">
                {state.company.merchantQrImages?.[paymentChannel as MerchantQrChannel] ||
                state.company.merchantEmvCoPayloads?.[paymentChannel as MerchantQrChannel] ? (
                  <Button
                    size="sm"
                    variant="subtle"
                    onClick={() => onSetShowCheckoutQr(true)}
                    className="w-full min-h-11"
                  >
                    {tx(language, 'Show Merchant QR', 'मर्चेन्ट QR देखाउनुहोस्')}
                  </Button>
                ) : (
                  <p className="flex items-center min-h-11 text-xs text-ink-muted leading-tight">
                    {tx(
                      language,
                      'Recorded as Pending Match until reconciled.',
                      'मिलान नभएसम्म स्थानीय दर्ता रहन्छ।'
                    )}
                  </p>
                )}
              </div>
            </div>
          )}

          {composerMode === 'QUOTATION' && (
            <TextField
              id="qt-note"
              type="text"
              label={tx(language, 'Quotation Note / Terms (Optional)', 'कोटेसन शर्त / कैफियत (ऐच्छिक)')}
              value={quoteNote}
              onChange={(e) => onSetQuoteNote(e.target.value)}
              placeholder={tx(
                language,
                'e.g. Delivery within 3 days · Prices subject to 13% VAT',
                'उदा. ३ दिनभित्र डेलिभरी · १३% भ्याट सहित'
              )}
            />
          )}

          {composerMode === 'INVOICE' && (showTagFields || invoiceCustomFields.length > 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-surface-muted border border-border-hairline rounded-md">
              {showTagFields && (
                <>
                  <TextField
                    id="inv-salesman"
                    type="text"
                    label={tx(language, 'Salesman (Optional)', 'बिक्रीकर्ता (ऐच्छिक)')}
                    value={salesman}
                    onChange={(e) => onSetSalesman(e.target.value)}
                    placeholder={tx(language, 'e.g. Hari', 'जस्तै हरि')}
                  />
                  <TextField
                    id="inv-area"
                    type="text"
                    label={tx(language, 'Area / Route (Optional)', 'क्षेत्र / रुट (ऐच्छिक)')}
                    value={area}
                    onChange={(e) => onSetArea(e.target.value)}
                    placeholder={tx(language, 'e.g. Pokhara', 'जस्तै पोखरा')}
                  />
                  <TextField
                    id="inv-project"
                    type="text"
                    label={tx(language, 'Project / Cost Center', 'परियोजना / लागत केन्द्र')}
                    value={projectTag}
                    onChange={(e) => onSetProjectTag(e.target.value)}
                    placeholder={tx(language, 'e.g. Site A', 'जस्तै साइट A')}
                  />
                </>
              )}
              {invoiceCustomFields.map((cf) => (
                <TextField
                  key={cf.id}
                  id={`inv-cf-${cf.id}`}
                  type="text"
                  label={language === 'ne' && cf.labelNe ? cf.labelNe : cf.label}
                  value={customFieldValues[cf.id] ?? ''}
                  onChange={(e) =>
                    onSetCustomFieldValues({ ...customFieldValues, [cf.id]: e.target.value })
                  }
                  placeholder={cf.placeholder ?? ''}
                />
              ))}
            </div>
          )}

          {composerMode === 'INVOICE' && onSetDeliveryInfo && (
            <div className="border border-border-hairline rounded-md overflow-hidden">
              <button
                type="button"
                onClick={() => setShowDelivery((v) => !v)}
                className="w-full px-3 py-2 bg-surface-muted hover:bg-surface-muted flex items-center justify-between text-xs font-medium text-ink-secondary"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                  {tx(language, 'Delivery & Dispatch Info (Optional)', 'डेलिभरी तथा चलानी विवरण (ऐच्छिक)')}
                  {hasDeliveryInput && (
                    <span className="text-teal-700 dark:text-teal-400 font-semibold">· {tx(language, 'Added', 'राखियो')}</span>
                  )}
                </span>
                {showDelivery ? (
                  <ChevronUp className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
                )}
              </button>
              {showDelivery && (
                <div className="p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 bg-surface-panel border-t border-border-hairline">
                  {onSetDispatchGodownId && godowns.length > 0 && (
                    <SelectField
                      id="inv-godown"
                      label={tx(language, 'Dispatch Store / Godown', 'निकासी गोदाम / पसल')}
                      value={dispatchGodownId}
                      onChange={(e) => onSetDispatchGodownId(e.target.value)}
                    >
                      <option value="">{tx(language, 'Default location', 'मुख्य स्थान')}</option>
                      {godowns.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </SelectField>
                  )}
                  <TextField
                    id="inv-vehicle"
                    type="text"
                    label={tx(language, 'Vehicle No', 'गाडी नं.')}
                    value={deliveryInfo?.vehicleNo ?? ''}
                    onChange={(e) =>
                      onSetDeliveryInfo({ ...deliveryInfo, vehicleNo: e.target.value })
                    }
                    placeholder="BA 2 CHA 1234"
                    className="font-mono"
                  />
                  <TextField
                    id="inv-transporter"
                    type="text"
                    label={tx(language, 'Transporter / Courier', 'ट्रान्सपोर्ट / कुरियर')}
                    value={deliveryInfo?.transporterName ?? ''}
                    onChange={(e) =>
                      onSetDeliveryInfo({ ...deliveryInfo, transporterName: e.target.value })
                    }
                    placeholder={tx(language, 'e.g. Pathao / Self', 'उदा. पठाओ / आफ्नै')}
                  />
                  <TextField
                    id="inv-driver"
                    type="text"
                    label={tx(language, 'Driver / Rider Name', 'चालकको नाम')}
                    value={deliveryInfo?.driverName ?? ''}
                    onChange={(e) =>
                      onSetDeliveryInfo({ ...deliveryInfo, driverName: e.target.value })
                    }
                    placeholder={tx(language, 'Optional', 'ऐच्छिक')}
                  />
                  <TextField
                    id="inv-driver-phone"
                    type="tel"
                    label={tx(language, 'Driver Phone', 'चालकको फोन')}
                    value={deliveryInfo?.driverPhone ?? ''}
                    onChange={(e) =>
                      onSetDeliveryInfo({ ...deliveryInfo, driverPhone: e.target.value })
                    }
                    placeholder="98XXXXXXXX"
                    className="font-mono"
                  />
                  <TextField
                    id="inv-packages"
                    type="number"
                    min="0"
                    step="1"
                    label={tx(language, 'Packages / Cartons', 'बन्डल / कार्टुन')}
                    value={deliveryInfo?.packageCount ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      if (raw === '') {
                        onSetDeliveryInfo({ ...deliveryInfo, packageCount: undefined });
                        return;
                      }
                      const parsed = parseStrictAmount(raw, { allowZero: true, maxDecimals: 0 });
                      if (parsed.ok) {
                        onSetDeliveryInfo({ ...deliveryInfo, packageCount: parsed.value });
                      }
                    }}
                    placeholder="e.g. 4"
                    className="font-mono"
                  />
                  <div className="sm:col-span-3">
                    <TextField
                      id="inv-delivery-addr"
                      type="text"
                      label={tx(language, 'Delivery Address / LR No', 'डेलिभरी ठेगाना / बिल्टी नं.')}
                      value={deliveryInfo?.destinationAddress ?? ''}
                      onChange={(e) =>
                        onSetDeliveryInfo({ ...deliveryInfo, destinationAddress: e.target.value })
                      }
                      placeholder={selectedParty?.address || tx(language, 'Street, City', 'टोल, शहर')}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {composerMode === 'INVOICE' && onSetIsAbbreviatedTaxInvoice && eligibleAbbreviated && (
            <label className="flex items-center gap-2 px-3 py-2 text-xs bg-surface-muted border border-border-hairline rounded-md text-ink-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={isAbbreviatedTaxInvoice}
                onChange={(e) => onSetIsAbbreviatedTaxInvoice(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 text-teal-700 focus:ring-teal-700"
              />
              <span>
                {tx(
                  language,
                  'Rule 18 Abbreviated Tax Invoice (eligible for retail bills under NPR 10,000)',
                  'नियम १८ संक्षिप्त कर बीजक (रु. १०,००० मुनिको खुद्रा बिलका लागि)'
                )}
              </span>
            </label>
          )}

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-ink-primary">
                {tx(language, 'Line Items', 'सामान विवरण')}
              </h3>
              <div className="flex items-center gap-2">
                {onAddSku && (
                  <Button
                    type="button"
                    size="xs"
                    variant="secondary"
                    onClick={() => setQuickSkuOpen(true)}
                  >
                    <PackagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'New SKU', 'नयाँ सामान')}
                  </Button>
                )}
                <Button
                  size="xs"
                  variant="subtle"
                  onClick={() =>
                    onSetLines([...lines, { ...defaultLine, itemCode: `SKU-0${lines.length + 1}` }])
                  }
              >
                + {tx(language, 'Add Line Item', 'पङ्क्ति थप्नुहोस्')}
              </Button>
              </div>
            </div>

            <div className="space-y-2">
              {lines.map((line, idx) => {
                const invItem = line.itemId ? state.inventory.find((i) => i.id === line.itemId) : undefined;
                return (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-end p-3 bg-surface-muted border border-border-hairline rounded-md"
                  >
                    <div className="col-span-12 md:col-span-4 space-y-2">
                      <SelectField
                        id={`line-sku-${idx}`}
                        label={tx(language, 'Inventory SKU / Custom Item', 'स्टक सामान (SKU) वा अन्य')}
                        value={line.itemId ?? ''}
                        onChange={(e) => {
                          const pickedId = e.target.value;
                          const next = [...lines];
                          if (!pickedId) {
                            next[idx] = { ...line, itemId: undefined, itemCode: `SKU-0${idx + 1}` };
                          } else {
                            const inv = state.inventory.find((i) => i.id === pickedId);
                            if (inv) {
                              next[idx] = {
                                ...line,
                                itemId: inv.id,
                                itemCode: inv.sku,
                                hsCode: inv.hsCode,
                                description: inv.name,
                                unit: inv.unit,
                                unitPrice: resolveItemPriceForParty(inv, selectedParty, inv.unit),
                                isVatExempt: inv.isVatExempt,
                              };
                            }
                          }
                          onSetLines(next);
                        }}
                      >
                        <option value="">{tx(language, 'Custom Item / Service', 'अन्य सामान वा सेवा')}</option>
                        {state.inventory.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.sku} · {item.name} ({item.stockQty} {item.unit})
                          </option>
                        ))}
                      </SelectField>
                      <TextField
                        id={`line-desc-${idx}`}
                        type="text"
                        label={tx(language, 'Item Description', 'विवरण')}
                        value={line.description}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx] = { ...line, description: e.target.value };
                          onSetLines(next);
                        }}
                        placeholder={tx(language, 'e.g. Basmati Rice 25kg', 'उदा. बासमती चामल २५ केजी')}
                      />
                    </div>

                    <div className="col-span-4 md:col-span-2 space-y-1.5">
                      {invItem?.altUnit && invItem.conversionFactor ? (
                        <SelectField
                          id={`line-uom-${idx}`}
                          label={`Line ${idx + 1} UoM`}
                          hideLabel
                          data-compact-select="true"
                          value={line.unit}
                          onChange={(e) => {
                            const nextUnit = e.target.value;
                            const nextPrice = resolveItemPriceForParty(invItem, selectedParty, nextUnit);
                            const next = [...lines];
                            next[idx] = { ...line, unit: nextUnit, unitPrice: nextPrice };
                            onSetLines(next);
                          }}
                          className="min-h-7 h-7 pl-2 pr-6 py-0.5 text-xs"
                        >
                          <option value={invItem.unit}>{invItem.unit}</option>
                          <option value={invItem.altUnit}>
                            {invItem.altUnit} ({invItem.conversionFactor}x)
                          </option>
                        </SelectField>
                      ) : null}
                      <TextField
                        id={`line-qty-${idx}`}
                        type="number"
                        min="0.01"
                        step="0.01"
                        label={`${tx(language, 'Qty', 'परिमाण')} (${line.unit})`}
                        value={line.quantity}
                        onChange={(e) => {
                          const parsed = parseStrictAmount(e.target.value, { allowEmpty: true, emptyValue: 0, allowZero: true, maxDecimals: 4 });
                          if (!parsed.ok) return;
                          const next = [...lines];
                          next[idx] = { ...line, quantity: parsed.value };
                          onSetLines(next);
                        }}
                        className="font-mono tabular-nums text-right"
                      />
                    </div>

                    <div className="col-span-4 md:col-span-2">
                      <TextField
                        id={`line-rate-${idx}`}
                        type="number"
                        min="0"
                        step="0.01"
                        label={tx(language, 'Rate (NPR)', 'दर (रू)')}
                        value={line.unitPrice}
                        onChange={(e) => {
                          const parsed = parseStrictAmount(e.target.value, { allowEmpty: true, emptyValue: 0, allowZero: true });
                          if (!parsed.ok) return;
                          const next = [...lines];
                          next[idx] = { ...line, unitPrice: parsed.value };
                          onSetLines(next);
                        }}
                        className="font-mono tabular-nums text-right"
                      />
                    </div>

                    <div className="col-span-4 md:col-span-2">
                      <TextField
                        id={`line-disc-${idx}`}
                        type="number"
                        min="0"
                        step="0.01"
                        label={tx(language, 'Discount', 'छुट')}
                        value={line.discountAmount ?? 0}
                        onChange={(e) => {
                          const parsed = parseStrictAmount(e.target.value, { allowEmpty: true, emptyValue: 0, allowZero: true });
                          if (!parsed.ok) return;
                          const next = [...lines];
                          next[idx] = { ...line, discountAmount: parsed.value };
                          onSetLines(next);
                        }}
                        className="font-mono tabular-nums text-right"
                      />
                    </div>

                    <div className="col-span-12 md:col-span-2 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <SelectField
                          id={`line-tax-${idx}`}
                          label={tx(language, 'Tax treatment', 'कर प्रकार')}
                          hideLabel
                          wrapperClassName="flex-1"
                          data-compact-select="true"
                          value={
                            line.isExportSale
                              ? 'EXPORT0'
                              : line.isHstApplicable
                                ? 'HST5'
                                : (line.esfRatePercent ?? 0) > 0
                                  ? 'ESF'
                                  : (line.exciseRatePercent ?? 0) > 0
                                    ? 'EXCISE_VAT'
                                    : line.isVatExempt
                                      ? 'EXEMPT'
                                      : 'VAT13'
                          }
                          onChange={(e) => {
                            const mode = e.target.value;
                            const next = [...lines];
                            const baseLine: typeof line = {
                              ...line,
                              isVatExempt: false,
                              exciseRatePercent: undefined,
                              isHstApplicable: false,
                              esfRatePercent: undefined,
                              isExportSale: false,
                            };
                            if (mode === 'EXEMPT') {
                              baseLine.isVatExempt = true;
                            } else if (mode === 'EXCISE_VAT') {
                              baseLine.exciseRatePercent =
                                line.exciseRatePercent && line.exciseRatePercent > 0
                                  ? line.exciseRatePercent
                                  : 10;
                            } else if (mode === 'HST5') {
                              baseLine.isHstApplicable = true;
                              baseLine.isVatExempt = true;
                            } else if (mode === 'ESF') {
                              baseLine.esfRatePercent =
                                line.esfRatePercent && line.esfRatePercent > 0
                                  ? line.esfRatePercent
                                  : 5;
                              baseLine.isVatExempt = true;
                            } else if (mode === 'EXPORT0') {
                              baseLine.isExportSale = true;
                              baseLine.isVatExempt = true;
                            }
                            next[idx] = baseLine;
                            onSetLines(next);
                          }}
                          className="w-full h-9 pl-2 pr-7 text-xs leading-normal bg-surface-panel text-ink-primary border border-border-strong rounded-md"
                        >
                          <option value="VAT13">{tx(language, '13% VAT', '१३% भ्याट')}</option>
                          <option value="EXEMPT">{tx(language, 'Exempt', 'भ्याट छुट')}</option>
                          <option value="EXCISE_VAT">{tx(language, 'Excise + VAT', 'अन्तःशुल्क + भ्याट')}</option>
                          <option value="HST5">{tx(language, '5% HST (Health)', '५% स्वास्थ्य सेवा कर')}</option>
                          <option value="ESF">{tx(language, 'ESF % (Edu)', 'ESF % (शिक्षा)')}</option>
                          <option value="EXPORT0">{tx(language, '0% Export', '०% निर्यात')}</option>
                        </SelectField>
                        {lines.length > 1 && (
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => onSetLines(lines.filter((_, i) => i !== idx))}
                            aria-label={`Remove line ${idx + 1}`}
                            className="w-9 h-9 p-0 text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                      {((line.exciseRatePercent ?? 0) > 0 || (line.esfRatePercent ?? 0) > 0) && (
                        <TextField
                          id={`line-tax-rate-${idx}`}
                          type="number"
                          min="0.1"
                          max={(line.esfRatePercent ?? 0) > 0 ? 50 : 300}
                          step="0.5"
                          label={(line.esfRatePercent ?? 0) > 0 ? 'ESF %' : 'Excise %'}
                          value={(line.esfRatePercent ?? 0) > 0 ? line.esfRatePercent : line.exciseRatePercent}
                          onChange={(e) => {
                            const parsed = parseStrictAmount(e.target.value, { allowEmpty: true, emptyValue: 0, allowZero: true });
                            if (!parsed.ok) return;
                            const next = [...lines];
                            next[idx] =
                              (line.esfRatePercent ?? 0) > 0
                                ? { ...line, esfRatePercent: parsed.value }
                                : { ...line, exciseRatePercent: parsed.value };
                            onSetLines(next);
                          }}
                          className="font-mono tabular-nums text-right"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {liveTotals && (
            <div className="border-t border-border-hairline pt-4 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
              <p className="text-xs text-ink-muted">
                {composerMode === 'QUOTATION'
                  ? tx(
                      language,
                      'No GL voucher or stock deduction occurs until converted.',
                      'बीजकमा रूपान्तरण नगर्दासम्म खाता वा स्टक घट्दैन।'
                    )
                  : tx(
                      language,
                      'Double-entry journal voucher posts automatically upon saving.',
                      'सुरक्षित गरेपछि जर्नल भौचर स्वतः प्रविष्ट हुन्छ।'
                    )}
              </p>
              <div className="w-full sm:w-64 space-y-1.5 text-xs">
                {(liveTotals.exciseAmount ?? 0) > 0 && (
                  <div className="flex justify-between text-ink-secondary">
                    <span>{tx(language, 'Excise Duty (GL 2110)', 'अन्तःशुल्क (GL 2110)')}</span>
                    <span className="font-mono tabular-nums">{formatNpr(liveTotals.exciseAmount ?? 0, true, language)}</span>
                  </div>
                )}
                <div className="flex justify-between text-ink-secondary">
                  <span>{tx(language, 'Taxable Amount', 'करयोग्य रकम')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(liveTotals.taxableAmount, true, language)}</span>
                </div>
                {liveTotals.nonTaxableAmount > 0 && (
                  <div className="flex justify-between text-ink-secondary">
                    <span>{tx(language, 'VAT Exempt', 'भ्याट छुट')}</span>
                    <span className="font-mono tabular-nums">{formatNpr(liveTotals.nonTaxableAmount, true, language)}</span>
                  </div>
                )}
                {(liveTotals.exportSalesAmount ?? 0) > 0 && (
                  <div className="flex justify-between text-ink-secondary">
                    <span>{tx(language, '0% Export Sales', '०% निर्यात बिक्री')}</span>
                    <span className="font-mono tabular-nums">{formatNpr(liveTotals.exportSalesAmount ?? 0, true, language)}</span>
                  </div>
                )}
                {(liveTotals.hstAmount ?? 0) > 0 && (
                  <div className="flex justify-between text-ink-secondary">
                    <span>{tx(language, 'Health Service Tax (5%)', 'स्वास्थ्य सेवा कर (५%)')}</span>
                    <span className="font-mono tabular-nums">{formatNpr(liveTotals.hstAmount ?? 0, true, language)}</span>
                  </div>
                )}
                {(liveTotals.esfAmount ?? 0) > 0 && (
                  <div className="flex justify-between text-ink-secondary">
                    <span>{tx(language, 'Education Service Fee', 'शिक्षा सेवा शुल्क')}</span>
                    <span className="font-mono tabular-nums">{formatNpr(liveTotals.esfAmount ?? 0, true, language)}</span>
                  </div>
                )}
                <div className="flex justify-between text-ink-secondary">
                  <span>
                    {isPanOnlyCompany
                      ? tx(language, 'VAT (N/A — PAN Bill)', 'भ्याट (लाग्दैन — पान बिल)')
                      : tx(language, 'VAT (13%)', 'भ्याट (१३%)')}
                  </span>
                  <span className="font-mono tabular-nums">{formatNpr(liveTotals.vatAmount, true, language)}</span>
                </div>
                <div className="flex justify-between text-sm font-semibold text-ink-primary border-t border-border-hairline pt-1.5">
                  <span>{tx(language, 'Grand Total', 'कुल जम्मा')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(liveTotals.totalAmount, true, language)}</span>
                </div>
              </div>
            </div>
          )}

          {composerMode === 'INVOICE' && preIssueFindings.length > 0 && (
            <div className="divide-y divide-border-hairline border border-border-hairline rounded-md bg-surface-muted px-3 py-1.5 text-xs">
              {preIssueFindings.map((f, i) => (
                <div key={`${f.pluginId}-${f.code}-${i}`} className="py-1.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-ink-primary">
                      {f.title}{' '}
                      <span className="font-mono text-ink-muted">· {f.pluginId}</span>
                    </p>
                    <p className="text-ink-muted mt-0.5">{f.detail}</p>
                  </div>
                  <StatusLabel
                    tone={f.severity === 'BLOCK' ? 'critical' : f.severity === 'WARN' ? 'caution' : 'neutral'}
                    showIcon={false}
                  >
                    {f.severity}
                  </StatusLabel>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-border-hairline">
            <Button size="sm" variant="secondary" onClick={onClose}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="primary"
              disabled={composerMode === 'INVOICE' && preIssueFindings.some((f) => f.severity === 'BLOCK')}
            >
              {composerMode === 'QUOTATION'
                ? tx(language, 'Save Proforma Quotation', 'कोटेसन सुरक्षित गर्नुहोस्')
                : tx(language, 'Post Tax Invoice', 'कर बीजक जारी गर्नुहोस्')}
            </Button>
          </div>
        </form>
      </Modal>

      <InvoiceComposerQuickModals
        state={state}
        language={language}
        showCheckoutQr={showCheckoutQr}
        onCloseCheckoutQr={() => onSetShowCheckoutQr(false)}
        paymentChannel={paymentChannel}
        paymentReferenceId={paymentReferenceId}
        liveTotalAmount={liveTotals?.totalAmount}
        quickCustomerOpen={quickCustomerOpen}
        onCloseQuickCustomer={() => setQuickCustomerOpen(false)}
        quickSkuOpen={quickSkuOpen}
        onCloseQuickSku={() => setQuickSkuOpen(false)}
        onAddParty={onAddParty}
        onAddSku={onAddSku}
        onCustomerCreated={onSetPartyId}
        lines={lines}
        onSetLines={onSetLines}
      />
    </>
  );
}
