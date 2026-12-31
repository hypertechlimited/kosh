import React, { lazy, Suspense } from 'react';
import { Camera, Package } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import type { BusinessModeProfile } from '../../core/customization';
import { tx } from '../../core/i18n';
import {
  getItemGodownStockMap,
  type DispatchTransferVoucherInput,
  type ReceiveTransferVoucherInput,
} from '../../core/irdEngine';
import type {
  DeliveryChallan,
  GodownDefinition,
  GodownKind,
  InventoryItem,
  KoshLedgerState,
  Language,
  StockMovement,
  StockTransferVoucher,
} from '../../core/types';
import { ReorderExpiryPanel } from '../ReorderExpiryPanel';
import { Button, DataTable, Skeleton, type DataTableColumn } from '../ui';

const GodownsPanel = lazy(() =>
  import('./GodownsPanel').then((m) => ({ default: m.GodownsPanel }))
);

interface StockValuationSectionProps {
  state: KoshLedgerState;
  language: Language;
  focusTarget?: string;
  godowns: GodownDefinition[];
  modeProfile: BusinessModeProfile;
  hideCostForRole: boolean;
  readOnlyAuditor: boolean;
  onOpenLookupScan: () => void;
  onAddGodown?: (input: {
    name: string;
    location?: string;
    code?: string;
    kind?: GodownKind;
    managerName?: string;
    phone?: string;
  }) => void;
  onTransferGodown?: (input: {
    itemId: string;
    fromGodownId: string;
    toGodownId: string;
    qty: number;
    dateAd: string;
    note?: string;
  }) => string | void;
  onIssueTransferChallan?: (input: {
    itemId: string;
    fromGodownId: string;
    toGodownId: string;
    qty: number;
    note?: string;
  }) => DeliveryChallan | void;
  onTransferChallanCreated: (challan: DeliveryChallan) => void;
  onDispatchTransferVoucher?: (input: DispatchTransferVoucherInput) => StockTransferVoucher | void;
  onReceiveTransferVoucher?: (input: ReceiveTransferVoucherInput) => StockTransferVoucher | void;
  onCancelTransferVoucher?: (voucherId: string, reason?: string) => StockTransferVoucher | void;
}

