/**
 * Pure Inventory Valuation Engine for Nepal Audit & NFRS (NAS 2) Compliance.
 * Computes FIFO, LIFO (comparative audit reference only), and Weighted Average Cost (WAC)
 * per SKU by replaying chronological StockMovement cost layers with exact paisa arithmetic.
 */
import { escapeCsvCell, withUtf8Bom } from './excelExport';
import { fromPaisa, toPaisa } from './money';
import { roundPaisa } from './ledger/constantsAndGuards';
import type { Account, KoshLedgerState, StockMovement } from './types';
import { buildXlsxWorkbookBytes } from './xlsxWriter';

export interface ValuationCostLayer {
  id: string;
  dateAd: string;
  dateBs: string;
  referenceNo: string;
  batchNo?: string;
  originalQty: number;
  remainingQty: number;
  unitCost: number;
  totalValue: number;
}

export interface SkuValuationRow {
  itemId: string;
  sku: string;
  name: string;
  unit: string;
  stockQty: number;
  sellingPrice: number;
  wacUnitCost: number;
  wacValue: number;
  fifoUnitCost: number;
  fifoValue: number;
  lifoUnitCost: number;
  lifoValue: number;
  fifoVsWacDelta: number;
  lifoVsWacDelta: number;
  fifoVsLifoDelta: number;
  fifoCogs: number;
  lifoCogs: number;
  wacCogs: number;
  nrvValue: number;
  nrvAlert: boolean;
  layerSource: 'MOVEMENTS' | 'BATCH_FALLBACK' | 'WAC_FALLBACK';
  fifoLayers: ValuationCostLayer[];
  lifoLayers: ValuationCostLayer[];
}

export interface InventoryValuationReport {
  rows: SkuValuationRow[];
  skuCount: number;
  totalUnits: number;
  totalWacValue: number;
  totalFifoValue: number;
  totalLifoValue: number;
  totalFifoCogs: number;
  totalLifoCogs: number;
  totalWacCogs: number;
  fifoVsWacSpread: number;
  lifoVsWacSpread: number;
  fifoVsLifoSpread: number;
  glInventoryBalance: number;
  glReconciliationDelta: number;
  nrvAlertCount: number;
}

interface InternalLayer {
  id: string;
  dateAd: string;
  dateBs: string;
  referenceNo: string;
  batchNo?: string;
  originalQty: number;
  remainingQty: number;
  unitCost: number;
}

const INBOUND_TYPES = new Set<StockMovement['movementType']>([
  'OPENING',
  'PURCHASE_IN',
  'CREDIT_NOTE_IN',
  'ADJUSTMENT_IN',
]);

const OUTBOUND_TYPES = new Set<StockMovement['movementType']>([
  'SALE_OUT',
  'DEBIT_NOTE_OUT',
  'ADJUSTMENT_OUT',
]);

function cloneLayers(layers: InternalLayer[]): InternalLayer[] {
  return layers.map((l) => ({ ...l }));
}

function consumeLayers(
  layers: InternalLayer[],
  qtyToConsume: number,
  mode: 'FIFO' | 'LIFO',
  fallbackCost: number
): number {
  let remaining = Math.max(0, qtyToConsume);
  let cogsPaisa = 0;

  while (remaining > 0.0001) {
    const idx =
      mode === 'FIFO'
        ? layers.findIndex((l) => l.remainingQty > 0.0001)
        : findLastPositiveIndex(layers);

    if (idx === -1) {
      cogsPaisa += toPaisa(remaining * fallbackCost);
      break;
    }

    const layer = layers[idx];
    if (!layer) break;
    const take = Math.min(layer.remainingQty, remaining);
    layer.remainingQty = roundPaisa(layer.remainingQty - take);
    cogsPaisa += toPaisa(take * layer.unitCost);
    remaining = roundPaisa(remaining - take);
  }

  return cogsPaisa;
}

