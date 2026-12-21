import {
  adToBs,
  getNepalFiscalYearFromBs,
} from '../bikramSambat';
import {
  assertBalancedJournal,
  assertFiscalYearOpen,
  roundPaisa,
} from '../doubleEntry';
import { applyStockAdjustment } from '../inventoryEngine';
import {
  InventoryItem,
  JournalLine,
  KoshLedgerState,
} from '../types';
import { appendAuditLog, nextSeq } from './auditAndSeq';


export function postStockAdjustment(
  state: KoshLedgerState,
  input: {
    itemId: string;
    direction: 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT';
    qty: number;
    dateAd: string;
    reasonDetail: string;
    batchNo?: string;
    unitCostOverride?: number;
    timestampIso?: string;
  }
): { state: KoshLedgerState; adjustmentValue: number } {
  if (!input.reasonDetail.trim()) {
    throw new Error('Mandatory reason is required for stock adjustments.');
  }
  const bsParts = adToBs(input.dateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const adjSeqResult = nextSeq(state.nextStockAdjSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const adjRef = `ADJ-${fiscalYear}-${String(adjSeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();

  const adjResult = applyStockAdjustment(state.inventory, state.stockMovements, {
    itemId: input.itemId,
    direction: input.direction,
    qty: input.qty,
    unitCostOverride: input.unitCostOverride,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    referenceNo: adjRef,
    batchNo: input.batchNo,
  });

  const item = state.inventory.find((i) => i.id === input.itemId);
  const jLines: JournalLine[] =
    input.direction === 'ADJUSTMENT_OUT'
      ? [
          {
            accountCode: '5060',
            debit: adjResult.adjustmentValue,
            credit: 0,
            narration: `Shrinkage/Write-off ${item?.sku ?? ''}: ${input.reasonDetail}`,
          },
          {
            accountCode: '1300',
            debit: 0,
            credit: adjResult.adjustmentValue,
            narration: `Inventory reduced (${adjRef})`,
          },
        ]
      : [
          {
            accountCode: '1300',
            debit: adjResult.adjustmentValue,
            credit: 0,
            narration: `Physical count surplus ${item?.sku ?? ''} (${adjRef})`,
          },
          {
            accountCode: '5060',
            debit: 0,
            credit: adjResult.adjustmentValue,
            narration: `Shrinkage/Count recovery: ${input.reasonDetail}`,
          },
        ];

  if (adjResult.adjustmentValue > 0) {
    assertBalancedJournal(jLines);
  }

  const journalEntries =
    adjResult.adjustmentValue > 0
      ? [
          {
            id: `je_${voucherNo}`,
            voucherNo,
            dateAd: input.dateAd,
            dateBs: bsParts.formatted,
            fiscalYear,
            sourceType: 'STOCK_ADJUSTMENT' as const,
            sourceId: adjRef,
            narration: `Stock ${input.direction === 'ADJUSTMENT_OUT' ? 'Shrinkage/Write-off' : 'Surplus'} ${item?.name ?? ''}: ${input.reasonDetail}`,
            lines: jLines,
            createdAtIso: nowIso,
            createdBy: state.company.operatorName,
          },
          ...state.journalEntries,
        ]
      : state.journalEntries;

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'STOCK_ADJUSTMENT',
    entityType: 'INVENTORY',
    entityRef: adjRef,
    actor: state.company.operatorName,
    summary: `${input.direction === 'ADJUSTMENT_OUT' ? 'Wrote off' : 'Added surplus'} ${input.qty} ${item?.unit ?? 'units'} of ${item?.sku ?? 'SKU'} (NPR ${adjResult.adjustmentValue.toFixed(2)})`,
    payloadSnapshot: JSON.stringify({
      adjRef,
      sku: item?.sku,
      direction: input.direction,
      qty: input.qty,
      value: adjResult.adjustmentValue,
      reason: input.reasonDetail,
    }),
  });

  return {
    adjustmentValue: adjResult.adjustmentValue,
    state: {
      ...state,
      inventory: adjResult.inventory,
      stockMovements: adjResult.movements,
      journalEntries,
      auditLogs,
      nextStockAdjSeqByFy: adjSeqResult.updated,
      nextVoucherSeqByFy: vchSeqResult.updated,
    },
  };
}

export function addInventorySku(
  state: KoshLedgerState,
  input: {
    sku: string;
    barcode?: string;
    name: string;
    unit: string;
    altUnit?: string;
    conversionFactor?: number;
    reorderLevel: number;
    sellingPrice: number;
    isVatExempt: boolean;
    initialCost?: number;
    initialQty?: number;
    timestampIso?: string;
  }
): { state: KoshLedgerState; item: InventoryItem } {
  const cleanSku = input.sku.trim().toUpperCase();
  const cleanBarcode = input.barcode?.trim();
  const cleanName = input.name.trim();
  if (!cleanSku || !cleanName) {
    throw new Error('SKU code and product name are required.');
  }
  if (state.inventory.some((i) => i.sku.toUpperCase() === cleanSku)) {
    throw new Error(`SKU ${cleanSku} already exists.`);
  }
  if (
    cleanBarcode &&
    state.inventory.some((i) => i.barcode && i.barcode.trim().toLowerCase() === cleanBarcode.toLowerCase())
  ) {
    throw new Error(`Barcode ${cleanBarcode} is already assigned to another item.`);
  }
  if (input.sellingPrice <= 0) {
    throw new Error('Selling price must be greater than NPR 0.');
  }

  const nowIso = input.timestampIso ?? new Date().toISOString();
  const activeDateAd = state.company.activeDateAd ?? nowIso.slice(0, 10);
  const activeBsParts = adToBs(activeDateAd);
  const fiscalYear = getNepalFiscalYearFromBs(activeBsParts.formatted);
  const cleanAltUnit = input.altUnit?.trim();
  const factor = input.conversionFactor && input.conversionFactor > 1 ? input.conversionFactor : undefined;

  const openingQty = input.initialQty && input.initialQty > 0 ? roundPaisa(input.initialQty) : 0;
  const openingCost = input.initialCost && input.initialCost > 0 ? roundPaisa(input.initialCost) : 0;
  if (openingQty > 0 && openingCost <= 0) {
    throw new Error('Opening stock quantity requires a positive opening unit cost for GL 1300 valuation.');
  }

  const openingValue = roundPaisa(openingQty * openingCost);
  const itemId = `sku_${cleanSku.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const item: InventoryItem = {
    id: itemId,
    sku: cleanSku,
    ...(cleanBarcode ? { barcode: cleanBarcode } : {}),
    name: cleanName,
    unit: input.unit.trim() || 'Pcs',
    ...(cleanAltUnit && factor ? { altUnit: cleanAltUnit, conversionFactor: factor } : {}),
    stockQty: openingQty,
    reorderLevel: Math.max(0, input.reorderLevel),
    weightedAvgCost: openingCost,
    sellingPrice: roundPaisa(input.sellingPrice),
    isVatExempt: input.isVatExempt,
    ...(openingQty > 0
      ? {
          batches: [
            {
              id: `batch_open_${itemId}`,
              batchNo: 'OPENING',
              qty: openingQty,
              unitCost: openingCost,
            },
          ],
        }
      : {}),
  };

  let nextMovements = state.stockMovements;
  let nextJournals = state.journalEntries;
  let nextVoucherMap = state.nextVoucherSeqByFy;

  if (openingQty > 0 && openingValue > 0) {
    assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
    const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
    const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
    nextVoucherMap = vchSeqResult.updated;

    nextMovements = [
      {
        id: `mov_open_${itemId}`,
        dateAd: activeDateAd,
        dateBs: activeBsParts.formatted,
        itemId,
        sku: cleanSku,
        itemName: cleanName,
        movementType: 'OPENING',
        qtyDelta: openingQty,
        unitCost: openingCost,
        totalCost: openingValue,
        referenceNo: voucherNo,
        batchNo: 'OPENING',
      },
      ...state.stockMovements,
    ];

    const openLines: JournalLine[] = [
      {
        accountCode: '1300',
        debit: openingValue,
        credit: 0,
        narration: `Opening inventory ${cleanSku} (${openingQty} ${item.unit})`,
      },
      {
        accountCode: '3010',
        debit: 0,
        credit: openingValue,
        narration: `Owner capital for opening stock ${cleanSku}`,
      },
    ];
    assertBalancedJournal(openLines);

    nextJournals = [
      {
        id: `je_${voucherNo}`,
        voucherNo,
        dateAd: activeDateAd,
        dateBs: activeBsParts.formatted,
        fiscalYear,
        sourceType: 'OPENING',
        sourceId: itemId,
        narration: `Opening Inventory SKU ${cleanSku} (${cleanName})`,
        lines: openLines,
        createdAtIso: nowIso,
        createdBy: state.company.operatorName,
      },
      ...state.journalEntries,
    ];
  }

  const todayBs = activeBsParts.formatted;
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: todayBs,
    action: 'ADD_INVENTORY_SKU',
    entityType: 'INVENTORY',
    entityRef: cleanSku,
    actor: state.company.operatorName,
    summary: `Added SKU ${cleanSku} (${cleanName}) at selling rate NPR ${item.sellingPrice.toFixed(2)}${openingQty > 0 ? ` with opening stock ${openingQty} (NPR ${openingValue.toFixed(2)})` : ''}`,
    payloadSnapshot: JSON.stringify({
      sku: cleanSku,
      name: cleanName,
      sellingPrice: item.sellingPrice,
      openingQty,
      openingValue,
    }),
  });

  return {
    item,
    state: {
      ...state,
      inventory: [item, ...state.inventory],
      stockMovements: nextMovements,
      journalEntries: nextJournals,
      auditLogs,
      nextVoucherSeqByFy: nextVoucherMap,
    },
  };
}

