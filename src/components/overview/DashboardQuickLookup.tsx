import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { formatCount, formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import type { NavSection } from '../../core/navigation';
import type { Account, InventoryItem, Language } from '../../core/types';
import { SegmentedTabs, TextField } from '../ui';

export interface DashboardQuickLookupProps {
  accounts: Account[];
  inventory: InventoryItem[];
  language: Language;
  onJumpToAccount: (section: NavSection, subTab: string, focusId: string) => void;
  onJumpToInventory: (section: NavSection, subTab: string, focusId: string) => void;
}

type LookupScope = 'all' | 'accounts' | 'inventory';

const MAX_RESULTS_PER_GROUP = 6;

export const DashboardQuickLookup: React.FC<DashboardQuickLookupProps> = ({
  accounts,
  inventory,
  language,
  onJumpToAccount,
  onJumpToInventory,
}) => {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<LookupScope>('all');

  const trimmedRaw = query.trim();
  const q = trimmedRaw.toLowerCase();

  const matchingAccounts = useMemo(() => {
    if (scope === 'inventory' || !q) return [];
    const out: Account[] = [];
    for (const acc of accounts) {
      if (out.length >= MAX_RESULTS_PER_GROUP) break;
      const hay = `${acc.code} ${acc.name} ${acc.type}`.toLowerCase();
      if (hay.includes(q) || (acc.nameNe && acc.nameNe.includes(trimmedRaw))) {
        out.push(acc);
      }
    }
    return out;
  }, [accounts, q, trimmedRaw, scope]);

  const matchingItems = useMemo(() => {
    if (scope === 'accounts' || !q) return [];
    const out: InventoryItem[] = [];
    for (const item of inventory) {
      if (out.length >= MAX_RESULTS_PER_GROUP) break;
      const hay = `${item.sku} ${item.name} ${item.barcode ?? ''} ${item.hsCode ?? ''} ${item.genericName ?? ''} ${item.rackLocation ?? ''}`.toLowerCase();
      if (hay.includes(q)) {
        out.push(item);
      }
    }
    return out;
  }, [inventory, q, scope]);

  const totalMatches = matchingAccounts.length + matchingItems.length;

  return (
    <section
      aria-label={tx(language, 'Quick ledger and inventory lookup', 'छिटो खाता र सामान खोज')}
      className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden"
    >
      <div className="p-3 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <TextField
            id="overview-quick-lookup"
            data-kosh-search="true"
            label={tx(language, 'Find ledger account or inventory item', 'लेजर खाता वा सामान खोज्नुहोस्')}
            hideLabel
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tx(
              language,
              'Quick filter: GL account code/name or inventory SKU/item (press /)',
              'छिटो खोज: खाता कोड/नाम वा सामान SKU/नाम (/ थिच्नुहोस्)'
            )}
            className="pl-8 pr-8 min-h-10 text-xs"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={tx(language, 'Clear quick filter', 'खोज हटाउनुहोस्')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink-primary transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <SegmentedTabs
          variant="segmented"
          size="xs"
          value={scope}
          onChange={setScope}
          ariaLabel={tx(language, 'Lookup filter scope', 'खोज दायरा')}
          items={[
            { id: 'all', label: tx(language, 'All', 'सबै') },
            {
              id: 'accounts',
              label: `${tx(language, 'Accounts', 'खाता')} (${formatCount(accounts.length, language)})`,
            },
            {
              id: 'inventory',
              label: `${tx(language, 'Inventory', 'सामान')} (${formatCount(inventory.length, language)})`,
            },
          ]}
        />
      </div>

      {q && (
        <div className="border-t border-border-hairline">
          {totalMatches === 0 ? (
            <p className="px-5 py-4 text-xs text-ink-muted">
              {tx(
                language,
                `No matching ledger accounts or inventory items for "${trimmedRaw}".`,
                `"${trimmedRaw}" सँग मिल्ने खाता वा सामान भेटिएन।`
              )}
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-border-hairline">
              {scope !== 'inventory' && (
                <div className="divide-y divide-border-hairline">
                  <div className="px-5 py-2 bg-surface-muted/60 text-xs font-medium text-ink-muted flex items-center justify-between">
                    <span>{tx(language, 'Ledger Accounts', 'लेजर खाताहरू')}</span>
                    <span className="font-mono tabular-nums">
                      {formatCount(matchingAccounts.length, language)}
                    </span>
                  </div>
                  {matchingAccounts.length === 0 ? (
                    <p className="px-5 py-3 text-xs text-ink-muted">
                      {tx(language, 'No matching GL accounts.', 'मिल्ने लेजर खाता छैन।')}
                    </p>
                  ) : (
                    matchingAccounts.map((acc) => (
                      <button
                        key={acc.code}
                        type="button"
                        onClick={() => onJumpToAccount('reports', 'trial', `gl-${acc.code}`)}
                        className="w-full px-5 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-surface-muted/70 transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-ink-primary truncate">
                            <span className="font-mono text-ink-muted mr-2">{acc.code}</span>
                            {language === 'ne' ? acc.nameNe : acc.name}
                          </p>
                          <p className="text-xs text-ink-muted mt-0.5">
                            {acc.type} · {acc.normalBalance}
                          </p>
                        </div>
                        <ArrowUpRight className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
                      </button>
                    ))
                  )}
                </div>
              )}

              {scope !== 'accounts' && (
                <div className={`divide-y divide-border-hairline ${scope === 'inventory' ? 'lg:col-span-2' : ''}`}>
                  <div className="px-5 py-2 bg-surface-muted/60 text-xs font-medium text-ink-muted flex items-center justify-between">
                    <span>{tx(language, 'Inventory Items', 'स्टक सामानहरू')}</span>
                    <span className="font-mono tabular-nums">
                      {formatCount(matchingItems.length, language)}
                    </span>
                  </div>
                  {matchingItems.length === 0 ? (
                    <p className="px-5 py-3 text-xs text-ink-muted">
                      {tx(language, 'No matching inventory SKUs.', 'मिल्ने सामान भेटिएन।')}
                    </p>
                  ) : (
                    matchingItems.map((item) => {
                      const isLow = item.reorderLevel > 0 && item.stockQty <= item.reorderLevel;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onJumpToInventory('pos', 'inventory', `sku-${item.id}`)}
                          className="w-full px-5 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-surface-muted/70 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-ink-primary truncate">
                              <span className="font-mono text-ink-muted mr-2">{item.sku}</span>
                              {item.name}
                            </p>
                            <p className="text-xs text-ink-muted mt-0.5 font-mono tabular-nums">
                              {tx(language, 'Qty', 'मौज्दात')} {formatCount(item.stockQty, language)} {item.unit}
                              {isLow && (
                                <span className="text-status-caution font-sans font-medium ml-2">
                                  · {tx(language, 'Low stock', 'न्यून स्टक')}
                                </span>
                              )}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-mono tabular-nums font-medium text-ink-primary whitespace-nowrap">
                              {formatNpr(item.sellingPrice, false, language)}
                            </span>
                            <ArrowUpRight className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
