import React, { useMemo, useState } from 'react';
import { PackageCheck, Plus, Receipt, Trash2, XCircle } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { getGodownList } from '../../core/irdEngine';
import { parseStrictAmount } from '../../core/money';
import type { CreatePoLineInput } from '../../core/procurementEngine';
import type {
  GrnRecord,
  KoshLedgerState,
  Language,
  PurchaseOrder,
  TdsCategoryCode,
} from '../../core/types';
import { DataTable, DualDateField, Modal } from '../ui';

interface PurchaseOrdersPanelProps {
  state: KoshLedgerState;
  language: Language;
  onCreatePo: (input: {
    dateAd: string;
    expectedDateAd?: string;
    partyId: string;
    lines: CreatePoLineInput[];
    note?: string;
  }) => void;
  onReceiveGrn: (input: {
    poId: string;
    dateAd: string;
    quantitiesByLineId: Record<string, number>;
    note?: string;
  }) => void;
  onConvertGrn: (input: {
    grnId: string;
    dateAd: string;
    supplierInvoiceNo: string;
    hasVatInvoice: boolean;
    tdsCategory: TdsCategoryCode | 'NONE';
    paymentStatus: 'PAID_CASH' | 'PAID_BANK' | 'PAYABLE';
    godownId?: string;
    landedCostAmount?: number;
  }) => void;
  onCancelPo: (poId: string) => void;
}

const EMPTY_PO_LINE: CreatePoLineInput = {
  sku: 'SKU-01',
  description: '',
  unit: 'Pcs',
  orderedQty: 1,
  unitCost: 0,
  isVatApplicable: true,
};

