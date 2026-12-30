import { getGodownList, getItemGodownStockMap } from './irdEngine';
import { roundPaisa } from './doubleEntry';
import type { InventoryItem, KoshLedgerState } from './types';

export interface BranchStockEntry {
  godownId: string;
  godownName: string;
  qty: number;
}

export interface LowStockReorderAlert {
  item: InventoryItem;
  severity: 'OUT_OF_STOCK' | 'LOW_STOCK';
  stockQty: number;
  reorderLevel: number;
  deficitQty: number;
  suggestedReorderQty: number;
  estimatedUnitCost: number;
  estimatedOrderValue: number;
  lastSupplierId: string | undefined;
  lastSupplierName: string | undefined;
  branches: BranchStockEntry[];
}

export function getLowStockReorderAlerts(
  state: KoshLedgerState,
  options?: { limit?: number }
): LowStockReorderAlert[] {
  const godowns = getGodownList(state);
  const lastSupplierByItem = new Map<string, { id: string; name: string }>();

  for (const po of state.purchaseOrders ?? []) {
    if (po.status === 'CANCELLED') continue;
    for (const line of po.lines) {
      if (line.itemId && !lastSupplierByItem.has(line.itemId)) {
        lastSupplierByItem.set(line.itemId, { id: po.partyId, name: po.supplierName });
      }
    }
  }
  for (const p of state.purchases) {
    if (p.inventoryItemId && !lastSupplierByItem.has(p.inventoryItemId)) {
      lastSupplierByItem.set(p.inventoryItemId, { id: p.partyId, name: p.supplierName });
    }
    for (const line of p.lines ?? []) {
      if (line.itemId && !lastSupplierByItem.has(line.itemId)) {
        lastSupplierByItem.set(line.itemId, { id: p.partyId, name: p.supplierName });
      }
    }
  }

  const alerts: LowStockReorderAlert[] = [];
  for (const item of state.inventory) {
    const reorderLevel = Math.max(0, item.reorderLevel);
    const stockQty = item.stockQty;
    if (reorderLevel <= 0 && stockQty > 0) continue;
    if (stockQty > reorderLevel) continue;

    const severity: LowStockReorderAlert['severity'] =
      stockQty <= 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK';
    const deficitQty = Math.max(0, roundPaisa(reorderLevel - stockQty));
    const targetStock = reorderLevel > 0 ? reorderLevel * 2 : 10;
    const suggestedReorderQty = Math.max(1, Math.ceil(targetStock - Math.max(0, stockQty)));
    const estimatedUnitCost =
      item.weightedAvgCost > 0 ? roundPaisa(item.weightedAvgCost) : roundPaisa(item.sellingPrice);
    const supplier = lastSupplierByItem.get(item.id);
    const stockMap = getItemGodownStockMap(item, godowns);
    const branches: BranchStockEntry[] = godowns.map((g) => ({
      godownId: g.id,
      godownName: g.name,
      qty: stockMap[g.id] ?? 0,
    }));

    alerts.push({
      item,
      severity,
      stockQty,
      reorderLevel,
      deficitQty,
      suggestedReorderQty,
      estimatedUnitCost,
      estimatedOrderValue: roundPaisa(suggestedReorderQty * estimatedUnitCost),
      lastSupplierId: supplier?.id,
      lastSupplierName: supplier?.name,
      branches,
    });
  }

  alerts.sort((a, b) => {
    if (a.severity !== b.severity) {
      return a.severity === 'OUT_OF_STOCK' ? -1 : 1;
    }
    return b.deficitQty - a.deficitQty || a.item.name.localeCompare(b.item.name);
  });

  if (options?.limit && options.limit > 0) {
    return alerts.slice(0, options.limit);
  }
  return alerts;
}
