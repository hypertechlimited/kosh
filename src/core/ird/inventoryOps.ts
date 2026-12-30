import {
  adToBs,
  resolvePostingFiscalYear,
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
    godownId?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; adjustmentValue: number } {
  if (!input.reasonDetail.trim()) {
    throw new Error('Mandatory reason is required for stock adjustments.');
  }
  const bsParts = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const adjSeqResult = nextSeq(state.nextStockAdjSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const adjRef = `ADJ-${fiscalYear}-${String(adjSeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const nextMovementSeq = state.nextMovementSeq ?? state.stockMovements.length + 1;
  const nextBatchSeq = state.nextBatchSeq ?? 1;

  const adjResult = applyStockAdjustment(state.inventory, state.stockMovements, {
    itemId: input.itemId,
    direction: input.direction,
    qty: input.qty,
    unitCostOverride: input.unitCostOverride,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    referenceNo: adjRef,
    batchNo: input.batchNo,
    godownId: input.godownId,
    movementSeq: nextMovementSeq,
    batchSeq: nextBatchSeq,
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
      nextMovementSeq: nextMovementSeq + (adjResult.movements.length - state.stockMovements.length),
      nextBatchSeq: input.direction === 'ADJUSTMENT_IN' ? nextBatchSeq + 1 : nextBatchSeq,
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
    tierPrices?: InventoryItem['tierPrices'];
    hsCode?: string;
    rackLocation?: string;
    genericName?: string;
    customFields?: Record<string, string>;
    isVatExempt: boolean;
    initialCost?: number;
    initialQty?: number;
    godownId?: string;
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
  const fiscalYear = resolvePostingFiscalYear(state.company, activeBsParts.formatted);
  const cleanAltUnit = input.altUnit?.trim();
  const factor = input.conversionFactor && input.conversionFactor > 1 ? input.conversionFactor : undefined;

  const openingQty = input.initialQty && input.initialQty > 0 ? roundPaisa(input.initialQty) : 0;
  const openingCost = input.initialCost && input.initialCost > 0 ? roundPaisa(input.initialCost) : 0;
  if (openingQty > 0 && openingCost <= 0) {
    throw new Error('Opening stock quantity requires a positive opening unit cost for GL 1300 valuation.');
  }

  const openingValue = roundPaisa(openingQty * openingCost);
  const skuSeq = state.nextSkuSeq ?? state.inventory.length + 1;
  const itemId = `sku_${cleanSku.toLowerCase()}_${skuSeq}`;
  const openingGodownId = input.godownId?.trim() || undefined;
  const nextMovementSeq = state.nextMovementSeq ?? state.stockMovements.length + 1;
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
    ...(input.tierPrices && Object.keys(input.tierPrices).length > 0 ? { tierPrices: input.tierPrices } : {}),
    ...(input.hsCode?.trim() ? { hsCode: input.hsCode.trim() } : {}),
    ...(input.rackLocation?.trim() ? { rackLocation: input.rackLocation.trim() } : {}),
    ...(input.genericName?.trim() ? { genericName: input.genericName.trim() } : {}),
    ...(input.customFields && Object.keys(input.customFields).length > 0 ? { customFields: input.customFields } : {}),
    isVatExempt: input.isVatExempt,
    ...(openingQty > 0 && openingGodownId ? { stockByGodown: { [openingGodownId]: openingQty } } : {}),
    ...(openingQty > 0
      ? {
          batches: [
            {
              id: `batch_open_${itemId}`,
              batchNo: 'OPENING',
              qty: openingQty,
              unitCost: openingCost,
              ...(openingGodownId ? { godownId: openingGodownId } : {}),
            },
          ],
        }
      : {}),
  };

  let nextMovements = state.stockMovements;
  let nextJournals = state.journalEntries;
  let nextVoucherMap = state.nextVoucherSeqByFy;
  let updatedMovementSeq = nextMovementSeq;

  if (openingQty > 0 && openingValue > 0) {
    assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
    const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
    const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
    nextVoucherMap = vchSeqResult.updated;
    updatedMovementSeq = nextMovementSeq + 1;

    nextMovements = [
      {
        id: `mov_open_${nextMovementSeq}_${itemId}`,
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
        ...(openingGodownId ? { godownId: openingGodownId } : {}),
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
      nextSkuSeq: skuSeq + 1,
      nextMovementSeq: updatedMovementSeq,
    },
  };
}

export function getGodownList(state: Pick<KoshLedgerState, 'godowns'>) {
  if (state.godowns && state.godowns.length > 0) {
    return state.godowns;
  }
  return [{ id: 'MAIN', name: 'Main Store / Godown' }];
}

export function getItemGodownStockMap(
  item: Pick<InventoryItem, 'stockQty' | 'stockByGodown'>,
  godowns: Array<{ id: string }>
): Record<string, number> {
  const result: Record<string, number> = {};
  const primaryId = godowns[0]?.id ?? 'MAIN';
  for (const g of godowns) {
    result[g.id] = roundPaisa(Math.max(0, item.stockByGodown?.[g.id] ?? 0));
  }
  const transitQty = roundPaisa(Math.max(0, item.stockByGodown?.['__TRANSIT__'] ?? 0));
  if (transitQty > 0) {
    result['__TRANSIT__'] = transitQty;
  }
  const allocated = roundPaisa(Object.values(result).reduce((s, q) => s + q, 0));
  const unallocated = roundPaisa(Math.max(0, item.stockQty - allocated));
  result[primaryId] = roundPaisa((result[primaryId] ?? 0) + unallocated);
  return result;
}

export function addGodown(
  state: KoshLedgerState,
  input: {
    name: string;
    location?: string;
    code?: string;
    kind?: 'RETAIL_STORE' | 'MAIN_GODOWN' | 'BRANCH_DEPOT' | 'TRANSIT_HOLD';
    managerName?: string;
    phone?: string;
    capacityNote?: string;
    timestampIso?: string;
  }
): {
  state: KoshLedgerState;
  godown: {
    id: string;
    name: string;
    location?: string;
    code?: string;
    kind?: 'RETAIL_STORE' | 'MAIN_GODOWN' | 'BRANCH_DEPOT' | 'TRANSIT_HOLD';
    managerName?: string;
    phone?: string;
    capacityNote?: string;
  };
} {
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error('Godown name is required.');
  }
  const current = getGodownList(state);
  if (current.some((g) => g.name.toLowerCase() === cleanName.toLowerCase())) {
    throw new Error(`Godown "${cleanName}" already exists.`);
  }
  const baseSlug = cleanName.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'GODOWN';
  let id = baseSlug;
  let suffix = 2;
  while (current.some((g) => g.id === id)) {
    id = `${baseSlug}_${suffix}`;
    suffix += 1;
  }
  const godown = {
    id,
    name: cleanName,
    ...(input.location?.trim() ? { location: input.location.trim() } : {}),
    ...(input.code?.trim() ? { code: input.code.trim().toUpperCase() } : {}),
    ...(input.kind ? { kind: input.kind } : {}),
    ...(input.managerName?.trim() ? { managerName: input.managerName.trim() } : {}),
    ...(input.phone?.trim() ? { phone: input.phone.trim() } : {}),
    ...(input.capacityNote?.trim() ? { capacityNote: input.capacityNote.trim() } : {}),
  };
  return {
    godown,
    state: {
      ...state,
      godowns: [...current, godown],
    },
  };
}

export function transferStockBetweenGodowns(
  state: KoshLedgerState,
  input: {
    itemId: string;
    fromGodownId: string;
    toGodownId: string;
    qty: number;
    dateAd: string;
    note?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; transferRef: string } {
  if (input.fromGodownId === input.toGodownId) {
    throw new Error('Source and destination godowns must be different.');
  }
  if (!Number.isFinite(input.qty) || input.qty <= 0) {
    throw new Error('Transfer quantity must be greater than 0.');
  }
  const godowns = getGodownList(state);
  const fromGodown = godowns.find((g) => g.id === input.fromGodownId);
  const toGodown = godowns.find((g) => g.id === input.toGodownId);
  if (!fromGodown || !toGodown) {
    throw new Error('Both source and destination godowns must exist.');
  }
  const item = state.inventory.find((i) => i.id === input.itemId);
  if (!item) {
    throw new Error('Inventory SKU not found.');
  }

  const byGodown = getItemGodownStockMap(item, godowns);
  const available = byGodown[fromGodown.id] ?? 0;
  const qty = roundPaisa(input.qty);
  if (qty > available + 0.0001) {
    throw new Error(
      `Insufficient stock in ${fromGodown.name}: available ${available} ${item.unit}, requested ${qty}.`
    );
  }

  byGodown[fromGodown.id] = roundPaisa(Math.max(0, available - qty));
  byGodown[toGodown.id] = roundPaisa((byGodown[toGodown.id] ?? 0) + qty);

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const trSeqResult = nextSeq(
    state.nextTransferSeqByFy,
    fiscalYear,
    state.stockMovements.filter((m) => m.movementType === 'GODOWN_TRANSFER').length + 1
  );
  const nextMovementSeq = state.nextMovementSeq ?? state.stockMovements.length + 1;
  const transferRef = `TR-${fiscalYear}-${String(trSeqResult.seq).padStart(4, '0')}`;
  const moveValue = roundPaisa(qty * item.weightedAvgCost);

  const nextInventory = state.inventory.map((i) =>
    i.id === item.id ? { ...i, stockByGodown: byGodown } : i
  );
  const movement = {
    id: `mov_tr_${nextMovementSeq}_${transferRef}`,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    itemId: item.id,
    sku: item.sku,
    itemName: item.name,
    movementType: 'GODOWN_TRANSFER' as const,
    qtyDelta: 0, // total SKU stock and GL 1300 valuation are unchanged
    unitCost: item.weightedAvgCost,
    totalCost: moveValue,
    referenceNo: transferRef,
    godownId: fromGodown.id,
    toGodownId: toGodown.id,
  };

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'GODOWN_TRANSFER',
    entityType: 'INVENTORY',
    entityRef: transferRef,
    actor: state.company.operatorName,
    summary: `Transferred ${qty} ${item.unit} of ${item.sku} from ${fromGodown.name} to ${toGodown.name}${input.note?.trim() ? ` (${input.note.trim()})` : ''}`,
    payloadSnapshot: JSON.stringify({
      transferRef,
      sku: item.sku,
      qty,
      fromGodownId: fromGodown.id,
      toGodownId: toGodown.id,
    }),
  });

  return {
    transferRef,
    state: {
      ...state,
      godowns,
      inventory: nextInventory,
      stockMovements: [movement, ...state.stockMovements],
      auditLogs,
      nextTransferSeqByFy: trSeqResult.updated,
      nextMovementSeq: nextMovementSeq + 1,
    },
  };
}


