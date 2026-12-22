import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { tx } from '../../core/i18n';
import type { GuideTopicId, ShortLinkSlug } from '../../core/navigation';
import type { Language } from '../../core/types';
import { getManualChapter } from '../../data/manualChapters';
import { useScrollLock } from '../../hooks/useScrollLock';
import { Button } from '../ui';
import { ChapterIllustration } from './chapterIllustrations';

export interface ManualQuickDrawerProps {
  open: boolean;
  topic: GuideTopicId;
  language: Language;
  onClose: () => void;
  onOpenFullManual: (topic: GuideTopicId) => void;
  onFollowShortLink?: (slug: ShortLinkSlug) => void;
}

/**
 * Context-preserving right slide-over (bottom sheet on mobile) displaying a
 * compact wikiHow vector card so users can check rules without losing drafts.
 */
export const ManualQuickDrawer: React.FC<ManualQuickDrawerProps> = ({
  open,
  topic,
  language,
  onClose,
  onOpenFullManual,
  onFollowShortLink,
}) => {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const chapter = getManualChapter(topic);
  const Icon = chapter.icon;

  useScrollLock(open);

  useEffect(() => {
    if (!open) return;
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

  if (!open || typeof document === 'undefined') return null;

  const firstPair = chapter.dosAndDonts[0];

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-quick-drawer-title"
    >
      <button
        type="button"
        aria-label={tx(language, 'Close quick guide', 'द्रुत पुस्तिका बन्द गर्नुहोस्')}
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-[1px]"
      />
      <div className="relative z-10 w-full sm:max-w-xl max-h-[88dvh] sm:max-h-full bg-white dark:bg-slate-900 border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-slate-800 flex flex-col rounded-t-xl sm:rounded-none shadow-xl">
        {/* Header */}
        <header className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-teal-50 dark:bg-teal-950 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0 mt-0.5">
              <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-mono font-semibold text-teal-700 dark:text-teal-400 uppercase tracking-wider">
                {tx(language, 'Quick Guide', 'द्रुत पुस्तिका')} · {chapter.order}/8
              </p>
              <h2
                id="manual-quick-drawer-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug"
              >
                {tx(language, chapter.actionTitleEn, chapter.actionTitleNe)}
              </h2>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={tx(language, 'Close guide drawer', 'पुस्तिका बन्द गर्नुहोस्')}
            className="touch-target w-9 h-9 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </header>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-y-contain px-4 sm:px-6 py-4 space-y-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
              {tx(language, chapter.roleEn, chapter.roleNe)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
              {tx(language, chapter.timeEn, chapter.timeNe)}
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-slate-700 dark:text-slate-300">
              <BookOpen className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
              GL {chapter.glFocus}
            </span>
          </div>

          <ChapterIllustration topic={chapter.id} language={language} />

          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            {tx(language, chapter.summaryEn, chapter.summaryNe)}
          </p>

          <ol className="space-y-2.5">
            {chapter.steps.map((step, idx) => (
              <li
                key={step.titleEn}
                className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-start gap-2.5"
              >
                <span className="w-5 h-5 rounded-full bg-teal-700 text-white text-xs font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {tx(language, step.titleEn, step.titleNe)}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {tx(language, step.detailEn, step.detailNe)}
                  </p>
                  {onFollowShortLink && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onFollowShortLink(step.shortLink);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 pt-0.5"
                    >
                      <span>#go/{step.shortLink}</span>
                      <ArrowRight className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>

          {firstPair && (
            <div className="grid grid-cols-1 gap-2.5">
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                <p className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
                  <strong className="font-semibold">{tx(language, 'Do: ', 'गर्नुहोस्: ')}</strong>
                  {tx(language, firstPair.doEn, firstPair.doNe)}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 flex items-start gap-2">
                <XCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                <p className="text-xs text-rose-900 dark:text-rose-200 leading-relaxed">
                  <strong className="font-semibold">{tx(language, 'Don’t: ', 'नगर्नुहोस्: ')}</strong>
                  {tx(language, firstPair.dontEn, firstPair.dontNe)}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="px-4 sm:px-6 py-3.5 pb-safe border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between gap-3 shrink-0">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            {tx(language, 'Back to work', 'काममा फर्कनुहोस्')}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => {
              onClose();
              onOpenFullManual(chapter.id);
            }}
          >
            <span>{tx(language, 'Open full manual', 'पूरा पुस्तिका खोल्नुहोस्')}</span>
            <ArrowRight className="w-3.5 h-3.5 ml-1" strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </footer>
      </div>
    </div>,
    document.body
  );
};