function findLastPositiveIndex(layers: InternalLayer[]): number {
  for (let i = layers.length - 1; i >= 0; i -= 1) {
    const l = layers[i];
    if (l && l.remainingQty > 0.0001) return i;
  }
  return -1;
}

function finalizeLayers(layers: InternalLayer[]): {
  active: ValuationCostLayer[];
  qty: number;
  valuePaisa: number;
} {
  const active: ValuationCostLayer[] = [];
  let qty = 0;
  let valuePaisa = 0;

  for (const l of layers) {
    if (l.remainingQty <= 0.0001) continue;
    const lp = toPaisa(l.remainingQty * l.unitCost);
    const out: ValuationCostLayer = {
      id: l.id,
      dateAd: l.dateAd,
      dateBs: l.dateBs,
      referenceNo: l.referenceNo,
      originalQty: l.originalQty,
      remainingQty: l.remainingQty,
      unitCost: l.unitCost,
      totalValue: fromPaisa(lp),
    };
    if (l.batchNo) out.batchNo = l.batchNo;
    active.push(out);
    qty = roundPaisa(qty + l.remainingQty);
    valuePaisa += lp;
  }

  return { active, qty, valuePaisa };
}

function buildFallbackLayer(
  id: string,
  qty: number,
  unitCost: number,
  refNo: string
): InternalLayer {
  return {
    id,
    dateAd: '—',
    dateBs: '—',
    referenceNo: refNo,
    originalQty: qty,
    remainingQty: qty,
    unitCost,
  };
}

function resolveGlInventoryBalance(accounts: Account[], state: KoshLedgerState): number {
  const has1300 = accounts.some((a) => a.code === '1300');
  if (!has1300) return 0;
  let drPaisa = 0;
  let crPaisa = 0;
  for (const entry of state.journalEntries) {
    for (const line of entry.lines) {
      if (line.accountCode === '1300') {
        drPaisa += toPaisa(line.debit);
        crPaisa += toPaisa(line.credit);
      }
    }
  }
  return fromPaisa(drPaisa - crPaisa);
}

/**
 * Replays chronological stock movements per SKU to produce a side-by-side
 * FIFO, LIFO, and Weighted Average Cost valuation report reconciled against GL 1300.
 */
