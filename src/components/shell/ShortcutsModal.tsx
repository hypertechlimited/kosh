import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Search } from 'lucide-react';
import type { ShortcutCategory } from '../../core/appConfig';
import { tx } from '../../core/i18n';
import { Language } from '../../core/types';
import { Button, Modal, SegmentedTabs, TextField } from '../ui';

export interface ShortcutEntry {
  key: string;
  en: string;
  ne: string;
  category?: ShortcutCategory;
  keywords?: string;
}

export interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
  titleLabel: string;
  language: Language;
  shortcuts: readonly ShortcutEntry[];
}

type CategoryFilter = 'all' | ShortcutCategory;

function getCategoryLabel(category: ShortcutCategory, language: Language): string {
  switch (category) {
    case 'navigation':
      return tx(language, 'Navigation', 'नेभिगेसन');
    case 'actions':
      return tx(language, 'Actions', 'कार्यहरू');
    case 'system':
    default:
      return tx(language, 'Search & System', 'खोज र प्रणाली');
  }
}

export function filterShortcuts(
  shortcuts: readonly ShortcutEntry[],
  category: CategoryFilter,
  rawQuery: string
): ShortcutEntry[] {
  const trimmed = rawQuery.trim();
  const q = trimmed.toLowerCase();
  return shortcuts.filter((item) => {
    const itemCat: ShortcutCategory = item.category ?? 'system';
    if (category !== 'all' && itemCat !== category) return false;
    if (!q) return true;
    return (
      item.key.toLowerCase().includes(q) ||
      item.en.toLowerCase().includes(q) ||
      item.ne.includes(trimmed) ||
      itemCat.includes(q) ||
      (item.keywords ? item.keywords.toLowerCase().includes(q) : false)
    );
  });
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({
  open,
  onClose,
  titleLabel,
  language,
  shortcuts,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setCategory('all');
    }
  }, [open]);

  const counts = useMemo(() => {
    const c = { all: shortcuts.length, navigation: 0, actions: 0, system: 0 };
    for (const s of shortcuts) {
      const cat: ShortcutCategory = s.category ?? 'system';
      c[cat] += 1;
    }
    return c;
  }, [shortcuts]);

  const filtered = useMemo(
    () => filterShortcuts(shortcuts, category, query),
    [shortcuts, category, query]
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="shortcuts-title"
      size="lg"
      initialFocusRef={searchRef}
      title={
        <span className="flex items-center gap-2 text-ink-primary">
          <Keyboard className="w-4 h-4 text-ink-muted" aria-hidden="true" />
          {titleLabel}
        </span>
      }
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-mono tabular-nums text-ink-muted">
            {tx(
              language,
              `${filtered.length} of ${shortcuts.length} shortcuts`,
              `${shortcuts.length} मध्ये ${filtered.length} सर्टकट`
            )}
          </span>
          <Button variant="secondary" size="sm" onClick={onClose}>
            {tx(language, 'Close', 'बन्द गर्नुहोस्')}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <TextField
            ref={searchRef}
            id="shortcuts-search"
            label={tx(language, 'Search shortcuts', 'सर्टकट खोज्नुहोस्')}
            hideLabel
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tx(
              language,
              'Filter by description, tab, or key (e.g. reports, G R, thermal)…',
              'विवरण, ट्याब वा कि द्वारा खोज्नुहोस्…'
            )}
            className="pl-8"
          />
        </div>

        <SegmentedTabs
          size="xs"
          value={category}
          onChange={setCategory}
          ariaLabel={tx(language, 'Shortcut categories', 'सर्टकट वर्गहरू')}
          items={[
            { id: 'all', label: `${tx(language, 'All', 'सबै')} (${counts.all})` },
            { id: 'navigation', label: `${tx(language, 'Navigation', 'नेभिगेसन')} (${counts.navigation})` },
            { id: 'actions', label: `${tx(language, 'Actions', 'कार्यहरू')} (${counts.actions})` },
            { id: 'system', label: `${tx(language, 'Search & System', 'खोज र प्रणाली')} (${counts.system})` },
          ]}
        />

        <div className="max-h-80 overflow-y-auto divide-y divide-border-hairline text-xs pr-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-ink-muted">
              <p>{tx(language, 'No shortcuts match your filter.', 'तपाईंको खोजसँग मिल्ने सर्टकट भेटिएन।')}</p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setCategory('all');
                }}
                className="mt-2 font-medium text-ink-primary hover:underline"
              >
                {tx(language, 'Reset filter', 'फिल्टर हटाउनुहोस्')}
              </button>
            </div>
          ) : (
            filtered.map((item) => {
              const cat: ShortcutCategory = item.category ?? 'system';
              const keys = item.key.split(' ').filter(Boolean);
              return (
                <div
                  key={`${cat}-${item.key}`}
                  className="py-2.5 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-ink-primary font-medium truncate">
                      {tx(language, item.en, item.ne)}
                    </p>
                    {category === 'all' && (
                      <p className="text-xs text-ink-muted mt-0.5">
                        {getCategoryLabel(cat, language)}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {keys.map((token, idx) => (
                      <React.Fragment key={`${item.key}-${idx}`}>
                        {idx > 0 && (
                          <span className="text-xs text-ink-muted" aria-hidden="true">
                            then
                          </span>
                        )}
                        <kbd className="px-2 py-0.5 font-mono text-xs font-semibold text-ink-primary bg-surface-muted border border-border-strong rounded whitespace-nowrap">
                          {token}
                        </kbd>
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
};
