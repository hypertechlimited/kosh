import React, { useEffect, useMemo, useState } from 'react';
import { Copy, FileCheck2, Plus, Printer, RotateCcw, Search } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { getBusinessModeProfile, sanitizeCustomFieldValues } from '../core/customization';
import { tx } from '../core/i18n';
import {
  calculateInvoiceLines,
  CreateInvoiceLineInput,
  getInvoiceRemainingLineQuantities,
} from '../core/irdEngine';
import { parseStrictAmount } from '../core/money';
import { GuideTopicId } from '../core/navigation';
import { isReadOnlyRole, StaffRole } from '../core/security';
import {
  CreditNote,
  KoshLedgerState,
  Language,
  PaymentChannel,
  ProformaQuotation,
  TaxInvoice,
} from '../core/types';
import { HowItWorksLink } from './HowItWorksLink';
import { CreditNoteModal } from './invoices/CreditNoteModal';
import { InvoiceComposerModal } from './invoices/InvoiceComposerModal';
import { InvoicePrintModal } from './invoices/InvoicePrintModal';
import { QuotationsRegister } from './invoices/QuotationsRegister';
import { Button, DataTable, EmptyState, SegmentedTabs, StatusLabel } from './ui';

interface InvoicesViewProps {
  state: KoshLedgerState;
  language?: Language;
  activeStaffRole?: StaffRole | null;
  focusTarget?: string;
  showNewModal: boolean;
  onCloseNewModal: () => void;
  onOpenNewModal: () => void;
  onOpenGuide?: (topic: GuideTopicId) => void;
  onCreateInvoice: (input: {
    dateAd: string;
    partyId: string;
    paymentMode: TaxInvoice['paymentMode'];
    paymentChannel?: PaymentChannel;
    paymentReferenceId?: string;
    lines: CreateInvoiceLineInput[];
    allowCreditLimitOverride?: boolean;
    salesman?: string;
    area?: string;
    projectTag?: string;
    customFields?: Record<string, string>;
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
  activeStaffRole,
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
  const readOnlyAuditor = isReadOnlyRole(activeStaffRole);
  const modeProfile = getBusinessModeProfile(state.company.businessMode);
  const [filter, setFilter] = useState<'all' | 'issued' | 'reversed' | 'pending' | 'quotations'>('all');
  const [search, setSearch] = useState('');
  const [composerMode, setComposerMode] = useState<'INVOICE' | 'QUOTATION'>('INVOICE');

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
  const [paymentChannel, setPaymentChannel] = useState<PaymentChannel>('FONEPAY_QR');
  const [paymentReferenceId, setPaymentReferenceId] = useState('');
  const [showCheckoutQr, setShowCheckoutQr] = useState(false);
  const [salesman, setSalesman] = useState('');
  const [area, setArea] = useState('');
  const [projectTag, setProjectTag] = useState('');
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, string>>({});
  const [lines, setLines] = useState<CreateInvoiceLineInput[]>([{ ...DEFAULT_LINE }]);
  const [formError, setFormError] = useState('');
  const [creditLimitWarning, setCreditLimitWarning] = useState('');

  const [printingInvoice, setPrintingInvoice] = useState<TaxInvoice | null>(null);
  const [printingQuotation, setPrintingQuotation] = useState<ProformaQuotation | null>(null);
  const isPanOnlyCompany = state.company.isVatRegistered === false;

  const [convertTarget, setConvertTarget] = useState<ProformaQuotation | null>(null);
  const [convertMode, setConvertMode] = useState<TaxInvoice['paymentMode']>('CASH');
  const [convertError, setConvertError] = useState('');
  const [convertCreditWarn, setConvertCreditWarn] = useState('');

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
      const validLines: CreateInvoiceLineInput[] = [];
      for (const l of lines) {
        const qty = parseStrictAmount(String(l.quantity), { allowZero: false, maxDecimals: 4 });
        const price = parseStrictAmount(String(l.unitPrice), { allowEmpty: true, emptyValue: 0, allowZero: true });
        const disc = parseStrictAmount(String(l.discountAmount), { allowEmpty: true, emptyValue: 0, allowZero: true });
        if (!qty.ok || !price.ok || !disc.ok) return null;
        validLines.push({
          ...l,
          description: l.description || 'Draft Item',
          quantity: qty.value,
          unitPrice: price.value,
          discountAmount: disc.value,
        });
      }
      if (validLines.length === 0) return null;
      return calculateInvoiceLines(validLines, { panOnly: isPanOnlyCompany });
    } catch {
      return null;
    }
  }, [lines, isPanOnlyCompany]);

  const openCreditNoteModal = (inv: TaxInvoice) => {
    setCnQuantities(getInvoiceRemainingLineQuantities(inv, state.creditNotes));
    setCreditTarget(inv);
    setCnError('');
  };

  const openComposer = (mode: 'INVOICE' | 'QUOTATION') => {
    setComposerMode(mode);
    setFormError('');
    setCreditLimitWarning('');
    onOpenNewModal();
  };

  const handleRepeatInvoice = (inv: TaxInvoice) => {
    setComposerMode('INVOICE');
    setPartyId(inv.partyId);
    setPaymentMode(inv.paymentMode);
    if (inv.paymentChannel && inv.paymentChannel !== 'CASH') {
      setPaymentChannel(inv.paymentChannel);
    }
    setPaymentReferenceId('');
    setDateAd(activeDateAd);
    setLines(
      inv.lines.map((line) => ({
        itemId: line.itemId,
        itemCode: line.itemCode,
        hsCode: line.hsCode,
        description: line.description,
        unit: line.unit,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        discountAmount: line.discountAmount,
        isVatExempt: line.isVatExempt,
        exciseRatePercent: line.exciseRatePercent,
        isHstApplicable: line.isHstApplicable,
        esfRatePercent: line.esfRatePercent,
        isExportSale: line.isExportSale,
      }))
    );
    setSalesman(inv.salesman ?? '');
    setArea(inv.area ?? '');
    setProjectTag(inv.projectTag ?? '');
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
        onCreateInvoice({
          dateAd,
          partyId,
          paymentMode,
          ...(paymentMode === 'BANK_QR'
            ? {
                paymentChannel,
                paymentReferenceId: paymentReferenceId.trim() || undefined,
              }
            : {
                paymentChannel: paymentMode === 'CASH' ? 'CASH' : undefined,
              }),
          lines,
          allowCreditLimitOverride: allowOverride,
          ...(salesman.trim() ? { salesman: salesman.trim() } : {}),
          ...(area.trim() ? { area: area.trim() } : {}),
          ...(projectTag.trim() ? { projectTag: projectTag.trim() } : {}),
          customFields: sanitizeCustomFieldValues(customFieldValues),
        });
      }
      setLines([{ ...DEFAULT_LINE }]);
      setPaymentReferenceId('');
      setSalesman('');
      setArea('');
      setProjectTag('');
      setCustomFieldValues({});
      setCreditLimitWarning('');
      onCloseNewModal();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : tx(language, 'Unable to save document.', 'कागजात सुरक्षित गर्न सकिएन।');
      if (msg.startsWith('[CREDIT_LIMIT_EXCEEDED]')) {
        setCreditLimitWarning(msg.replace('[CREDIT_LIMIT_EXCEEDED]', '').trim());
      } else {
        setFormError(msg);
      }
    }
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
      const msg =
        err instanceof Error
          ? err.message
          : tx(language, 'Failed to convert quotation.', 'कोटेसनलाई बीजकमा रूपान्तरण गर्न सकिएन।');
      if (msg.startsWith('[CREDIT_LIMIT_EXCEEDED]')) {
        setConvertCreditWarn(msg.replace('[CREDIT_LIMIT_EXCEEDED]', '').trim());
      } else {
        setConvertError(msg);
      }
    }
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
      setCnError(
        err instanceof Error
          ? err.message
          : tx(language, 'Failed to issue Credit Note.', 'क्रेडिट नोट जारी गर्न सकिएन।')
      );
    }
  };

  const renderStatusText = (inv: TaxInvoice) => {
    if (inv.status === 'REVERSED') return tx(language, 'Reversed via CN', 'क्रेडिट नोटबाट रद्द');
    if (inv.status === 'PARTIALLY_REVERSED') return tx(language, 'Partially Reversed', 'आंशिक फिर्ता');
    return tx(language, 'Issued', 'जारी');
  };

  const remainingForTarget = useMemo(
    () => (creditTarget ? getInvoiceRemainingLineQuantities(creditTarget, state.creditNotes) : {}),
    [creditTarget, state.creditNotes]
  );

  const lastInvoice = state.invoices[0];

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="overflow-x-auto">
          <SegmentedTabs
            value={filter}
            onChange={setFilter}
            ariaLabel={tx(language, 'Invoice filters', 'बीजक फिल्टरहरू')}
            className="w-fit"
            items={[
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
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              id="invoice-search"
              data-kosh-search="true"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tx(language, 'Search bill no, party, PAN...', 'बिल नं., ग्राहक वा PAN खोज्नुहोस्...')}
              aria-label={tx(language, 'Search tax invoices', 'कर बीजक खोज्नुहोस्')}
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700 w-full"
            />
          </div>
          {!readOnlyAuditor && (
            <div className="flex flex-wrap items-center gap-2">
              {lastInvoice && (
                <Button
                  size="sm"
                  variant="subtle"
                  onClick={() => handleRepeatInvoice(lastInvoice)}
                  title={tx(language, `Clone ${lastInvoice.billNo} into composer`, `${lastInvoice.billNo} दोहोर्‍याउनुहोस्`)}
                  className="whitespace-nowrap shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Repeat Last Bill', 'अन्तिम बिल दोहोर्‍याउनुहोस्')}
                </Button>
              )}
              {onCreateQuotation && modeProfile.features.showQuotations && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => openComposer('QUOTATION')}
                  className="whitespace-nowrap shrink-0"
                >
                  <FileCheck2 className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                  {tx(language, 'New Quotation', 'नयाँ कोटेसन')}
                </Button>
              )}
              <Button
                size="sm"
                variant="primary"
                onClick={() => openComposer('INVOICE')}
                className="whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'New Tax Invoice', 'नयाँ कर बीजक')}
              </Button>
            </div>
          )}
        </div>
      </div>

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

      {filter === 'quotations' ? (
        <QuotationsRegister
          quotations={filteredQuotations}
          company={state.company}
          language={language}
          canCreate={Boolean(onCreateQuotation)}
          canConvert={Boolean(onConvertQuotation)}
          canCancel={Boolean(onCancelQuotation)}
          onOpenNewQuotation={() => openComposer('QUOTATION')}
          onOpenConvert={(qt) => {
            setConvertTarget(qt);
            setConvertMode('CASH');
            setConvertError('');
            setConvertCreditWarn('');
          }}
          onCancelQuotation={onCancelQuotation}
          printingQuotation={printingQuotation}
          onSetPrintingQuotation={setPrintingQuotation}
          convertTarget={convertTarget}
          onCloseConvert={() => setConvertTarget(null)}
          convertMode={convertMode}
          onSetConvertMode={setConvertMode}
          convertError={convertError}
          convertCreditWarn={convertCreditWarn}
          onConfirmConvert={handleConfirmConvertQuotation}
        />
      ) : (
        <section
          id="invoices-register-card"
          className={`bg-white border border-slate-200 rounded-lg overflow-hidden ${focusTarget === 'invoices-register-card' ? 'kosh-focus-highlight' : ''}`}
        >
          {filteredInvoices.length === 0 ? (
            <EmptyState
              title={tx(language, 'No invoices match the selected filter.', 'छानिएको फिल्टरमा कुनै कर बीजक भेटिएन।')}
            />
          ) : (
            <div className="p-3 md:p-0">
              <DataTable
                caption={tx(language, 'Tax invoices register', 'कर बीजक रजिष्टर')}
                rows={filteredInvoices}
                rowKey={(inv) => inv.id}
                columns={[
                  {
                    key: 'billNo',
                    header: tx(language, 'Bill No', 'बिल नं.'),
                    primary: true,
                    cell: (inv) => (
                      <span className="font-mono font-medium text-slate-900 whitespace-nowrap">
                        {inv.billNo}
                      </span>
                    ),
                  },
                  {
                    key: 'date',
                    header: tx(language, 'Date (BS / AD)', 'मिति (बि.सं. / AD)'),
                    muted: true,
                    cell: (inv) => (
                      <div className="whitespace-nowrap">
                        <div>{formatBsDisplay(inv.dateBs)}</div>
                        <div className="font-mono text-xs text-slate-500">{inv.dateAd}</div>
                      </div>
                    ),
                  },
                  {
                    key: 'customer',
                    header: tx(language, 'Customer & PAN', 'ग्राहक र PAN'),
                    cell: (inv) => (
                      <div>
                        <div className="font-medium text-slate-900">{inv.customerName}</div>
                        <div className="text-xs text-slate-500 font-mono">
                          PAN {inv.customerPan || tx(language, 'Retail', 'खुद्रा')} ·{' '}
                          {inv.paymentMode.replace('_', ' ')}
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: 'taxable',
                    header: tx(language, 'Taxable', 'करयोग्य'),
                    align: 'right',
                    numeric: true,
                    hideOnMobile: true,
                    cell: (inv) => formatNpr(inv.taxableAmount, false),
                  },
                  {
                    key: 'vat',
                    header: tx(language, '13% VAT', '१३% भ्याट'),
                    align: 'right',
                    numeric: true,
                    hideOnMobile: true,
                    cell: (inv) => formatNpr(inv.vatAmount, false),
                  },
                  {
                    key: 'total',
                    header: tx(language, 'Total (NPR)', 'कुल जम्मा (रू)'),
                    align: 'right',
                    numeric: true,
                    cell: (inv) => (
                      <span className="font-semibold text-slate-900">
                        {formatNpr(inv.totalAmount, false)}
                      </span>
                    ),
                  },
                  {
                    key: 'status',
                    header: tx(language, 'CBMS / Status', 'CBMS / अवस्था'),
                    cell: (inv) => (
                      <div className="space-y-0.5 whitespace-nowrap">
                        <div>
                          <StatusLabel
                            tone={
                              inv.status === 'REVERSED'
                                ? 'critical'
                                : inv.status === 'PARTIALLY_REVERSED'
                                  ? 'caution'
                                  : 'neutral'
                            }
                            showIcon={inv.status !== 'ISSUED'}
                          >
                            {renderStatusText(inv)}
                          </StatusLabel>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <StatusLabel tone={inv.cbmsStatus === 'SYNCED' ? 'positive' : 'caution'}>
                            {inv.cbmsStatus === 'SYNCED'
                              ? tx(language, 'CBMS Synced', 'CBMS सिंक भयो')
                              : tx(language, 'Queued Offline', 'अफलाइन लाममा')}
                          </StatusLabel>
                          {inv.printCount > 0 && (
                            <span className="text-xs text-slate-500">
                              · {tx(language, 'Prints:', 'प्रिन्ट:')} {inv.printCount}
                            </span>
                          )}
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: 'actions',
                    header: tx(language, 'Actions', 'कार्यहरू'),
                    align: 'right',
                    cell: (inv) => (
                      <div className="inline-flex flex-wrap justify-end items-center gap-1.5 whitespace-nowrap">
                        {!readOnlyAuditor && (
                          <Button
                            size="xs"
                            variant="secondary"
                            onClick={() => handleRepeatInvoice(inv)}
                            aria-label={`Repeat ${inv.billNo}`}
                            title={tx(language, 'Repeat this invoice', 'यो बिल दोहोर्‍याउनुहोस्')}
                          >
                            <Copy className="w-3 h-3" aria-hidden="true" />
                            {tx(language, 'Repeat', 'दोहोर्‍याउनु')}
                          </Button>
                        )}
                        <Button
                          size="xs"
                          variant="secondary"
                          onClick={() => setPrintingInvoice(readOnlyAuditor ? inv : onPrintInvoice(inv.id))}
                          aria-label={`Print ${inv.billNo}`}
                        >
                          <Printer className="w-3 h-3" aria-hidden="true" />
                          {tx(language, 'Print', 'प्रिन्ट')}
                        </Button>
                        {inv.status !== 'REVERSED' && !readOnlyAuditor && (
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => openCreditNoteModal(inv)}
                            aria-label={`Credit Note for ${inv.billNo}`}
                            className="text-rose-700 hover:bg-rose-50 hover:text-rose-800 border border-rose-200"
                          >
                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                            {tx(language, 'Credit Note', 'क्रेडिट नोट')}
                          </Button>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </div>
          )}
        </section>
      )}

      {state.creditNotes.length > 0 && filter !== 'quotations' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              {tx(language, 'Issued Credit Notes (Sales Returns & Cancellations)', 'जारी क्रेडिट नोटहरू (बिक्री फिर्ता र रद्द)')}
            </h3>
          </div>
          <div className="p-3 md:p-0">
            <DataTable
              caption={tx(language, 'Issued credit notes', 'जारी क्रेडिट नोटहरू')}
              rows={state.creditNotes}
              rowKey={(cn) => cn.id}
              columns={[
                {
                  key: 'no',
                  header: tx(language, 'Credit Note No', 'क्रेडिट नोट नं.'),
                  primary: true,
                  cell: (cn) => (
                    <span className="font-mono font-medium text-rose-700">
                      {cn.creditNoteNo}
                      {cn.isPartial && (
                        <span className="ml-1.5 text-xs text-amber-700">
                          {tx(language, '(Partial)', '(आंशिक)')}
                        </span>
                      )}
                    </span>
                  ),
                },
                {
                  key: 'orig',
                  header: tx(language, 'Original Bill', 'मूल बिल नं.'),
                  muted: true,
                  cell: (cn) => <span className="font-mono">{cn.originalBillNo}</span>,
                },
                {
                  key: 'date',
                  header: tx(language, 'Date (BS)', 'मिति (बि.सं.)'),
                  muted: true,
                  cell: (cn) => formatBsDisplay(cn.dateBs),
                },
                {
                  key: 'reason',
                  header: tx(language, 'Reason', 'कारण'),
                  cell: (cn) => (
                    <span>
                      <span className="font-medium">{cn.reasonCode.replace('_', ' ')}</span> —{' '}
                      {cn.reasonDetail}
                    </span>
                  ),
                },
                {
                  key: 'total',
                  header: tx(language, 'Reversed Total (NPR)', 'फिर्ता कुल (रू)'),
                  align: 'right',
                  numeric: true,
                  cell: (cn) => (
                    <span className="font-medium text-rose-700">
                      -{formatNpr(cn.totalAmount, false)}
                    </span>
                  ),
                },
                {
                  key: 'cbms',
                  header: 'CBMS',
                  cell: (cn) => (
                    <StatusLabel tone={cn.cbmsStatus === 'SYNCED' ? 'positive' : 'caution'}>
                      {cn.cbmsStatus === 'SYNCED'
                        ? tx(language, 'Synced', 'सिंक भयो')
                        : tx(language, 'Pending Sync', 'सिंक बाँकी')}
                    </StatusLabel>
                  ),
                },
              ]}
            />
          </div>
        </section>
      )}

      <InvoiceComposerModal
        open={showNewModal}
        onClose={onCloseNewModal}
        state={state}
        language={language}
        customers={customers}
        isPanOnlyCompany={isPanOnlyCompany}
        canCreateQuotation={Boolean(onCreateQuotation)}
        composerMode={composerMode}
        onSetComposerMode={setComposerMode}
        partyId={partyId}
        onSetPartyId={setPartyId}
        dateAd={dateAd}
        onSetDateAd={setDateAd}
        validUntilAd={validUntilAd}
        onSetValidUntilAd={setValidUntilAd}
        quoteNote={quoteNote}
        onSetQuoteNote={setQuoteNote}
        paymentMode={paymentMode}
        onSetPaymentMode={setPaymentMode}
        paymentChannel={paymentChannel}
        onSetPaymentChannel={setPaymentChannel}
        paymentReferenceId={paymentReferenceId}
        onSetPaymentReferenceId={setPaymentReferenceId}
        showCheckoutQr={showCheckoutQr}
        onSetShowCheckoutQr={setShowCheckoutQr}
        salesman={salesman}
        onSetSalesman={setSalesman}
        area={area}
        onSetArea={setArea}
        projectTag={projectTag}
        onSetProjectTag={setProjectTag}
        customFieldValues={customFieldValues}
        onSetCustomFieldValues={setCustomFieldValues}
        lines={lines}
        onSetLines={setLines}
        defaultLine={DEFAULT_LINE}
        liveTotals={liveTotals}
        formError={formError}
        creditLimitWarning={creditLimitWarning}
        onSubmit={(e) => {
          e.preventDefault();
          postInvoiceOrQuote(false);
        }}
        onOverridePost={() => postInvoiceOrQuote(true)}
      />

      <InvoicePrintModal
        invoice={printingInvoice}
        company={state.company}
        state={state}
        customerPhone={state.parties.find((p) => p.id === printingInvoice?.partyId)?.phone}
        language={language}
        defaultFormat={state.company.defaultPrintFormat ?? 'a4'}
        onClose={() => setPrintingInvoice(null)}
      />

      <CreditNoteModal
        target={creditTarget}
        onClose={() => setCreditTarget(null)}
        language={language}
        remainingForTarget={remainingForTarget}
        cnQuantities={cnQuantities}
        onSetCnQuantities={setCnQuantities}
        cnReasonCode={cnReasonCode}
        onSetCnReasonCode={setCnReasonCode}
        cnReasonDetail={cnReasonDetail}
        onSetCnReasonDetail={setCnReasonDetail}
        cnError={cnError}
        onSubmit={handleSubmitCreditNote}
      />
    </div>
  );
};