export function computeInventoryMethodValuation(
  state: KoshLedgerState
): InventoryValuationReport {
  const byItem = new Map<string, StockMovement[]>();
  for (const mv of state.stockMovements ?? []) {
    if (mv.movementType === 'GODOWN_TRANSFER') continue;
    const list = byItem.get(mv.itemId);
    if (list) list.push(mv);
    else byItem.set(mv.itemId, [mv]);
  }

  const rows: SkuValuationRow[] = [];
  let totalUnits = 0;
  let totalWacPaisa = 0;
  let totalFifoPaisa = 0;
  let totalLifoPaisa = 0;
  let totalFifoCogsPaisa = 0;
  let totalLifoCogsPaisa = 0;
  let totalWacCogsPaisa = 0;
  let nrvAlertCount = 0;

  for (const item of state.inventory) {
    const rawMovements = byItem.get(item.id) ?? [];
    const sorted = [...rawMovements].sort((a, b) => {
      const cmpDate = a.dateAd.localeCompare(b.dateAd);
      if (cmpDate !== 0) return cmpDate;
      return a.id.localeCompare(b.id);
    });

    const fifoLayers: InternalLayer[] = [];
    const lifoLayers: InternalLayer[] = [];
    let fifoCogsPaisa = 0;
    let lifoCogsPaisa = 0;
    let wacCogsPaisa = 0;
    let runningWacQty = 0;
    let runningWacValPaisa = 0;
    let layerSource: SkuValuationRow['layerSource'] = 'MOVEMENTS';

    if (sorted.length > 0) {
      for (const mv of sorted) {
        const qty = Math.abs(mv.qtyDelta);
        if (qty <= 0.0001) continue;
        const unitCost =
          mv.unitCost > 0
            ? mv.unitCost
            : mv.totalCost > 0
              ? mv.totalCost / qty
              : item.weightedAvgCost;

        if (INBOUND_TYPES.has(mv.movementType) || mv.qtyDelta > 0) {
          const layer: InternalLayer = {
            id: mv.id,
            dateAd: mv.dateAd,
            dateBs: mv.dateBs,
            referenceNo: mv.referenceNo,
            originalQty: qty,
            remainingQty: qty,
            unitCost,
          };
          if (mv.batchNo) layer.batchNo = mv.batchNo;
          fifoLayers.push({ ...layer });
          lifoLayers.push({ ...layer });
          runningWacQty = roundPaisa(runningWacQty + qty);
          runningWacValPaisa += toPaisa(qty * unitCost);
        } else if (OUTBOUND_TYPES.has(mv.movementType) || mv.qtyDelta < 0) {
          const avgNow =
            runningWacQty > 0.0001 ? fromPaisa(runningWacValPaisa) / runningWacQty : item.weightedAvgCost;
          fifoCogsPaisa += consumeLayers(fifoLayers, qty, 'FIFO', unitCost);
          lifoCogsPaisa += consumeLayers(lifoLayers, qty, 'LIFO', unitCost);
          const outPaisa = toPaisa(qty * avgNow);
          wacCogsPaisa += outPaisa;
          runningWacQty = roundPaisa(Math.max(0, runningWacQty - qty));
          runningWacValPaisa = Math.max(0, runningWacValPaisa - outPaisa);
        }
      }

      // Reconcile any unrecorded opening delta against item.stockQty
      const currentFifoQty = fifoLayers.reduce((s, l) => s + l.remainingQty, 0);
      const missingQty = roundPaisa(item.stockQty - currentFifoQty);
      if (missingQty > 0.0001) {
        const patch = buildFallbackLayer(
          `adj_open_${item.id}`,
          missingQty,
          item.weightedAvgCost,
          'OPENING-ADJ'
        );
        fifoLayers.unshift({ ...patch });
        lifoLayers.unshift({ ...patch });
      }
    } else if (item.batches && item.batches.some((b) => b.qty > 0)) {
      layerSource = 'BATCH_FALLBACK';
      for (const b of item.batches) {
        if (b.qty <= 0) continue;
        const layer: InternalLayer = {
          id: b.id,
          dateAd: b.expiryDateAd ?? '—',
          dateBs: '—',
          referenceNo: `BATCH:${b.batchNo}`,
          batchNo: b.batchNo,
          originalQty: b.qty,
          remainingQty: b.qty,
          unitCost: b.unitCost > 0 ? b.unitCost : item.weightedAvgCost,
        };
        fifoLayers.push({ ...layer });
        lifoLayers.push({ ...layer });
      }
    } else if (item.stockQty > 0) {
      layerSource = 'WAC_FALLBACK';
      const fallback = buildFallbackLayer(
        `wac_${item.id}`,
        item.stockQty,
        item.weightedAvgCost,
        'OPENING-WAC'
      );
      fifoLayers.push({ ...fallback });
      lifoLayers.push({ ...fallback });
    }

    const fifoRes = finalizeLayers(cloneLayers(fifoLayers));
    const lifoRes = finalizeLayers(cloneLayers(lifoLayers));

    const wacValuePaisa = toPaisa(item.stockQty * item.weightedAvgCost);
    const fifoValuePaisa = item.stockQty <= 0.0001 ? 0 : fifoRes.valuePaisa;
    const lifoValuePaisa = item.stockQty <= 0.0001 ? 0 : lifoRes.valuePaisa;

    const wacValue = fromPaisa(wacValuePaisa);
    const fifoValue = fromPaisa(fifoValuePaisa);
    const lifoValue = fromPaisa(lifoValuePaisa);

    const fifoUnitCost = item.stockQty > 0.0001 ? roundPaisa(fifoValue / item.stockQty) : 0;
    const lifoUnitCost = item.stockQty > 0.0001 ? roundPaisa(lifoValue / item.stockQty) : 0;

    const nrvValue = fromPaisa(toPaisa(item.stockQty * item.sellingPrice));
    const nrvAlert = item.stockQty > 0 && item.sellingPrice > 0 && wacValue > nrvValue + 0.01;
    if (nrvAlert) nrvAlertCount += 1;

    totalUnits = roundPaisa(totalUnits + item.stockQty);
    totalWacPaisa += wacValuePaisa;
    totalFifoPaisa += fifoValuePaisa;
    totalLifoPaisa += lifoValuePaisa;
    totalFifoCogsPaisa += fifoCogsPaisa;
    totalLifoCogsPaisa += lifoCogsPaisa;
    totalWacCogsPaisa += wacCogsPaisa;

    rows.push({
      itemId: item.id,
      sku: item.sku,
      name: item.name,
      unit: item.unit,
      stockQty: item.stockQty,
      sellingPrice: item.sellingPrice,
      wacUnitCost: roundPaisa(item.weightedAvgCost),
      wacValue,
      fifoUnitCost,
      fifoValue,
      lifoUnitCost,
      lifoValue,
      fifoVsWacDelta: fromPaisa(fifoValuePaisa - wacValuePaisa),
      lifoVsWacDelta: fromPaisa(lifoValuePaisa - wacValuePaisa),
      fifoVsLifoDelta: fromPaisa(fifoValuePaisa - lifoValuePaisa),
      fifoCogs: fromPaisa(fifoCogsPaisa),
      lifoCogs: fromPaisa(lifoCogsPaisa),
      wacCogs: fromPaisa(wacCogsPaisa),
      nrvValue,
      nrvAlert,
      layerSource,
      fifoLayers: fifoRes.active,
      lifoLayers: lifoRes.active,
    });
  }

  rows.sort((a, b) => b.wacValue - a.wacValue);

  const totalWacValue = fromPaisa(totalWacPaisa);
  const totalFifoValue = fromPaisa(totalFifoPaisa);
  const totalLifoValue = fromPaisa(totalLifoPaisa);
  const glInventoryBalance = resolveGlInventoryBalance(state.accounts, state);

  return {
    rows,
    skuCount: rows.length,
    totalUnits,
    totalWacValue,
    totalFifoValue,
    totalLifoValue,
    totalFifoCogs: fromPaisa(totalFifoCogsPaisa),
    totalLifoCogs: fromPaisa(totalLifoCogsPaisa),
    totalWacCogs: fromPaisa(totalWacCogsPaisa),
    fifoVsWacSpread: fromPaisa(totalFifoPaisa - totalWacPaisa),
    lifoVsWacSpread: fromPaisa(totalLifoPaisa - totalWacPaisa),
    fifoVsLifoSpread: fromPaisa(totalFifoPaisa - totalLifoPaisa),
    glInventoryBalance,
    glReconciliationDelta: fromPaisa(totalWacPaisa - toPaisa(glInventoryBalance)),
    nrvAlertCount,
  };
}

