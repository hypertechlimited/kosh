import React, { useMemo } from 'react';
import { ArrowRight, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { buildMonthEndCloseChecklist, type CloseChecklistItem } from '../../core/closeChecklist';
import { tx } from '../../core/i18n';
import type { NavSection } from '../../core/navigation';
import type { KoshLedgerState, Language } from '../../core/types';
import { Button } from '../ui';

interface MonthEndClosePanelProps {
  state: KoshLedgerState;
  language: Language;
  onNavigate?: (section: NavSection, subTab?: string) => void;
  onOpenDaybookClose?: () => void;
}

const STATUS_META: Record<
  CloseChecklistItem['status'],
  { labelEn: string; labelNe: string; colorClass: string; Icon: typeof CheckCircle2 }
> = {
  ready: {
    labelEn: 'Ready',
    labelNe: 'तयार',
    colorClass: 'text-emerald-700 dark:text-emerald-400',
    Icon: CheckCircle2,
  },
  attention: {
    labelEn: 'Review',
    labelNe: 'समीक्षा',
    colorClass: 'text-amber-700 dark:text-amber-400',
    Icon: AlertTriangle,
  },
  blocker: {
    labelEn: 'Blocker',
    labelNe: 'रोक',
    colorClass: 'text-rose-700 dark:text-rose-400',
    Icon: XCircle,
  },
};

export const MonthEndClosePanel: React.FC<MonthEndClosePanelProps> = ({
  state,
  language,
  onNavigate,
  onOpenDaybookClose,
}) => {
  const summary = useMemo(() => buildMonthEndCloseChecklist(state), [state]);

  const handleAction = (item: CloseChecklistItem) => {
    if (item.openDaybook && onOpenDaybookClose) {
      onOpenDaybookClose();
      return;
    }
    if (item.targetSection && onNavigate) {
      onNavigate(item.targetSection, item.targetSubTab);
    }
  };

  return (
    <section className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {tx(language, 'Period & Month-End Close Checklist', 'महिना-अन्त्य बन्द जाँच सूची')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {tx(
              language,
              `FY ${summary.fiscalYear} · As of ${summary.activeDateAd} · Live deterministic status from your local ledger`,
              `आ.व. ${summary.fiscalYear} · मिति ${summary.activeDateAd} · तपाईंको स्थानीय खाताबाट प्रत्यक्ष स्थिति`
            )}
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
            {summary.readyCount} {tx(language, 'ready', 'तयार')}
          </span>
          <span className="text-amber-700 dark:text-amber-400 font-semibold">
            {summary.attentionCount} {tx(language, 'review', 'समीक्षा')}
          </span>
          <span className="text-rose-700 dark:text-rose-400 font-semibold">
            {summary.blockerCount} {tx(language, 'blockers', 'रोक')}
          </span>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
        {summary.items.map((item) => {
          const meta = STATUS_META[item.status];
          const StatusIcon = meta.Icon;
          return (
            <div
              key={item.id}
              className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <StatusIcon
                  className={`w-4 h-4 mt-0.5 shrink-0 ${meta.colorClass}`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {tx(language, item.titleEn, item.titleNe)}
                    </h3>
                    <span className={`text-xs font-medium ${meta.colorClass}`}>
                      {tx(language, meta.labelEn, meta.labelNe)}
                    </span>
                    {item.metric && (
                      <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        · {item.metric}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    {tx(language, item.detailEn, item.detailNe)}
                  </p>
                </div>
              </div>
              <div className="sm:shrink-0 pl-7 sm:pl-0">
                <Button
                  type="button"
                  size="sm"
                  variant={item.status === 'blocker' ? 'danger' : item.status === 'attention' ? 'primary' : 'secondary'}
                  onClick={() => handleAction(item)}
                  className="whitespace-nowrap"
                >
                  <span>{tx(language, item.actionLabelEn, item.actionLabelNe)}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
