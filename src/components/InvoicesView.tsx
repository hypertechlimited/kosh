import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, FileCheck2, Plus, Printer, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { tx } from '../core/i18n';
import {
  calculateInvoiceLines,
  CreateInvoiceLineInput,
  getInvoicePrintLabel,
  getInvoiceRemainingLineQuantities,
} from '../core/irdEngine';
import { GuideTopicId } from '../core/navigation';
import { buildKoshQrPayload } from '../core/koshQr';
import { CreditNote, KoshLedgerState, Language, ProformaQuotation, TaxInvoice } from '../core/types';
import { HowItWorksLink } from './HowItWorksLink';
import qrcodeGenerator from 'qrcode-generator';

interface InvoicesViewProps {
  state: KoshLedgerState;
  language?: Language;
  focusTarget?: string;
  showNewModal: boolean;
  onCloseNewModal: () => void;
  onOpenNewModal: () => void;
  onOpenGuide?: (topic: GuideTopicId) => void;
  onCreateInvoice: (input: {
    dateAd: string;
    partyId: string;
    paymentMode: TaxInvoice['paymentMode'];
    lines: CreateInvoiceLineInput[];
    allowCreditLimitOverride?: boolean;
  }) => void;
  onCreateQuotation?: (input: {
    dateAd: string;
    validUntilAd?: string;
    partyId: string;
    lines: CreateInvoiceLineInput[];
    note?: string;
  }) => void;
  onConvertQuotation?: (input: {
    quotationId: string;
    paymentMode: TaxInvoice['paymentMode'];
    allowCreditLimitOverride?: boolean;
  }) => void;
  onCancelQuotation?: (quotationId: string) => void;
  onIssueCreditNote: (input: {
    originalInvoiceId: string;
    dateAd: string;
    reasonCode: CreditNote['reasonCode'];
    reasonDetail: string;
    returnQuantities?: Record<string, number>;
  }) => void;
  onPrintInvoice: (invoiceId: string) => TaxInvoice;
}

const DEFAULT_LINE: CreateInvoiceLineInput = {
  itemCode: 'SKU-01',
  description: '',
  unit: 'Pcs',
  quantity: 1,
  unitPrice: 0,
  discountAmount: 0,
  isVatExempt: false,
};

