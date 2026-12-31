import { addAdDays, getTodayAdIso } from './bikramSambat';
import { assertFiniteAmount, roundPaisa } from './doubleEntry';
import { fromPaisa, toPaisa } from './money';
import { InventoryItem, InvoiceLine, StockBatch, StockMovement } from './types';

export interface InventoryValuationSummary {
  totalAssetValue: number;
  totalUnits: number;
  skuCount: number;
  lowStockItems: InventoryItem[];
  expiredBatches: Array<{ item: InventoryItem; batch: StockBatch }>;
  expiringSoonBatches: Array<{ item: InventoryItem; batch: StockBatch }>;
}

/**
 * Keeps per-godown quantities synchronized with total stockQty.
 * When `strictGodownId` is provided for an outbound delta, stock is taken ONLY
 * from that godown and an error is thrown if insufficient stock exists there.
 */
function syncGodownStockDelta(
  stockByGodown: Record<string, number> | undefined,
  delta: number,
  options?: {
    preferredGodownId?: string;
    strictGodown?: boolean;
    currentTotalStock?: number;
    itemLabel?: string;
    unit?: string;
  }
): Record<string, number> | undefined {
  const preferredId = options?.preferredGodownId?.trim() || undefined;
  const shouldInitialize =
    !stockByGodown &&
    Boolean(preferredId && preferredId !== 'MAIN');

  if (!stockByGodown && !shouldInitialize) return undefined;

  const next: Record<string, number> = stockByGodown
    ? { ...stockByGodown }
    : { MAIN: roundPaisa(Math.max(0, options?.currentTotalStock ?? 0)) };

  if (delta >= 0) {
    const targetId = preferredId ?? 'MAIN';
    next[targetId] = roundPaisa((next[targetId] ?? 0) + delta);
    return next;
  }

  const outQty = Math.abs(delta);
  if (preferredId && options?.strictGodown) {
    const availInGodown = roundPaisa(Math.max(0, next[preferredId] ?? 0));
    if (outQty > availInGodown + 0.0001) {
      throw new Error(
        `Insufficient stock for ${options.itemLabel ?? 'SKU'} in godown ${preferredId}: available ${availInGodown} ${options.unit ?? 'units'}, requested ${outQty}.`
      );
    }
    next[preferredId] = roundPaisa(Math.max(0, availInGodown - outQty));
    return next;
  }

  let remaining = outQty;
  const firstKey = preferredId ?? 'MAIN';
  const orderedKeys = [firstKey, ...Object.keys(next).filter((k) => k !== firstKey)];
  for (const key of orderedKeys) {
    if (remaining <= 0) break;
    const avail = next[key] ?? 0;
    if (avail <= 0) continue;
    const take = Math.min(avail, remaining);
    next[key] = roundPaisa(avail - take);
    remaining = roundPaisa(remaining - take);
  }
  return next;
}

export function computeInventoryValuation(
  inventory: InventoryItem[],
  referenceDateAd = getTodayAdIso()
): InventoryValuationSummary {
  let totalValueCents = 0;
  let totalUnits = 0;
  const lowStockItems: InventoryItem[] = [];
  const expiredBatches: Array<{ item: InventoryItem; batch: StockBatch }> = [];
  const expiringSoonBatches: Array<{ item: InventoryItem; batch: StockBatch }> = [];
  const soonCutoff = addAdDays(referenceDateAd, 30);

  for (const item of inventory) {
    totalValueCents += toPaisa(item.stockQty * item.weightedAvgCost, `Valuation for ${item.sku}`);
    totalUnits = roundPaisa(totalUnits + item.stockQty);
    if (item.stockQty <= item.reorderLevel) {
      lowStockItems.push(item);
    }
    if (item.batches && item.batches.length > 0) {
      for (const batch of item.batches) {
        if (batch.qty <= 0 || !batch.expiryDateAd) continue;
        if (batch.expiryDateAd < referenceDateAd) {
          expiredBatches.push({ item, batch });
        } else if (batch.expiryDateAd <= soonCutoff) {
          expiringSoonBatches.push({ item, batch });
        }
      }
    }
  }

  return {
    totalAssetValue: fromPaisa(totalValueCents),
    totalUnits,
    skuCount: inventory.length,
    lowStockItems,
    expiredBatches,
    expiringSoonBatches,
  };
}

