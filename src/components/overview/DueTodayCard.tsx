import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  Check,
  Copy,
  FileWarning,
  Receipt,
} from 'lucide-react';
import { formatBsDisplay, formatCount, formatNpr } from '../../core/bikramSambat';
import {
  CBMS_TURNOVER_THRESHOLD_NPR,
  computeDueTodaySummary,
} from '../../core/dueToday';
import { tx } from '../../core/i18n';
import type { NavSection } from '../../core/navigation';
import { buildUdharoReminderMessage } from '../../core/shareTemplates';
import type { KoshLedgerState, Language } from '../../core/types';
import { Button, StatusLabel } from '../ui';

export interface DueTodayCardProps {
  state: KoshLedgerState;
  activeDateAd: string;
  language: Language;
  onNavigate: (section: NavSection, subTab?: string) => void;
}

export const DueTodayCard: React.FC<DueTodayCardProps> = ({
  state,
  activeDateAd,
  language,
  onNavigate,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const due = useMemo(
    () => computeDueTodaySummary(state, activeDateAd),
    [state, activeDateAd]
  );

  const handleCopyReminder = async (partyId: string, amountNpr: number) => {
    const party = state.parties.find((p) => p.id === partyId);
    if (!party) return;
    const message = buildUdharoReminderMessage(
      state,
      party,
      amountNpr,
      language === 'ne' ? 'ne' : 'en'
    );
    try {
      await navigator.clipboard.writeText(message);
      setCopiedId(partyId);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === partyId ? null : curr));
      }, 2000);
    } catch {
      // Clipboard blocked in restricted browsers; route user to Udharo view instead.
      onNavigate('udharo');
    }
  };

  const { cbmsTurnover } = due;
  const barTone =
    cbmsTurnover.tier === 'MANDATORY'
      ? 'bg-rose-600 dark:bg-rose-500'
      : cbmsTurnover.tier === 'APPROACHING'
        ? 'bg-amber-500 dark:bg-amber-400'
        : 'bg-slate-900 dark:bg-slate-100';

  const topOverdue = due.overdueUdharo.slice(0, 3);
  const topPdcs = due.maturingPdcs.slice(0, 2);

  return (
    <section
      aria-label={tx(language, 'Due today action queue', 'आज गर्नुपर्ने कार्यसूची')}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarClock className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {tx(language, 'Due Today & CBMS Watch', 'आजको कार्यसूची र CBMS सीमा')}
          </h2>
          {due.totalActionCount > 0 ? (
            <StatusLabel tone="caution" showIcon={false}>
              {formatCount(due.totalActionCount, language)} {tx(language, 'open', 'बाँकी')}
            </StatusLabel>
          ) : (
            <StatusLabel tone="positive" showIcon={false}>
              {tx(language, 'All clear', 'सबै ठीक')}
            </StatusLabel>
          )}
        </div>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white whitespace-nowrap shrink-0"
        >
          {tx(language, 'Open Reports', 'रिपोर्ट खोल्नुहोस्')}
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        {/* Column 1: Overdue Udharo + 1-tap Reminder Copy */}
        <div className="p-4 sm:p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Overdue Udharo (31d+)', 'भाखा नाघेको उधारो (३१+ दिन)')}
            </span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {formatNpr(due.overdueUdharoTotalNpr, false, language)}
            </span>
          </div>

          {topOverdue.length === 0 ? (
            <p className="text-slate-500 dark:text-slate-400">
              {tx(language, 'No receivables overdue past 30 days.', '३० दिन नाघेको कुनै उधारो छैन।')}
            </p>
          ) : (
            <div className="space-y-2">
              {topOverdue.map((row) => (
                <div
                  key={row.partyId}
                  className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {row.partyName}
                    </p>
                    <p className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {formatNpr(row.overdueAmountNpr, false, language)} · {row.oldestBucket}
                    </p>
                  </div>
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() => void handleCopyReminder(row.partyId, row.totalReceivableNpr)}
                    className="whitespace-nowrap shrink-0"
                  >
                    {copiedId === row.partyId ? (
                      <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3 h-3" aria-hidden="true" />
                    )}
                    {copiedId === row.partyId
                      ? tx(language, 'Copied', 'कपी भयो')
                      : tx(language, 'Copy reminder', 'सन्देश कपी')}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Column 2: Maturing PDCs + Urgent Statutory Deadlines */}
        <div className="p-4 sm:p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'PDCs & Statutory Due (7d)', 'चेक र कर म्याद (७ दिन)')}
            </span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {formatCount(due.maturingPdcs.length + due.urgentDeadlines.length, language)}
            </span>
          </div>

          {due.urgentDeadlines.length === 0 && topPdcs.length === 0 ? (
            <p className="text-slate-500 dark:text-slate-400">
              {tx(language, 'No PDCs or IRD deadlines due within 7 days.', '७ दिनभित्र म्याद पुग्ने चेक वा कर छैन।')}
            </p>
          ) : (
            <div className="space-y-2">
              {due.urgentDeadlines.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onNavigate(d.id === 'vat' ? 'reports' : 'purchases')}
                  className="w-full text-left flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800 last:border-b-0 hover:text-slate-950 dark:hover:text-white"
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    {d.status === 'OVERDUE' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <FileWarning className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate text-slate-800 dark:text-slate-200">
                      {language === 'ne' ? d.labelNe : d.label}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
                    {formatNpr(d.amountDueNpr, false, language)}
                  </span>
                </button>
              ))}
              {topPdcs.map((pdc) => (
                <button
                  key={pdc.id}
                  type="button"
                  onClick={() => onNavigate('udharo')}
                  className="w-full text-left flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800 last:border-b-0 hover:text-slate-950 dark:hover:text-white"
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <Receipt className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                    <span className="truncate text-slate-800 dark:text-slate-200">
                      {pdc.partyName} · {formatBsDisplay(pdc.maturityDateBs, language)}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
                    {formatNpr(pdc.amount, false, language)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Column 3: IRD NPR 20 Crore CBMS Mandate Turnover Watcher */}
        <div className="p-4 sm:p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'CBMS Rs. 20 Cr Threshold', 'CBMS रु. २० करोड सीमा')}
            </span>
            {cbmsTurnover.tier === 'MANDATORY' ? (
              <StatusLabel tone="critical" showIcon={false}>
                {tx(language, 'Mandatory', 'अनिवार्य')}
              </StatusLabel>
            ) : cbmsTurnover.tier === 'APPROACHING' ? (
              <StatusLabel tone="caution" showIcon={false}>
                {tx(language, 'Approaching', 'नजिक')}
              </StatusLabel>
            ) : (
              <StatusLabel tone="neutral" showIcon={false}>
                {tx(language, 'Below limit', 'सीमा भित्र')}
              </StatusLabel>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {formatNpr(cbmsTurnover.annualTurnoverNpr, true, language)}
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {cbmsTurnover.percent.toFixed(1)}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={cbmsTurnover.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={tx(language, 'Annual turnover against NPR 20 crore CBMS limit', 'वार्षिक कारोबार बनाम २० करोड CBMS सीमा')}
              className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded overflow-hidden"
            >
              <div
                className={`h-full transition-all duration-300 ${barTone}`}
                style={{ width: `${Math.max(2, cbmsTurnover.percent)}%` }}
              />
            </div>
            <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
              {tx(
                language,
                `FY ${cbmsTurnover.fiscalYear} active bills vs ${formatNpr(CBMS_TURNOVER_THRESHOLD_NPR, false, language)} IRD real-time CBMS mandate.`,
                `आ.व. ${cbmsTurnover.fiscalYear} को कारोबार बनाम रु. २० करोड IRD वास्तविक-समय CBMS सीमा।`
              )}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
