import { getGodownList, getItemGodownStockMap } from './ird/inventoryOps';
import { resolveItemPriceForParty } from './customization';
import type {
  CompanyProfile,
  InventoryItem,
  KoshLedgerState,
  Party,
  PosQuickGridConfig,
  PosQuickTileConfig,
  PosTileTone,
} from './types';

export const DEFAULT_POS_QUICK_GRID_CONFIG: PosQuickGridConfig = {
  showQuickGrid: true,
  autoIncludeTopSellers: true,
  tiles: [],
};

export const POS_TILE_TONES: readonly PosTileTone[] = ['slate', 'emerald', 'amber', 'indigo', 'rose'];

export interface ResolvedPosQuickTile {
  item: InventoryItem;
  itemId: string;
  sku: string;
  name: string;
  unit: string;
  sellingPrice: number;
  isVatExempt: boolean;
  availableQty: number;
  isOutOfStock: boolean;
  category: string;
  tone: PosTileTone;
  hotkeyIndex?: number;
  isPinned: boolean;
  isAutoTopSeller: boolean;
  recentSalesQty: number;
}

export function getPosQuickGridConfig(company: Pick<CompanyProfile, 'posQuickGrid'>): PosQuickGridConfig {
  if (!company.posQuickGrid) {
    return {
      showQuickGrid: true,
      autoIncludeTopSellers: true,
      tiles: [],
    };
  }
  return {
    showQuickGrid: company.posQuickGrid.showQuickGrid ?? true,
    autoIncludeTopSellers: company.posQuickGrid.autoIncludeTopSellers ?? true,
    tiles: [...(company.posQuickGrid.tiles ?? [])].sort((a, b) => a.pinnedOrder - b.pinnedOrder),
  };
}

export function extractQuickGridCategories(
  config: PosQuickGridConfig,
  inventory: InventoryItem[]
): string[] {
  const seen = new Set<string>();
  const cats: string[] = [];
  for (const tile of config.tiles) {
    const c = tile.category?.trim();
    if (c && !seen.has(c)) {
      seen.add(c);
      cats.push(c);
    }
  }
  for (const item of inventory) {
    const c = item.customFields?.['category']?.trim() || item.customFields?.['Category']?.trim();
    if (c && !seen.has(c)) {
      seen.add(c);
      cats.push(c);
    }
  }
  return cats;
}

export function resolveQuickGridItems(
  state: Pick<KoshLedgerState, 'company' | 'inventory' | 'invoices' | 'godowns'>,
  options?: {
    godownId?: string;
    category?: string;
    party?: Party | null;
    searchQuery?: string;
    maxAutoTiles?: number;
  }
): ResolvedPosQuickTile[] {
  const config = getPosQuickGridConfig(state.company);
  if (!config.showQuickGrid && !options?.searchQuery?.trim()) {
    return [];
  }

  const godowns = getGodownList(state);
  const targetGodownId = options?.godownId?.trim() || undefined;
  const salesCountByItem = new Map<string, number>();

  for (const inv of state.invoices) {
    if (inv.status === 'REVERSED') continue;
    for (const line of inv.lines) {
      if (!line.itemId) continue;
      salesCountByItem.set(line.itemId, (salesCountByItem.get(line.itemId) ?? 0) + line.quantity);
    }
  }

  const itemById = new Map(state.inventory.map((i) => [i.id, i]));
  const result: ResolvedPosQuickTile[] = [];
  const addedIds = new Set<string>();

  const computeAvailQty = (item: InventoryItem): number => {
    if (!targetGodownId || godowns.length <= 1) return item.stockQty;
    const map = getItemGodownStockMap(item, godowns);
    return map[targetGodownId] ?? 0;
  };

  const resolveCategory = (item: InventoryItem, tileCat?: string): string => {
    const fromTile = tileCat?.trim();
    if (fromTile) return fromTile;
    const fromField = item.customFields?.['category']?.trim() || item.customFields?.['Category']?.trim();
    return fromField || 'General';
  };

  // 1. Explicit pinned tiles in pinnedOrder
  let nextAutoHotkey = 1;
  const usedHotkeys = new Set<number>(
    config.tiles
      .map((t) => t.hotkeyIndex)
      .filter((h): h is number => typeof h === 'number' && h >= 1 && h <= 9)
  );
  const claimHotkey = (explicit?: number): number | undefined => {
    if (typeof explicit === 'number' && explicit >= 1 && explicit <= 9) return explicit;
    while (nextAutoHotkey <= 9 && usedHotkeys.has(nextAutoHotkey)) {
      nextAutoHotkey += 1;
    }
    if (nextAutoHotkey <= 9) {
      const assigned = nextAutoHotkey;
      usedHotkeys.add(assigned);
      nextAutoHotkey += 1;
      return assigned;
    }
    return undefined;
  };

  for (const tile of config.tiles) {
    const item = itemById.get(tile.itemId);
    if (!item || addedIds.has(item.id)) continue;
    addedIds.add(item.id);
    const avail = computeAvailQty(item);
    const hk = claimHotkey(tile.hotkeyIndex);
    result.push({
      item,
      itemId: item.id,
      sku: item.sku,
      name: item.name,
      unit: item.unit,
      sellingPrice: resolveItemPriceForParty(item, options?.party ?? null, item.unit),
      isVatExempt: item.isVatExempt,
      availableQty: avail,
      isOutOfStock: avail <= 0,
      category: resolveCategory(item, tile.category),
      tone: tile.tone ?? 'slate',
      ...(hk !== undefined ? { hotkeyIndex: hk } : {}),
      isPinned: true,
      isAutoTopSeller: false,
      recentSalesQty: salesCountByItem.get(item.id) ?? 0,
    });
  }

  // 2. Auto top-sellers when enabled
  if (config.autoIncludeTopSellers) {
    const maxAuto = options?.maxAutoTiles ?? 8;
    const autoCandidates = [...state.inventory]
      .filter((item) => !addedIds.has(item.id))
      .sort((a, b) => {
        const diff = (salesCountByItem.get(b.id) ?? 0) - (salesCountByItem.get(a.id) ?? 0);
        if (diff !== 0) return diff;
        return b.stockQty - a.stockQty;
      })
      .slice(0, maxAuto);

    for (const item of autoCandidates) {
      addedIds.add(item.id);
      const avail = computeAvailQty(item);
      const hk = claimHotkey(undefined);
      result.push({
        item,
        itemId: item.id,
        sku: item.sku,
        name: item.name,
        unit: item.unit,
        sellingPrice: resolveItemPriceForParty(item, options?.party ?? null, item.unit),
        isVatExempt: item.isVatExempt,
        availableQty: avail,
        isOutOfStock: avail <= 0,
        category: resolveCategory(item),
        tone: 'slate',
        ...(hk !== undefined ? { hotkeyIndex: hk } : {}),
        isPinned: false,
        isAutoTopSeller: true,
        recentSalesQty: salesCountByItem.get(item.id) ?? 0,
      });
    }
  }

  const catFilter = options?.category?.trim();
  const q = options?.searchQuery?.trim().toLowerCase() ?? '';

  return result.filter((tile) => {
    if (catFilter && catFilter !== 'ALL' && tile.category.toLowerCase() !== catFilter.toLowerCase()) {
      return false;
    }
    if (q) {
      return (
        tile.name.toLowerCase().includes(q) ||
        tile.sku.toLowerCase().includes(q) ||
        (tile.item.barcode && tile.item.barcode.toLowerCase().includes(q)) ||
        tile.category.toLowerCase().includes(q)
      );
    }
    return true;
  });
}