export const StockValuationSection: React.FC<StockValuationSectionProps> = ({
  state,
  language,
  focusTarget,
  godowns,
  modeProfile,
  hideCostForRole,
  readOnlyAuditor,
  onOpenLookupScan,
  onAddGodown,
  onTransferGodown,
  onIssueTransferChallan,
  onTransferChallanCreated,
  onDispatchTransferVoucher,
  onReceiveTransferVoucher,
  onCancelTransferVoucher,
}) => (
  <>
    <section
      id="stock-master-card"
      className={`bg-surface-panel border border-border-hairline rounded-lg overflow-hidden ${focusTarget === 'stock-master-card' ? 'kosh-focus-highlight' : ''}`}
    >
      <div className="px-5 py-3.5 border-b border-border-hairline flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Package className="w-4 h-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink-primary">
            {tx(
              language,
              'Weighted-Average Inventory Valuation & Batches',
              'भारित औसत (Weighted Average) मौज्दात र ब्याच विवरण'
            )}
          </h2>
        </div>
        <Button type="button" size="xs" variant="secondary" onClick={onOpenLookupScan}>
          <Camera className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'Scan Barcode / QR', 'बारकोड / QR स्क्यान')}
        </Button>
      </div>
      <div className="p-3 sm:p-4">
        <DataTable
          columns={[
            {
              key: 'item',
              header: tx(language, 'Product & SKU', 'सामान र SKU'),
              primary: true,
              cell: (item: InventoryItem) => {
                const activeLots = item.batches?.filter((b) => b.qty > 0) ?? [];
                return (
                  <div>
                    <p className="font-medium text-ink-primary">
                      {item.name}
                      {item.genericName && modeProfile.features.emphasizeGenericSalt
                        ? ` (${item.genericName})`
                        : ''}
                    </p>
                    <p className="text-xs font-mono text-ink-muted">
                      {item.sku}
                      {item.barcode ? ` · ${item.barcode}` : ''}
                      {item.hsCode ? ` · HS ${item.hsCode}` : ''}
                      {item.rackLocation ? ` · ${item.rackLocation}` : ''}
                      {item.altUnit && item.conversionFactor
                        ? ` · 1 ${item.altUnit} = ${item.conversionFactor} ${item.unit}`
                        : ''}
                    </p>
                    {activeLots.length > 0 && (
                      <p className="text-xs font-mono text-teal-800 dark:text-teal-400 mt-0.5">
                        FEFO: {activeLots.map((b) => `${b.batchNo} (${b.qty}, exp ${b.expiryDateAd ?? 'N/A'})`).join(' · ')}
                      </p>
                    )}
                  </div>
                );
              },
            },
            {
              key: 'vat',
              header: tx(language, 'VAT', 'भ्याट'),
              hideOnMobile: true,
              muted: true,
              cell: (item: InventoryItem) => (item.isVatExempt ? tx(language, 'Exempt', 'छुट') : '13%'),
            },
            {
              key: 'qty',
              header: tx(language, 'Stock Qty', 'मौज्दात'),
              align: 'right',
              numeric: true,
              cell: (item: InventoryItem) => {
                const isLow = item.stockQty <= item.reorderLevel;
                const byGd = godowns.length > 1 ? getItemGodownStockMap(item, godowns) : null;
                return (
                  <div>
                    <span className={isLow ? 'text-status-caution font-semibold' : 'text-ink-primary font-medium'}>
                      {item.stockQty} {item.unit}
                    </span>
                    {byGd && (
                      <div className="text-xs font-mono text-ink-muted">
                        {godowns.map((g) => `${g.name.split(' ')[0]}:${byGd[g.id] ?? 0}`).join(' · ')}
                      </div>
                    )}
                  </div>
                );
              },
            },
            ...(!hideCostForRole
              ? [
                  {
                    key: 'avgCost',
                    header: tx(language, 'Avg Cost', 'औसत लागत'),
                    align: 'right' as const,
                    numeric: true,
                    cell: (item: InventoryItem) => formatNpr(item.weightedAvgCost, false, language),
                  },
                ]
              : []),
            {
              key: 'sellPrice',
              header: tx(language, 'Selling Rate', 'बिक्री दर'),
              align: 'right',
              numeric: true,
              hideOnMobile: true,
              cell: (item: InventoryItem) => formatNpr(item.sellingPrice, false, language),
            },
            ...(!hideCostForRole
              ? [
                  {
                    key: 'val',
                    header: tx(language, 'Stock Value (NPR)', 'मौज्दात मूल्य (रु)'),
                    align: 'right' as const,
                    numeric: true,
                    cell: (item: InventoryItem) => (
                      <span className="font-semibold text-ink-primary">
                        {formatNpr(item.stockQty * item.weightedAvgCost, false, language)}
                      </span>
                    ),
                  },
                ]
              : []),
          ] satisfies DataTableColumn<InventoryItem>[]}
          rows={state.inventory}
          rowKey={(item) => item.id}
          caption={tx(language, 'Inventory valuation', 'मौज्दात मूल्याङ्कन')}
        />
      </div>
    </section>

    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <GodownsPanel
        state={state}
        language={language}
        readOnlyAuditor={readOnlyAuditor}
        onAddGodown={onAddGodown}
        onTransferGodown={onTransferGodown}
        onDispatchTransferVoucher={onDispatchTransferVoucher}
        onReceiveTransferVoucher={onReceiveTransferVoucher}
        onCancelTransferVoucher={onCancelTransferVoucher}
        onIssueTransferChallan={
          onIssueTransferChallan
            ? (input) => {
                const created = onIssueTransferChallan(input);
                if (created) onTransferChallanCreated(created);
              }
            : undefined
        }
      />
    </Suspense>
  </>
);

