import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  BookOpen,
  Compass,
  Keyboard,
  Search,
  X,
} from 'lucide-react';
import { tx } from '../../core/i18n';
import {
  getShortLinkLabel,
  GuideTopicId,
  SHORT_LINK_REGISTRY,
  ShortLinkSlug,
} from '../../core/navigation';
import type { Language } from '../../core/types';
import { MANUAL_CHAPTERS } from '../../data/manualChapters';
import { useScrollLock } from '../../hooks/useScrollLock';
import { Button, SegmentedTabs } from '../ui';

export type HelpDrawerTab = 'guides' | 'links' | 'shortcuts';

export interface HelpDrawerProps {
  open: boolean;
  language: Language;
  shortcuts: { key: string; en: string; ne: string }[];
  onClose: () => void;
  onOpenChapter: (topic: GuideTopicId) => void;
  onOpenFullArchitecture: (topic?: GuideTopicId) => void;
  onFollowShortLink: (slug: ShortLinkSlug) => void;
}

export const HelpDrawer: React.FC<HelpDrawerProps> = ({
  open,
  language,
  shortcuts,
  onClose,
  onOpenChapter,
  onOpenFullArchitecture,
  onFollowShortLink,
}) => {
  const [tab, setTab] = useState<HelpDrawerTab>('guides');
  const [query, setQuery] = useState('');
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useScrollLock(open);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const focusTimer = window.setTimeout(() => closeBtnRef.current?.focus(), 20);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const q = query.trim().toLowerCase();

  const filteredChapters = useMemo(() => {
    if (!q) return MANUAL_CHAPTERS;
    return MANUAL_CHAPTERS.filter(
      (ch) =>
        ch.actionTitleEn.toLowerCase().includes(q) ||
        ch.actionTitleNe.toLowerCase().includes(q) ||
        ch.summaryEn.toLowerCase().includes(q) ||
        ch.summaryNe.toLowerCase().includes(q)
    );
  }, [q]);

  const filteredLinks = useMemo(() => {
    const all = Object.values(SHORT_LINK_REGISTRY);
    if (!q) return all;
    return all.filter(
      (item) =>
        item.code.toLowerCase().includes(q) ||
        item.labelEn.toLowerCase().includes(q) ||
        item.labelNe.toLowerCase().includes(q) ||
        item.summaryEn.toLowerCase().includes(q) ||
        item.summaryNe.toLowerCase().includes(q)
    );
  }, [q]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end overscroll-contain no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-drawer-title"
    >
      <button
        type="button"
        aria-label={tx(language, 'Close help drawer', 'सहायता मेनु बन्द गर्नुहोस्')}
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-[1px]"
      />
      <aside className="relative z-10 w-full sm:max-w-lg max-h-[88dvh] sm:max-h-full bg-white dark:bg-slate-900 border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-slate-800 flex flex-col rounded-t-xl sm:rounded-none shadow-xl">
        {/* Header */}
        <header className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="help-drawer-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
              >
                {tx(language, 'Help, Architecture & Guide', 'सहायता, संरचना र गाइड')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {tx(language, 'Task walkthroughs, short links, and shortcuts', 'कार्य गाइड, द्रुत लिङ्क र सर्टकट')}
              </p>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={tx(language, 'Close help drawer', 'सहायता मेनु बन्द गर्नुहोस्')}
            className="touch-target inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        {/* Architecture Spotlight */}
        <div className="px-4 sm:px-6 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800 space-y-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullArchitecture('start');
            }}
            className="w-full text-left p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 hover:border-teal-300 dark:hover:border-teal-700 hover:bg-teal-50/40 dark:hover:bg-teal-950/30 transition-colors flex items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <Compass className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {tx(language, 'Open Interactive Architecture & Walkthrough', 'इन्टर्‍याक्टिभ संरचना र डेमो खोल्नुहोस्')}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {tx(
                    language,
                    'Explore double-entry flows, animated demos, and full IRD reference manual.',
                    'दोहोरो लेखा प्रवाह, एनिमेटेड डेमो र पूर्ण IRD सन्दर्भ पुस्तिका हेर्नुहोस्।'
                  )}
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
          </button>

          <SegmentedTabs
            value={tab}
            onChange={setTab}
            ariaLabel={tx(language, 'Help sections', 'सहायता खण्डहरू')}
            items={[
              { id: 'guides', label: tx(language, 'Task Guides', 'कार्य गाइड') },
              { id: 'links', label: tx(language, 'Quick Links', 'द्रुत लिङ्क') },
              { id: 'shortcuts', label: tx(language, 'Shortcuts', 'सर्टकट') },
            ]}
          />

          {tab !== 'shortcuts' && (
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tx(language, 'Filter guides or #go/ links...', 'गाइड वा लिङ्क खोज्नुहोस्...')}
                aria-label={tx(language, 'Search help topics', 'सहायता खोज्नुहोस्')}
                className="w-full h-10 pl-9 pr-3 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-y-contain px-4 sm:px-6 py-4">
          {tab === 'guides' && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredChapters.map((ch) => {
                const Icon = ch.icon;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenChapter(ch.id);
                    }}
                    className="w-full py-3 text-left flex items-start justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 -mx-2 px-2 rounded-md transition-colors"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {ch.order}. {tx(language, ch.actionTitleEn, ch.actionTitleNe)}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
                          {tx(language, ch.summaryEn, ch.summaryNe)}
                        </p>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-500 mt-1">
                          {tx(language, ch.timeEn, ch.timeNe)} · GL {ch.glFocus}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-1" aria-hidden="true" />
                  </button>
                );
              })}
              {filteredChapters.length === 0 && (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  {tx(language, 'No matching guide topics found.', 'मिल्दो गाइड फेला परेन।')}
                </p>
              )}
            </div>
          )}

          {tab === 'links' && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredLinks.map((target) => (
                <button
                  key={target.slug}
                  type="button"
                  onClick={() => {
                    onClose();
                    onFollowShortLink(target.slug);
                  }}
                  className="w-full py-2.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 -mx-2 px-2 rounded-md transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {getShortLinkLabel(target, language)}
                    </p>
                    <p className="text-xs font-mono text-teal-700 dark:text-teal-400 truncate">
                      {target.code}
                    </p>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                </button>
              ))}
              {filteredLinks.length === 0 && (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  {tx(language, 'No matching quick links found.', 'मिल्दो द्रुत लिङ्क फेला परेन।')}
                </p>
              )}
            </div>
          )}

          {tab === 'shortcuts' && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {shortcuts.map((s) => (
                <div key={s.key} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-700 dark:text-slate-300">
                    {tx(language, s.en, s.ne)}
                  </span>
                  <kbd className="px-2 py-1 font-mono text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded shrink-0 whitespace-nowrap">
                    {s.key}
                  </kbd>
                </div>
              ))}
              <p className="pt-4 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Keyboard className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {tx(language, 'Shortcuts pause while typing inside form inputs.', 'फारममा टाइप गर्दा सर्टकट स्वतः रोकिन्छ।')}
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="px-4 sm:px-6 py-3 pb-safe border-t border-slate-200 dark:border-slate-800 flex items-center justify-end shrink-0">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            {tx(language, 'Close', 'बन्द गर्नुहोस्')}
          </Button>
        </footer>
      </aside>
    </div>,
    document.body
  );
};
