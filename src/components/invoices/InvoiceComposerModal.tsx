import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Trash2, Truck } from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import {
  getBusinessModeProfile,
  getCustomFieldsForEntity,
  resolveItemPriceForParty,
} from '../../core/customization';
import { tx } from '../../core/i18n';
import { getGodownList, type CreateInvoiceLineInput } from '../../core/irdEngine';
import { getPaymentChannelMeta, PAYMENT_CHANNELS } from '../../core/paymentsEngine';
import type {
  DeliveryInfo,
  KoshLedgerState,
  Language,
  MerchantQrChannel,
  Party,
  PaymentChannel,
  TaxInvoice,
} from '../../core/types';
import { DynamicPaymentQr } from '../DynamicPaymentQr';
import { Button, Modal, SegmentedTabs } from '../ui';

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
  formError: string;
  creditLimitWarning: string;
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
  formError,
  creditLimitWarning,
  onSubmit,
  onOverridePost,
}: InvoiceComposerModalProps) {
  const [showDelivery, setShowDelivery] = useState(false);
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
      dispatchGodownId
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
          <p className="text-xs text-slate-500 dark:text-slate-400">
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
            <div className="p-3 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-md">
              {formError}
            </div>
          )}
          {creditLimitWarning && (
            <div className="p-3 text-xs text-amber-950 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="inv-customer" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Customer Party', 'ग्राहक / असामी')}
              </label>
              <select
                id="inv-customer"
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
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700 dark:focus:ring-teal-500"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}{' '}
                    {c.panVatNo ? `(PAN ${c.panVatNo})` : tx(language, '(Retail)', '(खुद्रा)')}
                    {c.priceTier && c.priceTier !== 'RETAIL' ? ` · ${c.priceTier}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="inv-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Document Date (AD)', 'मिति (AD)')}
              </label>
              <input
                id="inv-date"
                type="date"
                value={dateAd}
                onChange={(e) => onSetDateAd(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700 dark:focus:ring-teal-500 font-mono"
              />
            </div>

            {composerMode === 'QUOTATION' ? (
              <div>
                <label htmlFor="qt-valid-until" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Valid Until (AD, Optional)', 'मान्य मिति (ऐच्छिक)')}
                </label>
                <input
                  id="qt-valid-until"
                  type="date"
                  value={validUntilAd}
                  onChange={(e) => onSetValidUntilAd(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="inv-mode" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Payment Mode', 'भुक्तानी माध्यम')}
                </label>
                <select
                  id="inv-mode"
                  value={paymentMode}
                  onChange={(e) => onSetPaymentMode(e.target.value as TaxInvoice['paymentMode'])}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700 dark:focus:ring-teal-500"
                >
                  <option value="UDHARO_CREDIT">{tx(language, 'Udharo (Credit Ledger)', 'उधारो (खातामा)')}</option>
                  <option value="CASH">{tx(language, 'Cash', 'नगद')}</option>
                  <option value="BANK_QR">{tx(language, 'QR / Wallet / Bank Transfer', 'QR / वालेट / बैंक ट्रान्सफर')}</option>
                </select>
              </div>
            )}
          </div>

          {composerMode === 'INVOICE' && isPanOnlyCompany && (
            <div className="px-3 py-2 text-xs bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-md text-amber-900 dark:text-amber-200">
              {tx(
                language,
                'PAN-Only Mode Active — 0% VAT will be charged and this bill will print as an ORIGINAL PAN INVOICE.',
                'पान-मात्र मोड सक्रिय छ — ०% भ्याट लाग्नेछ र पान बीजकको रूपमा प्रिन्ट हुनेछ।'
              )}
            </div>
          )}

          {composerMode === 'INVOICE' && paymentMode === 'BANK_QR' && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md items-end">
              <div className="sm:col-span-4">
                <label htmlFor="inv-channel" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Payment Sub-Channel', 'भुक्तानी च्यानल')}
                </label>
                <select
                  id="inv-channel"
                  value={paymentChannel}
                  onChange={(e) => onSetPaymentChannel(e.target.value as PaymentChannel)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                >
                  {PAYMENT_CHANNELS.filter((c) => c.settlementAccountCode === '1020').map((c) => (
                    <option key={c.code} value={c.code}>
                      {language === 'ne' ? c.labelNe : c.labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-5">
                <label htmlFor="inv-prn" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'PRN / Txn ID (Optional)', 'PRN / कारोबार नं. (ऐच्छिक)')}
                </label>
                <input
                  id="inv-prn"
                  type="text"
                  value={paymentReferenceId}
                  onChange={(e) => onSetPaymentReferenceId(e.target.value)}
                  placeholder={getPaymentChannelMeta(paymentChannel).referencePlaceholder || 'Ref / Trace ID'}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                />
              </div>
              <div className="sm:col-span-3">
                {state.company.merchantQrImages?.[paymentChannel as MerchantQrChannel] ||
                state.company.merchantEmvCoPayloads?.[paymentChannel as MerchantQrChannel] ? (
                  <Button
                    size="sm"
                    variant="subtle"
                    onClick={() => onSetShowCheckoutQr(true)}
                    className="w-full"
                  >
                    {tx(language, 'Show Merchant QR', 'मर्चेन्ट QR देखाउनुहोस्')}
                  </Button>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-tight">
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
            <div>
              <label htmlFor="qt-note" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Quotation Note / Terms (Optional)', 'कोटेसन शर्त / कैफियत (ऐच्छिक)')}
              </label>
              <input
                id="qt-note"
                type="text"
                value={quoteNote}
                onChange={(e) => onSetQuoteNote(e.target.value)}
                placeholder={tx(
                  language,
                  'e.g. Delivery within 3 days · Prices subject to 13% VAT',
                  'उदा. ३ दिनभित्र डेलिभरी · १३% भ्याट सहित'
                )}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
          )}

          {composerMode === 'INVOICE' && (showTagFields || invoiceCustomFields.length > 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md">
              {showTagFields && (
                <>
                  <div>
                    <label htmlFor="inv-salesman" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {tx(language, 'Salesman (Optional)', 'बिक्रीकर्ता (ऐच्छिक)')}
                    </label>
                    <input
                      id="inv-salesman"
                      type="text"
                      value={salesman}
                      onChange={(e) => onSetSalesman(e.target.value)}
                      placeholder={tx(language, 'e.g. Hari', 'जस्तै हरि')}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                    />
                  </div>
                  <div>
                    <label htmlFor="inv-area" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {tx(language, 'Area / Route (Optional)', 'क्षेत्र / रुट (ऐच्छिक)')}
                    </label>
                    <input
                      id="inv-area"
                      type="text"
                      value={area}
                      onChange={(e) => onSetArea(e.target.value)}
                      placeholder={tx(language, 'e.g. Pokhara', 'जस्तै पोखरा')}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                    />
                  </div>
                  <div>
                    <label htmlFor="inv-project" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {tx(language, 'Project / Cost Center', 'परियोजना / लागत केन्द्र')}
                    </label>
                    <input
                      id="inv-project"
                      type="text"
                      value={projectTag}
                      onChange={(e) => onSetProjectTag(e.target.value)}
                      placeholder={tx(language, 'e.g. Site A', 'जस्तै साइट A')}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                    />
                  </div>
                </>
              )}
              {invoiceCustomFields.map((cf) => (
                <div key={cf.id}>
                  <label htmlFor={`inv-cf-${cf.id}`} className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {language === 'ne' && cf.labelNe ? cf.labelNe : cf.label}
                  </label>
                  <input
                    id={`inv-cf-${cf.id}`}
                    type="text"
                    value={customFieldValues[cf.id] ?? ''}
                    onChange={(e) =>
                      onSetCustomFieldValues({ ...customFieldValues, [cf.id]: e.target.value })
                    }
                    placeholder={cf.placeholder ?? ''}
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                  />
                </div>
              ))}
            </div>
          )}

          {composerMode === 'INVOICE' && onSetDeliveryInfo && (
            <div className="border border-slate-200 dark:border-slate-700 rounded-md overflow-hidden">
              <button
                type="button"
                onClick={() => setShowDelivery((v) => !v)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                  {tx(language, 'Delivery & Dispatch Info (Optional)', 'डेलिभरी तथा चलानी विवरण (ऐच्छिक)')}
                  {hasDeliveryInput && (
                    <span className="text-teal-700 dark:text-teal-400 font-semibold">· {tx(language, 'Added', 'राखियो')}</span>
                  )}
                </span>
                {showDelivery ? (
                  <ChevronUp className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                )}
              </button>
              {showDelivery && (
                <div className="p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
                  {onSetDispatchGodownId && godowns.length > 0 && (
                    <div>
                      <label htmlFor="inv-godown" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        {tx(language, 'Dispatch Store / Godown', 'निकासी गोदाम / पसल')}
                      </label>
                      <select
                        id="inv-godown"
                        value={dispatchGodownId}
                        onChange={(e) => onSetDispatchGodownId(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                      >
                        <option value="">{tx(language, 'Default location', 'मुख्य स्थान')}</option>
                        {godowns.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label htmlFor="inv-vehicle" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {tx(language, 'Vehicle No', 'गाडी नं.')}
                    </label>
                    <input
                      id="inv-vehicle"
                      type="text"
                      value={deliveryInfo?.vehicleNo ?? ''}
                      onChange={(e) =>
                        onSetDeliveryInfo({ ...deliveryInfo, vehicleNo: e.target.value })
                      }
                      placeholder="BA 2 CHA 1234"
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="inv-transporter" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {tx(language, 'Transporter / Courier', 'ट्रान्सपोर्ट / कुरियर')}
                    </label>
                    <input
                      id="inv-transporter"
                      type="text"
                      value={deliveryInfo?.transporterName ?? ''}
                      onChange={(e) =>
                        onSetDeliveryInfo({ ...deliveryInfo, transporterName: e.target.value })
                      }
                      placeholder={tx(language, 'e.g. Pathao / Self', 'उदा. पठाओ / आफ्नै')}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                    />
                  </div>
                  <div>
                    <label htmlFor="inv-driver" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {tx(language, 'Driver / Rider Name', 'चालकको नाम')}
                    </label>
                    <input
                      id="inv-driver"
                      type="text"
                      value={deliveryInfo?.driverName ?? ''}
                      onChange={(e) =>
                        onSetDeliveryInfo({ ...deliveryInfo, driverName: e.target.value })
                      }
                      placeholder={tx(language, 'Optional', 'ऐच्छिक')}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                    />
                  </div>
                  <div>
                    <label htmlFor="inv-driver-phone" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {tx(language, 'Driver Phone', 'चालकको फोन')}
                    </label>
                    <input
                      id="inv-driver-phone"
                      type="tel"
                      value={deliveryInfo?.driverPhone ?? ''}
                      onChange={(e) =>
                        onSetDeliveryInfo({ ...deliveryInfo, driverPhone: e.target.value })
                      }
                      placeholder="98XXXXXXXX"
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="inv-packages" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {tx(language, 'Packages / Cartons', 'बन्डल / कार्टुन')}
                    </label>
                    <input
                      id="inv-packages"
                      type="number"
                      min="0"
                      step="1"
                      value={deliveryInfo?.packageCount ?? ''}
                      onChange={(e) =>
                        onSetDeliveryInfo({
                          ...deliveryInfo,
                          packageCount: e.target.value ? Number(e.target.value) : undefined,
                        })
                      }
                      placeholder="e.g. 4"
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label htmlFor="inv-delivery-addr" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {tx(language, 'Delivery Address / LR No', 'डेलिभरी ठेगाना / बिल्टी नं.')}
                    </label>
                    <input
                      id="inv-delivery-addr"
                      type="text"
                      value={deliveryInfo?.destinationAddress ?? ''}
                      onChange={(e) =>
                        onSetDeliveryInfo({ ...deliveryInfo, destinationAddress: e.target.value })
                      }
                      placeholder={selectedParty?.address || tx(language, 'Street, City', 'टोल, शहर')}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {composerMode === 'INVOICE' && onSetIsAbbreviatedTaxInvoice && eligibleAbbreviated && (
            <label className="flex items-center gap-2 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-300 cursor-pointer">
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
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {tx(language, 'Line Items', 'सामान विवरण')}
              </h3>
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

            <div className="space-y-2">
              {lines.map((line, idx) => {
                const invItem = line.itemId ? state.inventory.find((i) => i.id === line.itemId) : undefined;
                return (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-end p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md"
                  >
                    <div className="col-span-12 md:col-span-4 space-y-1.5">
                      <div>
                        <label htmlFor={`line-sku-${idx}`} className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                          {tx(language, 'Inventory SKU / Custom Item', 'स्टक सामान (SKU) वा अन्य')}
                        </label>
                        <select
                          id={`line-sku-${idx}`}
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
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                        >
                          <option value="">{tx(language, 'Custom Item / Service', 'अन्य सामान वा सेवा')}</option>
                          {state.inventory.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.sku} · {item.name} ({item.stockQty} {item.unit})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor={`line-desc-${idx}`} className="sr-only">
                          {tx(language, 'Item Description', 'विवरण')}
                        </label>
                        <input
                          id={`line-desc-${idx}`}
                          type="text"
                          value={line.description}
                          onChange={(e) => {
                            const next = [...lines];
                            next[idx] = { ...line, description: e.target.value };
                            onSetLines(next);
                          }}
                          placeholder={tx(language, 'e.g. Basmati Rice 25kg', 'उदा. बासमती चामल २५ केजी')}
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                        />
                      </div>
                    </div>

                    <div className="col-span-4 md:col-span-2 space-y-1.5">
                      {invItem?.altUnit && invItem.conversionFactor ? (
                        <select
                          aria-label={`Line ${idx + 1} UoM`}
                          value={line.unit}
                          onChange={(e) => {
                            const nextUnit = e.target.value;
                            const nextPrice = resolveItemPriceForParty(invItem, selectedParty, nextUnit);
                            const next = [...lines];
                            next[idx] = { ...line, unit: nextUnit, unitPrice: nextPrice };
                            onSetLines(next);
                          }}
                          className="w-full px-2 py-1 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                        >
                          <option value={invItem.unit}>{invItem.unit}</option>
                          <option value={invItem.altUnit}>
                            {invItem.altUnit} ({invItem.conversionFactor}x)
                          </option>
                        </select>
                      ) : (
                        <label htmlFor={`line-qty-${idx}`} className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                          {tx(language, 'Qty', 'परिमाण')} ({line.unit})
                        </label>
                      )}
                      <input
                        id={`line-qty-${idx}`}
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={line.quantity}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx] = { ...line, quantity: Number(e.target.value) };
                          onSetLines(next);
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono"
                      />
                    </div>

                    <div className="col-span-4 md:col-span-2">
                      <label htmlFor={`line-rate-${idx}`} className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        {tx(language, 'Rate (NPR)', 'दर (रू)')}
                      </label>
                      <input
                        id={`line-rate-${idx}`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.unitPrice}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx] = { ...line, unitPrice: Number(e.target.value) };
                          onSetLines(next);
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono"
                      />
                    </div>

                    <div className="col-span-4 md:col-span-2">
                      <label htmlFor={`line-disc-${idx}`} className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        {tx(language, 'Discount', 'छुट')}
                      </label>
                      <input
                        id={`line-disc-${idx}`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.discountAmount ?? 0}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx] = { ...line, discountAmount: Number(e.target.value) };
                          onSetLines(next);
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono"
                      />
                    </div>

                    <div className="col-span-12 md:col-span-2 flex flex-col gap-1.5 pb-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <label htmlFor={`line-tax-${idx}`} className="sr-only">
                          {tx(language, 'Tax treatment', 'कर प्रकार')}
                        </label>
                        <select
                          id={`line-tax-${idx}`}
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
                          className="w-full px-2 py-1 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                        >
                          <option value="VAT13">{tx(language, '13% VAT', '१३% भ्याट')}</option>
                          <option value="EXEMPT">{tx(language, 'Exempt', 'भ्याट छुट')}</option>
                          <option value="EXCISE_VAT">{tx(language, 'Excise + VAT', 'अन्तःशुल्क + भ्याट')}</option>
                          <option value="HST5">{tx(language, '5% HST (Health)', '५% स्वास्थ्य सेवा कर')}</option>
                          <option value="ESF">{tx(language, 'ESF % (Edu)', 'ESF % (शिक्षा)')}</option>
                          <option value="EXPORT0">{tx(language, '0% Export', '०% निर्यात')}</option>
                        </select>
                        {lines.length > 1 && (
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => onSetLines(lines.filter((_, i) => i !== idx))}
                            aria-label={`Remove line ${idx + 1}`}
                            className="px-1.5 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                      {((line.exciseRatePercent ?? 0) > 0 || (line.esfRatePercent ?? 0) > 0) && (
                        <div className="flex items-center gap-1">
                          <label htmlFor={`line-tax-rate-${idx}`} className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {(line.esfRatePercent ?? 0) > 0 ? 'ESF %' : 'Excise %'}
                          </label>
                          <input
                            id={`line-tax-rate-${idx}`}
                            type="number"
                            min="0.1"
                            max={(line.esfRatePercent ?? 0) > 0 ? 50 : 300}
                            step="0.5"
                            value={(line.esfRatePercent ?? 0) > 0 ? line.esfRatePercent : line.exciseRatePercent}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              const next = [...lines];
                              next[idx] =
                                (line.esfRatePercent ?? 0) > 0
                                  ? { ...line, esfRatePercent: val }
                                  : { ...line, exciseRatePercent: val };
                              onSetLines(next);
                            }}
                            className="w-full px-2 py-1 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {liveTotals && (
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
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
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>{tx(language, 'Excise Duty (GL 2110)', 'अन्तःशुल्क (GL 2110)')}</span>
                    <span className="font-mono tabular-nums">{formatNpr(liveTotals.exciseAmount ?? 0, true, language)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>{tx(language, 'Taxable Amount', 'करयोग्य रकम')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(liveTotals.taxableAmount, true, language)}</span>
                </div>
                {liveTotals.nonTaxableAmount > 0 && (
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>{tx(language, 'VAT Exempt', 'भ्याट छुट')}</span>
                    <span className="font-mono tabular-nums">{formatNpr(liveTotals.nonTaxableAmount, true, language)}</span>
                  </div>
                )}
                {(liveTotals.exportSalesAmount ?? 0) > 0 && (
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>{tx(language, '0% Export Sales', '०% निर्यात बिक्री')}</span>
                    <span className="font-mono tabular-nums">{formatNpr(liveTotals.exportSalesAmount ?? 0, true, language)}</span>
                  </div>
                )}
                {(liveTotals.hstAmount ?? 0) > 0 && (
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>{tx(language, 'Health Service Tax (5%)', 'स्वास्थ्य सेवा कर (५%)')}</span>
                    <span className="font-mono tabular-nums">{formatNpr(liveTotals.hstAmount ?? 0, true, language)}</span>
                  </div>
                )}
                {(liveTotals.esfAmount ?? 0) > 0 && (
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>{tx(language, 'Education Service Fee', 'शिक्षा सेवा शुल्क')}</span>
                    <span className="font-mono tabular-nums">{formatNpr(liveTotals.esfAmount ?? 0, true, language)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>
                    {isPanOnlyCompany
                      ? tx(language, 'VAT (N/A — PAN Bill)', 'भ्याट (लाग्दैन — पान बिल)')
                      : tx(language, 'VAT (13%)', 'भ्याट (१३%)')}
                  </span>
                  <span className="font-mono tabular-nums">{formatNpr(liveTotals.vatAmount, true, language)}</span>
                </div>
                <div className="flex justify-between text-sm font-semibold text-slate-900 dark:text-slate-100 border-t border-slate-200 dark:border-slate-800 pt-1.5">
                  <span>{tx(language, 'Grand Total', 'कुल जम्मा')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(liveTotals.totalAmount, true, language)}</span>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button size="sm" variant="secondary" onClick={onClose}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" size="sm" variant="primary">
              {composerMode === 'QUOTATION'
                ? tx(language, 'Save Proforma Quotation', 'कोटेसन सुरक्षित गर्नुहोस्')
                : tx(language, 'Post Tax Invoice', 'कर बीजक जारी गर्नुहोस्')}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={showCheckoutQr}
        onClose={() => onSetShowCheckoutQr(false)}
        labelledBy="checkout-qr-title"
        title={`${language === 'ne' ? getPaymentChannelMeta(paymentChannel).labelNe : getPaymentChannelMeta(paymentChannel).labelEn} — ${tx(language, 'Merchant QR', 'मर्चेन्ट QR')}`}
        maxWidthClass="max-w-sm"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <DynamicPaymentQr
            baseEmvCoPayload={state.company.merchantEmvCoPayloads?.[paymentChannel as MerchantQrChannel]}
            staticQrImageUrl={state.company.merchantQrImages?.[paymentChannel as MerchantQrChannel]}
            amountNpr={liveTotals?.totalAmount}
            referenceLabel={paymentReferenceId.trim() || state.company.panVatNo}
            alt={`${paymentChannel} merchant QR`}
            language={language}
          />
          <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
            <p className="font-semibold text-slate-900 dark:text-slate-100">{state.company.legalName}</p>
            {liveTotals && (
              <p className="font-mono text-sm font-bold text-teal-800 dark:text-teal-300">
                {formatNpr(liveTotals.totalAmount, true, language)}
              </p>
            )}
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tx(
                language,
                'Ask customer to scan & pay, then enter their PRN/Txn ID above. Verification remains manual or via bank CSV import.',
                'ग्राहकलाई स्क्यान गरी भुक्तानी गर्न लगाएर माथि PRN/कारोबार नं. राख्नुहोस्। प्रमाणिकरण म्यानुअल वा CSV मार्फत हुन्छ।'
              )}
            </p>
          </div>
        </div>
      </Modal>
    </>
  );
}
