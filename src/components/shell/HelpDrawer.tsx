import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  Keyboard,
  X,
} from 'lucide-react';
import { tx } from '../../core/i18n';
import {
  getShortLinkLabel,
  GuideTopicId,
  SHORT_LINK_REGISTRY,
  ShortLinkSlug,
} from '../../core/navigation';
import { getStaffRoleLabel, type StaffRole } from '../../core/security';
import type { Language } from '../../core/types';
import { MANUAL_CHAPTERS } from '../../data/manualChapters';
import { Button, SegmentedTabs, TextField, useDialogA11y } from '../ui';

export type HelpDrawerTab = 'guides' | 'setup' | 'glossary' | 'links' | 'shortcuts';

export interface HelpSetupCheck {
  id: string;
  labelEn: string;
  labelNe: string;
  ok: boolean;
  detailEn?: string;
  detailNe?: string;
  slug?: ShortLinkSlug;
}

const GLOSSARY_TERMS: { t: string; en: string; ne: string }[] = [
  { t: 'Maskebari', en: 'Monthly IRD VAT return filed by the 25th.', ne: 'मासिक भ्याट विवरण (२५ गतेभित्र बुझाउने)।' },
  { t: 'Annex 13', en: 'Annual sales & purchase listing (1L+ threshold).', ne: 'वार्षिक १ लाख+ खरिद/बिक्री अनुसूची १३।' },
  { t: 'CBMS', en: 'IRD Central Billing Monitoring System sync.', ne: 'केन्द्रीय बीजक अनुगमन प्रणाली सिङ्क।' },
  { t: 'FEFO', en: 'First-Expired, First-Out batch deduction.', ne: 'पहिले म्याद सकिने पहिले बिक्री।' },
  { t: 'TDS', en: 'Tax Deducted at Source (deposited next month).', ne: 'स्रोतमा कर कट्टी (अर्को महिना दाखिला)।' },
  { t: 'WDV (Sch. 2)', en: 'Pool depreciation under Income Tax Schedule 2.', ne: 'अनुसूची २ अनुसार ह्रासकट्टी विधि।' },
  { t: 'Credit Note', en: 'Sales return note reducing output VAT.', ne: 'बिक्री फिर्ता नोट (भ्याट घटाउने)।' },
  { t: 'Debit Note', en: 'Purchase return note reducing input VAT.', ne: 'खरिद फिर्ता नोट (भ्याट समायोजन)।' },
  { t: 'BS / AD FY', en: 'Nepal Fiscal Year runs Shrawan 1–Ashadh end.', ne: 'श्रावण १ देखि आषाढ मसान्तसम्म आर्थिक वर्ष।' },
  { t: 'PBKDF2', en: 'Salted key stretching protecting PINs & backups.', ne: 'पिन र ब्याकअप सुरक्षित राख्ने ह्यास विधि।' },
];

export interface HelpDrawerProps {
  open: boolean;
  language: Language;
  shortcuts: { key: string; en: string; ne: string }[];
  activeNav?: string;
  activeStaffRole?: StaffRole | null;
  setupChecks?: HelpSetupCheck[];
  onClose: () => void;
  onOpenChapter: (topic: GuideTopicId) => void;
  onOpenFullArchitecture: (topic?: GuideTopicId) => void;
  onFollowShortLink: (slug: ShortLinkSlug) => void;
}

