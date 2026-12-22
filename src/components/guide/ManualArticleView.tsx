import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { tx } from '../../core/i18n';
import {
  SHORT_LINK_REGISTRY,
  type ShortLinkSlug,
  getShortLinkLabel,
} from '../../core/navigation';
import type { Language } from '../../core/types';
import type { ManualChapter } from '../../data/manualChapters';
import { DataTable } from '../ui';
import { ChapterIllustration } from './chapterIllustrations';

interface ManualArticleViewProps {
  chapter: ManualChapter;
  language: Language;
  liveHighlight: string;
  practicedSteps: Record<string, boolean>;
  onToggleStep: (key: string) => void;
  onFollowShortLink: (slug: ShortLinkSlug) => void;
}

/**
 * Two-layer wikiHow + Encyclopedia article renderer:
 *  Layer 1 (Default): Action header, role/time/GL meta strip, flat 3-panel
 *    vector plate, verb-first checklist steps, and side-by-side Do / Don't cards.
 *  Layer 2 (Collapsible): Deep GL Dr/Cr table, Nepal statutory rules, edge cases.
 */
export const ManualArticleView: React.FC<ManualArticleViewProps> = ({
  chapter,
  language,
  liveHighlight,
  practicedSteps,
  onToggleStep,
  onFollowShortLink,
}) => {
  const [referenceOpen, setReferenceOpen] = useState(false);
  const Icon = chapter.icon;

  return (
    <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
      {/* Layer 1 — Action-First wikiHow Header */}
      <header className="p-5 sm:p-6 border-b border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0">
            <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-mono font-semibold text-teal-700 dark:text-teal-400 uppercase tracking-wider">
              {tx(language, `Chapter ${chapter.order} of 8`, `अध्याय ${chapter.order} / ८`)}
            </p>
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-slate-100 leading-snug">
              {tx(language, chapter.actionTitleEn, chapter.actionTitleNe)}
            </h2>
          </div>
        </div>

        {/* Metadata Strip */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-400 pt-1">
          <span className="inline-flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" strokeWidth={1.75} aria-hidden="true" />
            <span>{tx(language, chapter.roleEn, chapter.roleNe)}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" strokeWidth={1.75} aria-hidden="true" />
            <span>{tx(language, chapter.timeEn, chapter.timeNe)}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-slate-700 dark:text-slate-300">
            <BookOpen className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" strokeWidth={1.75} aria-hidden="true" />
            <span>GL {chapter.glFocus}</span>
          </span>
        </div>

        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-3xl">
          {tx(language, chapter.summaryEn, chapter.summaryNe)}
        </p>

        {/* Live ledger context line */}
        <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
          {liveHighlight}
        </div>
      </header>

      {/* Flat 3-Panel wikiHow Vector Plate */}
      <div className="p-5 sm:p-6 border-b border-slate-200 dark:border-slate-800 space-y-2">
        <ChapterIllustration topic={chapter.id} language={language} />
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tx(language, chapter.whyItMattersEn, chapter.whyItMattersNe)}
        </p>
      </div>

      {/* Numbered Action Steps with local practice checkboxes */}
      <section className="p-5 sm:p-6 border-b border-slate-200 dark:border-slate-800 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {tx(language, 'Step-by-Step Instructions', 'चरणबद्ध प्रक्रिया')}
        </h3>
        <ol className="space-y-3">
          {chapter.steps.map((step, idx) => {
            const key = `${chapter.id}:${idx}`;
            const done = Boolean(practicedSteps[key]);
            const linkTarget = SHORT_LINK_REGISTRY[step.shortLink];
            return (
              <li
                key={key}
                className={`p-4 rounded-lg border transition-colors ${
                  done
                    ? 'bg-emerald-50/50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleStep(key)}
                    aria-pressed={done}
                    aria-label={
                      done
                        ? tx(language, `Unmark step ${idx + 1} practiced`, `चरण ${idx + 1} अनमार्क गर्नुहोस्`)
                        : tx(language, `Mark step ${idx + 1} practiced`, `चरण ${idx + 1} अभ्यास पूरा मार्क गर्नुहोस्`)
                    }
                    className={`w-6 h-6 rounded-full border text-xs font-mono font-bold flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                      done
                        ? 'bg-emerald-700 border-emerald-700 text-white'
                        : 'bg-teal-50 dark:bg-teal-950/60 border-teal-300 dark:border-teal-700 text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/60'
                    }`}
                  >
                    {done ? <Check className="w-3.5 h-3.5" strokeWidth={2.25} aria-hidden="true" /> : idx + 1}
                  </button>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {tx(language, step.titleEn, step.titleNe)}
                      </h4>
                      <button
                        type="button"
                        onClick={() => onFollowShortLink(step.shortLink)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 whitespace-nowrap self-start sm:self-auto"
                      >
                        <span>{linkTarget ? getShortLinkLabel(linkTarget, language) : step.shortLink}</span>
                        <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {tx(language, step.detailEn, step.detailNe)}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Do / Don't Strip */}
      <section className="p-5 sm:p-6 border-b border-slate-200 dark:border-slate-800 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {tx(language, 'Quick Do & Don’t', 'गर्नुपर्ने र नगर्नुपर्ने')}
        </h3>
        {chapter.dosAndDonts.map((pair, idx) => (
          <div key={idx} className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200 uppercase tracking-wide">
                  {tx(language, 'Do', 'गर्नुहोस्')}
                </p>
                <p className="text-xs text-emerald-900/90 dark:text-emerald-200/90 leading-relaxed">
                  {tx(language, pair.doEn, pair.doNe)}
                </p>
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-start gap-2.5">
              <XCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-rose-900 dark:text-rose-200 uppercase tracking-wide">
                  {tx(language, 'Don’t', 'नगर्नुहोस्')}
                </p>
                <p className="text-xs text-rose-900/90 dark:text-rose-200/90 leading-relaxed">
                  {tx(language, pair.dontEn, pair.dontNe)}
                </p>
              </div>
            </div>
          </div>
        ))}
      </section>

      {/* Layer 2 — Collapsible Encyclopedia Reference */}
      <section className="bg-slate-50 dark:bg-slate-900/60">
        <button
          type="button"
          onClick={() => setReferenceOpen((open) => !open)}
          aria-expanded={referenceOpen}
          className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
        >
          <div className="space-y-0.5">
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Encyclopedia Reference — GL Posting, Rules & Edge Cases', 'विश्वकोश सन्दर्भ — लेजर पोस्टिङ, नियम र विशेष अवस्था')}
            </span>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {tx(language, 'Expand for Debit/Credit accounts, Nepal statutory thresholds, and audit notes.', 'डेबिट/क्रेडिट खाता, कानुनी सीमा र अडिट जानकारी हेर्न खोल्नुहोस्।')}
            </p>
          </div>
          {referenceOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>

        {referenceOpen && (
          <div className="px-5 sm:px-6 pb-6 pt-1 space-y-5 border-t border-slate-200 dark:border-slate-800">
            {/* GL Posting Reference */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 pt-3">
                {tx(language, 'Typical Double-Entry Posting', 'सामान्य दोहोरो लेखा पोस्टिङ')}
              </h4>
              <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden bg-white dark:bg-slate-900">
                <DataTable
                  size="xs"
                  caption={tx(language, 'General ledger posting reference', 'लेजर पोस्टिङ सन्दर्भ')}
                  rows={chapter.glImpact}
                  rowKey={(r) => `${r.side}-${r.accountCode}`}
                  columns={[
                    {
                      key: 'side',
                      header: tx(language, 'Side', 'पक्ष'),
                      cell: (r) => (
                        <span
                          className={`font-mono font-semibold ${
                            r.side === 'DR' ? 'text-teal-700 dark:text-teal-400' : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {r.side === 'DR' ? 'DEBIT' : 'CREDIT'}
                        </span>
                      ),
                    },
                    {
                      key: 'code',
                      header: tx(language, 'Account', 'खाता'),
                      primary: true,
                      cell: (r) => (
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          <span className="font-mono text-slate-500 dark:text-slate-400 mr-1.5">{r.accountCode}</span>
                          {tx(language, r.accountNameEn, r.accountNameNe)}
                        </span>
                      ),
                    },
                    {
                      key: 'note',
                      header: tx(language, 'Why', 'कारण'),
                      muted: true,
                      cell: (r) => tx(language, r.noteEn, r.noteNe),
                    },
                  ]}
                />
              </div>
            </div>

            {/* Statutory Rules */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {chapter.rules.map((rule) => (
                <div key={rule.labelEn} className="p-3.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {tx(language, rule.labelEn, rule.labelNe)}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {tx(language, rule.explainEn, rule.explainNe)}
                  </p>
                </div>
              ))}
            </div>

            {/* Edge Cases */}
            <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-1.5">
              <p className="text-xs font-semibold text-amber-900 dark:text-amber-200 inline-flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" strokeWidth={1.75} aria-hidden="true" />
                <span>{tx(language, 'Edge Cases & Audit Notes', 'विशेष अवस्था र अडिट नोट')}</span>
              </p>
              <ul className="space-y-1 list-disc pl-5 text-xs text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
                {(language === 'ne' ? chapter.edgeCasesNe : chapter.edgeCasesEn).map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>
    </article>
  );
};
