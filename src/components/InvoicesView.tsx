import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Printer, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import {
  calculateInvoiceLines,
  CreateInvoiceLineInput,
  getInvoicePrintLabel,
  getInvoiceRemainingLineQuantities,
} from '../core/irdEngine';
import { CreditNote, KoshLedgerState, Language, TaxInvoice } from '../core/types';
import { GuideTopicId } from '../core/navigation';
import { HowItWorksLink } from './HowItWorksLink';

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
  onIssueCreditNote,
  onPrintInvoice,
}) => {
  const [filter, setFilter] = useState<'all' | 'issued' | 'reversed' | 'pending'>('all');
  const [search, setSearch] = useState('');

  // New Invoice form state
  const activeDateAd = state.company.activeDateAd ?? '2026-12-17';
  const [dateAd, setDateAd] = useState(activeDateAd);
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
  const [printFormat, setPrintFormat] = useState<'a4' | 'thermal'>('a4');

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

  const postInvoiceWithOverride = (allowOverride: boolean) => {
    setFormError('');
    setCreditLimitWarning('');
    if (!partyId) {
      setFormError('Please select a customer.');
      return;
    }
    if (lines.some((l) => !l.description.trim() || l.quantity <= 0 || l.unitPrice <= 0)) {
      setFormError('Every line item requires a description, positive quantity, and unit rate.');
      return;
    }
    try {
      onCreateInvoice({ dateAd, partyId, paymentMode, lines, allowCreditLimitOverride: allowOverride });
      setLines([{ ...DEFAULT_LINE }]);
      setCreditLimitWarning('');
      onCloseNewModal();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to post invoice.';
      if (msg.startsWith('[CREDIT_LIMIT_EXCEEDED]')) {
        setCreditLimitWarning(msg.replace('[CREDIT_LIMIT_EXCEEDED]', '').trim());
      } else {
        setFormError(msg);
      }
    }
  };

  const handleSubmitInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    postInvoiceWithOverride(false);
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
      setCnError('IRD requires a mandatory reason note before issuing a Credit Note.');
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
      setCnError(err instanceof Error ? err.message : 'Failed to issue Credit Note.');
    }
  };

  const renderStatusText = (inv: TaxInvoice) => {
    if (inv.status === 'REVERSED') return 'Reversed via CN';
    if (inv.status === 'PARTIALLY_REVERSED') return 'Partially Reversed';
    return 'Issued';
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
              { id: 'all', label: 'All Bills' },
              { id: 'issued', label: 'Issued' },
              { id: 'reversed', label: 'Reversed / CN' },
              { id: 'pending', label: 'Pending CBMS' },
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
              placeholder="Search bill no, party, PAN..."
              aria-label="Search tax invoices"
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700 w-full sm:w-56"
            />
          </div>
          <button
            type="button"
            onClick={onOpenNewModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            New Tax Invoice
          </button>
        </div>
      </div>

      {/* Immutability Notice & Guide Link */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">
          IRD Electronic Billing Rule: Posted tax invoices cannot be edited or deleted. Use <span className="font-medium text-slate-900">Credit Note</span> for full reversals or partial item returns.
        </p>
        {onOpenGuide && (
          <HowItWorksLink topic="sales" language={language} onOpenGuide={onOpenGuide} />
        )}
      </div>

      {/* Invoices List */}
      <section
        id="invoices-register-card"
        className={`bg-white border border-slate-200 rounded-lg overflow-hidden ${focusTarget === 'invoices-register-card' ? 'kosh-focus-highlight' : ''}`}
      >
        {filteredInvoices.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-600">No invoices match the selected filter.</p>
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
                        {inv.status !== 'ISSUED' ? renderStatusText(inv) : inv.cbmsStatus === 'SYNCED' ? 'CBMS Synced' : 'Queued Offline'}
                      </p>
                    </div>
                  </div>
                  <div className="text-slate-700">
                    <p className="font-medium truncate">{inv.customerName}</p>
                    <p className="text-[11px] text-slate-500 font-mono">
                      PAN {inv.customerPan || 'Retail'} · VAT {formatNpr(inv.vatAmount, false)}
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
                      Print
                    </button>
                    {inv.status !== 'REVERSED' && (
                      <button
                        type="button"
                        onClick={() => openCreditNoteModal(inv)}
                        aria-label={`Credit Note for ${inv.billNo}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded hover:bg-red-50"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        Credit Note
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
                    <th className="py-3 px-4">Bill No</th>
                    <th className="py-3 px-4">Date (BS / AD)</th>
                    <th className="py-3 px-4">Customer & PAN</th>
                    <th className="py-3 px-4 text-right">Taxable</th>
                    <th className="py-3 px-4 text-right">13% VAT</th>
                    <th className="py-3 px-4 text-right">Total (NPR)</th>
                    <th className="py-3 px-4">CBMS / Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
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
                          PAN {inv.customerPan || 'Retail'} · {inv.paymentMode.replace('_', ' ')}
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
                          {inv.cbmsStatus === 'SYNCED' ? 'CBMS Synced' : 'Queued Offline'}
                          {inv.printCount > 0 ? ` · Prints: ${inv.printCount}` : ''}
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
                            Print
                          </button>
                          {inv.status !== 'REVERSED' && (
                            <button
                              type="button"
                              onClick={() => openCreditNoteModal(inv)}
                              aria-label={`Credit Note for ${inv.billNo}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-white border border-red-200 rounded hover:bg-red-50"
                            >
                              <RotateCcw className="w-3 h-3" aria-hidden="true" />
                              Credit Note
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

      {/* Credit Notes History */}
      {state.creditNotes.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Issued Credit Notes (Sales Returns & Cancellations)</h3>
          </div>
          <div className="md:hidden divide-y divide-slate-100">
            {state.creditNotes.map((cn) => (
              <div key={cn.id} className="p-4 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-red-700">
                    {cn.creditNoteNo} {cn.isPartial ? '(Partial)' : ''}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-red-700">-{formatNpr(cn.totalAmount, false)}</span>
                </div>
                <p className="text-slate-700">Against {cn.originalBillNo} · {formatBsDisplay(cn.dateBs)}</p>
                <p className="text-slate-500">{cn.reasonCode.replace('_', ' ')} — {cn.reasonDetail}</p>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Credit Note No</th>
                  <th className="py-2.5 px-4">Original Bill</th>
                  <th className="py-2.5 px-4">Date (BS)</th>
                  <th className="py-2.5 px-4">Reason</th>
                  <th className="py-2.5 px-4 text-right">Reversed Total (NPR)</th>
                  <th className="py-2.5 px-4">CBMS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {state.creditNotes.map((cn) => (
                  <tr key={cn.id}>
                    <td className="py-2.5 px-4 font-mono font-medium text-red-700">
                      {cn.creditNoteNo}
                      {cn.isPartial ? <span className="ml-1.5 text-[11px] text-amber-700">(Partial)</span> : null}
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
                        {cn.cbmsStatus === 'SYNCED' ? 'Synced' : 'Pending Sync'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* New Tax Invoice Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-labelledby="new-invoice-title">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 id="new-invoice-title" className="text-base font-semibold text-slate-900">
                  Issue IRD Tax Invoice
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">Sequential FY numbering with Multi-UoM & automatic 13% VAT</p>
              </div>
              <button
                type="button"
                onClick={onCloseNewModal}
                aria-label="Close new invoice dialog"
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitInvoice} className="p-6 overflow-y-auto space-y-5">
              {formError && (
                <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md">
                  {formError}
                </div>
              )}
              {creditLimitWarning && (
                <div className="p-3 text-xs text-amber-950 bg-amber-50 border border-amber-300 rounded-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <p className="font-semibold">Credit Limit Warning</p>
                    <p className="mt-0.5 text-amber-900">{creditLimitWarning}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => postInvoiceWithOverride(true)}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-amber-700 rounded hover:bg-amber-800 whitespace-nowrap shrink-0"
                  >
                    Proceed Override & Post
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="inv-customer" className="block text-xs font-medium text-slate-700 mb-1">
                    Customer Party
                  </label>
                  <select
                    id="inv-customer"
                    value={partyId}
                    onChange={(e) => setPartyId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.panVatNo ? `(PAN ${c.panVatNo})` : '(Retail)'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="inv-date" className="block text-xs font-medium text-slate-700 mb-1">
                    Invoice Date (AD)
                  </label>
                  <input
                    id="inv-date"
                    type="date"
                    value={dateAd}
                    onChange={(e) => setDateAd(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700 font-mono"
                  />
                </div>

                <div>
                  <label htmlFor="inv-mode" className="block text-xs font-medium text-slate-700 mb-1">
                    Payment Mode
                  </label>
                  <select
                    id="inv-mode"
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as TaxInvoice['paymentMode'])}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  >
                    <option value="UDHARO_CREDIT">Udharo (Credit Ledger)</option>
                    <option value="CASH">Cash</option>
                    <option value="BANK_QR">Bank / Fonepay QR</option>
                  </select>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-800">Line Items</h3>
                  <button
                    type="button"
                    onClick={() => setLines([...lines, { ...DEFAULT_LINE, itemCode: `SKU-0${lines.length + 1}` }])}
                    className="text-xs font-medium text-teal-700 hover:text-teal-800"
                  >
                    + Add Line Item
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
                              Inventory SKU / Custom Item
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
                              <option value="">Custom Item / Service</option>
                              {state.inventory.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.sku} · {item.name} ({item.stockQty} {item.unit})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label htmlFor={`line-desc-${idx}`} className="sr-only">
                              Item Description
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
                              placeholder="e.g. Basmati Rice 25kg"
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
                              Qty ({line.unit})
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
                            Rate (NPR)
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
                            Discount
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
                            Exempt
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
                    Double-entry journal voucher posts automatically upon saving.
                  </p>
                  <div className="w-full sm:w-64 space-y-1.5 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Taxable Amount</span>
                      <span className="font-mono tabular-nums">{formatNpr(liveTotals.taxableAmount)}</span>
                    </div>
                    {liveTotals.nonTaxableAmount > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>VAT Exempt</span>
                        <span className="font-mono tabular-nums">{formatNpr(liveTotals.nonTaxableAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-600">
                      <span>VAT (13%)</span>
                      <span className="font-mono tabular-nums">{formatNpr(liveTotals.vatAmount)}</span>
                    </div>
                    <div className="flex justify-between text-sm font-semibold text-slate-900 border-t border-slate-200 pt-1.5">
                      <span>Grand Total</span>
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
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  Post Tax Invoice
                </button>
              </div>
            </form>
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
            {/* Format Switcher (hidden in print) */}
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 no-print">
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded text-[11px]">
                <button
                  type="button"
                  onClick={() => setPrintFormat('a4')}
                  className={`px-2.5 py-1 rounded font-medium ${printFormat === 'a4' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
                >
                  A4 IRD Tax Invoice
                </button>
                <button
                  type="button"
                  onClick={() => setPrintFormat('thermal')}
                  className={`px-2.5 py-1 rounded font-medium ${printFormat === 'thermal' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
                >
                  80mm Thermal POS
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPrintingInvoice(null)}
                aria-label="Close print preview"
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
                    <p className="text-slate-500">Buyer Details</p>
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
                      <th className="py-2 px-3">Particulars</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                      <th className="py-2 px-3 text-right">Rate</th>
                      <th className="py-2 px-3 text-right">VAT</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {printingInvoice.lines.map((line, i) => (
                      <tr key={line.id}>
                        <td className="py-2 px-3 font-mono">{i + 1}</td>
                        <td className="py-2 px-3">{line.description}</td>
                        <td className="py-2 px-3 text-right font-mono">{line.quantity} {line.unit}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNpr(line.unitPrice, false)}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{line.isVatExempt ? 'Exempt' : formatNpr(line.vatAmount, false)}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">{formatNpr(line.lineTotal, false)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="flex justify-end">
                  <div className="w-64 space-y-1 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Taxable Value</span>
                      <span className="font-mono tabular-nums">{formatNpr(printingInvoice.taxableAmount)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>13% VAT</span>
                      <span className="font-mono tabular-nums">{formatNpr(printingInvoice.vatAmount)}</span>
                    </div>
                    <div className="flex justify-between font-semibold text-sm text-slate-900 border-t border-slate-200 pt-1.5">
                      <span>Net Total</span>
                      <span className="font-mono tabular-nums">{formatNpr(printingInvoice.totalAmount)}</span>
                    </div>
                  </div>
                </div>
              </>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-slate-200 text-xs text-slate-500 no-print">
              <span>Print count recorded in audit log: #{printingInvoice.printCount}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  Print {printFormat === 'thermal' ? '80mm' : 'A4'}
                </button>
                <button
                  type="button"
                  onClick={() => setPrintingInvoice(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  Close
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
                Issue Credit Note for {creditTarget.billNo}
              </h2>
              <button
                type="button"
                onClick={() => setCreditTarget(null)}
                aria-label="Close credit note dialog"
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Customer: <span className="font-medium text-slate-900">{creditTarget.customerName}</span>. Adjust return quantities below for partial returns or keep full quantities to reverse the whole bill.
            </p>

            {cnError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">
                {cnError}
              </div>
            )}

            <form onSubmit={handleSubmitCreditNote} className="space-y-4">
              <div className="border border-slate-200 rounded-md divide-y divide-slate-100 text-xs">
                <div className="px-3 py-2 bg-slate-50 flex items-center justify-between font-medium text-slate-600">
                  <span>Line Item (Remaining Returnable)</span>
                  <button
                    type="button"
                    onClick={() => setCnQuantities(remainingForTarget)}
                    className="text-[11px] text-teal-700 hover:underline"
                  >
                    Reset Full Qty
                  </button>
                </div>
                {creditTarget.lines.map((line) => {
                  const maxRem = remainingForTarget[line.id] ?? 0;
                  return (
                    <div key={line.id} className="px-3 py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">{line.description}</p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          Remaining: {maxRem} {line.unit} @ {formatNpr(line.unitPrice, false)}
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
                  IRD Reason Code
                </label>
                <select
                  id="cn-reason-code"
                  value={cnReasonCode}
                  onChange={(e) => setCnReasonCode(e.target.value as CreditNote['reasonCode'])}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                >
                  <option value="DAMAGED_GOODS">Damaged Goods Returned</option>
                  <option value="GOODS_RETURNED">Customer Sales Return</option>
                  <option value="BILLING_ERROR">Billing / PAN Entry Error</option>
                  <option value="PRICE_ADJUSTMENT">Rate / Price Adjustment</option>
                </select>
              </div>

              <div>
                <label htmlFor="cn-reason-detail" className="block text-xs font-medium text-slate-700 mb-1">
                  Mandatory Reason Details
                </label>
                <textarea
                  id="cn-reason-detail"
                  rows={2}
                  value={cnReasonDetail}
                  onChange={(e) => setCnReasonDetail(e.target.value)}
                  placeholder="Specify exact reason for IRD audit trail..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreditTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-red-700 rounded-md hover:bg-red-800"
                >
                  Issue Credit Note
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