export const HelpDrawer: React.FC<HelpDrawerProps> = ({
  open,
  language,
  shortcuts,
  activeNav,
  activeStaffRole,
  setupChecks = [],
  onClose,
  onOpenChapter,
  onOpenFullArchitecture,
  onFollowShortLink,
}) => {
  const [tab, setTab] = useState<HelpDrawerTab>('guides');
  const [query, setQuery] = useState('');
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useDialogA11y({ open, onClose, panelRef, initialFocusRef: closeBtnRef });

  useEffect(() => {
    if (open) setQuery('');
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
        item.labelNe.toLowerCase().includes(q)
    );
  }, [q]);

  const filteredGlossary = useMemo(() => {
    if (!q) return GLOSSARY_TERMS;
    return GLOSSARY_TERMS.filter(
      (g) =>
        g.t.toLowerCase().includes(q) ||
        g.en.toLowerCase().includes(q) ||
        g.ne.toLowerCase().includes(q)
    );
  }, [q]);

  const passCount = setupChecks.filter((c) => c.ok).length;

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
      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative z-10 w-full sm:max-w-lg max-h-[88dvh] sm:max-h-full bg-white dark:bg-slate-900 border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-slate-800 flex flex-col rounded-t-xl sm:rounded-none shadow-xl focus:outline-none"
      >
        <header className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 id="help-drawer-title" className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                {tx(language, 'Help, Setup Check & Glossary', 'सहायता, जाँच र शब्दावली')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {activeStaffRole
                  ? `${getStaffRoleLabel(activeStaffRole, language)}${activeNav ? ` · ${activeNav}` : ''}`
                  : tx(language, 'Task walkthroughs, setup check, glossary, and shortcuts', 'गाइड, सेटअप जाँच, शब्दावली र सर्टकट')}
              </p>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={tx(language, 'Close help drawer', 'सहायता मेनु बन्द गर्नुहोस्')}
            className="touch-target inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        <div className="px-4 sm:px-6 pt-3 pb-3 border-b border-slate-100 dark:border-slate-800 space-y-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullArchitecture('start');
            }}
            className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 hover:border-teal-300 dark:hover:border-teal-700 transition-colors flex items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2 min-w-0">
              <Compass className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {tx(language, 'Open Architecture & Interactive Walkthrough', 'संरचना र एनिमेटेड डेमो खोल्नुहोस्')}
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
          </button>

          <div className="overflow-x-auto">
            <SegmentedTabs
              value={tab}
              onChange={setTab}
              ariaLabel={tx(language, 'Help sections', 'सहायता खण्डहरू')}
              items={[
                { id: 'guides', label: tx(language, 'Guides', 'गाइड') },
                { id: 'setup', label: `${tx(language, 'Setup', 'जाँच')} ${setupChecks.length ? `(${passCount}/${setupChecks.length})` : ''}` },
                { id: 'glossary', label: tx(language, 'Glossary', 'शब्दावली') },
                { id: 'links', label: tx(language, 'Links', 'लिङ्क') },
                { id: 'shortcuts', label: tx(language, 'Keys', 'सर्टकट') },
              ]}
            />
          </div>

          {(tab === 'guides' || tab === 'links' || tab === 'glossary') && (
            <TextField
              id="help-search-input"
              label={tx(language, 'Search', 'खोज्नुहोस्')}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tx(language, 'Filter topics, terms, or links...', 'विषय, शब्द वा लिङ्क खोज्नुहोस्...')}
            />
          )}
        </div>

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
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-1" aria-hidden="true" />
                  </button>
                );
              })}
              {filteredChapters.length === 0 && (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  {tx(language, 'No matching guides.', 'मिल्दो गाइड फेला परेन।')}
                </p>
              )}
            </div>
          )}

          {tab === 'setup' && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {setupChecks.map((check) => (
                <div key={check.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {check.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {tx(language, check.labelEn, check.labelNe)}
                      </p>
                      {(check.detailEn || check.detailNe) && (
                        <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                          {tx(language, check.detailEn ?? '', check.detailNe ?? '')}
                        </p>
                      )}
                    </div>
                  </div>
                  {!check.ok && check.slug && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onFollowShortLink(check.slug!);
                      }}
                      className="text-teal-700 dark:text-teal-400 font-medium hover:underline whitespace-nowrap shrink-0"
                    >
                      {tx(language, 'Fix', 'सुधार')}
                    </button>
                  )}
                </div>
              ))}
              {setupChecks.length === 0 && (
                <p className="py-8 text-center text-slate-500 dark:text-slate-400">
                  {tx(language, 'All workspace diagnostics run live from your ledger.', 'सबै जाँच खाताबाट स्वतः चल्छन्।')}
                </p>
              )}
            </div>
          )}

          {tab === 'glossary' && (
            <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filteredGlossary.map((g) => (
                <div key={g.t} className="py-2.5 space-y-0.5">
                  <dt className="font-semibold text-slate-900 dark:text-slate-100">{g.t}</dt>
                  <dd className="text-slate-600 dark:text-slate-400">{tx(language, g.en, g.ne)}</dd>
                </div>
              ))}
              {filteredGlossary.length === 0 && (
                <p className="py-8 text-center text-slate-500 dark:text-slate-400">
                  {tx(language, 'No matching terms.', 'मिल्दो शब्द फेला परेन।')}
                </p>
              )}
            </dl>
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
                  {tx(language, 'No matching links.', 'मिल्दो लिङ्क फेला परेन।')}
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
                {tx(language, 'Shortcuts pause while typing inside inputs.', 'फारममा टाइप गर्दा सर्टकट रोकिन्छ।')}
              </p>
            </div>
          )}
        </div>

        <footer className="px-4 sm:px-6 py-3 pb-safe border-t border-slate-200 dark:border-slate-800 flex items-center justify-end shrink-0">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            {tx(language, 'Close', 'बन्द गर्नुहोस्')}
          </Button>
        </footer>
      </div>
    </div>,
    document.body
  );
};