export const InvoicesView: React.FC<InvoicesViewProps> = ({
  state,
  language = 'en',
  focusTarget,
  showNewModal,
  onCloseNewModal,
  onOpenNewModal,
  onOpenGuide,
  onCreateInvoice,
  onCreateQuotation,
  onConvertQuotation,
  onCancelQuotation,
  onIssueCreditNote,
  onPrintInvoice,
}) => {
  const [filter, setFilter] = useState<'all' | 'issued' | 'reversed' | 'pending' | 'quotations'>('all');
  const [search, setSearch] = useState('');
  const [composerMode, setComposerMode] = useState<'INVOICE' | 'QUOTATION'>('INVOICE');

  // New Invoice / Quotation form state
  const activeDateAd = state.company.activeDateAd ?? '2026-12-17';
  const [dateAd, setDateAd] = useState(activeDateAd);
  const [validUntilAd, setValidUntilAd] = useState('');
  const [quoteNote, setQuoteNote] = useState('');
  useEffect(() => {
    setDateAd(activeDateAd);
  }, [activeDateAd]);

  const [partyId, setPartyId] = useState(
    state.parties.find((p) => p.role !== 'SUPPLIER')?.id ?? state.parties[0]?.id ?? ''
  );
  const [paymentMode, setPaymentMode] = useState<TaxInvoice['paymentMode']>('UDHARO_CREDIT');
  const [lines, setLines] = useState<CreateInvoiceLineInput[]>([{ ...DEFAULT_LINE }]);
  const [formError, setFormError] = useState('');
  const [creditLimitWarning, setCreditLimitWarning] = useState('');

  // Print preview state
  const [printingInvoice, setPrintingInvoice] = useState<TaxInvoice | null>(null);
  const [printingQuotation, setPrintingQuotation] = useState<ProformaQuotation | null>(null);
  const [printFormat, setPrintFormat] = useState<'a4' | 'thermal'>('a4');
  const [invoiceQrDataUrl, setInvoiceQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!printingInvoice) {
      setInvoiceQrDataUrl(null);
      return;
    }
    try {
      const firstLine = printingInvoice.lines[0];
      const payload = buildKoshQrPayload({
        v: 1,
        pan: state.company.panVatNo,
        seller: state.company.legalName,
        bill: printingInvoice.billNo,
        dateAd: printingInvoice.dateAd,
        taxable: printingInvoice.taxableAmount,
        vat: printingInvoice.vatAmount,
        total: printingInvoice.totalAmount,
        item: firstLine
          ? {
              name: firstLine.description,
              sku: firstLine.itemCode || undefined,
              qty: firstLine.quantity,
              unit: firstLine.unit,
              rate: firstLine.unitPrice,
              isVatExempt: firstLine.isVatExempt,
            }
          : undefined,
      });
      const qr = qrcodeGenerator(0, 'M');
      qr.addData(payload);
      qr.make();
      setInvoiceQrDataUrl(qr.createDataURL(4, 2));
    } catch {
      setInvoiceQrDataUrl(null);
    }
  }, [printingInvoice, state.company.panVatNo, state.company.legalName]);

  // Quotation conversion modal state
  const [convertTarget, setConvertTarget] = useState<ProformaQuotation | null>(null);
  const [convertMode, setConvertMode] = useState<TaxInvoice['paymentMode']>('CASH');
  const [convertError, setConvertError] = useState('');
  const [convertCreditWarn, setConvertCreditWarn] = useState('');

  // Credit Note modal state (Full or Partial line quantities)
  const [creditTarget, setCreditTarget] = useState<TaxInvoice | null>(null);
  const [cnReasonCode, setCnReasonCode] = useState<CreditNote['reasonCode']>('DAMAGED_GOODS');
  const [cnReasonDetail, setCnReasonDetail] = useState('');
  const [cnQuantities, setCnQuantities] = useState<Record<string, number>>({});
  const [cnError, setCnError] = useState('');

  const customers = useMemo(
    () => state.parties.filter((p) => p.role === 'CUSTOMER' || p.role === 'BOTH'),
    [state.parties]
  );

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.invoices.filter((inv) => {
      if (filter === 'issued' && inv.status === 'REVERSED') return false;
      if (filter === 'reversed' && inv.status === 'ISSUED') return false;
      if (filter === 'pending' && inv.cbmsStatus !== 'PENDING_SYNC') return false;
      if (!q) return true;
      return (
        inv.billNo.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.customerPan.toLowerCase().includes(q)
      );
    });
  }, [state.invoices, filter, search]);

  const filteredQuotations = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = state.quotations ?? [];
    if (!q) return list;
    return list.filter(
      (qt) =>
        qt.quotationNo.toLowerCase().includes(q) ||
        qt.customerName.toLowerCase().includes(q) ||
        qt.customerPan.toLowerCase().includes(q)
    );
  }, [state.quotations, search]);

  const liveTotals = useMemo(() => {
    try {
      const validLines = lines.map((l) => ({
        ...l,
        description: l.description || 'Draft Item',
        quantity: Number(l.quantity) || 0,
        unitPrice: Number(l.unitPrice) || 0,
        discountAmount: Number(l.discountAmount) || 0,
      }));
      if (validLines.some((l) => l.quantity <= 0)) return null;
      return calculateInvoiceLines(validLines);
    } catch {
      return null;
    }
  }, [lines]);

  const openCreditNoteModal = (inv: TaxInvoice) => {
    const rem = getInvoiceRemainingLineQuantities(inv, state.creditNotes);
    setCnQuantities(rem);
    setCreditTarget(inv);
    setCnError('');
  };

  const openComposer = (mode: 'INVOICE' | 'QUOTATION') => {
    setComposerMode(mode);
    setFormError('');
    setCreditLimitWarning('');
    onOpenNewModal();
  };

  const postInvoiceOrQuote = (allowOverride: boolean) => {
    setFormError('');
    setCreditLimitWarning('');
    if (!partyId) {
      setFormError(tx(language, 'Please select a customer.', 'कृपया ग्राहक छान्नुहोस्।'));
      return;
    }
    if (lines.some((l) => !l.description.trim() || l.quantity <= 0 || l.unitPrice <= 0)) {
      setFormError(
        tx(
          language,
          'Every line item requires a description, positive quantity, and unit rate.',
          'प्रत्येक पङ्क्तिमा विवरण, परिमाण र दर अनिवार्य छ।'
        )
      );
      return;
    }
    try {
      if (composerMode === 'QUOTATION' && onCreateQuotation) {
        onCreateQuotation({
          dateAd,
          validUntilAd: validUntilAd || undefined,
          partyId,
          lines,
          note: quoteNote,
        });
        setFilter('quotations');
        setValidUntilAd('');
        setQuoteNote('');
      } else {
        onCreateInvoice({ dateAd, partyId, paymentMode, lines, allowCreditLimitOverride: allowOverride });
      }
      setLines([{ ...DEFAULT_LINE }]);
      setCreditLimitWarning('');
      onCloseNewModal();
    } catch (err) {
      const msg = err instanceof Error ? err.message : tx(language, 'Unable to save document.', 'कागजात सुरक्षित गर्न सकिएन।');
      if (msg.startsWith('[CREDIT_LIMIT_EXCEEDED]')) {
        setCreditLimitWarning(msg.replace('[CREDIT_LIMIT_EXCEEDED]', '').trim());
      } else {
        setFormError(msg);
      }
    }
  };

  const handleSubmitComposer = (e: React.FormEvent) => {
    e.preventDefault();
    postInvoiceOrQuote(false);
  };

  const handleConfirmConvertQuotation = (allowOverride: boolean) => {
    if (!convertTarget || !onConvertQuotation) return;
    setConvertError('');
    setConvertCreditWarn('');
    try {
      onConvertQuotation({
        quotationId: convertTarget.id,
        paymentMode: convertMode,
        allowCreditLimitOverride: allowOverride,
      });
      setConvertTarget(null);
      setFilter('all');
    } catch (err) {
      const msg = err instanceof Error ? err.message : tx(language, 'Failed to convert quotation.', 'कोटेसनलाई बीजकमा रूपान्तरण गर्न सकिएन।');
      if (msg.startsWith('[CREDIT_LIMIT_EXCEEDED]')) {
        setConvertCreditWarn(msg.replace('[CREDIT_LIMIT_EXCEEDED]', '').trim());
      } else {
        setConvertError(msg);
      }
    }
  };

  const handleOpenPrint = (invoice: TaxInvoice) => {
    const updated = onPrintInvoice(invoice.id);
    setPrintingInvoice(updated);
  };

  const handleSubmitCreditNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!creditTarget) return;
    setCnError('');
    if (!cnReasonDetail.trim()) {
      setCnError(
        tx(
          language,
          'IRD requires a mandatory reason note before issuing a Credit Note.',
          'क्रेडिट नोट जारी गर्नुअघि आन्तरिक राजस्व विभागको नियम अनुसार कारण खुलाउनु अनिवार्य छ।'
        )
      );
      return;
    }
    try {
      onIssueCreditNote({
        originalInvoiceId: creditTarget.id,
        dateAd: activeDateAd,
        reasonCode: cnReasonCode,
        reasonDetail: cnReasonDetail,
        returnQuantities: cnQuantities,
      });
      setCreditTarget(null);
      setCnReasonDetail('');
    } catch (err) {
      setCnError(err instanceof Error ? err.message : tx(language, 'Failed to issue Credit Note.', 'क्रेडिट नोट जारी गर्न सकिएन।'));
    }
  };

  const renderStatusText = (inv: TaxInvoice) => {
    if (inv.status === 'REVERSED') return tx(language, 'Reversed via CN', 'क्रेडिट नोटबाट रद्द');
    if (inv.status === 'PARTIALLY_REVERSED') return tx(language, 'Partially Reversed', 'आंशिक फिर्ता');
    return tx(language, 'Issued', 'जारी');
  };

  const renderQuoteStatus = (qt: ProformaQuotation) => {
    if (qt.status === 'CONVERTED') {
      return tx(language, `Converted → ${qt.convertedBillNo ?? 'Invoice'}`, `बीजक बन्यो → ${qt.convertedBillNo ?? ''}`);
    }
    if (qt.status === 'CANCELLED') {
      return tx(language, 'Cancelled', 'रद्द');
    }
    return tx(language, 'Open Estimate', 'खुला कोटेसन');
  };

  const remainingForTarget = useMemo(
    () => (creditTarget ? getInvoiceRemainingLineQuantities(creditTarget, state.creditNotes) : {}),
    [creditTarget, state.creditNotes]
  );

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-md w-fit">
          {(
            [
              { id: 'all', label: tx(language, 'All Bills', 'सबै बिल') },
              { id: 'issued', label: tx(language, 'Issued', 'सक्रिय जारी') },
              { id: 'reversed', label: tx(language, 'Reversed / CN', 'रद्द / क्रेडिट नोट') },
              { id: 'pending', label: tx(language, 'Pending CBMS', 'CBMS बाँकी') },
              {
                id: 'quotations',
                label: tx(
                  language,
                  `Quotations (${(state.quotations ?? []).length})`,
                  `कोटेसन (${(state.quotations ?? []).length})`
                ),
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                filter === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              id="invoice-search"
              data-kosh-search="true"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tx(language, 'Search bill no, party, PAN...', 'बिल नं., ग्राहक वा PAN खोज्नुहोस्...')}
              aria-label={tx(language, 'Search tax invoices', 'कर बीजक खोज्नुहोस्')}
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700 w-full sm:w-56"
            />
          </div>
          {onCreateQuotation && (
            <button
              type="button"
              onClick={() => openComposer('QUOTATION')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <FileCheck2 className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              {tx(language, 'New Quotation', 'नयाँ कोटेसन')}
            </button>
          )}
          <button
            type="button"
            onClick={() => openComposer('INVOICE')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'New Tax Invoice', 'नयाँ कर बीजक')}
          </button>
        </div>
      </div>

      {/* Immutability Notice & Guide Link */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">
          {filter === 'quotations'
            ? tx(
                language,
                'Proforma Quotations are non-posting estimates — zero stock deduction or VAT entry occurs until you convert to a Tax Invoice.',
                'प्रोफर्मा कोटेसन अनुमानित दर मात्र हो — कर बीजकमा रूपान्तरण नगर्दासम्म स्टक वा भ्याट खातामा असर पर्दैन।'
              )
            : tx(
                language,
                'IRD Electronic Billing Rule: Posted tax invoices cannot be edited or deleted. Use Credit Note for full reversals or partial item returns.',
                'IRD नियम: जारी भइसकेको कर बीजक सच्याउन वा मेटाउन मिल्दैन। सामान फिर्ता वा रद्द गर्न क्रेडिट नोट प्रयोग गर्नुहोस्।'
              )}
        </p>
        {onOpenGuide && (
          <HowItWorksLink topic="sales" language={language} onOpenGuide={onOpenGuide} />
        )}
      </div>

      {/* Quotations Register */}
      {filter === 'quotations' ? (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {filteredQuotations.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm text-slate-600">
                {tx(language, 'No proforma quotations created yet.', 'हालसम्म कुनै प्रोफर्मा कोटेसन बनाइएको छैन।')}
              </p>
              {onCreateQuotation && (
                <button
                  type="button"
                  onClick={() => openComposer('QUOTATION')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Create First Quotation', 'पहिलो कोटेसन बनाउनुहोस्')}
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">{tx(language, 'Quotation No', 'कोटेसन नं.')}</th>
                    <th className="py-3 px-4">{tx(language, 'Date / Valid Until', 'मिति / म्याद')}</th>
                    <th className="py-3 px-4">{tx(language, 'Customer & PAN', 'ग्राहक र PAN')}</th>
                    <th className="py-3 px-4 text-right">{tx(language, 'Taxable', 'करयोग्य')}</th>
                    <th className="py-3 px-4 text-right">{tx(language, '13% VAT', '१३% भ्याट')}</th>
                    <th className="py-3 px-4 text-right">{tx(language, 'Estimate Total', 'अनुमानित जम्मा')}</th>
                    <th className="py-3 px-4">{tx(language, 'Status', 'अवस्था')}</th>
                    <th className="py-3 px-4 text-right">{tx(language, 'Actions', 'कार्यहरू')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredQuotations.map((qt) => (
                    <tr key={qt.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                        {qt.quotationNo}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        <div>{formatBsDisplay(qt.dateBs)}</div>
                        {qt.validUntilBs && (
                          <div className="text-[11px] text-slate-400">
                            {tx(language, 'Valid:', 'म्याद:')} {formatBsDisplay(qt.validUntilBs)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{qt.customerName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          PAN {qt.customerPan || tx(language, 'Retail', 'खुद्रा')}
                          {qt.note ? ` · ${qt.note}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatNpr(qt.taxableAmount, false)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatNpr(qt.vatAmount, false)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatNpr(qt.totalAmount, false)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={
                            qt.status === 'CONVERTED'
                              ? 'text-emerald-700 font-medium'
                              : qt.status === 'CANCELLED'
                                ? 'text-red-700'
                                : 'text-teal-800 font-medium'
                          }
                        >
                          {renderQuoteStatus(qt)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPrintingQuotation(qt)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                          >
                            <Printer className="w-3 h-3" aria-hidden="true" />
                            {tx(language, 'Print', 'प्रिन्ट')}
                          </button>
                          {qt.status === 'OPEN' && onConvertQuotation && (
                            <button
                              type="button"
                              onClick={() => {
                                setConvertTarget(qt);
                                setConvertMode('CASH');
                                setConvertError('');
                                setConvertCreditWarn('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-teal-700 rounded hover:bg-teal-800"
                            >
                              <ArrowRightLeft className="w-3 h-3" aria-hidden="true" />
                              {tx(language, 'Convert to Invoice', 'कर बीजक बनाउनुहोस्')}
                            </button>
                          )}
                          {qt.status === 'OPEN' && onCancelQuotation && (
                            <button
                              type="button"
                              onClick={() => onCancelQuotation(qt.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-white border border-red-200 rounded hover:bg-red-50"
                            >
                              {tx(language, 'Cancel', 'रद्द')}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        /* Invoices List */
        <section
          id="invoices-register-card"
          className={`bg-white border border-slate-200 rounded-lg overflow-hidden ${focusTarget === 'invoices-register-card' ? 'kosh-focus-highlight' : ''}`}
        >
          {filteredInvoices.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm text-slate-600">
                {tx(language, 'No invoices match the selected filter.', 'छानिएको फिल्टरमा कुनै कर बीजक भेटिएन।')}
              </p>
            </div>
          ) : (
            <>
              {/* Compact Mobile Card View */}
              <div className="md:hidden divide-y divide-slate-100">
                {filteredInvoices.map((inv) => (
                  <div key={inv.id} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono font-semibold text-slate-900">{inv.billNo}</p>
                        <p className="text-slate-500 mt-0.5">
                          {formatBsDisplay(inv.dateBs)} · <span className="font-mono text-[11px]">{inv.dateAd}</span>
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono tabular-nums font-semibold text-slate-900">
                          {formatNpr(inv.totalAmount)}
                        </p>
                        <p
                          className={
                            inv.status === 'REVERSED'
                              ? 'text-red-700 font-medium'
                              : inv.status === 'PARTIALLY_REVERSED'
                                ? 'text-amber-700 font-medium'
                                : inv.cbmsStatus === 'SYNCED'
                                  ? 'text-emerald-700'
                                  : 'text-amber-700'
                          }
                        >
                          {inv.status !== 'ISSUED'
                            ? renderStatusText(inv)
                            : inv.cbmsStatus === 'SYNCED'
                              ? tx(language, 'CBMS Synced', 'CBMS सिंक भयो')
                              : tx(language, 'Queued Offline', 'अफलाइन लाममा')}
                        </p>
                      </div>
                    </div>
                    <div className="text-slate-700">
                      <p className="font-medium truncate">{inv.customerName}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        PAN {inv.customerPan || tx(language, 'Retail', 'खुद्रा')} · VAT {formatNpr(inv.vatAmount, false)}
                      </p>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleOpenPrint(inv)}
                        aria-label={`Print ${inv.billNo}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                      >
                        <Printer className="w-3 h-3" aria-hidden="true" />
                        {tx(language, 'Print', 'प्रिन्ट')}
                      </button>
                      {inv.status !== 'REVERSED' && (
                        <button
                          type="button"
                          onClick={() => openCreditNoteModal(inv)}
                          aria-label={`Credit Note for ${inv.billNo}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded hover:bg-red-50"
                        >
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          {tx(language, 'Credit Note', 'क्रेडिट नोट')}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">{tx(language, 'Bill No', 'बिल नं.')}</th>
                      <th className="py-3 px-4">{tx(language, 'Date (BS / AD)', 'मिति (बि.सं. / AD)')}</th>
                      <th className="py-3 px-4">{tx(language, 'Customer & PAN', 'ग्राहक र PAN')}</th>
                      <th className="py-3 px-4 text-right">{tx(language, 'Taxable', 'करयोग्य')}</th>
                      <th className="py-3 px-4 text-right">{tx(language, '13% VAT', '१३% भ्याट')}</th>
                      <th className="py-3 px-4 text-right">{tx(language, 'Total (NPR)', 'कुल जम्मा (रू)')}</th>
                      <th className="py-3 px-4">{tx(language, 'CBMS / Status', 'CBMS / अवस्था')}</th>
                      <th className="py-3 px-4 text-right">{tx(language, 'Actions', 'कार्यहरू')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                          {inv.billNo}
                        </td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          <div>{formatBsDisplay(inv.dateBs)}</div>
                          <div className="font-mono text-[11px] text-slate-400">{inv.dateAd}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{inv.customerName}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            PAN {inv.customerPan || tx(language, 'Retail', 'खुद्रा')} · {inv.paymentMode.replace('_', ' ')}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatNpr(inv.taxableAmount, false)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatNpr(inv.vatAmount, false)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatNpr(inv.totalAmount, false)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div
                            className={
                              inv.status === 'REVERSED'
                                ? 'text-red-700 font-medium'
                                : inv.status === 'PARTIALLY_REVERSED'
                                  ? 'text-amber-700 font-medium'
                                  : 'text-slate-800'
                            }
                          >
                            {renderStatusText(inv)}
                          </div>
                          <div className={inv.cbmsStatus === 'SYNCED' ? 'text-emerald-700 text-[11px]' : 'text-amber-700 text-[11px]'}>
                            {inv.cbmsStatus === 'SYNCED' ? tx(language, 'CBMS Synced', 'CBMS सिंक भयो') : tx(language, 'Queued Offline', 'अफलाइन लाममा')}
                            {inv.printCount > 0 ? ` · ${tx(language, 'Prints:', 'प्रिन्ट:')} ${inv.printCount}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleOpenPrint(inv)}
                              aria-label={`Print ${inv.billNo}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                            >
                              <Printer className="w-3 h-3" aria-hidden="true" />
                              {tx(language, 'Print', 'प्रिन्ट')}
                            </button>
                            {inv.status !== 'REVERSED' && (
                              <button
                                type="button"
                                onClick={() => openCreditNoteModal(inv)}
                                aria-label={`Credit Note for ${inv.billNo}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-white border border-red-200 rounded hover:bg-red-50"
                              >
                                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                {tx(language, 'Credit Note', 'क्रेडिट नोट')}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {/* Credit Notes History */}
      {state.creditNotes.length > 0 && filter !== 'quotations' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              {tx(language, 'Issued Credit Notes (Sales Returns & Cancellations)', 'जारी क्रेडिट नोटहरू (बिक्री फिर्ता र रद्द)')}
            </h3>
          </div>
          <div className="md:hidden divide-y divide-slate-100">
            {state.creditNotes.map((cn) => (
              <div key={cn.id} className="p-4 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-red-700">
                    {cn.creditNoteNo} {cn.isPartial ? tx(language, '(Partial)', '(आंशिक)') : ''}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-red-700">-{formatNpr(cn.totalAmount, false)}</span>
                </div>
                <p className="text-slate-700">
                  {tx(language, 'Against', 'सन्दर्भ')} {cn.originalBillNo} · {formatBsDisplay(cn.dateBs)}
                </p>
                <p className="text-slate-500">{cn.reasonCode.replace('_', ' ')} — {cn.reasonDetail}</p>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">{tx(language, 'Credit Note No', 'क्रेडिट नोट नं.')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'Original Bill', 'मूल बिल नं.')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'Date (BS)', 'मिति (बि.सं.)')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'Reason', 'कारण')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Reversed Total (NPR)', 'फिर्ता कुल (रू)')}</th>
                  <th className="py-2.5 px-4">CBMS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {state.creditNotes.map((cn) => (
                  <tr key={cn.id}>
                    <td className="py-2.5 px-4 font-mono font-medium text-red-700">
                      {cn.creditNoteNo}
                      {cn.isPartial ? <span className="ml-1.5 text-[11px] text-amber-700">{tx(language, '(Partial)', '(आंशिक)')}</span> : null}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">{cn.originalBillNo}</td>
                    <td className="py-2.5 px-4 text-slate-600">{formatBsDisplay(cn.dateBs)}</td>
                    <td className="py-2.5 px-4 text-slate-700">
                      <span className="font-medium">{cn.reasonCode.replace('_', ' ')}</span> — {cn.reasonDetail}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-red-700">
                      -{formatNpr(cn.totalAmount, false)}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className={cn.cbmsStatus === 'SYNCED' ? 'text-emerald-700' : 'text-amber-700'}>
                        {cn.cbmsStatus === 'SYNCED' ? tx(language, 'Synced', 'सिंक भयो') : tx(language, 'Pending Sync', 'सिंक बाँकी')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* New Tax Invoice / Proforma Quotation Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-labelledby="new-invoice-title">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 id="new-invoice-title" className="text-base font-semibold text-slate-900">
                  {composerMode === 'QUOTATION'
                    ? tx(language, 'Create Proforma Quotation (Non-Posting)', 'प्रोफर्मा कोटेसन बनाउनुहोस्')
                    : tx(language, 'Issue IRD Tax Invoice', 'IRD कर बीजक जारी गर्नुहोस्')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {composerMode === 'QUOTATION'
                    ? tx(language, 'Saves QT-FY estimate for customer approval; converts in 1 click', 'ग्राहक स्वीकृतिको लागि QT अनुमान सुरक्षित हुन्छ; १ क्लिकमा बीजक बन्छ')
                    : tx(language, 'Sequential FY numbering with Multi-UoM & automatic 13% VAT', 'क्रमानुसार बिल नं., बहु-एकाइ र १३% भ्याट सहित')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {onCreateQuotation && (
                  <div className="inline-flex p-0.5 bg-slate-100 rounded text-[11px]">
                    <button
                      type="button"
                      onClick={() => setComposerMode('INVOICE')}
                      className={`px-2.5 py-1 rounded font-medium ${composerMode === 'INVOICE' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
                    >
                      {tx(language, 'Tax Invoice', 'कर बीजक')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setComposerMode('QUOTATION')}
                      className={`px-2.5 py-1 rounded font-medium ${composerMode === 'QUOTATION' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
                    >
                      {tx(language, 'Quotation', 'कोटेसन')}
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={onCloseNewModal}
                  aria-label={tx(language, 'Close new invoice dialog', 'बन्द गर्नुहोस्')}
                  className="p-1.5 text-slate-500 hover:text-slate-800 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmitComposer} className="p-6 overflow-y-auto space-y-5">
              {formError && (
                <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md">
                  {formError}
                </div>
              )}
              {creditLimitWarning && (
                <div className="p-3 text-xs text-amber-950 bg-amber-50 border border-amber-300 rounded-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <p className="font-semibold">{tx(language, 'Credit Limit Warning', 'उधारो सीमा चेतावनी')}</p>
                    <p className="mt-0.5 text-amber-900">{creditLimitWarning}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => postInvoiceOrQuote(true)}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-amber-700 rounded hover:bg-amber-800 whitespace-nowrap shrink-0"
                  >
                    {tx(language, 'Proceed Override & Post', 'सीमा नाघेर पनि जारी गर्नुहोस्')}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="inv-customer" className="block text-xs font-medium text-slate-700 mb-1">
                    {tx(language, 'Customer Party', 'ग्राहक / असामी')}
                  </label>
                  <select
                    id="inv-customer"
                    value={partyId}
                    onChange={(e) => setPartyId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.panVatNo ? `(PAN ${c.panVatNo})` : tx(language, '(Retail)', '(खुद्रा)')}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="inv-date" className="block text-xs font-medium text-slate-700 mb-1">
                    {tx(language, 'Document Date (AD)', 'मिति (AD)')}
                  </label>
                  <input
                    id="inv-date"
                    type="date"
                    value={dateAd}
                    onChange={(e) => setDateAd(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700 font-mono"
                  />
                </div>

                {composerMode === 'QUOTATION' ? (
                  <div>
                    <label htmlFor="qt-valid-until" className="block text-xs font-medium text-slate-700 mb-1">
                      {tx(language, 'Valid Until (AD, Optional)', 'मान्य मिति (ऐच्छिक)')}
                    </label>
                    <input
                      id="qt-valid-until"
                      type="date"
                      value={validUntilAd}
                      onChange={(e) => setValidUntilAd(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                ) : (
                  <div>
                    <label htmlFor="inv-mode" className="block text-xs font-medium text-slate-700 mb-1">
                      {tx(language, 'Payment Mode', 'भुक्तानी माध्यम')}
                    </label>
                    <select
                      id="inv-mode"
                      value={paymentMode}
                      onChange={(e) => setPaymentMode(e.target.value as TaxInvoice['paymentMode'])}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                    >
                      <option value="UDHARO_CREDIT">{tx(language, 'Udharo (Credit Ledger)', 'उधारो (खातामा)')}</option>
                      <option value="CASH">{tx(language, 'Cash', 'नगद')}</option>
                      <option value="BANK_QR">{tx(language, 'Bank / Fonepay QR', 'बैंक / फोनपे QR')}</option>
                    </select>
                  </div>
                )}
              </div>

              {composerMode === 'QUOTATION' && (
                <div>
                  <label htmlFor="qt-note" className="block text-xs font-medium text-slate-700 mb-1">
                    {tx(language, 'Quotation Note / Terms (Optional)', 'कोटेसन शर्त / कैफियत (ऐच्छिक)')}
                  </label>
                  <input
                    id="qt-note"
                    type="text"
                    value={quoteNote}
                    onChange={(e) => setQuoteNote(e.target.value)}
                    placeholder={tx(language, 'e.g. Delivery within 3 days · Prices subject to 13% VAT', 'उदा. ३ दिनभित्र डेलिभरी · १३% भ्याट सहित')}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  />
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-800">{tx(language, 'Line Items', 'सामान विवरण')}</h3>
                  <button
                    type="button"
                    onClick={() => setLines([...lines, { ...DEFAULT_LINE, itemCode: `SKU-0${lines.length + 1}` }])}
                    className="text-xs font-medium text-teal-700 hover:text-teal-800"
                  >
                    + {tx(language, 'Add Line Item', 'पङ्क्ति थप्नुहोस्')}
                  </button>
                </div>

                <div className="space-y-2">
                  {lines.map((line, idx) => {
                    const invItem = line.itemId ? state.inventory.find((i) => i.id === line.itemId) : undefined;
                    return (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-end p-3 bg-slate-50 border border-slate-200 rounded-md">
                        <div className="col-span-12 md:col-span-4 space-y-1.5">
                          <div>
                            <label htmlFor={`line-sku-${idx}`} className="block text-[11px] font-medium text-slate-600 mb-1">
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
                                      description: inv.name,
                                      unit: inv.unit,
                                      unitPrice: inv.sellingPrice,
                                      isVatExempt: inv.isVatExempt,
                                    };
                                  }
                                }
                                setLines(next);
                              }}
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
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
                                setLines(next);
                              }}
                              placeholder={tx(language, 'e.g. Basmati Rice 25kg', 'उदा. बासमती चामल २५ केजी')}
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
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
                                const isAlt = nextUnit === invItem.altUnit;
                                const nextPrice = isAlt
                                  ? invItem.sellingPrice * (invItem.conversionFactor ?? 1)
                                  : invItem.sellingPrice;
                                const next = [...lines];
                                next[idx] = { ...line, unit: nextUnit, unitPrice: nextPrice };
                                setLines(next);
                              }}
                              className="w-full px-2 py-1 text-[11px] bg-white border border-slate-300 rounded"
                            >
                              <option value={invItem.unit}>{invItem.unit}</option>
                              <option value={invItem.altUnit}>{invItem.altUnit} ({invItem.conversionFactor}x)</option>
                            </select>
                          ) : (
                            <label htmlFor={`line-qty-${idx}`} className="block text-[11px] font-medium text-slate-600 mb-1">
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
                              setLines(next);
                            }}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono"
                          />
                        </div>

                        <div className="col-span-4 md:col-span-2">
                          <label htmlFor={`line-rate-${idx}`} className="block text-[11px] font-medium text-slate-600 mb-1">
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
                              setLines(next);
                            }}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono"
                          />
                        </div>

                        <div className="col-span-4 md:col-span-2">
                          <label htmlFor={`line-disc-${idx}`} className="block text-[11px] font-medium text-slate-600 mb-1">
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
                              setLines(next);
                            }}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono"
                          />
                        </div>

                        <div className="col-span-12 md:col-span-2 flex items-center justify-between gap-2 pb-1">
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(line.isVatExempt)}
                              onChange={(e) => {
                                const next = [...lines];
                                next[idx] = { ...line, isVatExempt: e.target.checked };
                                setLines(next);
                              }}
                            />
                            {tx(language, 'Exempt', 'छुट')}
                          </label>
                          {lines.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                              aria-label={`Remove line ${idx + 1}`}
                              className="p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {liveTotals && (
                <div className="border-t border-slate-200 pt-4 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                  <p className="text-xs text-slate-500">
                    {composerMode === 'QUOTATION'
                      ? tx(language, 'No GL voucher or stock deduction occurs until converted.', 'बीजकमा रूपान्तरण नगर्दासम्म खाता वा स्टक घट्दैन।')
                      : tx(language, 'Double-entry journal voucher posts automatically upon saving.', 'सुरक्षित गरेपछि जर्नल भौचर स्वतः प्रविष्ट हुन्छ।')}
                  </p>
                  <div className="w-full sm:w-64 space-y-1.5 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>{tx(language, 'Taxable Amount', 'करयोग्य रकम')}</span>
                      <span className="font-mono tabular-nums">{formatNpr(liveTotals.taxableAmount)}</span>
                    </div>
                    {liveTotals.nonTaxableAmount > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>{tx(language, 'VAT Exempt', 'भ्याट छुट')}</span>
                        <span className="font-mono tabular-nums">{formatNpr(liveTotals.nonTaxableAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-600">
                      <span>{tx(language, 'VAT (13%)', 'भ्याट (१३%)')}</span>
                      <span className="font-mono tabular-nums">{formatNpr(liveTotals.vatAmount)}</span>
                    </div>
                    <div className="flex justify-between text-sm font-semibold text-slate-900 border-t border-slate-200 pt-1.5">
                      <span>{tx(language, 'Grand Total', 'कुल जम्मा')}</span>
                      <span className="font-mono tabular-nums">{formatNpr(liveTotals.totalAmount)}</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onCloseNewModal}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  {tx(language, 'Cancel', 'रद्द')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  {composerMode === 'QUOTATION'
                    ? tx(language, 'Save Proforma Quotation', 'कोटेसन सुरक्षित गर्नुहोस्')
                    : tx(language, 'Post Tax Invoice', 'कर बीजक जारी गर्नुहोस्')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Convert Quotation -> Tax Invoice Modal */}
      {convertTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-labelledby="convert-qt-title">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="convert-qt-title" className="text-base font-semibold text-slate-900">
                {tx(language, `Convert ${convertTarget.quotationNo} to Tax Invoice`, `${convertTarget.quotationNo} लाई कर बीजक बनाउनुहोस्`)}
              </h3>
              <button type="button" onClick={() => setConvertTarget(null)} aria-label={tx(language, 'Close dialog', 'बन्द गर्नुहोस्')} className="p-1 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs space-y-1">
              <p className="font-semibold text-slate-900">{convertTarget.customerName}</p>
              <p className="text-slate-600 font-mono">
                {convertTarget.lines.length} {tx(language, 'item(s)', 'सामान')} · {formatNpr(convertTarget.totalAmount)}
              </p>
            </div>
            {convertError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">{convertError}</div>
            )}
            {convertCreditWarn && (
              <div className="p-3 text-xs text-amber-950 bg-amber-50 border border-amber-300 rounded space-y-2">
                <p>{convertCreditWarn}</p>
                <button
                  type="button"
                  onClick={() => handleConfirmConvertQuotation(true)}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-amber-700 rounded hover:bg-amber-800"
                >
                  {tx(language, 'Override Limit & Issue Invoice', 'सीमा नाघेर पनि बीजक जारी गर्नुहोस्')}
                </button>
              </div>
            )}
            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="convert-mode" className="block font-medium text-slate-700 mb-1">
                  {tx(language, 'Select Payment Mode', 'भुक्तानी माध्यम छान्नुहोस्')}
                </label>
                <select
                  id="convert-mode"
                  value={convertMode}
                  onChange={(e) => setConvertMode(e.target.value as TaxInvoice['paymentMode'])}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="CASH">{tx(language, 'Cash', 'नगद')}</option>
                  <option value="BANK_QR">{tx(language, 'Bank / Fonepay QR', 'बैंक / फोनपे QR')}</option>
                  <option value="UDHARO_CREDIT">{tx(language, 'Udharo Credit', 'उधारो')}</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setConvertTarget(null)} className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-md">
                  {tx(language, 'Cancel', 'रद्द')}
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmConvertQuotation(false)}
                  className="px-4 py-2 font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  {tx(language, 'Issue Tax Invoice Now', 'कर बीजक जारी गर्नुहोस्')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Proforma Quotation Print Preview Modal */}
      {printingQuotation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="print-qt-title">
          <div className="bg-white border border-slate-300 rounded-lg w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p id="print-qt-title" className="text-xs font-mono font-semibold text-amber-800">
                  {tx(language, 'PROFORMA QUOTATION / ESTIMATE — NOT A TAX INVOICE', 'प्रोफर्मा कोटेसन / अनुमानित बिल — यो कर बीजक होइन')}
                </p>
                <h2 className="text-lg font-bold text-slate-900 mt-1">{state.company.legalName}</h2>
                <p className="text-xs text-slate-600">
                  {state.company.address} · PAN/VAT: <span className="font-mono font-medium">{state.company.panVatNo}</span>
                </p>
              </div>
              <button type="button" onClick={() => setPrintingQuotation(null)} className="p-1 text-slate-500 no-print" aria-label={tx(language, 'Close', 'बन्द')}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="space-y-1">
                <p className="text-slate-500">{tx(language, 'Prepared For', 'ग्राहक विवरण')}</p>
                <p className="font-semibold text-slate-900">{printingQuotation.customerName}</p>
                <p className="text-slate-600 font-mono">PAN/VAT: {printingQuotation.customerPan || 'N/A'}</p>
              </div>
              <div className="space-y-1 text-right">
                <p className="font-mono font-semibold text-slate-900">{printingQuotation.quotationNo}</p>
                <p className="text-slate-600">{formatBsDisplay(printingQuotation.dateBs)} ({printingQuotation.dateAd})</p>
                {printingQuotation.validUntilBs && (
                  <p className="text-slate-600">{tx(language, 'Valid Until:', 'म्याद:')} {formatBsDisplay(printingQuotation.validUntilBs)}</p>
                )}
              </div>
            </div>
            <table className="w-full text-left border-collapse border border-slate-200 text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2 px-3">SN</th>
                  <th className="py-2 px-3">{tx(language, 'Particulars', 'विवरण')}</th>
                  <th className="py-2 px-3 text-right">{tx(language, 'Qty', 'परिमाण')}</th>
                  <th className="py-2 px-3 text-right">{tx(language, 'Rate', 'दर')}</th>
                  <th className="py-2 px-3 text-right">{tx(language, 'VAT', 'भ्याट')}</th>
                  <th className="py-2 px-3 text-right">{tx(language, 'Amount', 'रकम')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {printingQuotation.lines.map((line, i) => (
                  <tr key={line.id}>
                    <td className="py-2 px-3 font-mono">{i + 1}</td>
                    <td className="py-2 px-3">{line.description}</td>
                    <td className="py-2 px-3 text-right font-mono">{line.quantity} {line.unit}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNpr(line.unitPrice, false)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{line.isVatExempt ? tx(language, 'Exempt', 'छुट') : formatNpr(line.vatAmount, false)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">{formatNpr(line.lineTotal, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-between items-end">
              <p className="text-xs text-slate-500 max-w-sm">{printingQuotation.note || ''}</p>
              <div className="w-64 space-y-1 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>{tx(language, 'Taxable Value', 'करयोग्य मूल्य')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(printingQuotation.taxableAmount)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>{tx(language, '13% VAT', '१३% भ्याट')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(printingQuotation.vatAmount)}</span>
                </div>
                <div className="flex justify-between font-semibold text-sm text-slate-900 border-t border-slate-200 pt-1.5">
                  <span>{tx(language, 'Estimate Total', 'अनुमानित जम्मा')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(printingQuotation.totalAmount)}</span>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 no-print">
              <button type="button" onClick={() => window.print()} className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800">
                {tx(language, 'Print Quotation', 'कोटेसन प्रिन्ट गर्नुहोस्')}
              </button>
              <button type="button" onClick={() => setPrintingQuotation(null)} className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md">
                {tx(language, 'Close', 'बन्द गर्नुहोस्')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IRD Tax Invoice Print Preview Modal */}
      {printingInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="print-invoice-title">
          <div
            className={`bg-white border border-slate-300 rounded-lg w-full max-h-[90vh] overflow-y-auto ${
              printFormat === 'thermal'
                ? 'max-w-sm p-4 space-y-3 print-thermal-80mm'
                : 'max-w-2xl p-6 space-y-5'
            }`}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 no-print">
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded text-[11px]">
                <button
                  type="button"
                  onClick={() => setPrintFormat('a4')}
                  className={`px-2.5 py-1 rounded font-medium ${printFormat === 'a4' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
                >
                  {tx(language, 'A4 IRD Tax Invoice', 'A4 कर बीजक')}
                </button>
                <button
                  type="button"
                  onClick={() => setPrintFormat('thermal')}
                  className={`px-2.5 py-1 rounded font-medium ${printFormat === 'thermal' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
                >
                  {tx(language, '80mm Thermal POS', '८० मिमी थर्मल POS')}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPrintingInvoice(null)}
                aria-label={tx(language, 'Close print preview', 'प्रिन्ट पूर्वावलोकन बन्द गर्नुहोस्')}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {printFormat === 'thermal' ? (
              <div className="space-y-3 text-[11px] font-mono text-slate-900">
                <div className="text-center border-b border-dashed border-slate-300 pb-2">
                  <p id="print-invoice-title" className="font-bold text-[10px] tracking-wide">
                    {getInvoicePrintLabel(printingInvoice.printCount)}
                  </p>
                  <p className="text-sm font-bold mt-0.5">{state.company.legalName}</p>
                  <p>{state.company.address}</p>
                  <p>PAN/VAT: {state.company.panVatNo}</p>
                </div>
                <div className="space-y-0.5 border-b border-dashed border-slate-300 pb-2">
                  <p>Bill No: {printingInvoice.billNo}</p>
                  <p>Miti: {formatBsDisplay(printingInvoice.dateBs)} ({printingInvoice.dateAd})</p>
                  <p>Buyer: {printingInvoice.customerName}</p>
                  {printingInvoice.customerPan && <p>Buyer PAN: {printingInvoice.customerPan}</p>}
                  <p>Mode: {printingInvoice.paymentMode.replace('_', ' ')}</p>
                </div>
                <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-2">
                  <div className="flex justify-between font-bold border-b border-slate-200 pb-1">
                    <span>Item x Qty</span>
                    <span>Amt</span>
                  </div>
                  {printingInvoice.lines.map((line) => (
                    <div key={line.id}>
                      <div className="flex justify-between gap-2">
                        <span className="truncate">{line.description}</span>
                        <span className="tabular-nums shrink-0">{formatNpr(line.lineTotal, false)}</span>
                      </div>
                      <p className="text-[10px] text-slate-500">
                        {line.quantity} {line.unit} @ {formatNpr(line.unitPrice, false)} {line.isVatExempt ? '(Exempt)' : '(+13%)'}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span>Taxable Value</span>
                    <span className="tabular-nums">{formatNpr(printingInvoice.taxableAmount, false)}</span>
                  </div>
                  {printingInvoice.nonTaxableAmount > 0 && (
                    <div className="flex justify-between">
                      <span>Exempt Value</span>
                      <span className="tabular-nums">{formatNpr(printingInvoice.nonTaxableAmount, false)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>13% VAT</span>
                    <span className="tabular-nums">{formatNpr(printingInvoice.vatAmount, false)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-xs border-t border-slate-900 pt-1">
                    <span>NET TOTAL NPR</span>
                    <span className="tabular-nums">{formatNpr(printingInvoice.totalAmount, false)}</span>
                  </div>
                </div>
                {invoiceQrDataUrl && (
                  <div className="flex flex-col items-center gap-1 pt-1">
                    <img src={invoiceQrDataUrl} alt="Kosh bill QR" className="w-24 h-24" />
                    <p className="text-[9px] text-slate-500">
                      {tx(language, 'Scan in Kosh to import this purchase', 'कोशमा स्क्यान गरी खरिद आयात गर्नुहोस्')}
                    </p>
                  </div>
                )}
                <p className="text-center text-[10px] text-slate-500 pt-1">
                  Thank you · {printingInvoice.cbmsStatus === 'SYNCED' ? 'CBMS Synced' : 'Offline IRD Bill'}
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between border-b border-slate-200 pb-4">
                  <div>
                    <p id="print-invoice-title" className="text-xs font-mono font-semibold text-teal-800">
                      {getInvoicePrintLabel(printingInvoice.printCount)}
                    </p>
                    <h2 className="text-lg font-bold text-slate-900 mt-1">{state.company.legalName}</h2>
                    <p className="text-xs text-slate-600">
                      {state.company.address} · PAN/VAT: <span className="font-mono font-medium">{state.company.panVatNo}</span>
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1">
                    <p className="text-slate-500">{tx(language, 'Buyer Details', 'खरिदकर्ताको विवरण')}</p>
                    <p className="font-semibold text-slate-900">{printingInvoice.customerName}</p>
                    <p className="text-slate-600 font-mono">PAN/VAT: {printingInvoice.customerPan || 'N/A'}</p>
                  </div>
                  <div className="space-y-1 text-right">
                    <p className="font-mono font-semibold text-slate-900">Invoice: {printingInvoice.billNo}</p>
                    <p className="text-slate-600">
                      Miti: {formatBsDisplay(printingInvoice.dateBs)} ({printingInvoice.dateAd})
                    </p>
                    <p className="text-slate-600">Fiscal Year: {printingInvoice.fiscalYear}</p>
                  </div>
                </div>

                <table className="w-full text-left border-collapse border border-slate-200 text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-3">SN</th>
                      <th className="py-2 px-3">{tx(language, 'Particulars', 'विवरण')}</th>
                      <th className="py-2 px-3 text-right">{tx(language, 'Qty', 'परिमाण')}</th>
                      <th className="py-2 px-3 text-right">{tx(language, 'Rate', 'दर')}</th>
                      <th className="py-2 px-3 text-right">{tx(language, 'VAT', 'भ्याट')}</th>
                      <th className="py-2 px-3 text-right">{tx(language, 'Amount', 'रकम')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {printingInvoice.lines.map((line, i) => (
                      <tr key={line.id}>
                        <td className="py-2 px-3 font-mono">{i + 1}</td>
                        <td className="py-2 px-3">{line.description}</td>
                        <td className="py-2 px-3 text-right font-mono">{line.quantity} {line.unit}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNpr(line.unitPrice, false)}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{line.isVatExempt ? tx(language, 'Exempt', 'छुट') : formatNpr(line.vatAmount, false)}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">{formatNpr(line.lineTotal, false)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="flex justify-end">
                  <div className="w-64 space-y-1 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>{tx(language, 'Taxable Value', 'करयोग्य मूल्य')}</span>
                      <span className="font-mono tabular-nums">{formatNpr(printingInvoice.taxableAmount)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>{tx(language, '13% VAT', '१३% भ्याट')}</span>
                      <span className="font-mono tabular-nums">{formatNpr(printingInvoice.vatAmount)}</span>
                    </div>
                    <div className="flex justify-between font-semibold text-sm text-slate-900 border-t border-slate-200 pt-1.5">
                      <span>{tx(language, 'Net Total', 'कुल जम्मा')}</span>
                      <span className="font-mono tabular-nums">{formatNpr(printingInvoice.totalAmount)}</span>
                    </div>
                  </div>
                </div>
              </>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-slate-200 text-xs text-slate-500 no-print">
              <span>
                {tx(language, 'Print count recorded in audit log:', 'अडिट लगमा दर्ता प्रिन्ट संख्या:')} #{printingInvoice.printCount}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  {tx(language, `Print ${printFormat === 'thermal' ? '80mm' : 'A4'}`, `${printFormat === 'thermal' ? '८० मिमी' : 'A4'} प्रिन्ट`)}
                </button>
                <button
                  type="button"
                  onClick={() => setPrintingInvoice(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  {tx(language, 'Close', 'बन्द')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full or Partial Credit Note Modal */}
      {creditTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-labelledby="cn-modal-title">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 id="cn-modal-title" className="text-base font-semibold text-slate-900">
                {tx(language, `Issue Credit Note for ${creditTarget.billNo}`, `${creditTarget.billNo} को क्रेडिट नोट जारी गर्नुहोस्`)}
              </h2>
              <button
                type="button"
                onClick={() => setCreditTarget(null)}
                aria-label={tx(language, 'Close credit note dialog', 'बन्द गर्नुहोस्')}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              {tx(language, 'Customer:', 'ग्राहक:')} <span className="font-medium text-slate-900">{creditTarget.customerName}</span>.{' '}
              {tx(
                language,
                'Adjust return quantities below for partial returns or keep full quantities to reverse the whole bill.',
                'आंशिक फिर्ताको लागि परिमाण घटाउनुहोस् वा पूरा बिल रद्द गर्न पूरै परिमाण राख्नुहोस्।'
              )}
            </p>

            {cnError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">
                {cnError}
              </div>
            )}

            <form onSubmit={handleSubmitCreditNote} className="space-y-4">
              <div className="border border-slate-200 rounded-md divide-y divide-slate-100 text-xs">
                <div className="px-3 py-2 bg-slate-50 flex items-center justify-between font-medium text-slate-600">
                  <span>{tx(language, 'Line Item (Remaining Returnable)', 'सामान (फिर्ता गर्न बाँकी परिमाण)')}</span>
                  <button
                    type="button"
                    onClick={() => setCnQuantities(remainingForTarget)}
                    className="text-[11px] text-teal-700 hover:underline"
                  >
                    {tx(language, 'Reset Full Qty', 'पूरा परिमाण राख्नुहोस्')}
                  </button>
                </div>
                {creditTarget.lines.map((line) => {
                  const maxRem = remainingForTarget[line.id] ?? 0;
                  return (
                    <div key={line.id} className="px-3 py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">{line.description}</p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          {tx(language, 'Remaining:', 'बाँकी:')} {maxRem} {line.unit} @ {formatNpr(line.unitPrice, false)}
                        </p>
                      </div>
                      <input
                        type="number"
                        min="0"
                        max={maxRem}
                        step="0.01"
                        disabled={maxRem <= 0}
                        aria-label={`Return quantity for ${line.description}`}
                        value={cnQuantities[line.id] ?? 0}
                        onChange={(e) =>
                          setCnQuantities({
                            ...cnQuantities,
                            [line.id]: Math.max(0, Math.min(maxRem, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-20 px-2 py-1 text-xs border border-slate-300 rounded font-mono text-right"
                      />
                    </div>
                  );
                })}
              </div>

              <div>
                <label htmlFor="cn-reason-code" className="block text-xs font-medium text-slate-700 mb-1">
                  {tx(language, 'IRD Reason Code', 'IRD कारण कोड')}
                </label>
                <select
                  id="cn-reason-code"
                  value={cnReasonCode}
                  onChange={(e) => setCnReasonCode(e.target.value as CreditNote['reasonCode'])}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                >
                  <option value="DAMAGED_GOODS">{tx(language, 'Damaged Goods Returned', 'बिग्रिएको सामान फिर्ता')}</option>
                  <option value="GOODS_RETURNED">{tx(language, 'Customer Sales Return', 'ग्राहक बिक्री फिर्ता')}</option>
                  <option value="BILLING_ERROR">{tx(language, 'Billing / PAN Entry Error', 'बिल वा PAN त्रुटि')}</option>
                  <option value="PRICE_ADJUSTMENT">{tx(language, 'Rate / Price Adjustment', 'दर / मूल्य मिलान')}</option>
                </select>
              </div>

              <div>
                <label htmlFor="cn-reason-detail" className="block text-xs font-medium text-slate-700 mb-1">
                  {tx(language, 'Mandatory Reason Details', 'अनिवार्य कारण विवरण')}
                </label>
                <textarea
                  id="cn-reason-detail"
                  rows={2}
                  value={cnReasonDetail}
                  onChange={(e) => setCnReasonDetail(e.target.value)}
                  placeholder={tx(language, 'Specify exact reason for IRD audit trail...', 'IRD अडिटको लागि स्पष्ट कारण लेख्नुहोस्...')}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreditTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                >
                  {tx(language, 'Cancel', 'रद्द')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-red-700 rounded-md hover:bg-red-800"
                >
                  {tx(language, 'Issue Credit Note', 'क्रेडिट नोट जारी गर्नुहोस्')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
