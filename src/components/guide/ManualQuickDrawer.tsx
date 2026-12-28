import React from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { tx } from '../../core/i18n';
import type { GuideTopicId, ShortLinkSlug } from '../../core/navigation';
import type { Language } from '../../core/types';
import { getManualChapter } from '../../data/manualChapters';
import { Button } from '../ui';
import { Drawer } from '../ui/Drawer';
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
  const chapter = getManualChapter(topic);
  const Icon = chapter.icon;
  const firstPair = chapter.dosAndDonts[0];

  return (
    <Drawer
      open={open}
      onClose={onClose}
      titleId="manual-quick-drawer-title"
      title={tx(language, chapter.actionTitleEn, chapter.actionTitleNe)}
      subtitle={`${tx(language, 'Quick Guide', 'द्रुत पुस्तिका')} · ${chapter.order}/8`}
      icon={
        <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 flex items-center justify-center shrink-0 mt-0.5">
          <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </div>
      }
      maxWidthClass="sm:max-w-xl"
      closeLabel={tx(language, 'Close quick guide', 'द्रुत पुस्तिका बन्द गर्नुहोस्')}
      noPrint={false}
      footer={
        <div className="w-full flex items-center justify-between gap-3">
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
        </div>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-secondary">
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
              <span className="w-5 h-5 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                {idx + 1}
              </span>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-semibold text-ink-primary">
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
                    className="inline-flex items-center gap-1 text-xs font-medium text-ink-primary hover:underline underline-offset-2 pt-0.5"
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
    </Drawer>
  );
};
