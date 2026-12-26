import React, { useMemo } from 'react';
import { AlertTriangle, CalendarClock, CheckCircle2, ArrowUpRight } from 'lucide-react';
import { adToBs, formatBsDisplay, formatCount, formatNpr, resolveActiveDateAd } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { NavSection } from '../../core/navigation';
import { computeMonthlyNetVat, getFilingDeadlines } from '../../core/shareTemplates';
import type { KoshLedgerState, Language } from '../../core/types';

interface FilingDeadlinesPanelProps {
  state: KoshLedgerState;
  language: Language;
  onNavigate: (section: NavSection) => void;
}

export const FilingDeadlinesPanel: React.FC<FilingDeadlinesPanelProps> = ({
  state,
  language,
  onNavigate,
}) => {
  const todayAd = resolveActiveDateAd(state.company.activeDateAd);
  const todayBs = useMemo(() => adToBs(todayAd).formatted, [todayAd]);
  const deadlines = useMemo(() => getFilingDeadlines(state, todayAd), [state, todayAd]);
  const vatBreakdown = useMemo(() => computeMonthlyNetVat(state, todayBs), [state, todayBs]);

  const statusStyle = (status: string) => {
    if (status === 'OVERDUE') return 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800';
    if (status === 'DUE_SOON') return 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800';
    if (status === 'CLEAR') return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800';
    return 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  };

  const statusText = (status: string, days: number) => {
    const absDays = formatCount(Math.abs(days), language);
    const remDays = formatCount(days, language);
    if (status === 'CLEAR') return tx(language, 'Clear', 'चुक्ता');
    if (status === 'OVERDUE') return tx(language, `Overdue ${absDays}d`, `${absDays} दिन ढिला`);
    if (status === 'DUE_SOON') return tx(language, `Due in ${remDays}d`, `${remDays} दिन बाँकी`);
    return tx(language, `${remDays}d left`, `${remDays} दिन बाँकी`);
  };

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            {tx(language, 'Monthly IRD Filing Deadlines & VAT Maskebari', 'मासिक IRD दाखिला म्याद र भ्याट मास्केबारी')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tx(
              language,
              `Period ${vatBreakdown.monthPrefix} BS (due by 25th of following month)`,
              `अवधि ${formatCount(vatBreakdown.monthPrefix, language)} बि.सं. (आगामी महिनाको २५ गतेभित्र)`
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
        >
          {tx(language, 'Open Reports', 'रिपोर्ट खोल्नुहोस्')}
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {deadlines.map((d) => (
          <div key={d.id} className="border border-slate-200 dark:border-slate-800 rounded-md p-3.5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-medium text-slate-800 dark:text-slate-200 leading-snug">
                {language === 'ne' ? d.labelNe : d.label}
              </p>
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-xs font-medium border rounded whitespace-nowrap shrink-0 ${statusStyle(d.status)}`}
              >
                {d.status === 'OVERDUE' ? (
                  <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                ) : d.status === 'CLEAR' ? (
                  <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                ) : null}
                {statusText(d.status, d.daysRemaining)}
              </span>
            </div>
            <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatNpr(d.amountDueNpr, true, language)}
            </p>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{tx(language, 'Due:', 'म्याद:')} {formatBsDisplay(d.dueDateBs, language)}</span>
              {d.id === 'vat' && (d.creditCarryForwardNpr ?? 0) > 0 && (
                <span className="text-slate-700 dark:text-slate-300 font-medium">
                  {tx(
                    language,
                    `Credit C/F ${formatNpr(d.creditCarryForwardNpr ?? 0, true, language)}`,
                    `क्रेडिट ${formatNpr(d.creditCarryForwardNpr ?? 0, true, language)}`
                  )}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {state.company.isVatRegistered !== false && (
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="p-2 bg-slate-50 dark:bg-slate-800/70 rounded">
            <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Output VAT', 'बिक्री भ्याट')}</p>
            <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">{formatNpr(vatBreakdown.outputVat, true, language)}</p>
          </div>
          <div className="p-2 bg-slate-50 dark:bg-slate-800/70 rounded">
            <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Credit Notes', 'बिक्री फिर्ता')}</p>
            <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">-{formatNpr(vatBreakdown.creditNoteVat, true, language)}</p>
          </div>
          <div className="p-2 bg-slate-50 dark:bg-slate-800/70 rounded">
            <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Input VAT', 'खरिद भ्याट')}</p>
            <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">-{formatNpr(vatBreakdown.inputVat, true, language)}</p>
          </div>
          <div className="p-2 bg-slate-50 dark:bg-slate-800/70 rounded">
            <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Debit Notes', 'खरिद फिर्ता')}</p>
            <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">+{formatNpr(vatBreakdown.debitNoteVat, true, language)}</p>
          </div>
          <div className="p-2 bg-slate-50 dark:bg-slate-800/70 rounded">
            <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Prior Credit', 'अघिल्लो क्रेडिट')}</p>
            <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">-{formatNpr(vatBreakdown.priorCreditApplied, true, language)}</p>
          </div>
          <div className="p-2 bg-slate-100 dark:bg-slate-800 rounded border border-slate-300 dark:border-slate-700">
            <p className="text-slate-700 dark:text-slate-300">{vatBreakdown.netPayable > 0 ? tx(language, 'Net Payable', 'तिर्नुपर्ने') : tx(language, 'Carry Forward', 'अर्को महिना')}</p>
            <p className="font-mono font-bold text-slate-950 dark:text-slate-50">
              {formatNpr(vatBreakdown.netPayable > 0 ? vatBreakdown.netPayable : vatBreakdown.creditCarryForwardNpr, true, language)}
            </p>
          </div>
        </div>
      )}
    </section>
  );
};
