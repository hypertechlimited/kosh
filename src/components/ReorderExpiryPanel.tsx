import React, { useMemo, useState } from 'react';
import { AlertTriangle, Download, PackagePlus, Trash2 } from 'lucide-react';
import {
  computeReorderDrafts,
  ExpiryActionItem,
  getExpiryActionQueue,
  ReorderDraftLine,
} from '../core/automationEngine';
import { formatNpr, resolveActiveDateAd } from '../core/bikramSambat';
import { buildReorderDraftCsv, downloadTextFile } from '../core/excelExport';
import { tx } from '../core/i18n';
import { KoshLedgerState, Language } from '../core/types';
import { Button, DataTable, Modal, type DataTableColumn } from './ui';

interface ReorderExpiryPanelProps {
  state: KoshLedgerState;
  language: Language;
  onWriteOffBatch: (input: {
    itemId: string;
    batchNo: string;
    qty: number;
    dateAd: string;
    reason?: string;
  }) => void;
  onPrefillPurchase?: (itemId: string, qty: number, supplierId?: string) => void;
}

export const ReorderExpiryPanel: React.FC<ReorderExpiryPanelProps> = ({
  state,
  language,
  onWriteOffBatch,
  onPrefillPurchase,
}) => {
  const [writeOffTarget, setWriteOffTarget] = useState<ExpiryActionItem | null>(null);
  const [writeOffReason, setWriteOffReason] = useState('');

  const drafts = useMemo(() => computeReorderDrafts(state), [state]);
  const expiryItems = useMemo(() => getExpiryActionQueue(state), [state]);
  const activeDateAd = resolveActiveDateAd(state.company.activeDateAd);

  const flatReorderRows = useMemo(
    () =>
      drafts.flatMap((d) =>
        d.items.map((line) => ({
          ...line,
          supplierId: d.supplierId,
          supplierName: d.supplierName,
        }))
      ),
    [drafts]
  );

  const handleExportCsv = () => {
    const csv = buildReorderDraftCsv(drafts);
    downloadTextFile(
      `kosh-reorder-draft-${activeDateAd}.csv`,
      csv,
      'text/csv;charset=utf-8;'
    );
  };

  const handleConfirmWriteOff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!writeOffTarget) return;
    onWriteOffBatch({
      itemId: writeOffTarget.itemId,
      batchNo: writeOffTarget.batch.batchNo,
      qty: writeOffTarget.batch.qty,
      dateAd: activeDateAd,
      reason: writeOffReason.trim() || `FEFO expired batch write-off (${writeOffTarget.batch.batchNo})`,
    });
    setWriteOffTarget(null);
    setWriteOffReason('');
  };

  const reorderCols: DataTableColumn<ReorderDraftLine & { supplierId: string; supplierName: string }>[] = [
    {
      key: 'sku',
      header: tx(language, 'Item & Supplier', 'सामान र आपूर्तिकर्ता'),
      primary: true,
      cell: (r) => (
        <div>
          <p className="font-medium text-slate-900 dark:text-slate-100">{r.item.name}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {r.item.sku} · {r.supplierName}
          </p>
        </div>
      ),
    },
    {
      key: 'qty',
      header: tx(language, 'In Stock / Min', 'मौज्दात / न्यूनतम'),
      align: 'right',
      numeric: true,
      cell: (r) => `${r.currentQty} / ${r.reorderLevel} ${r.item.unit}`,
    },
    {
      key: 'order',
      header: tx(language, 'Suggested Order', 'सुझाव अर्डर'),
      align: 'right',
      numeric: true,
      cell: (r) => (
        <span className="font-semibold text-teal-800 dark:text-teal-300">
          {r.suggestedOrderQty} {r.item.unit}
        </span>
      ),
    },
    {
      key: 'cost',
      header: tx(language, 'Est. Cost', 'अनुमानित लागत'),
      align: 'right',
      numeric: true,
      cell: (r) => formatNpr(r.estimatedLineCost, true, language),
    },
    {
      key: 'action',
      header: tx(language, 'Action', 'कार्य'),
      align: 'right',
      cell: (r) =>
        onPrefillPurchase ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onPrefillPurchase(r.item.id, r.suggestedOrderQty, r.supplierId || undefined)}
          >
            <PackagePlus className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Create Bill', 'खरिद बिल')}
          </Button>
        ) : null,
    },
  ];

  const expiryCols: DataTableColumn<ExpiryActionItem>[] = [
    {
      key: 'item',
      header: tx(language, 'SKU & Batch', 'सामान र ब्याच'),
      primary: true,
      cell: (r) => (
        <div>
          <p className="font-medium text-slate-900 dark:text-slate-100">{r.itemName}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
            {r.sku} · Batch {r.batch.batchNo}
          </p>
        </div>
      ),
    },
    {
      key: 'expiry',
      header: tx(language, 'Expiry Status', 'म्याद अवस्था'),
      cell: (r) => (
        <span className={r.status === 'EXPIRED' ? 'text-rose-700 dark:text-rose-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-medium'}>
          {r.batch.expiryDateAd} ·{' '}
          {r.status === 'EXPIRED'
            ? tx(language, `Expired ${Math.abs(r.daysToExpiry)}d ago`, `${Math.abs(r.daysToExpiry)} दिन नाघ्यो`)
            : tx(language, `${r.daysToExpiry}d left`, `${r.daysToExpiry} दिन बाँकी`)}
        </span>
      ),
    },
    {
      key: 'qty',
      header: tx(language, 'Qty', 'परिमाण'),
      align: 'right',
      numeric: true,
      cell: (r) => `${r.batch.qty} ${r.unit}`,
    },
    {
      key: 'value',
      header: tx(language, 'Cost Value', 'लागत मूल्य'),
      align: 'right',
      numeric: true,
      cell: (r) => formatNpr(r.stockValue, true, language),
    },
    {
      key: 'action',
      header: tx(language, 'Workflow', 'प्रक्रिया'),
      align: 'right',
      cell: (r) => (
        <Button
          size="sm"
          variant={r.status === 'EXPIRED' ? 'danger' : 'secondary'}
          onClick={() => setWriteOffTarget(r)}
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'Write Off', 'राइट-अफ')}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Automated Low-Stock Reorder Drafts', 'न्यून मौज्दात पुनः-अर्डर ड्राफ्ट')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                language,
                'SKUs at or below reorder threshold, with suggested order quantities and estimated cost.',
                'पुनः-अर्डर सीमामा पुगेका सामान र सुझाव परिमाण।'
              )}
            </p>
          </div>
          {flatReorderRows.length > 0 && (
            <Button size="sm" variant="secondary" onClick={handleExportCsv}>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Export Reorder CSV', 'अर्डर CSV डाउनलोड')}
            </Button>
          )}
        </div>
        <div className="p-4">
          <DataTable
            columns={reorderCols}
            rows={flatReorderRows}
            rowKey={(r) => r.item.id}
            caption={tx(language, 'Low stock reorder suggestions', 'पुनः-अर्डर सुझाव')}
            emptyTitle={tx(language, 'All SKUs above reorder level', 'सबै सामान पर्याप्त छ')}
            emptyDescription={tx(
              language,
              'Automatic reorder drafts will appear whenever stock dips to or below an item’s reorder threshold.',
              'सामान न्यून स्तरमा पुगेपछि स्वतः यहाँ देखिनेछ।'
            )}
          />
        </div>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'FEFO Expiry Action Queue (Next 30 Days)', 'म्याद सकिन लागेका ब्याचहरू (३० दिन)')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tx(
                language,
                'Write off expired stock directly into a balanced inventory shrinkage voucher.',
                'म्याद सकिएको सामान सिधै नोक्सानी भौचर सहित घटाउनुहोस्।'
              )}
            </p>
          </div>
        </div>
        <div className="p-4">
          <DataTable
            columns={expiryCols}
            rows={expiryItems}
            rowKey={(r) => `${r.itemId}-${r.batch.id}`}
            caption={tx(language, 'Expiring inventory batches', 'म्याद सकिन लागेको ब्याच')}
            emptyTitle={tx(language, 'No expired or near-expiry batches', 'म्याद सकिने ब्याच छैन')}
            emptyDescription={tx(
              language,
              'All tracked FEFO batches have more than 30 days of shelf life remaining.',
              'सबै ब्याचमा ३० दिनभन्दा बढी म्याद छ।'
            )}
          />
        </div>
      </section>

      <Modal
        open={Boolean(writeOffTarget)}
        onClose={() => setWriteOffTarget(null)}
        title={tx(language, 'Write Off Expired Batch', 'म्याद सकिएको ब्याच घटाउनुहोस्')}
        size="sm"
      >
        {writeOffTarget && (
          <form onSubmit={handleConfirmWriteOff} className="space-y-4">
            <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
              <p>
                <strong className="text-slate-900 dark:text-slate-100">{writeOffTarget.itemName}</strong> · Batch{' '}
                <span className="font-mono">{writeOffTarget.batch.batchNo}</span>
              </p>
              <p className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                {writeOffTarget.batch.qty} {writeOffTarget.unit} · {formatNpr(writeOffTarget.stockValue, true, language)}
              </p>
            </div>
            <div>
              <label htmlFor="wo-reason" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Reason / Audit Note', 'कारण / कैफियत')}
              </label>
              <input
                id="wo-reason"
                type="text"
                value={writeOffReason}
                onChange={(e) => setWriteOffReason(e.target.value)}
                placeholder={`Expired batch ${writeOffTarget.batch.batchNo} disposal`}
                className="w-full h-11 px-3 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setWriteOffTarget(null)}>
                {tx(language, 'Cancel', 'रद्द')}
              </Button>
              <Button type="submit" variant="danger">
                {tx(language, 'Confirm Write-Off', 'राइट-अफ पुष्टि')}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
