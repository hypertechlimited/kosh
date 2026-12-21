import { assertFiniteAmount, roundPaisa } from './doubleEntry';
import { InventoryItem, InvoiceLine, StockBatch, StockMovement } from './types';

export interface InventoryValuationSummary {
  totalAssetValue: number;
  totalUnits: number;
  skuCount: number;
  lowStockItems: InventoryItem[];
  expiredBatches: Array<{ item: InventoryItem; batch: StockBatch }>;
  expiringSoonBatches: Array<{ item: InventoryItem; batch: StockBatch }>;
}

function addDaysIso(dateAd: string, days: number): string {
  const d = new Date(`${dateAd}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function syncGodownStockDelta(
  stockByGodown: Record<string, number> | undefined,
  delta: number
): Record<string, number> | undefined {
  if (!stockByGodown) return undefined;
  const next = { ...stockByGodown };
  if (delta >= 0) {
    next.MAIN = roundPaisa((next.MAIN ?? 0) + delta);
    return next;
  }
  let remaining = Math.abs(delta);
  const orderedKeys = ['MAIN', ...Object.keys(next).filter((k) => k !== 'MAIN')];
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
  referenceDateAd = new Date().toISOString().slice(0, 10)
): InventoryValuationSummary {
  let totalValueCents = 0;
  let totalUnits = 0;
  const lowStockItems: InventoryItem[] = [];
  const expiredBatches: Array<{ item: InventoryItem; batch: StockBatch }> = [];
  const expiringSoonBatches: Array<{ item: InventoryItem; batch: StockBatch }> = [];
  const soonCutoff = addDaysIso(referenceDateAd, 30);

  for (const item of inventory) {
    totalValueCents += Math.round(item.stockQty * item.weightedAvgCost * 100);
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
    totalAssetValue: totalValueCents / 100,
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

  let nextBatches = existing.batches ? existing.batches.map((b) => ({ ...b })) : undefined;
  const cleanBatchNo = params.batchNo?.trim();
  if (cleanBatchNo || params.expiryDateAd || (nextBatches && nextBatches.length > 0)) {
    const batchLabel = cleanBatchNo || `LOT-${params.referenceNo}`;
    const newBatch: StockBatch = {
      id: `batch_${existing.id}_${(nextBatches?.length ?? 0) + 1}_${Date.now()}`,
      batchNo: batchLabel,
      expiryDateAd: params.expiryDateAd?.trim() || undefined,
      qty: baseQty,
      unitCost: purchaseUnitCost,
    };
    nextBatches = [...(nextBatches ?? []), newBatch];
  }

  const nextGodowns = syncGodownStockDelta(existing.stockByGodown, baseQty);
  const updatedItem: InventoryItem = {
    ...existing,
    stockQty: newTotalQty,
    weightedAvgCost: newWeightedAvgCost,
    ...(nextBatches ? { batches: nextBatches } : {}),
    ...(nextGodowns ? { stockByGodown: nextGodowns } : {}),
  };

  const movement: StockMovement = {
    id: `mov_${movements.length + 1}_${params.referenceNo}`,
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
    batchNo: cleanBatchNo,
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
  }
): { inventory: InventoryItem[]; movements: StockMovement[]; lines: InvoiceLine[]; totalCogs: number } {
  const working = inventory.map((item) => ({
    ...item,
    batches: item.batches ? item.batches.map((b) => ({ ...b })) : undefined,
    stockByGodown: item.stockByGodown ? { ...item.stockByGodown } : undefined,
  }));
  const newMovements: StockMovement[] = [];
  let totalCogsCents = 0;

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

    let pickedBatchNo: string | undefined;
    let pickedBatchExpiry: string | undefined;
    if (item.batches && item.batches.length > 0) {
      const nonExpiredBatches = item.batches
        .filter((b) => b.qty > 0 && (!b.expiryDateAd || b.expiryDateAd >= params.dateAd))
        .sort((a, b) => {
          if (a.expiryDateAd && b.expiryDateAd) return a.expiryDateAd.localeCompare(b.expiryDateAd);
          if (a.expiryDateAd) return -1;
          if (b.expiryDateAd) return 1;
          return 0;
        });

      const availableNonExpired = nonExpiredBatches.reduce((sum, b) => sum + b.qty, 0);
      if (availableNonExpired + 0.0001 < baseQty) {
        const expiredQty = item.batches
          .filter((b) => b.qty > 0 && b.expiryDateAd && b.expiryDateAd < params.dateAd)
          .reduce((sum, b) => sum + b.qty, 0);
        throw new Error(
          `Cannot sell ${item.name}: only ${availableNonExpired} non-expired ${item.unit} available (${expiredQty} ${item.unit} expired). Write off expired stock via Stock Adjustment.`
        );
      }

      let remainingToPick = baseQty;
      for (const batch of nonExpiredBatches) {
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
    const syncedSaleGodowns = syncGodownStockDelta(item.stockByGodown, -baseQty);
    if (syncedSaleGodowns) item.stockByGodown = syncedSaleGodowns;
    totalCogsCents += Math.round(lineCogs * 100);

    newMovements.push({
      id: `mov_${movements.length + newMovements.length + 1}_${params.billNo}_${item.sku}`,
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
      batchNo: pickedBatchNo,
    });

    return {
      ...line,
      baseQuantity: baseQty,
      cogsUnitCost: unitCostAtSale,
      cogsTotal: lineCogs,
      batchNo: pickedBatchNo,
      ...(pickedBatchExpiry ? { batchExpiryAd: pickedBatchExpiry } : {}),
    };
  });

  return {
    inventory: working,
    movements: [...newMovements, ...movements],
    lines: updatedLines,
    totalCogs: totalCogsCents / 100,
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
  }
): { inventory: InventoryItem[]; movements: StockMovement[]; reversedCogs: number } {
  const working = inventory.map((item) => ({
    ...item,
    batches: item.batches ? item.batches.map((b) => ({ ...b })) : undefined,
    stockByGodown: item.stockByGodown ? { ...item.stockByGodown } : undefined,
  }));
  const newMovements: StockMovement[] = [];
  let reversedCogsCents = 0;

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
    const syncedCnGodowns = syncGodownStockDelta(item.stockByGodown, baseQty);
    if (syncedCnGodowns) item.stockByGodown = syncedCnGodowns;

    if (item.batches && item.batches.length > 0) {
      const targetBatch = line.batchNo
        ? item.batches.find((b) => b.batchNo === line.batchNo)
        : item.batches[0];
      if (targetBatch) {
        targetBatch.qty = roundPaisa(targetBatch.qty + baseQty);
      } else {
        item.batches.push({
          id: `batch_ret_${item.id}_${Date.now()}`,
          batchNo: line.batchNo || `RET-${params.creditNoteNo}`,
          qty: baseQty,
          unitCost: baseQty > 0 ? roundPaisa(restoredValue / baseQty) : 0,
        });
      }
    }

    reversedCogsCents += Math.round(restoredValue * 100);

    newMovements.push({
      id: `mov_${movements.length + newMovements.length + 1}_${params.creditNoteNo}_${item.sku}`,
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
      batchNo: line.batchNo,
    });
  }

  return {
    inventory: working,
    movements: [...newMovements, ...movements],
    reversedCogs: reversedCogsCents / 100,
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
  }
): { inventory: InventoryItem[]; movements: StockMovement[]; stockCostCredited: number } {
  const idx = inventory.findIndex((i) => i.id === params.itemId);
  if (idx === -1) throw new Error('Inventory SKU not found.');
  const existing = inventory[idx];
  if (params.qty <= 0) throw new Error('Return quantity must be positive.');
  if (existing.stockQty + 0.0001 < params.qty) {
    throw new Error(`Insufficient stock for supplier return: available ${existing.stockQty} ${existing.unit}.`);
  }

  const nextBatches = existing.batches ? existing.batches.map((b) => ({ ...b })) : undefined;
  if (nextBatches && nextBatches.length > 0) {
    let rem = params.qty;
    for (let i = nextBatches.length - 1; i >= 0 && rem > 0; i--) {
      const take = Math.min(nextBatches[i].qty, rem);
      nextBatches[i].qty = roundPaisa(nextBatches[i].qty - take);
      rem = roundPaisa(rem - take);
    }
  }

  const oldValue = roundPaisa(existing.stockQty * existing.weightedAvgCost);
  const newQty = roundPaisa(Math.max(0, existing.stockQty - params.qty));
  const stockCostCredited =
    newQty <= 0.0001 ? oldValue : roundPaisa(params.qty * existing.weightedAvgCost);
  const newValue = roundPaisa(Math.max(0, oldValue - stockCostCredited));

  const nextDnGodowns = syncGodownStockDelta(existing.stockByGodown, -params.qty);
  const updatedItem: InventoryItem = {
    ...existing,
    stockQty: newQty,
    weightedAvgCost: newQty > 0 ? newValue / newQty : 0,
    ...(nextBatches ? { batches: nextBatches } : {}),
    ...(nextDnGodowns ? { stockByGodown: nextDnGodowns } : {}),
  };

  const movement: StockMovement = {
    id: `mov_${movements.length + 1}_${params.debitNoteNo}`,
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
  }
): { inventory: InventoryItem[]; movements: StockMovement[]; adjustmentValue: number } {
  const idx = inventory.findIndex((i) => i.id === params.itemId);
  if (idx === -1) throw new Error('Inventory SKU not found.');
  if (params.qty <= 0) throw new Error('Adjustment quantity must be greater than zero.');

  const existing = inventory[idx];
  const oldValue = roundPaisa(existing.stockQty * existing.weightedAvgCost);
  const nextBatches = existing.batches ? existing.batches.map((b) => ({ ...b })) : undefined;

  if (params.direction === 'ADJUSTMENT_OUT') {
    if (existing.stockQty + 0.0001 < params.qty) {
      throw new Error(
        `Cannot write off ${params.qty} ${existing.unit}; only ${existing.stockQty} ${existing.unit} on hand.`
      );
    }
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

    const nextAdjOutGodowns = syncGodownStockDelta(existing.stockByGodown, -params.qty);
    const nextInventory = [...inventory];
    nextInventory[idx] = {
      ...existing,
      stockQty: newQty,
      weightedAvgCost: newQty > 0 ? newValue / newQty : 0,
      ...(nextBatches ? { batches: nextBatches } : {}),
      ...(nextAdjOutGodowns ? { stockByGodown: nextAdjOutGodowns } : {}),
    };

    const movement: StockMovement = {
      id: `mov_${movements.length + 1}_${params.referenceNo}`,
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
      batchNo: params.batchNo,
    };

    return {
      inventory: nextInventory,
      movements: [movement, ...movements],
      adjustmentValue,
    };
  }

  // ADJUSTMENT_IN (Physical count surplus)
  const unitCost =
    params.unitCostOverride && params.unitCostOverride > 0
      ? params.unitCostOverride
      : existing.weightedAvgCost > 0
        ? existing.weightedAvgCost
        : existing.sellingPrice * 0.7;
  const adjustmentValue = roundPaisa(params.qty * unitCost);
  const newQty = roundPaisa(existing.stockQty + params.qty);
  const newValue = roundPaisa(oldValue + adjustmentValue);

  if (nextBatches) {
    nextBatches.push({
      id: `batch_adj_${existing.id}_${Date.now()}`,
      batchNo: params.batchNo || `ADJ-${params.referenceNo}`,
      qty: params.qty,
      unitCost: roundPaisa(unitCost),
    });
  }

  const nextAdjInGodowns = syncGodownStockDelta(existing.stockByGodown, params.qty);
  const nextInventory = [...inventory];
  nextInventory[idx] = {
    ...existing,
    stockQty: newQty,
    weightedAvgCost: newQty > 0 ? newValue / newQty : 0,
    ...(nextBatches ? { batches: nextBatches } : {}),
    ...(nextAdjInGodowns ? { stockByGodown: nextAdjInGodowns } : {}),
  };

  const movement: StockMovement = {
    id: `mov_${movements.length + 1}_${params.referenceNo}`,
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
    batchNo: params.batchNo,
  };

  return {
    inventory: nextInventory,
    movements: [movement, ...movements],
    adjustmentValue,
  };
}