export function buildInventoryValuationCsv(report: InventoryValuationReport): string {
  const headers = [
    'SKU',
    'Item Name',
    'Unit',
    'On-Hand Qty',
    'WAC Unit Cost (NPR)',
    'WAC Value (NPR)',
    'FIFO Unit Cost (NPR)',
    'FIFO Value (NPR)',
    'LIFO Unit Cost (NPR)',
    'LIFO Value (NPR)',
    'FIFO vs WAC (NPR)',
    'LIFO vs WAC (NPR)',
    'FIFO COGS (NPR)',
    'LIFO COGS (NPR)',
    'NRV (NPR)',
    'Layer Source',
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const r of report.rows) {
    lines.push(
      [
        r.sku,
        r.name,
        r.unit,
        r.stockQty,
        r.wacUnitCost.toFixed(2),
        r.wacValue.toFixed(2),
        r.fifoUnitCost.toFixed(2),
        r.fifoValue.toFixed(2),
        r.lifoUnitCost.toFixed(2),
        r.lifoValue.toFixed(2),
        r.fifoVsWacDelta.toFixed(2),
        r.lifoVsWacDelta.toFixed(2),
        r.fifoCogs.toFixed(2),
        r.lifoCogs.toFixed(2),
        r.nrvValue.toFixed(2),
        r.layerSource,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  lines.push(
    [
      'TOTAL',
      `${report.skuCount} SKUs`,
      '',
      report.totalUnits,
      '',
      report.totalWacValue.toFixed(2),
      '',
      report.totalFifoValue.toFixed(2),
      '',
      report.totalLifoValue.toFixed(2),
      report.fifoVsWacSpread.toFixed(2),
      report.lifoVsWacSpread.toFixed(2),
      report.totalFifoCogs.toFixed(2),
      report.totalLifoCogs.toFixed(2),
      '',
      '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return withUtf8Bom(lines.join('\r\n'));
}

export function buildInventoryValuationXlsx(
  report: InventoryValuationReport,
  companyName: string,
  fiscalYear: string
): Uint8Array {
  return buildXlsxWorkbookBytes([
    {
      name: 'Summary',
      headers: ['Metric', 'Amount (NPR)', 'Audit Note'],
      rows: [
        ['Entity', companyName, `FY ${fiscalYear}`],
        ['Weighted Average Cost (WAC)', report.totalWacValue, 'Permitted under NFRS / NAS 2'],
        ['FIFO Valuation', report.totalFifoValue, 'Permitted under NFRS / NAS 2'],
        ['LIFO Valuation (Ref Only)', report.totalLifoValue, 'Comparative audit reference; disallowed by NAS 2'],
        ['FIFO − WAC Spread', report.fifoVsWacSpread, 'Closing asset variance'],
        ['FIFO − LIFO Spread', report.fifoVsLifoSpread, 'Price-trend impact on closing stock'],
        ['GL 1300 Balance', report.glInventoryBalance, 'Inventory asset ledger control'],
        ['WAC vs GL 1300 Delta', report.glReconciliationDelta, 'Reconciliation check (target 0.00)'],
      ],
      columnWidths: [32, 20, 46],
    },
    {
      name: 'SKU Breakdown',
      headers: [
        'SKU',
        'Item Name',
        'Unit',
        'Qty',
        'WAC Cost',
        'WAC Value',
        'FIFO Cost',
        'FIFO Value',
        'LIFO Cost',
        'LIFO Value',
        'FIFO − LIFO',
        'NRV Value',
        'NRV Check',
      ],
      rows: [
        ...report.rows.map((r) => [
          r.sku,
          r.name,
          r.unit,
          r.stockQty,
          r.wacUnitCost,
          r.wacValue,
          r.fifoUnitCost,
          r.fifoValue,
          r.lifoUnitCost,
          r.lifoValue,
          r.fifoVsLifoDelta,
          r.nrvValue,
          r.nrvAlert ? 'COST > NRV' : 'OK',
        ]),
        [
          { value: 'TOTAL', style: 'bold' },
          { value: `${report.skuCount} SKUs`, style: 'bold' },
          '',
          { value: report.totalUnits, type: 'number', style: 'bold' },
          '',
          { value: report.totalWacValue, type: 'number', style: 'boldCurrency' },
          '',
          { value: report.totalFifoValue, type: 'number', style: 'boldCurrency' },
          '',
          { value: report.totalLifoValue, type: 'number', style: 'boldCurrency' },
          { value: report.fifoVsLifoSpread, type: 'number', style: 'boldCurrency' },
          '',
          '',
        ],
      ],
      columnWidths: [14, 28, 8, 10, 13, 15, 13, 15, 13, 15, 14, 15, 12],
    },
  ]);
}