export function toBaseUnitQuantity(item: InventoryItem | undefined, qty: number, unit: string): number {
  if (!item) return qty;
  if (
    item.altUnit &&
    item.conversionFactor &&
    item.conversionFactor > 0 &&
    unit.trim().toLowerCase() === item.altUnit.trim().toLowerCase()
  ) {
    return roundPaisa(qty * item.conversionFactor);
  }
  return qty;
}

export function applyStockPurchase(
  inventory: InventoryItem[],
  movements: StockMovement[],
  params: {
    itemId: string;
    qty: number; // billed qty
    unit?: string;
    totalPurchaseCost: number; // base purchase + capitalized landed cost
    dateAd: string;
    dateBs: string;
    referenceNo: string;
    batchNo?: string;
    expiryDateAd?: string;
    godownId?: string;
    movementSeq?: number;
    batchSeq?: number;
  }
): { inventory: InventoryItem[]; movements: StockMovement[]; unitCost: number; baseQty: number } {
  const idx = inventory.findIndex((i) => i.id === params.itemId);
  if (idx === -1) {
    throw new Error('Inventory SKU not found.');
  }
  if (params.qty <= 0 || params.totalPurchaseCost < 0) {
    throw new Error('Purchase quantity must be positive.');
  }
  assertFiniteAmount(params.qty, 'Purchase quantity');
  assertFiniteAmount(params.totalPurchaseCost, 'Purchase cost');

  const existing = inventory[idx];
  const baseQty = toBaseUnitQuantity(existing, params.qty, params.unit ?? existing.unit);
  const oldTotalValue = roundPaisa(existing.stockQty * existing.weightedAvgCost);
  const newTotalQty = roundPaisa(existing.stockQty + baseQty);
  const newTotalValue = roundPaisa(oldTotalValue + params.totalPurchaseCost);

  // Store full precision so stockQty * weightedAvgCost matches GL 1300 to the exact paisa
  const newWeightedAvgCost = newTotalQty > 0 ? newTotalValue / newTotalQty : existing.weightedAvgCost;
  const purchaseUnitCost = roundPaisa(params.totalPurchaseCost / baseQty);
  const targetGodownId = params.godownId?.trim() || undefined;

  let nextBatches = existing.batches ? existing.batches.map((b) => ({ ...b })) : undefined;
  const cleanBatchNo = params.batchNo?.trim();
  if (cleanBatchNo || params.expiryDateAd || (nextBatches && nextBatches.length > 0)) {
    const batchLabel = cleanBatchNo || `LOT-${params.referenceNo}`;
    const batchSuffix = params.batchSeq ?? (nextBatches?.length ?? 0) + 1;
    const newBatch: StockBatch = {
      id: `batch_${existing.id}_${params.referenceNo}_${batchSuffix}`,
      batchNo: batchLabel,
      ...(params.expiryDateAd?.trim() ? { expiryDateAd: params.expiryDateAd.trim() } : {}),
      qty: baseQty,
      unitCost: purchaseUnitCost,
      ...(targetGodownId ? { godownId: targetGodownId } : {}),
    };
    nextBatches = [...(nextBatches ?? []), newBatch];
  }

  const nextGodowns = syncGodownStockDelta(existing.stockByGodown, baseQty, {
    ...(targetGodownId ? { preferredGodownId: targetGodownId } : {}),
    currentTotalStock: existing.stockQty,
  });
  const updatedItem: InventoryItem = {
    ...existing,
    stockQty: newTotalQty,
    weightedAvgCost: newWeightedAvgCost,
    ...(nextBatches ? { batches: nextBatches } : {}),
    ...(nextGodowns ? { stockByGodown: nextGodowns } : {}),
  };

  const movIdSeq = params.movementSeq ?? movements.length + 1;
  const movement: StockMovement = {
    id: `mov_${movIdSeq}_${params.referenceNo}_${existing.sku}`,
    dateAd: params.dateAd,
    dateBs: params.dateBs,
    itemId: existing.id,
    sku: existing.sku,
    itemName: existing.name,
    movementType: 'PURCHASE_IN',
    qtyDelta: baseQty,
    unitCost: purchaseUnitCost,
    totalCost: roundPaisa(params.totalPurchaseCost),
    referenceNo: params.referenceNo,
    ...(cleanBatchNo ? { batchNo: cleanBatchNo } : {}),
    ...(targetGodownId ? { godownId: targetGodownId } : {}),
  };

  const nextInventory = [...inventory];
  nextInventory[idx] = updatedItem;

  return {
    inventory: nextInventory,
    movements: [movement, ...movements],
    unitCost: purchaseUnitCost,
    baseQty,
  };
}

