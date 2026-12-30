import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Grid2x2,
  Palette,
  PauseCircle,
  Pin,
  PinOff,
  Play,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import {
  cycleTileTone,
  extractQuickGridCategories,
  getPosQuickGridConfig,
  pinQuickTile,
  reorderQuickTile,
  resolveQuickGridItems,
  unpinQuickTile,
  updateQuickTileMeta,
} from '../../core/posQuickGrid';
import type {
  KoshLedgerState,
  Language,
  ParkedPosCart,
  Party,
  PosQuickGridConfig,
  PosTileTone,
} from '../../core/types';
import { Button, SelectField, StatusLabel, TextField } from '../ui';

const TONE_SURFACE: Record<PosTileTone, string> = {
  slate: 'border-border-hairline bg-surface-muted/40 hover:border-slate-500',
  emerald: 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/25 hover:border-emerald-600',
  amber: 'border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/25 hover:border-amber-600',
  indigo: 'border-indigo-300 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/25 hover:border-indigo-600',
  rose: 'border-rose-300 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/25 hover:border-rose-600',
};

export interface PosQuickGridPanelProps {
  state: KoshLedgerState;
  language: Language;
  selectedParty: Party | null;
  dispatchGodownId?: string;
  readOnlyAuditor?: boolean;
  hasCartItems: boolean;
  onAddItemToCart: (itemId: string) => boolean | void;
  onSavePosQuickGrid?: (config: PosQuickGridConfig) => void;
  onParkCurrentCart?: () => void;
  onResumeParkedCart?: (cart: ParkedPosCart) => void;
  onDiscardParkedCart?: (cartId: string) => void;
}

