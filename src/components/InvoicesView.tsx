import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Copy, FileCheck2, MessageCircle, Plus, Printer, RotateCcw, Search } from 'lucide-react';
import { formatBsDisplay, formatNpr, resolveActiveDateAd } from '../core/bikramSambat';
import { buildSignedBillSummaryUrl } from '../core/billSummaryLink';
import { getBusinessModeProfile, sanitizeCustomFieldValues } from '../core/customization';
import type { CreateChallanInput, CreateGatePassInput } from '../core/dispatchEngine';
import { tx } from '../core/i18n';
import {
  calculateInvoiceLines,
  CreateInvoiceLineInput,
  getInvoiceRemainingLineQuantities,
} from '../core/irdEngine';
import { runPreFilingChecks } from '../core/ird/preFilingChecks';
import { parseStrictAmount } from '../core/money';
import { GuideTopicId } from '../core/navigation';
import { runPreIssueValidators } from '../core/plugins/harness';
import { isReadOnlyRole, StaffRole } from '../core/security';
import { buildInvoiceShareMessage, buildWhatsAppShareUrl } from '../core/shareTemplates';
import {
  CreditNote,
  DeliveryChallan,
  DeliveryInfo,
  GatePass,
  InventoryItem,
  KoshLedgerState,
  Language,
  Party,
  PaymentChannel,
  ProformaQuotation,
  TaxInvoice,
} from '../core/types';
import type { QuickSkuInput } from './shared/QuickCreateSkuModal';
import { HowItWorksLink } from './HowItWorksLink';
import { PreFilingBadge } from './compliance/PreFilingBadge';
import { CreditNoteModal } from './invoices/CreditNoteModal';
import { InvoiceComposerModal } from './invoices/InvoiceComposerModal';
import { InvoicePrintModal } from './invoices/InvoicePrintModal';
import { QuotationsRegister } from './invoices/QuotationsRegister';
import { Button, DataTable, EmptyState, SegmentedTabs, Skeleton, StatusLabel, TextField } from './ui';