export function applyStockSaleDeduction(
  inventory: InventoryItem[],
  movements: StockMovement[],
  params: {
    lines: InvoiceLine[];
    dateAd: string;
    dateBs: string;
    billNo: string;
    godownId?: string;
    movementSeq?: number;
  }
): { inventory: InventoryItem[]; movements: StockMovement[]; lines: InvoiceLine[]; totalCogs: number } {
  const working: InventoryItem[] = inventory.map((item) => {
    const copy: InventoryItem = { ...item };
    if (item.batches) copy.batches = item.batches.map((b) => ({ ...b }));
    if (item.stockByGodown) copy.stockByGodown = { ...item.stockByGodown };
    return copy;
  });
  const newMovements: StockMovement[] = [];
  let totalCogsCents = 0;
  const dispatchGodownId = params.godownId?.trim() || undefined;
  const baseMovSeq = params.movementSeq ?? movements.length + 1;

  const updatedLines: InvoiceLine[] = params.lines.map((line) => {
    if (!line.itemId) return line;
    const item = working.find((i) => i.id === line.itemId);
    if (!item) {
      throw new Error(`Inventory item ${line.itemCode} does not exist.`);
    }

    const baseQty = assertFiniteAmount(
      toBaseUnitQuantity(item, line.quantity, line.unit),
      `Sale quantity for ${item.name}`
    );
    if (item.stockQty + 0.0001 < baseQty) {
      throw new Error(
        `Insufficient stock for ${item.name}: available ${item.stockQty} ${item.unit}, requested ${baseQty} ${item.unit}.`
      );
    }

    // Deduct from explicit dispatch godown strictly when specified
    const syncedSaleGodowns = syncGodownStockDelta(item.stockByGodown, -baseQty, {
      ...(dispatchGodownId ? { preferredGodownId: dispatchGodownId } : {}),
      strictGodown: Boolean(dispatchGodownId),
      currentTotalStock: item.stockQty,
      itemLabel: item.name,
      unit: item.unit,
    });

    let pickedBatchNo: string | undefined;
    let pickedBatchExpiry: string | undefined;
    if (item.batches && item.batches.length > 0) {
      const sortFefo = (a: StockBatch, b: StockBatch) => {
        if (a.expiryDateAd && b.expiryDateAd) return a.expiryDateAd.localeCompare(b.expiryDateAd);
        if (a.expiryDateAd) return -1;
        if (b.expiryDateAd) return 1;
        return 0;
      };
      const allNonExpired = item.batches
        .filter((b) => b.qty > 0 && (!b.expiryDateAd || b.expiryDateAd >= params.dateAd))
        .sort(sortFefo);

      const availableNonExpired = allNonExpired.reduce((sum, b) => sum + b.qty, 0);
      if (availableNonExpired + 0.0001 < baseQty) {
        const expiredQty = item.batches
          .filter((b) => b.qty > 0 && b.expiryDateAd && b.expiryDateAd < params.dateAd)
          .reduce((sum, b) => sum + b.qty, 0);
        throw new Error(
          `Cannot sell ${item.name}: only ${availableNonExpired} non-expired ${item.unit} available (${expiredQty} ${item.unit} expired). Write off expired stock via Stock Adjustment.`
        );
      }

      // Prefer batches matching dispatchGodownId first, then legacy un-assigned batches, then other lots
      const orderedBatches = dispatchGodownId
        ? [
            ...allNonExpired.filter((b) => b.godownId === dispatchGodownId),
            ...allNonExpired.filter((b) => !b.godownId),
            ...allNonExpired.filter((b) => b.godownId && b.godownId !== dispatchGodownId),
          ]
        : allNonExpired;

      let remainingToPick = baseQty;
      for (const batch of orderedBatches) {
        if (remainingToPick <= 0) break;
        const take = Math.min(batch.qty, remainingToPick);
        if (!pickedBatchNo && take > 0) {
          pickedBatchNo = batch.batchNo;
          pickedBatchExpiry = batch.expiryDateAd;
        }
        batch.qty = roundPaisa(batch.qty - take);
        remainingToPick = roundPaisa(remainingToPick - take);
      }
    }

    const oldTotalValue = roundPaisa(item.stockQty * item.weightedAvgCost);
    const newQty = roundPaisa(Math.max(0, item.stockQty - baseQty));
    const lineCogs =
      newQty <= 0.0001 ? oldTotalValue : roundPaisa(baseQty * item.weightedAvgCost);
    const unitCostAtSale = baseQty > 0 ? roundPaisa(lineCogs / baseQty) : 0;
    const newTotalValue = roundPaisa(Math.max(0, oldTotalValue - lineCogs));

    item.stockQty = newQty;
    item.weightedAvgCost = newQty > 0 ? newTotalValue / newQty : 0;
    if (syncedSaleGodowns) item.stockByGodown = syncedSaleGodowns;
    totalCogsCents += toPaisa(lineCogs, `COGS for ${item.sku}`);

    newMovements.push({
      id: `mov_${baseMovSeq + newMovements.length}_${params.billNo}_${item.sku}`,
      dateAd: params.dateAd,
      dateBs: params.dateBs,
      itemId: item.id,
      sku: item.sku,
      itemName: item.name,
      movementType: 'SALE_OUT',
      qtyDelta: -baseQty,
      unitCost: unitCostAtSale,
      totalCost: lineCogs,
      referenceNo: params.billNo,
      ...(pickedBatchNo ? { batchNo: pickedBatchNo } : {}),
      ...(dispatchGodownId ? { godownId: dispatchGodownId } : {}),
    });

    return {
      ...line,
      baseQuantity: baseQty,
      cogsUnitCost: unitCostAtSale,
      cogsTotal: lineCogs,
      ...(pickedBatchNo ? { batchNo: pickedBatchNo } : {}),
      ...(pickedBatchExpiry ? { batchExpiryAd: pickedBatchExpiry } : {}),
    };
  });

  return {
    inventory: working,
    movements: [...newMovements, ...movements],
    lines: updatedLines,
    totalCogs: fromPaisa(totalCogsCents),
  };
}