export function pinQuickTile(
  config: PosQuickGridConfig,
  itemId: string,
  meta?: { category?: string; tone?: PosTileTone; hotkeyIndex?: number }
): PosQuickGridConfig {
  const existing = config.tiles.find((t) => t.itemId === itemId);
  if (existing) {
    return updateQuickTileMeta(config, itemId, meta ?? {});
  }
  const maxOrder = config.tiles.reduce((m, t) => Math.max(m, t.pinnedOrder), 0);
  const newTile: PosQuickTileConfig = {
    itemId,
    pinnedOrder: maxOrder + 1,
    tone: meta?.tone ?? 'slate',
    ...(meta?.category?.trim() ? { category: meta.category.trim() } : {}),
    ...(meta?.hotkeyIndex !== undefined ? { hotkeyIndex: meta.hotkeyIndex } : {}),
  };
  return {
    ...config,
    tiles: [...config.tiles, newTile],
  };
}

export function unpinQuickTile(config: PosQuickGridConfig, itemId: string): PosQuickGridConfig {
  const next = config.tiles
    .filter((t) => t.itemId !== itemId)
    .map((t, idx) => ({ ...t, pinnedOrder: idx + 1 }));
  return {
    ...config,
    tiles: next,
  };
}

export function reorderQuickTile(
  config: PosQuickGridConfig,
  itemId: string,
  direction: 'UP' | 'DOWN'
): PosQuickGridConfig {
  const sorted = [...config.tiles].sort((a, b) => a.pinnedOrder - b.pinnedOrder);
  const idx = sorted.findIndex((t) => t.itemId === itemId);
  if (idx === -1) return config;
  const swapIdx = direction === 'UP' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= sorted.length) return config;
  const cur = sorted[idx];
  const target = sorted[swapIdx];
  if (!cur || !target) return config;
  sorted[idx] = target;
  sorted[swapIdx] = cur;
  return {
    ...config,
    tiles: sorted.map((t, i) => ({ ...t, pinnedOrder: i + 1 })),
  };
}

export function updateQuickTileMeta(
  config: PosQuickGridConfig,
  itemId: string,
  patch: { category?: string; tone?: PosTileTone; hotkeyIndex?: number | null }
): PosQuickGridConfig {
  return {
    ...config,
    tiles: config.tiles.map((t) => {
      if (t.itemId !== itemId) return t;
      const next: PosQuickTileConfig = {
        itemId: t.itemId,
        pinnedOrder: t.pinnedOrder,
        tone: patch.tone ?? t.tone ?? 'slate',
      };
      const cat = patch.category !== undefined ? patch.category.trim() : t.category;
      if (cat) next.category = cat;
      const hk = patch.hotkeyIndex === null ? undefined : (patch.hotkeyIndex ?? t.hotkeyIndex);
      if (hk !== undefined && hk >= 1 && hk <= 9) next.hotkeyIndex = hk;
      return next;
    }),
  };
}

export function cycleTileTone(current?: PosTileTone): PosTileTone {
  const idx = current ? POS_TILE_TONES.indexOf(current) : -1;
  return POS_TILE_TONES[(idx + 1) % POS_TILE_TONES.length] ?? 'slate';
}