export const PurchaseOrdersPanel: React.FC<PurchaseOrdersPanelProps> = ({
  state,
  language,
  onCreatePo,
  onReceiveGrn,
  onConvertGrn,
  onCancelPo,
}) => {
  const suppliers = useMemo(
    () => state.parties.filter((p) => p.role === 'SUPPLIER' || p.role === 'BOTH'),
    [state.parties]
  );
  const pos = state.purchaseOrders ?? [];
  const grns = state.grnRecords ?? [];
  const activeDateAd = state.company.activeDateAd ?? new Date().toISOString().slice(0, 10);

  const [showNewPo, setShowNewPo] = useState(false);
  const [partyId, setPartyId] = useState(suppliers[0]?.id ?? state.parties[0]?.id ?? '');
  const [dateAd, setDateAd] = useState(activeDateAd);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<CreatePoLineInput[]>([{ ...EMPTY_PO_LINE }]);
  const [formError, setFormError] = useState('');

  const [grnTarget, setGrnTarget] = useState<PurchaseOrder | null>(null);
  const [grnQtys, setGrnQtys] = useState<Record<string, number>>({});
  const [grnDateAd, setGrnDateAd] = useState(activeDateAd);

  const godowns = useMemo(() => getGodownList(state), [state]);
  const [billTarget, setBillTarget] = useState<GrnRecord | null>(null);
  const [billNo, setBillNo] = useState('');
  const [billVat, setBillVat] = useState(true);
  const [billTds, setBillTds] = useState<TdsCategoryCode | 'NONE'>('NONE');
  const [billPay, setBillPay] = useState<'PAID_CASH' | 'PAID_BANK' | 'PAYABLE'>('PAYABLE');
  const [billGodownId, setBillGodownId] = useState('');
  const [billLandedCost, setBillLandedCost] = useState('0');

  const handleSubmitPo = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    try {
      onCreatePo({ dateAd, partyId, lines, note });
      setShowNewPo(false);
      setLines([{ ...EMPTY_PO_LINE }]);
      setNote('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not create PO.');
    }
  };

  const openGrnModal = (po: PurchaseOrder) => {
    const initial: Record<string, number> = {};
    for (const l of po.lines) {
      const rem = Math.max(0, l.orderedQty - l.receivedQty);
      if (rem > 0) initial[l.id] = rem;
    }
    setGrnQtys(initial);
    setGrnDateAd(activeDateAd);
    setGrnTarget(po);
    setFormError('');
  };

  const handleSubmitGrn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!grnTarget) return;
    setFormError('');
    try {
      onReceiveGrn({ poId: grnTarget.id, dateAd: grnDateAd, quantitiesByLineId: grnQtys });
      setGrnTarget(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not receive GRN.');
    }
  };

  const handleSubmitBill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!billTarget) return;
    setFormError('');
    try {
      const parsedLanded = parseStrictAmount(billLandedCost, {
        allowEmpty: true,
        emptyValue: 0,
        allowZero: true,
      });
      if (!parsedLanded.ok) {
        setFormError(
          tx(language, `Landed freight: ${parsedLanded.error}`, `ढुवानी खर्च: ${parsedLanded.error}`)
        );
        return;
      }
      onConvertGrn({
        grnId: billTarget.id,
        dateAd: activeDateAd,
        supplierInvoiceNo: billNo.trim() || billTarget.grnNo,
        hasVatInvoice: billVat,
        tdsCategory: billTds,
        paymentStatus: billPay,
        ...(billGodownId ? { godownId: billGodownId } : {}),
        ...(parsedLanded.value > 0 ? { landedCostAmount: parsedLanded.value } : {}),
      });
      setBillTarget(null);
      setBillNo('');
      setBillLandedCost('0');
      setBillGodownId('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : tx(language, 'Could not convert GRN.', 'GRN लाई बिलमा बदल्न सकिएन।'));
    }
  };

  const statusBadge = (status: PurchaseOrder['status']) => {
    if (status === 'BILLED') return 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    if (status === 'RECEIVED') return 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 border-teal-200 dark:border-teal-800';
    if (status === 'PARTIAL_GRN') return 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    if (status === 'CANCELLED') return 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800';
    return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Purchase Orders (PO → GRN → Bill)', 'खरिद आदेश (PO → GRN → बिल)')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tx(
                language,
                'Issue supplier POs, record partial or full Goods Received Notes, and convert GRNs directly into Purchase Bills.',
                'आपूर्तिकर्तालाई PO जारी गर्नुहोस्, सामान बुझेको GRN राख्नुहोस् र सिधै खरिद बिलमा बदल्नुहोस्।'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setShowNewPo(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'New Purchase Order', 'नयाँ PO')}
          </button>
        </div>

        <div className="p-3 md:p-0">
          <DataTable
            size="xs"
            caption={tx(language, 'Purchase orders', 'खरिद आदेशहरू')}
            rows={pos}
            rowKey={(po) => po.id}
            emptyTitle={tx(language, 'No purchase orders created yet.', 'अहिलेसम्म कुनै PO छैन।')}
            columns={[
              {
                key: 'poNo',
                header: tx(language, 'PO No.', 'PO नं.'),
                primary: true,
                cell: (po) => <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{po.poNo}</span>,
              },
              {
                key: 'date',
                header: tx(language, 'Date (BS)', 'मिति'),
                cell: (po) => formatBsDisplay(po.dateBs, language),
              },
              {
                key: 'supplier',
                header: tx(language, 'Supplier', 'आपूर्तिकर्ता'),
                cell: (po) => po.supplierName,
              },
              {
                key: 'total',
                header: tx(language, 'Est. Total', 'अनुमानित रकम'),
                align: 'right',
                numeric: true,
                cell: (po) => formatNpr(po.estimatedTotal, true, language),
              },
              {
                key: 'status',
                header: tx(language, 'Status', 'अवस्था'),
                cell: (po) => (
                  <span className={`inline-flex px-2 py-0.5 text-xs font-medium border rounded ${statusBadge(po.status)}`}>
                    {po.status}
                  </span>
                ),
              },
              {
                key: 'actions',
                header: tx(language, 'Actions', 'कार्य'),
                align: 'right',
                cell: (po) => (
                  <div className="inline-flex items-center gap-2 whitespace-nowrap">
                    {(po.status === 'OPEN' || po.status === 'PARTIAL_GRN') && (
                      <button
                        type="button"
                        onClick={() => openGrnModal(po)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded hover:bg-teal-100 dark:hover:bg-teal-900/50"
                      >
                        <PackageCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        {tx(language, 'Receive GRN', 'GRN राख्नुहोस्')}
                      </button>
                    )}
                    {po.status === 'OPEN' && (
                      <button
                        type="button"
                        onClick={() => onCancelPo(po.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs text-rose-700 dark:text-rose-400 hover:underline"
                      >
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        {tx(language, 'Cancel', 'रद्द')}
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </div>
      </div>

      {/* GRN Register */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {tx(language, 'Goods Received Notes (GRN)', 'सामान बुझेको विवरण (GRN)')}
          </h4>
        </div>
        <div className="p-3 md:p-0">
          <DataTable
            size="xs"
            caption={tx(language, 'Goods Received Notes', 'सामान बुझेको विवरण')}
            rows={grns}
            rowKey={(g) => g.id}
            emptyTitle={tx(language, 'No GRNs recorded yet.', 'अहिलेसम्म कुनै GRN छैन।')}
            columns={[
              {
                key: 'grn',
                header: 'GRN',
                primary: true,
                cell: (g) => <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{g.grnNo}</span>,
              },
              {
                key: 'po',
                header: 'PO',
                muted: true,
                cell: (g) => <span className="font-mono">{g.poNo}</span>,
              },
              {
                key: 'supplier',
                header: tx(language, 'Supplier', 'आपूर्तिकर्ता'),
                cell: (g) => g.supplierName,
              },
              {
                key: 'value',
                header: tx(language, 'Value', 'मूल्य'),
                align: 'right',
                numeric: true,
                cell: (g) => formatNpr(g.totalValue, true, language),
              },
              {
                key: 'bill',
                header: tx(language, 'Purchase Bill', 'खरिद बिल'),
                cell: (g) => (
                  <span className="font-mono text-emerald-700 dark:text-emerald-400">
                    {g.billedRefNo || tx(language, 'Pending Bill', 'बिल बाँकी')}
                  </span>
                ),
              },
              {
                key: 'action',
                header: tx(language, 'Action', 'कार्य'),
                align: 'right',
                cell: (g) =>
                  !g.billedPurchaseId ? (
                    <button
                      type="button"
                      onClick={() => {
                        setBillNo('');
                        setBillGodownId(godowns[0]?.id ?? '');
                        setBillLandedCost('0');
                        setBillTarget(g);
                        setFormError('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-slate-800 dark:bg-slate-700 rounded hover:bg-slate-900 dark:hover:bg-slate-600"
                    >
                      <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                      {tx(language, 'Convert to Bill', 'बिलमा बदल्नुहोस्')}
                    </button>
                  ) : null,
              },
            ]}
          />
        </div>
      </div>

      {/* Create PO Modal */}
      <Modal
        open={showNewPo}
        onClose={() => setShowNewPo(false)}
        title={tx(language, 'Create Purchase Order', 'नयाँ खरिद आदेश (PO)')}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmitPo} className="space-y-4 text-xs">
          {formError && <p className="text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded p-2">{formError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="po-supplier" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Supplier', 'आपूर्तिकर्ता')}
              </label>
              <select
                id="po-supplier"
                value={partyId}
                onChange={(e) => setPartyId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <DualDateField
                id="po-date"
                label={tx(language, 'Order Date', 'आदेश मिति')}
                value={dateAd}
                onChange={setDateAd}
                language={language}
                compact
              />
            </div>
          </div>

          <div className="space-y-2">
            {lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  aria-label="Pick SKU"
                  value={line.itemId ?? ''}
                  onChange={(e) => {
                    const invItem = state.inventory.find((i) => i.id === e.target.value);
                    setLines((prev) =>
                      prev.map((l, i) =>
                        i !== idx
                          ? l
                          : invItem
                            ? {
                                ...l,
                                itemId: invItem.id,
                                sku: invItem.sku,
                                description: invItem.name,
                                unit: invItem.unit,
                                unitCost: invItem.weightedAvgCost || invItem.sellingPrice,
                                isVatApplicable: !invItem.isVatExempt,
                              }
                            : { ...l, itemId: undefined }
                      )
                    );
                  }}
                  className="col-span-3 px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="">{tx(language, 'Custom Item', 'अन्य सामान')}</option>
                  {state.inventory.map((i) => (
                    <option key={i.id} value={i.id}>{i.sku}</option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder={tx(language, 'Description', 'विवरण')}
                  value={line.description}
                  onChange={(e) =>
                    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, description: e.target.value } : l)))
                  }
                  className="col-span-4 px-2 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                />
                <input
                  type="number"
                  min={0.01}
                  step="any"
                  value={line.orderedQty}
                  onChange={(e) =>
                    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, orderedQty: Number(e.target.value) } : l)))
                  }
                  className="col-span-2 px-2 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono text-right"
                />
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={line.unitCost}
                  onChange={(e) =>
                    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, unitCost: Number(e.target.value) } : l)))
                  }
                  className="col-span-2 px-2 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono text-right"
                />
                <button
                  type="button"
                  disabled={lines.length === 1}
                  onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 flex justify-center text-rose-600 dark:text-rose-400 disabled:opacity-30"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setLines((prev) => [...prev, { ...EMPTY_PO_LINE }])}
              className="text-teal-700 dark:text-teal-400 font-medium hover:underline"
            >
              + {tx(language, 'Add line', 'सामान थप्नुहोस्')}
            </button>
          </div>

          <input
            type="text"
            placeholder={tx(language, 'Optional PO note / delivery terms', 'नोट / डेलिभरी सर्त')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
          />

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowNewPo(false)} className="px-3.5 py-2 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-md">
              {tx(language, 'Cancel', 'रद्द')}
            </button>
            <button type="submit" className="px-4 py-2 text-white bg-teal-700 rounded-md hover:bg-teal-800 font-medium">
              {tx(language, 'Issue PO', 'PO जारी')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Receive GRN Modal */}
      <Modal
        open={Boolean(grnTarget)}
        onClose={() => setGrnTarget(null)}
        title={tx(language, `Receive GRN for ${grnTarget?.poNo}`, `${grnTarget?.poNo} को GRN`)}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmitGrn} className="space-y-3 text-xs">
          {formError && <p className="text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded p-2">{formError}</p>}
          <DualDateField
            label={tx(language, 'GRN Date', 'GRN मिति')}
            value={grnDateAd}
            onChange={setGrnDateAd}
            language={language}
            compact
          />
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded">
            {(grnTarget?.lines ?? []).map((l) => {
              const rem = Math.max(0, l.orderedQty - l.receivedQty);
              return (
                <div key={l.id} className="p-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-slate-100">{l.description}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tx(language, 'Remaining:', 'बाँकी:')} {rem} {l.unit}
                    </p>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={rem}
                    step="any"
                    value={grnQtys[l.id] ?? 0}
                    onChange={(e) => setGrnQtys((prev) => ({ ...prev, [l.id]: Number(e.target.value) }))}
                    className="w-24 px-2 py-1 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono text-right"
                  />
                </div>
              );
            })}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setGrnTarget(null)} className="px-3.5 py-2 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-md">
              {tx(language, 'Cancel', 'रद्द')}
            </button>
            <button type="submit" className="px-4 py-2 text-white bg-teal-700 rounded-md font-medium">
              {tx(language, 'Post GRN', 'GRN दर्ता')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Convert GRN to Purchase Bill Modal */}
      <Modal
        open={Boolean(billTarget)}
        onClose={() => setBillTarget(null)}
        title={tx(language, `Convert ${billTarget?.grnNo} to Purchase Bill`, `${billTarget?.grnNo} लाई खरिद बिलमा बदल्नुहोस्`)}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSubmitBill} className="space-y-3 text-xs">
          {formError && <p className="text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded p-2">{formError}</p>}
          <div>
            <label htmlFor="grn-bill-no" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Supplier Invoice No.', 'आपूर्तिकर्ताको बिल नं.')}
            </label>
            <input
              id="grn-bill-no"
              type="text"
              required
              value={billNo}
              onChange={(e) => setBillNo(e.target.value)}
              placeholder="e.g. SUP-2083-105"
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
            />
          </div>
          <label className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
            <input type="checkbox" checked={billVat} onChange={(e) => setBillVat(e.target.checked)} />
            <span>{tx(language, 'Has 13% VAT Tax Invoice', '१३% भ्याट कर बीजक हो')}</span>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="grn-tds" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'TDS Category', 'TDS वर्ग')}
              </label>
              <select
                id="grn-tds"
                value={billTds}
                onChange={(e) => setBillTds(e.target.value as TdsCategoryCode | 'NONE')}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                <option value="NONE">{tx(language, 'No TDS', 'TDS छैन')}</option>
                <option value="GOODS_1_5">{tx(language, 'Goods / Contract 1.5% TDS', 'सामान / ठेक्का १.५% TDS')}</option>
                <option value="SERVICE_15">{tx(language, 'Service 15% TDS', 'सेवा १५% TDS')}</option>
                <option value="RENT_10">{tx(language, 'Rent 10% TDS', 'घरभाडा १०% TDS')}</option>
              </select>
            </div>
            <div>
              <label htmlFor="grn-pay" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Payment Status', 'भुक्तानी अवस्था')}
              </label>
              <select
                id="grn-pay"
                value={billPay}
                onChange={(e) => setBillPay(e.target.value as 'PAID_CASH' | 'PAID_BANK' | 'PAYABLE')}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                <option value="PAYABLE">{tx(language, 'Accounts Payable (Credit)', 'उधारो (तिर्न बाँकी)')}</option>
                <option value="PAID_CASH">{tx(language, 'Paid Cash (GL 1010)', 'नगद भुक्तान (GL 1010)')}</option>
                <option value="PAID_BANK">{tx(language, 'Paid Bank / QR (GL 1020)', 'बैंक / QR भुक्तान (GL 1020)')}</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {godowns.length > 1 && (
              <div>
                <label htmlFor="grn-godown" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Receive into Godown', 'प्राप्त हुने गोदाम')}
                </label>
                <select
                  id="grn-godown"
                  value={billGodownId}
                  onChange={(e) => setBillGodownId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {godowns.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className={godowns.length > 1 ? '' : 'sm:col-span-2'}>
              <label htmlFor="grn-landed" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Landed Freight (NPR, Optional)', 'ढुवानी खर्च (रु., ऐच्छिक)')}
              </label>
              <input
                id="grn-landed"
                type="number"
                min="0"
                step="0.01"
                value={billLandedCost}
                onChange={(e) => setBillLandedCost(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBillTarget(null)} className="px-3.5 py-2 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-md">
              {tx(language, 'Cancel', 'रद्द')}
            </button>
            <button type="submit" className="px-4 py-2 text-white bg-teal-700 rounded-md font-medium">
              {tx(language, 'Post Purchase Bill', 'खरिद बिल पोस्ट')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