export function applyStockCreditNoteRestoration(
  inventory: InventoryItem[],
  movements: StockMovement[],
  params: {
    lines: Array<{
      itemId?: string;
      itemCode: string;
      unit: string;
      quantity: number;
      baseQuantity?: number;
      cogsRestored?: number;
      batchNo?: string;
    }>;
    dateAd: string;
    dateBs: string;
    creditNoteNo: string;
    godownId?: string;
    movementSeq?: number;
    batchSeq?: number;
  }
): { inventory: InventoryItem[]; movements: StockMovement[]; reversedCogs: number } {
  const working: InventoryItem[] = inventory.map((item) => {
    const copy: InventoryItem = { ...item };
    if (item.batches) copy.batches = item.batches.map((b) => ({ ...b }));
    if (item.stockByGodown) copy.stockByGodown = { ...item.stockByGodown };
    return copy;
  });
  const newMovements: StockMovement[] = [];
  let reversedCogsCents = 0;
  const targetGodownId = params.godownId?.trim() || undefined;
  const baseMovSeq = params.movementSeq ?? movements.length + 1;

  for (const line of params.lines) {
    if (!line.itemId || line.quantity <= 0) continue;
    const item = working.find((i) => i.id === line.itemId);
    if (!item) continue;

    const baseQty = line.baseQuantity ?? toBaseUnitQuantity(item, line.quantity, line.unit);
    const oldValue = roundPaisa(item.stockQty * item.weightedAvgCost);
    const restoredValue =
      line.cogsRestored !== undefined && line.cogsRestored > 0
        ? roundPaisa(line.cogsRestored)
        : roundPaisa(baseQty * item.weightedAvgCost);

    const newQty = roundPaisa(item.stockQty + baseQty);
    const newValue = roundPaisa(oldValue + restoredValue);
    item.stockQty = newQty;
    item.weightedAvgCost = newQty > 0 ? newValue / newQty : 0;
    const syncedCnGodowns = syncGodownStockDelta(item.stockByGodown, baseQty, {
      ...(targetGodownId ? { preferredGodownId: targetGodownId } : {}),
      currentTotalStock: roundPaisa(newQty - baseQty),
    });
    if (syncedCnGodowns) item.stockByGodown = syncedCnGodowns;

    if (item.batches && item.batches.length > 0) {
      const targetBatch = line.batchNo
        ? item.batches.find((b) => b.batchNo === line.batchNo)
        : item.batches[0];
      if (targetBatch) {
        targetBatch.qty = roundPaisa(targetBatch.qty + baseQty);
      } else {
        const batchSuffix = params.batchSeq ?? item.batches.length + 1;
        item.batches.push({
          id: `batch_ret_${item.id}_${params.creditNoteNo}_${batchSuffix}`,
          batchNo: line.batchNo || `RET-${params.creditNoteNo}`,
          qty: baseQty,
          unitCost: baseQty > 0 ? roundPaisa(restoredValue / baseQty) : 0,
          ...(targetGodownId ? { godownId: targetGodownId } : {}),
        });
      }
    }

    reversedCogsCents += toPaisa(restoredValue, `Restored COGS for ${item.sku}`);

    newMovements.push({
      id: `mov_${baseMovSeq + newMovements.length}_${params.creditNoteNo}_${item.sku}`,
      dateAd: params.dateAd,
      dateBs: params.dateBs,
      itemId: item.id,
      sku: item.sku,
      itemName: item.name,
      movementType: 'CREDIT_NOTE_IN',
      qtyDelta: baseQty,
      unitCost: baseQty > 0 ? roundPaisa(restoredValue / baseQty) : 0,
      totalCost: restoredValue,
      referenceNo: params.creditNoteNo,
      ...(line.batchNo ? { batchNo: line.batchNo } : {}),
      ...(targetGodownId ? { godownId: targetGodownId } : {}),
    });
  }

  return {
    inventory: working,
    movements: [...newMovements, ...movements],
    reversedCogs: fromPaisa(reversedCogsCents),
  };
}