const DispatchRegister = lazy(() =>
  import('./invoices/DispatchRegister').then((m) => ({ default: m.DispatchRegister }))
);
const DispatchPrintModal = lazy(() =>
  import('./invoices/DispatchPrintModal').then((m) => ({ default: m.DispatchPrintModal }))
);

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
    isAbbreviatedTaxInvoice?: boolean;
    dispatchGodownId?: string;
    deliveryInfo?: DeliveryInfo;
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
  onIssueChallan?: (input: Omit<CreateChallanInput, 'actor' | 'timestampIso'>) => DeliveryChallan | void;
  onIssueChallanFromInvoice?: (invoice: TaxInvoice) => DeliveryChallan | void;
  onUpdateChallanStatus?: (input: {
    challanId: string;
    status: DeliveryChallan['status'];
    receivedByName?: string;
    receivedNote?: string;
  }) => void;
  onIssueGatePass?: (input: Omit<CreateGatePassInput, 'actor' | 'timestampIso'>) => GatePass | void;
  onUpdateGatePassStatus?: (input: {
    gatePassId: string;
    status: GatePass['status'];
    securityRemark?: string;
  }) => void;
  onAddParty?: (party: Omit<Party, 'id'>) => Party;
  onAddSku?: (input: QuickSkuInput) => InventoryItem;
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
  onIssueChallan,
  onIssueChallanFromInvoice,
  onUpdateChallanStatus,
  onIssueGatePass,
  onUpdateGatePassStatus,
  onAddParty,
  onAddSku,
}) => {
  const readOnlyAuditor = isReadOnlyRole(activeStaffRole);
  const preFilingIssuesByInvoice = useMemo(
    () => runPreFilingChecks(state).issuesByInvoiceId,
    [state]
  );
  const modeProfile = getBusinessModeProfile(state.company.businessMode);
  const [filter, setFilter] = useState<
    'all' | 'issued' | 'reversed' | 'pending' | 'quotations' | 'dispatch'
  >('all');
  const [search, setSearch] = useState('');
  const [composerMode, setComposerMode] = useState<'INVOICE' | 'QUOTATION'>('INVOICE');

  const activeDateAd = resolveActiveDateAd(state.company.activeDateAd);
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
  const [dispatchGodownId, setDispatchGodownId] = useState('');
  const [deliveryInfo, setDeliveryInfo] = useState<DeliveryInfo>({});
  const [isAbbreviatedTaxInvoice, setIsAbbreviatedTaxInvoice] = useState(false);
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, string>>({});
  const [lines, setLines] = useState<CreateInvoiceLineInput[]>([{ ...DEFAULT_LINE }]);
  const [formError, setFormError] = useState('');
  const [creditLimitWarning, setCreditLimitWarning] = useState('');

  const [printingInvoice, setPrintingInvoice] = useState<TaxInvoice | null>(null);
  const [printingQuotation, setPrintingQuotation] = useState<ProformaQuotation | null>(null);
  const [quickChallan, setQuickChallan] = useState<DeliveryChallan | null>(null);
  const [quickGatePass, setQuickGatePass] = useState<GatePass | null>(null);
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

  const preIssueFindings = useMemo(() => {
    if (composerMode !== 'INVOICE' || !liveTotals) return [];
    const buyer = customers.find((p) => p.id === partyId);
    const findings = runPreIssueValidators(state, {
      fiscalYear: state.company.fiscalYear,
      paymentMode,
      taxableAmount: liveTotals.taxableAmount,
      vatAmount: liveTotals.vatAmount,
      totalAmount: liveTotals.totalAmount,
      buyerPan: buyer?.panVatNo ?? '',
      itemCount: lines.length,
    });
    return isAbbreviatedTaxInvoice
      ? findings.filter((f) => f.code !== 'PRE-PAN-REQ')
      : findings;
  }, [composerMode, liveTotals, customers, partyId, state, paymentMode, lines.length, isAbbreviatedTaxInvoice]);

  const preIssueBlocked = preIssueFindings.some((f) => f.severity === 'BLOCK');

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
    if (composerMode === 'INVOICE' && preIssueBlocked) {
      const firstBlock = preIssueFindings.find((f) => f.severity === 'BLOCK');
      setFormError(
        firstBlock
          ? `${firstBlock.title} (${firstBlock.pluginId})`
          : tx(language, 'Blocked by active pre-issue validator pack.', 'सक्रिय नियम प्याकद्वारा रोकियो।')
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
          ...(isAbbreviatedTaxInvoice ? { isAbbreviatedTaxInvoice: true } : {}),
          ...(dispatchGodownId ? { dispatchGodownId } : {}),
          ...(deliveryInfo.vehicleNo ||
          deliveryInfo.driverName ||
          deliveryInfo.driverPhone ||
          deliveryInfo.transporterName ||
          deliveryInfo.destinationAddress ||
          deliveryInfo.packageCount
            ? { deliveryInfo }
            : {}),
          customFields: sanitizeCustomFieldValues(customFieldValues),
        });
      }
      setLines([{ ...DEFAULT_LINE }]);
      setPaymentReferenceId('');
      setSalesman('');
      setArea('');
      setProjectTag('');
      setDispatchGodownId('');
      setDeliveryInfo({});
      setIsAbbreviatedTaxInvoice(false);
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
        <SegmentedTabs
          value={filter}
          onChange={setFilter}
          ariaLabel={tx(language, 'Invoice filters', 'बीजक फिल्टरहरू')}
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
            {
              id: 'dispatch',
              label: tx(
                language,
                `Dispatch (${(state.challans ?? []).length + (state.gatePasses ?? []).length})`,
                `चलानी / गेटपास (${(state.challans ?? []).length + (state.gatePasses ?? []).length})`
              ),
            },
          ]}
        />

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none z-10"
              aria-hidden="true"
            />
            <TextField
              id="invoice-search"
              label={tx(language, 'Search tax invoices', 'कर बीजक खोज्नुहोस्')}
              hideLabel
              data-kosh-search="true"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tx(language, 'Search bill no, party, PAN...', 'बिल नं., ग्राहक वा PAN खोज्नुहोस्...')}
              className="min-h-9 pl-9 pr-3 py-1.5 text-xs"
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
        <p className="text-xs text-ink-secondary">
          {filter === 'quotations'
            ? tx(
                language,
                'Proforma Quotations are non-posting estimates — zero stock deduction or VAT entry occurs until you convert to a Tax Invoice.',
                'प्रोफर्मा कोटेसन अनुमानित दर मात्र हो — कर बीजकमा रूपान्तरण नगर्दासम्म स्टक वा भ्याट खातामा असर पर्दैन।'
              )
            : filter === 'dispatch'
              ? tx(
                  language,
                  'Delivery Challans (DC) and Gate Passes (GP) track physical goods dispatch, vehicles, drivers, and receiver acknowledgements without altering tax ledger totals.',
                  'डेलिभरी चलानी (DC) र गेटपास (GP) ले सामानको भौतिक निकासी, गाडी, चालक र बुझ्ने व्यक्तिको विवरण सुरक्षित राख्छ।'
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

      {filter === 'dispatch' ? (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <DispatchRegister
            state={state}
            language={language}
            readOnlyAuditor={readOnlyAuditor}
            onCreateChallan={onIssueChallan}
            onUpdateChallanStatus={onUpdateChallanStatus}
            onCreateGatePass={onIssueGatePass}
            onUpdateGatePassStatus={onUpdateGatePassStatus}
          />
        </Suspense>
      ) : filter === 'quotations' ? (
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
          className={`bg-surface-panel border border-border-hairline rounded-lg overflow-hidden ${focusTarget === 'invoices-register-card' ? 'kosh-focus-highlight' : ''}`}
        >
          {filteredInvoices.length === 0 ? (
            <EmptyState
              title={tx(language, 'No invoices match the selected filter.', 'छानिएको फिल्टरमा कुनै कर बीजक भेटिएन।')}
            />
          ) : (
            <div className="p-3 md:p-0">
              <DataTable
                size="xs"
                caption={tx(language, 'Tax invoices register', 'कर बीजक रजिष्टर')}
                rows={filteredInvoices}
                rowKey={(inv) => inv.id}
                columns={[
                  {
                    key: 'billNo',
                    header: tx(language, 'Bill No', 'बिल नं.'),
                    primary: true,
                    cell: (inv) => (
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-medium text-ink-primary whitespace-nowrap">
                            {inv.billNo}
                          </span>
                          <PreFilingBadge issues={preFilingIssuesByInvoice[inv.id]} language={language} />
                        </div>
                        {(inv.challanNo || inv.gatePassNo) && (
                          <div className="text-xs font-mono text-teal-700 dark:text-teal-400 whitespace-nowrap">
                            {[inv.challanNo, inv.gatePassNo].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </div>
                    ),
                  },
                  {
                    key: 'date',
                    header: tx(language, 'Date (BS / AD)', 'मिति (बि.सं. / AD)'),
                    muted: true,
                    cell: (inv) => (
                      <div className="whitespace-nowrap">
                        <div>{formatBsDisplay(inv.dateBs, language)}</div>
                        <div className="font-mono text-xs text-ink-muted">{inv.dateAd}</div>
                      </div>
                    ),
                  },
                  {
                    key: 'customer',
                    header: tx(language, 'Customer & PAN', 'ग्राहक र PAN'),
                    cell: (inv) => (
                      <div className="min-w-[140px] max-w-[210px]">
                        <div className="font-medium text-ink-primary truncate">{inv.customerName}</div>
                        <div className="text-xs text-ink-muted font-mono whitespace-nowrap">
                          PAN {inv.customerPan || tx(language, 'Retail', 'खुद्रा')} ·{' '}
                          <span
                            className={`transition-colors duration-200 ${
                              inv.paymentMode === 'UDHARO_CREDIT'
                                ? 'text-status-caution font-medium'
                                : inv.paymentMode === 'CASH'
                                  ? 'text-status-positive font-medium'
                                  : 'text-teal-700 dark:text-teal-400 font-medium'
                            }`}
                          >
                            {inv.paymentMode === 'CASH'
                              ? tx(language, 'Cash', 'नगद')
                              : inv.paymentMode === 'BANK_QR'
                                ? tx(language, 'Bank / QR', 'बैंक / QR')
                                : inv.paymentMode === 'SPLIT'
                                  ? tx(language, 'Split', 'विभाजित')
                                  : tx(language, 'Udharo', 'उधारो')}
                          </span>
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
                    cell: (inv) => formatNpr(inv.taxableAmount, false, language),
                  },
                  {
                    key: 'vat',
                    header: tx(language, '13% VAT', '१३% भ्याट'),
                    align: 'right',
                    numeric: true,
                    hideOnMobile: true,
                    cell: (inv) => formatNpr(inv.vatAmount, false, language),
                  },
                  {
                    key: 'total',
                    header: tx(language, 'Total (NPR)', 'कुल जम्मा (रु)'),
                    align: 'right',
                    numeric: true,
                    cell: (inv) => (
                      <span className="font-semibold text-ink-primary">
                        {formatNpr(inv.totalAmount, false, language)}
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
                            pulse={inv.status === 'PARTIALLY_REVERSED'}
                            transitionKey={inv.status}
                          >
                            {renderStatusText(inv)}
                          </StatusLabel>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <StatusLabel
                            tone={inv.cbmsStatus === 'SYNCED' ? 'positive' : 'caution'}
                            pulse={inv.cbmsStatus !== 'SYNCED'}
                            transitionKey={inv.cbmsStatus}
                          >
                            {inv.cbmsStatus === 'SYNCED'
                              ? tx(language, 'CBMS Synced', 'CBMS सिंक भयो')
                              : tx(language, 'Queued Offline', 'अफलाइन लाममा')}
                          </StatusLabel>
                          {inv.printCount > 0 && (
                            <span className="text-xs text-ink-muted">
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
                      <div className="inline-flex flex-nowrap justify-end items-center gap-1 whitespace-nowrap">
                        {!readOnlyAuditor && (
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => handleRepeatInvoice(inv)}
                            aria-label={`Repeat ${inv.billNo}`}
                            title={tx(language, 'Repeat this invoice', 'यो बिल दोहोर्‍याउनुहोस्')}
                            className="px-1.5"
                          >
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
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
                        {(() => {
                          const buyer = state.parties.find((p) => p.id === inv.partyId);
                          const billSummaryUrl = buildSignedBillSummaryUrl(state.company, inv);
                          const msg = buildInvoiceShareMessage(state, inv, language, { billSummaryUrl });
                          return (
                            <a
                              href={buildWhatsAppShareUrl(buyer?.phone, msg)}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`WhatsApp ${inv.billNo}`}
                              title={tx(language, 'Share bill & summary link on WhatsApp', 'WhatsApp मा बिल पठाउनुहोस्')}
                              className="inline-flex items-center justify-center min-h-7 px-2 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-surface-panel border border-status-positive-border/60 rounded-md hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
                            >
                              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            </a>
                          );
                        })()}
                        {inv.status !== 'REVERSED' && !readOnlyAuditor && (
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => openCreditNoteModal(inv)}
                            aria-label={`Credit Note for ${inv.billNo}`}
                            title={tx(language, 'Issue Credit Note / Sales Return', 'क्रेडिट नोट जारी गर्नुहोस्')}
                            className="px-1.5 text-status-critical hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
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

      {state.creditNotes.length > 0 && filter !== 'quotations' && filter !== 'dispatch' && (
        <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border-hairline">
            <h3 className="text-sm font-semibold text-ink-primary">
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
                    <span className="font-mono font-medium text-status-critical">
                      {cn.creditNoteNo}
                      {cn.isPartial && (
                        <span className="ml-1.5 text-xs text-status-caution">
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
                  cell: (cn) => formatBsDisplay(cn.dateBs, language),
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
                  header: tx(language, 'Reversed Total (NPR)', 'फिर्ता कुल (रु)'),
                  align: 'right',
                  numeric: true,
                  cell: (cn) => (
                    <span className="font-medium text-status-critical">
                      -{formatNpr(cn.totalAmount, false, language)}
                    </span>
                  ),
                },
                {
                  key: 'cbms',
                  header: 'CBMS',
                  cell: (cn) => (
                    <StatusLabel
                      tone={cn.cbmsStatus === 'SYNCED' ? 'positive' : 'caution'}
                      pulse={cn.cbmsStatus !== 'SYNCED'}
                      transitionKey={cn.cbmsStatus}
                    >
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
        dispatchGodownId={dispatchGodownId}
        onSetDispatchGodownId={setDispatchGodownId}
        deliveryInfo={deliveryInfo}
        onSetDeliveryInfo={setDeliveryInfo}
        isAbbreviatedTaxInvoice={isAbbreviatedTaxInvoice}
        onSetIsAbbreviatedTaxInvoice={setIsAbbreviatedTaxInvoice}
        customFieldValues={customFieldValues}
        onSetCustomFieldValues={setCustomFieldValues}
        lines={lines}
        onSetLines={setLines}
        defaultLine={DEFAULT_LINE}
        liveTotals={liveTotals}
        preIssueFindings={preIssueFindings}
        formError={formError}
        creditLimitWarning={creditLimitWarning}
        onSubmit={(e) => {
          e.preventDefault();
          postInvoiceOrQuote(false);
        }}
        onAddParty={onAddParty}
        onAddSku={onAddSku}
        onOverridePost={() => postInvoiceOrQuote(true)}
      />

      <InvoicePrintModal
        invoice={
          printingInvoice
            ? state.invoices.find((i) => i.id === printingInvoice.id) ?? printingInvoice
            : null
        }
        company={state.company}
        state={state}
        customerPhone={state.parties.find((p) => p.id === printingInvoice?.partyId)?.phone}
        language={language}
        defaultFormat={state.company.defaultPrintFormat ?? 'a4'}
        onClose={() => setPrintingInvoice(null)}
        onIssueChallan={
          !readOnlyAuditor && onIssueChallanFromInvoice
            ? (inv) => {
                const created = onIssueChallanFromInvoice(inv);
                if (created) {
                  setPrintingInvoice(null);
                  setQuickChallan(created);
                }
              }
            : undefined
        }
        onIssueGatePass={
          !readOnlyAuditor && onIssueGatePass
            ? (inv) => {
                const linkedChallan = inv.challanNo
                  ? (state.challans ?? []).find((c) => c.challanNo === inv.challanNo)
                  : undefined;
                const created = onIssueGatePass({
                  dateAd: activeDateAd,
                  purpose: 'SALES_DISPATCH',
                  returnable: false,
                  linkedChallanId: linkedChallan?.id,
                  linkedInvoiceId: inv.id,
                  partyName: inv.customerName,
                  fromGodownId: inv.dispatchGodownId,
                  destination: inv.deliveryInfo?.destinationAddress || inv.customerAddress || inv.customerName,
                  vehicleNo: inv.deliveryInfo?.vehicleNo,
                  driverName: inv.deliveryInfo?.driverName,
                  driverPhone: inv.deliveryInfo?.driverPhone,
                  totalPackages: inv.deliveryInfo?.packageCount,
                  lines: inv.lines.map((l) => ({
                    itemCode: l.itemCode,
                    description: l.description,
                    unit: l.unit,
                    quantity: l.quantity,
                  })),
                });
                if (created) {
                  setPrintingInvoice(null);
                  setQuickGatePass(created);
                }
              }
            : undefined
        }
      />

      {(quickChallan || quickGatePass) && (
        <Suspense fallback={null}>
          <DispatchPrintModal
            challan={quickChallan}
            gatePass={quickGatePass}
            company={state.company}
            language={language}
            onClose={() => {
              setQuickChallan(null);
              setQuickGatePass(null);
            }}
          />
        </Suspense>
      )}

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
        priorCreditNotes={state.creditNotes}
        onSubmit={handleSubmitCreditNote}
      />
    </div>
  );
};