export const StockMovementsSection: React.FC<{
  movements: StockMovement[];
  language: Language;
}> = ({ movements, language }) => (
  <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
    <div className="px-5 py-3.5 border-b border-border-hairline">
      <h2 className="text-sm font-semibold text-ink-primary">
        {tx(language, 'Chronological Stock Movements', 'क्रमानुसार स्टक आगत-निर्गत विवरण')}
      </h2>
    </div>
    <div className="p-3 sm:p-4">
      <DataTable
        columns={[
          {
            key: 'item',
            header: tx(language, 'SKU & Product', 'SKU र सामान'),
            primary: true,
            cell: (m: StockMovement) => (
              <div>
                <p className="font-medium text-ink-primary">{m.itemName}</p>
                <p className="text-xs font-mono text-ink-muted">
                  {m.sku} · {m.referenceNo}
                  {m.batchNo ? ` · ${m.batchNo}` : ''}
                </p>
              </div>
            ),
          },
          {
            key: 'date',
            header: tx(language, 'Date (BS)', 'मिति (बि.सं.)'),
            muted: true,
            cell: (m: StockMovement) => formatBsDisplay(m.dateBs, language),
          },
          {
            key: 'type',
            header: tx(language, 'Type', 'प्रकार'),
            hideOnMobile: true,
            muted: true,
            cell: (m: StockMovement) => <span className="font-mono">{m.movementType}</span>,
          },
          {
            key: 'delta',
            header: tx(language, 'Qty Delta', 'परिमाण फरक'),
            align: 'right',
            numeric: true,
            cell: (m: StockMovement) => (
              <span className={m.qtyDelta < 0 ? 'text-status-critical font-medium' : 'text-status-positive font-medium'}>
                {m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta}
              </span>
            ),
          },
          {
            key: 'cost',
            header: tx(language, 'Total Cost (NPR)', 'कुल लागत (रु)'),
            align: 'right',
            numeric: true,
            cell: (m: StockMovement) => formatNpr(m.totalCost, false, language),
          },
        ] satisfies DataTableColumn<StockMovement>[]}
        rows={movements}
        rowKey={(m) => m.id}
        caption={tx(language, 'Stock movement ledger', 'स्टक खाता')}
        size="xs"
      />
    </div>
  </section>
);

export const StockAlertsSection: React.FC<{
  state: KoshLedgerState;
  language: Language;
  onOpenLookupScan: () => void;
  onWriteOffBatch?: (input: {
    itemId: string;
    batchNo: string;
    qty: number;
    dateAd: string;
    reason?: string;
  }) => void;
  onPostStockAdjustment: (input: {
    itemId: string;
    direction: 'ADJUSTMENT_OUT';
    qty: number;
    dateAd: string;
    batchNo: string;
    reasonDetail: string;
  }) => void;
  onPrefillPurchase?: (itemId: string, qty: number, supplierId?: string) => void;
}> = ({
  state,
  language,
  onOpenLookupScan,
  onWriteOffBatch,
  onPostStockAdjustment,
  onPrefillPurchase,
}) => (
  <div className="space-y-3">
    <div className="flex justify-end">
      <Button type="button" size="xs" variant="secondary" onClick={onOpenLookupScan}>
        <Camera className="w-3.5 h-3.5" aria-hidden="true" />
        {tx(language, 'Scan Item Barcode / QR', 'सामान बारकोड / QR स्क्यान')}
      </Button>
    </div>
    <ReorderExpiryPanel
      state={state}
      language={language}
      onWriteOffBatch={(input) => {
        if (onWriteOffBatch) {
          onWriteOffBatch(input);
        } else {
          onPostStockAdjustment({
            itemId: input.itemId,
            direction: 'ADJUSTMENT_OUT',
            qty: input.qty,
            dateAd: input.dateAd,
            batchNo: input.batchNo,
            reasonDetail: input.reason || `Expired batch write-off (${input.batchNo})`,
          });
        }
      }}
      onPrefillPurchase={onPrefillPurchase}
    />
  </div>
);