export function applyStockDebitNoteOut(
  inventory: InventoryItem[],
  movements: StockMovement[],
  params: {
    itemId: string;
    qty: number; // base unit quantity returned to supplier
    dateAd: string;
    dateBs: string;
    debitNoteNo: string;
    godownId?: string;
    movementSeq?: number;
  }
): { inventory: InventoryItem[]; movements: StockMovement[]; stockCostCredited: number } {
  const idx = inventory.findIndex((i) => i.id === params.itemId);
  if (idx === -1) throw new Error('Inventory SKU not found.');
  const existing = inventory[idx];
  if (params.qty <= 0) throw new Error('Return quantity must be positive.');
  if (existing.stockQty + 0.0001 < params.qty) {
    throw new Error(`Insufficient stock for supplier return: available ${existing.stockQty} ${existing.unit}.`);
  }

  const targetGodownId = params.godownId?.trim() || undefined;
  const nextDnGodowns = syncGodownStockDelta(existing.stockByGodown, -params.qty, {
    ...(targetGodownId ? { preferredGodownId: targetGodownId } : {}),
    strictGodown: Boolean(targetGodownId),
    currentTotalStock: existing.stockQty,
    itemLabel: existing.name,
    unit: existing.unit,
  });

  const nextBatches = existing.batches ? existing.batches.map((b) => ({ ...b })) : undefined;
  if (nextBatches && nextBatches.length > 0) {
    let rem = params.qty;
    for (let i = nextBatches.length - 1; i >= 0 && rem > 0; i--) {
      if (targetGodownId && nextBatches[i].godownId && nextBatches[i].godownId !== targetGodownId) {
        continue;
      }
      const take = Math.min(nextBatches[i].qty, rem);
      nextBatches[i].qty = roundPaisa(nextBatches[i].qty - take);
      rem = roundPaisa(rem - take);
    }
    if (rem > 0) {
      for (let i = nextBatches.length - 1; i >= 0 && rem > 0; i--) {
        const take = Math.min(nextBatches[i].qty, rem);
        nextBatches[i].qty = roundPaisa(nextBatches[i].qty - take);
        rem = roundPaisa(rem - take);
      }
    }
  }

  const oldValue = roundPaisa(existing.stockQty * existing.weightedAvgCost);
  const newQty = roundPaisa(Math.max(0, existing.stockQty - params.qty));
  const stockCostCredited =
    newQty <= 0.0001 ? oldValue : roundPaisa(params.qty * existing.weightedAvgCost);
  const newValue = roundPaisa(Math.max(0, oldValue - stockCostCredited));

  const updatedItem: InventoryItem = {
    ...existing,
    stockQty: newQty,
    weightedAvgCost: newQty > 0 ? newValue / newQty : 0,
    ...(nextBatches ? { batches: nextBatches } : {}),
    ...(nextDnGodowns ? { stockByGodown: nextDnGodowns } : {}),
  };

  const movIdSeq = params.movementSeq ?? movements.length + 1;
  const movement: StockMovement = {
    id: `mov_${movIdSeq}_${params.debitNoteNo}_${existing.sku}`,
    dateAd: params.dateAd,
    dateBs: params.dateBs,
    itemId: existing.id,
    sku: existing.sku,
    itemName: existing.name,
    movementType: 'DEBIT_NOTE_OUT',
    qtyDelta: -params.qty,
    unitCost: params.qty > 0 ? roundPaisa(stockCostCredited / params.qty) : 0,
    totalCost: stockCostCredited,
    referenceNo: params.debitNoteNo,
    ...(targetGodownId ? { godownId: targetGodownId } : {}),
  };

  const nextInventory = [...inventory];
  nextInventory[idx] = updatedItem;

  return {
    inventory: nextInventory,
    movements: [movement, ...movements],
    stockCostCredited,
  };
}

