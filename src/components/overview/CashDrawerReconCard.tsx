import React, { useMemo, useState } from 'react';
import { Banknote, CheckCircle2, ArrowUpRight, AlertTriangle } from 'lucide-react';
import { computeDaybookSummary } from '../../core/automationEngine';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { parseStrictAmount } from '../../core/money';
import type { KoshLedgerState, Language } from '../../core/types';
import { Button, StatusLabel } from '../ui';

export interface CashDrawerReconCardProps {
  state: KoshLedgerState;
  activeDateAd: string;
  language: Language;
  onOpenDaybookClose?: () => void;
  onOpenBankRecon?: () => void;
}

export const CashDrawerReconCard: React.FC<CashDrawerReconCardProps> = ({
  state,
  activeDateAd,
  language,
  onOpenDaybookClose,
  onOpenBankRecon,
}) => {
  const [physicalInput, setPhysicalInput] = useState('');

  const summary = useMemo(
    () => computeDaybookSummary(state, activeDateAd),
    [state, activeDateAd]
  );

  const lastClosing = useMemo(() => {
    const list = state.daybookClosings ?? [];
    return (
      list.find((c) => c.dateAd === activeDateAd) ??
      list[0] ??
      null
    );
  }, [state.daybookClosings, activeDateAd]);

  const parsedCount = useMemo(
    () =>
      parseStrictAmount(physicalInput, {
        allowEmpty: true,
        emptyValue: -1,
        allowZero: true,
      }),
    [physicalInput]
  );

  const hasTypedCount = physicalInput.trim() !== '' && parsedCount.ok && parsedCount.value >= 0;
  const variance = hasTypedCount ? parsedCount.value - summary.glCashBalance : 0;
  const isMatched = hasTypedCount && Math.abs(variance) < 0.01;
  const isOver = hasTypedCount && variance >= 0.01;

  return (
    <section
      aria-label={tx(language, 'Daily cash drawer closing reconciliation', 'दैनिक नगद गल्ला मिलान')}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <Banknote className="w-4 h-4 text-slate-500 dark:text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tx(language, 'Daily Cash Drawer Reconciliation', 'दैनिक नगद गल्ला मिलान')}
              </h2>
              {summary.alreadyClosed ? (
                <StatusLabel tone="positive" transitionKey="closed">
                  {tx(language, 'Closed today', 'आज बन्द भयो')}
                </StatusLabel>
              ) : (
                <StatusLabel tone="caution" pulse transitionKey="open">
                  {tx(language, 'Open drawer', 'बन्द गर्न बाँकी')}
                </StatusLabel>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {formatBsDisplay(summary.dateBs, language)} ·{' '}
              {tx(
                language,
                'Compare physical drawer cash against live GL 1010 journal balance',
                'गल्लाको वास्तविक नगद र GL 1010 जर्नल मौज्दात मिलान गर्नुहोस्'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenBankRecon && (
            <Button size="xs" variant="secondary" onClick={onOpenBankRecon}>
              {tx(language, 'Full Count', 'नोट गणना')}
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
          )}
          {onOpenDaybookClose && (
            <Button size="xs" variant="primary" onClick={onOpenDaybookClose}>
              {summary.alreadyClosed
                ? tx(language, 'Re-verify Close', 'पुनः मिलान')
                : tx(language, 'Close Daybook', 'दिन खाता बन्द')}
            </Button>
          )}
        </div>
      </div>

      {/* Expected GL cash + Daybook cash movement breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs pt-1 border-t border-slate-100 dark:border-slate-800">
        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {tx(language, 'Expected GL 1010', 'अपेक्षित नगद (GL 1010)')}
          </p>
          <p className="mt-0.5 text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatNpr(summary.glCashBalance, true, language)}
          </p>
        </div>
        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {tx(language, 'Cash Sales', 'नगद बिक्री')}
          </p>
          <p className={`mt-0.5 text-sm font-semibold font-mono tabular-nums ${summary.cashSales > 0 ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'}`}>
            {summary.cashSales > 0 ? '+' : ''}
            {formatNpr(summary.cashSales, language === 'ne', language)}
          </p>
        </div>
        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {tx(language, 'Cash Udharo In', 'नगद उधारो असुली')}
          </p>
          <p className={`mt-0.5 text-sm font-semibold font-mono tabular-nums ${summary.udharoReceipts > 0 ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'}`}>
            {summary.udharoReceipts > 0 ? '+' : ''}
            {formatNpr(summary.udharoReceipts, language === 'ne', language)}
          </p>
        </div>
        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {tx(language, 'Cash Out (Buy/Pay)', 'नगद भुक्तानी')}
          </p>
          {(() => {
            const cashOut = summary.cashPurchases + summary.udharoPayments;
            return (
              <p className={`mt-0.5 text-sm font-semibold font-mono tabular-nums ${cashOut > 0 ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'}`}>
                {cashOut > 0 ? '-' : ''}
                {formatNpr(cashOut, language === 'ne', language)}
              </p>
            );
          })()}
        </div>
        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {tx(language, 'Bank / QR Today', 'बैंक / QR आज')}
          </p>
          <p className={`mt-0.5 text-sm font-semibold font-mono tabular-nums ${summary.qrCollections > 0 ? 'text-slate-700 dark:text-slate-300' : 'text-slate-400 dark:text-slate-500'}`}>
            {formatNpr(summary.qrCollections, language === 'ne', language)}
          </p>
        </div>
      </div>

      {/* Quick physical cash check row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="overview-drawer-count"
            className="font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap"
          >
            {tx(language, 'Physical Count (NPR):', 'वास्तविक नगद (रु):')}
          </label>
          <input
            id="overview-drawer-count"
            type="text"
            inputMode="decimal"
            value={physicalInput}
            onChange={(e) => setPhysicalInput(e.target.value)}
            placeholder={summary.glCashBalance.toFixed(2)}
            aria-invalid={physicalInput.trim() !== '' && !parsedCount.ok}
            className={`w-36 h-9 px-2.5 font-mono tabular-nums text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border rounded-md transition-colors ${
              physicalInput.trim() !== '' && !parsedCount.ok
                ? 'border-rose-500'
                : 'border-slate-300 dark:border-slate-700'
            }`}
          />
          <button
            type="button"
            onClick={() => setPhysicalInput(summary.glCashBalance.toFixed(2))}
            className="text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:underline whitespace-nowrap"
          >
            {tx(language, 'Match GL', 'GL बराबर')}
          </button>
          {physicalInput && (
            <button
              type="button"
              onClick={() => setPhysicalInput('')}
              className="text-xs text-slate-500 dark:text-slate-400 hover:underline whitespace-nowrap"
            >
              {tx(language, 'Clear', 'हटाउनुहोस्')}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {physicalInput.trim() !== '' && !parsedCount.ok ? (
            <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 font-medium">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {tx(language, 'Enter a valid non-negative amount.', 'सही रकम लेख्नुहोस्।')}
            </span>
          ) : hasTypedCount ? (
            isMatched ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-semibold kosh-badge-settle">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {tx(language, 'Matched · Variance Rs 0.00', 'मिलान भयो · फरक रु ०.००')}
              </span>
            ) : (
              <span
                className={`inline-flex items-center gap-1.5 font-semibold font-mono tabular-nums kosh-badge-settle ${
                  isOver
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {isOver
                  ? tx(language, 'Cash Over:', 'बढी नगद:')
                  : tx(language, 'Cash Short:', 'कम नगद:')}{' '}
                {variance > 0 ? '+' : ''}
                {formatNpr(variance, true, language)}
              </span>
            )
          ) : lastClosing ? (
            <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {tx(language, 'Last close:', 'अन्तिम बन्द:')} {formatBsDisplay(lastClosing.dateBs, language)} ·{' '}
              {tx(language, 'Var:', 'फरक:')}{' '}
              <span
                className={
                  Math.abs(lastClosing.variance) < 0.01
                    ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                    : 'text-amber-700 dark:text-amber-400 font-medium'
                }
              >
                {formatNpr(lastClosing.variance, language === 'ne', language)}
              </span>
            </span>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">
              {tx(language, 'Type drawer cash above to check variance instantly.', 'फरक तुरुन्त हेर्न गल्लाको नगद टाइप गर्नुहोस्।')}
            </span>
          )}
        </div>
      </div>
    </section>
  );
};