export const PosQuickGridPanel: React.FC<PosQuickGridPanelProps> = ({
  state,
  language,
  selectedParty,
  dispatchGodownId,
  readOnlyAuditor = false,
  hasCartItems,
  onAddItemToCart,
  onSavePosQuickGrid,
  onParkCurrentCart,
  onResumeParkedCart,
  onDiscardParkedCart,
}) => {
  const savedConfig = useMemo(() => getPosQuickGridConfig(state.company), [state.company]);
  const [draft, setDraft] = useState<PosQuickGridConfig>(savedConfig);
  const [customizing, setCustomizing] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>('ALL');
  const [pinItemId, setPinItemId] = useState<string>(state.inventory[0]?.id ?? '');
  const [pinCategory, setPinCategory] = useState<string>('');
  const [pinTone, setPinTone] = useState<PosTileTone>('emerald');

  const effectiveConfig = customizing ? draft : savedConfig;
  const categories = useMemo(
    () => extractQuickGridCategories(effectiveConfig, state.inventory),
    [effectiveConfig, state.inventory]
  );

  const previewState = useMemo(
    () => ({
      ...state,
      company: { ...state.company, posQuickGrid: effectiveConfig },
    }),
    [state, effectiveConfig]
  );

  const tiles = useMemo(
    () =>
      resolveQuickGridItems(previewState, {
        godownId: dispatchGodownId,
        category: activeCategory,
        party: selectedParty,
        maxAutoTiles: 8,
      }),
    [previewState, dispatchGodownId, activeCategory, selectedParty]
  );

  const parkedCarts = state.parkedPosCarts ?? [];

  const openCustomizer = () => {
    setDraft(savedConfig);
    if (!pinItemId && state.inventory[0]) setPinItemId(state.inventory[0].id);
    setCustomizing(true);
  };

  const handleSave = () => {
    onSavePosQuickGrid?.(draft);
    setCustomizing(false);
  };

  return (
    <div className="space-y-3 border-b border-border-hairline pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Grid2x2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          <span className="text-xs font-semibold text-ink-primary">
            {tx(language, 'Quick-Tap Counter Grid (Alt+1..9)', 'छिटो सामान ग्रिड (Alt+1..9)')}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {hasCartItems && onParkCurrentCart && (
            <Button type="button" size="xs" variant="secondary" disabled={readOnlyAuditor} onClick={onParkCurrentCart}>
              <PauseCircle className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Hold Cart', 'कार्ट होल्ड')}
            </Button>
          )}
          {onSavePosQuickGrid && !readOnlyAuditor && (
            <Button
              type="button"
              size="xs"
              variant={customizing ? 'primary' : 'subtle'}
              onClick={() => (customizing ? handleSave() : openCustomizer())}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              {customizing
                ? tx(language, 'Save Grid', 'ग्रिड सुरक्षित')
                : tx(language, 'Customize Grid', 'ग्रिड मिलाउनुहोस्')}
            </Button>
          )}
          {customizing && (
            <Button type="button" size="xs" variant="ghost" onClick={() => setCustomizing(false)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
          )}
        </div>
      </div>

      {parkedCarts.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-md bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs">
          <span className="font-medium text-amber-900 dark:text-amber-200 mr-1">
            {tx(language, 'Held Bills:', 'होल्ड बिल:')}
          </span>
          {parkedCarts.map((pc) => (
            <div
              key={pc.id}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-300 dark:border-amber-700 bg-surface-panel"
            >
              <span className="font-medium text-ink-primary">{pc.label}</span>
              <span className="font-mono text-ink-muted">({pc.lines.length})</span>
              {onResumeParkedCart && (
                <button
                  type="button"
                  onClick={() => onResumeParkedCart(pc)}
                  aria-label={tx(language, `Resume ${pc.label}`, `${pc.label} पुनः खोल्नुहोस्`)}
                  className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400 hover:underline font-medium ml-1"
                >
                  <Play className="w-3 h-3" aria-hidden="true" />
                  {tx(language, 'Resume', 'खोल्नु')}
                </button>
              )}
              {onDiscardParkedCart && (
                <button
                  type="button"
                  onClick={() => onDiscardParkedCart(pc.id)}
                  aria-label={tx(language, `Discard ${pc.label}`, `${pc.label} हटाउनुहोस्`)}
                  className="inline-flex items-center text-ink-muted hover:text-rose-600 ml-1"
                >
                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {customizing && (
        <div className="p-3 rounded-md border border-border-strong bg-surface-muted/50 space-y-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="xs"
              variant={draft.showQuickGrid ? 'secondary' : 'ghost'}
              onClick={() => setDraft((d) => ({ ...d, showQuickGrid: !d.showQuickGrid }))}
            >
              {draft.showQuickGrid
                ? tx(language, 'Quick Grid: Visible', 'ग्रिड: देखिने')
                : tx(language, 'Quick Grid: Hidden', 'ग्रिड: लुकेको')}
            </Button>
            <Button
              type="button"
              size="xs"
              variant={draft.autoIncludeTopSellers ? 'secondary' : 'ghost'}
              onClick={() =>
                setDraft((d) => ({ ...d, autoIncludeTopSellers: !d.autoIncludeTopSellers }))
              }
            >
              {draft.autoIncludeTopSellers
                ? tx(language, 'Auto Top-Sellers: ON', 'शीर्ष बिक्री स्वतः: ON')
                : tx(language, 'Auto Top-Sellers: OFF', 'शीर्ष बिक्री स्वतः: OFF')}
            </Button>
          </div>

          {state.inventory.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-5">
                <SelectField
                  id="quick-grid-pin-sku"
                  label={tx(language, 'Pin Product SKU', 'पिन गर्ने सामान')}
                  value={pinItemId}
                  onChange={(e) => setPinItemId(e.target.value)}
                >
                  {state.inventory.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.sku} · {item.name}
                    </option>
                  ))}
                </SelectField>
              </div>
              <div className="sm:col-span-3">
                <TextField
                  id="quick-grid-pin-cat"
                  label={tx(language, 'Category', 'वर्ग')}
                  value={pinCategory}
                  onChange={(e) => setPinCategory(e.target.value)}
                  placeholder={tx(language, 'e.g. Drinks', 'उदा. पेय')}
                />
              </div>
              <div className="sm:col-span-2">
                <SelectField
                  id="quick-grid-pin-tone"
                  label={tx(language, 'Color', 'रङ')}
                  value={pinTone}
                  onChange={(e) => setPinTone(e.target.value as PosTileTone)}
                >
                  <option value="slate">Slate</option>
                  <option value="emerald">Emerald</option>
                  <option value="amber">Amber</option>
                  <option value="indigo">Indigo</option>
                  <option value="rose">Rose</option>
                </SelectField>
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="w-full min-h-11"
                  onClick={() => {
                    if (!pinItemId) return;
                    setDraft((d) =>
                      pinQuickTile(d, pinItemId, {
                        category: pinCategory.trim() || undefined,
                        tone: pinTone,
                      })
                    );
                    setPinCategory('');
                  }}
                >
                  <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Pin', 'पिन')}
                </Button>
              </div>
            </div>
          )}

          {draft.tiles.length > 0 && (
            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {draft.tiles.map((t, idx) => {
                const item = state.inventory.find((i) => i.id === t.itemId);
                return (
                  <div
                    key={t.itemId}
                    className="flex flex-wrap items-center justify-between gap-2 p-2 rounded border border-border-hairline bg-surface-panel"
                  >
                    <span className="font-medium text-ink-primary truncate min-w-28 flex-1">
                      {idx + 1}. {item?.name ?? t.itemId}
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        disabled={idx === 0}
                        onClick={() => setDraft((d) => reorderQuickTile(d, t.itemId, 'UP'))}
                        aria-label={tx(language, 'Move up', 'माथि सार्नुहोस्')}
                      >
                        <ArrowUp className="w-3 h-3" />
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        disabled={idx === draft.tiles.length - 1}
                        onClick={() => setDraft((d) => reorderQuickTile(d, t.itemId, 'DOWN'))}
                        aria-label={tx(language, 'Move down', 'तल सार्नुहोस्')}
                      >
                        <ArrowDown className="w-3 h-3" />
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="subtle"
                        onClick={() =>
                          setDraft((d) =>
                            updateQuickTileMeta(d, t.itemId, { tone: cycleTileTone(t.tone) })
                          )
                        }
                        title={tx(language, 'Cycle tile color', 'रङ फेर्नुहोस्')}
                      >
                        <Palette className="w-3 h-3" aria-hidden="true" />
                        {t.tone ?? 'slate'}
                      </Button>
                      <SelectField
                        id={`hotkey-${t.itemId}`}
                        label={tx(language, 'Hotkey', 'सर्टकट')}
                        hideLabel
                        wrapperClassName="w-24"
                        value={t.hotkeyIndex ? String(t.hotkeyIndex) : ''}
                        onChange={(e) =>
                          setDraft((d) =>
                            updateQuickTileMeta(d, t.itemId, {
                              hotkeyIndex: e.target.value ? Number(e.target.value) : null,
                            })
                          )
                        }
                        className="min-h-8 h-8 px-2 py-1 text-xs"
                      >
                        <option value="">{tx(language, 'Auto Key', 'स्वत:')}</option>
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                          <option key={n} value={String(n)}>
                            Alt+{n}
                          </option>
                        ))}
                      </SelectField>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => setDraft((d) => unpinQuickTile(d, t.itemId))}
                        aria-label={tx(language, 'Unpin tile', 'हटाउनुहोस्')}
                        className="text-rose-600 dark:text-rose-400"
                      >
                        <PinOff className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {effectiveConfig.showQuickGrid && categories.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {['ALL', ...categories].map((cat) => (
            <Button
              key={cat}
              type="button"
              size="xs"
              variant={activeCategory === cat ? 'primary' : 'subtle'}
              onClick={() => setActiveCategory(cat)}
            >
              {cat === 'ALL' ? tx(language, 'All Tiles', 'सबै') : cat}
            </Button>
          ))}
        </div>
      )}

      {effectiveConfig.showQuickGrid && tiles.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
          {tiles.map((tile) => (
            <button
              key={tile.itemId}
              type="button"
              disabled={tile.isOutOfStock}
              onClick={() => onAddItemToCart(tile.itemId)}
              className={`text-left p-2.5 rounded-md border transition-colors duration-(--duration-fast) disabled:opacity-45 ${TONE_SURFACE[tile.tone]}`}
            >
              <div className="flex items-center justify-between gap-1 text-xs">
                <span className="font-mono text-ink-muted truncate">{tile.sku}</span>
                {tile.hotkeyIndex ? (
                  <span className="font-mono font-semibold text-ink-secondary bg-surface-panel px-1 rounded border border-border-hairline">
                    Alt+{tile.hotkeyIndex}
                  </span>
                ) : tile.isPinned ? (
                  <Bookmark className="w-3 h-3 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                ) : null}
              </div>
              <p className="mt-1 text-xs font-semibold text-ink-primary line-clamp-1">{tile.name}</p>
              <div className="mt-1 flex items-center justify-between gap-1 text-xs">
                <span className="font-mono font-semibold text-ink-primary">
                  {formatNpr(tile.sellingPrice, false, language)}
                </span>
                {tile.isOutOfStock ? (
                  <StatusLabel tone="critical" showIcon={false}>
                    {tx(language, 'Out', 'सकियो')}
                  </StatusLabel>
                ) : (
                  <span className="font-mono text-ink-muted">
                    {tile.availableQty} {tile.unit}
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