export function applyStockAdjustment(
  inventory: InventoryItem[],
  movements: StockMovement[],
  params: {
    itemId: string;
    direction: 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT';
    qty: number;
    unitCostOverride?: number;
    dateAd: string;
    dateBs: string;
    referenceNo: string;
    batchNo?: string;
    godownId?: string;
    movementSeq?: number;
    batchSeq?: number;
  }
): { inventory: InventoryItem[]; movements: StockMovement[]; adjustmentValue: number } {
  const idx = inventory.findIndex((i) => i.id === params.itemId);
  if (idx === -1) throw new Error('Inventory SKU not found.');
  if (params.qty <= 0) throw new Error('Adjustment quantity must be greater than zero.');

  const existing = inventory[idx];
  const oldValue = roundPaisa(existing.stockQty * existing.weightedAvgCost);
  const nextBatches = existing.batches ? existing.batches.map((b) => ({ ...b })) : undefined;
  const targetGodownId = params.godownId?.trim() || undefined;
  const movIdSeq = params.movementSeq ?? movements.length + 1;

  if (params.direction === 'ADJUSTMENT_OUT') {
    if (existing.stockQty + 0.0001 < params.qty) {
      throw new Error(
        `Cannot write off ${params.qty} ${existing.unit}; only ${existing.stockQty} ${existing.unit} on hand.`
      );
    }
    const nextAdjOutGodowns = syncGodownStockDelta(existing.stockByGodown, -params.qty, {
      ...(targetGodownId ? { preferredGodownId: targetGodownId } : {}),
      strictGodown: Boolean(targetGodownId),
      currentTotalStock: existing.stockQty,
      itemLabel: existing.name,
      unit: existing.unit,
    });
    if (nextBatches && nextBatches.length > 0) {
      let rem = params.qty;
      if (params.batchNo) {
        const b = nextBatches.find((lot) => lot.batchNo === params.batchNo);
        if (b && b.qty > 0) {
          const take = Math.min(b.qty, rem);
          b.qty = roundPaisa(b.qty - take);
          rem = roundPaisa(rem - take);
        }
      }
      for (const b of nextBatches) {
        if (rem <= 0) break;
        if (b.qty <= 0) continue;
        const take = Math.min(b.qty, rem);
        b.qty = roundPaisa(b.qty - take);
        rem = roundPaisa(rem - take);
      }
    }

    const newQty = roundPaisa(Math.max(0, existing.stockQty - params.qty));
    const adjustmentValue =
      newQty <= 0.0001 ? oldValue : roundPaisa(params.qty * existing.weightedAvgCost);
    const newValue = roundPaisa(Math.max(0, oldValue - adjustmentValue));

    const nextInventory = [...inventory];
    nextInventory[idx] = {
      ...existing,
      stockQty: newQty,
      weightedAvgCost: newQty > 0 ? newValue / newQty : 0,
      ...(nextBatches ? { batches: nextBatches } : {}),
      ...(nextAdjOutGodowns ? { stockByGodown: nextAdjOutGodowns } : {}),
    };

    const movement: StockMovement = {
      id: `mov_${movIdSeq}_${params.referenceNo}_${existing.sku}`,
      dateAd: params.dateAd,
      dateBs: params.dateBs,
      itemId: existing.id,
      sku: existing.sku,
      itemName: existing.name,
      movementType: 'ADJUSTMENT_OUT',
      qtyDelta: -params.qty,
      unitCost: params.qty > 0 ? roundPaisa(adjustmentValue / params.qty) : 0,
      totalCost: adjustmentValue,
      referenceNo: params.referenceNo,
      ...(params.batchNo ? { batchNo: params.batchNo } : {}),
      ...(targetGodownId ? { godownId: targetGodownId } : {}),
    };

    return {
      inventory: nextInventory,
      movements: [movement, ...movements],
      adjustmentValue,
    };
  }

  // ADJUSTMENT_IN (Physical count surplus) — never fabricate cost from sellingPrice
  let unitCost: number;
  if (params.unitCostOverride !== undefined && Number.isFinite(params.unitCostOverride) && params.unitCostOverride > 0) {
    unitCost = assertFiniteAmount(params.unitCostOverride, 'Surplus unit cost');
  } else if (existing.weightedAvgCost > 0) {
    unitCost = existing.weightedAvgCost;
  } else {
    throw new Error(
      `Surplus adjustment for ${existing.sku} requires an explicit unit cost because its weighted average cost is 0.`
    );
  }

  const adjustmentValue = roundPaisa(params.qty * unitCost);
  const newQty = roundPaisa(existing.stockQty + params.qty);
  const newValue = roundPaisa(oldValue + adjustmentValue);

  if (nextBatches) {
    const batchSuffix = params.batchSeq ?? nextBatches.length + 1;
    nextBatches.push({
      id: `batch_adj_${existing.id}_${params.referenceNo}_${batchSuffix}`,
      batchNo: params.batchNo || `ADJ-${params.referenceNo}`,
      qty: params.qty,
      unitCost: roundPaisa(unitCost),
      ...(targetGodownId ? { godownId: targetGodownId } : {}),
    });
  }

  const nextAdjInGodowns = syncGodownStockDelta(existing.stockByGodown, params.qty, {
    ...(targetGodownId ? { preferredGodownId: targetGodownId } : {}),
    currentTotalStock: existing.stockQty,
  });
  const nextInventory = [...inventory];
  nextInventory[idx] = {
    ...existing,
    stockQty: newQty,
    weightedAvgCost: newQty > 0 ? newValue / newQty : 0,
    ...(nextBatches ? { batches: nextBatches } : {}),
    ...(nextAdjInGodowns ? { stockByGodown: nextAdjInGodowns } : {}),
  };

  const movement: StockMovement = {
    id: `mov_${movIdSeq}_${params.referenceNo}_${existing.sku}`,
    dateAd: params.dateAd,
    dateBs: params.dateBs,
    itemId: existing.id,
    sku: existing.sku,
    itemName: existing.name,
    movementType: 'ADJUSTMENT_IN',
    qtyDelta: params.qty,
    unitCost: roundPaisa(unitCost),
    totalCost: adjustmentValue,
    referenceNo: params.referenceNo,
    ...(params.batchNo ? { batchNo: params.batchNo } : {}),
    ...(targetGodownId ? { godownId: targetGodownId } : {}),
  };

  return {
    inventory: nextInventory,
    movements: [movement, ...movements],
    adjustmentValue,
  };
}
