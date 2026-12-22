import React, { useMemo, useState } from 'react';
import { computeDaybookSummary } from '../core/automationEngine';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { tx } from '../core/i18n';
import { parseStrictAmount } from '../core/money';
import { KoshLedgerState, Language } from '../core/types';
import { Button, Modal } from './ui';

interface DaybookClosingModalProps {
  open: boolean;
  onClose: () => void;
  state: KoshLedgerState;
  language: Language;
  onConfirmCloseDaybook: (input: {
    dateAd: string;
    countedDrawerCash: number;
    depositToBankAmount: number;
    note: string;
  }) => void;
}

const NPR_DENOMS = [1000, 500, 100, 50, 20, 10, 5, 1];

export const DaybookClosingModal: React.FC<DaybookClosingModalProps> = ({
  open,
  onClose,
  state,
  language,
  onConfirmCloseDaybook,
}) => {
  const defaultDate = state.company.activeDateAd ?? new Date().toISOString().slice(0, 10);
  const [dateAd, setDateAd] = useState(defaultDate);
  const [useDenoms, setUseDenoms] = useState(false);
  const [denomCounts, setDenomCounts] = useState<Record<number, string>>({});
  const [manualCount, setManualCount] = useState('');
  const [depositAmt, setDepositAmt] = useState('0');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const summary = useMemo(() => computeDaybookSummary(state, dateAd), [state, dateAd]);

  const denomCheck = useMemo(() => {
    let total = 0;
    for (const d of NPR_DENOMS) {
      const raw = (denomCounts[d] ?? '').trim();
      if (raw === '') continue;
      if (!/^\d+$/.test(raw)) {
        return { ok: false as const, value: 0, error: tx(language, `Note count for Rs ${d} must be a whole number.`, `Rs ${d} को नोट संख्या पूर्ण अंक हुनुपर्छ।`) };
      }
      total += d * Number(raw);
    }
    return { ok: true as const, value: total, error: undefined };
  }, [denomCounts, language]);

  const manualCheck = useMemo(
    () =>
      parseStrictAmount(manualCount, {
        label: tx(language, 'Physical drawer count', 'गल्लामा भएको नगद'),
        allowEmpty: true,
        emptyValue: summary.glCashBalance,
      }),
    [manualCount, summary.glCashBalance, language]
  );

  const depositCheck = useMemo(
    () =>
      parseStrictAmount(depositAmt, {
        label: tx(language, 'Deposit to bank', 'बैंक जम्मा'),
        allowEmpty: true,
        emptyValue: 0,
      }),
    [depositAmt, language]
  );

  const activeCashCheck = useDenoms ? denomCheck : manualCheck;
  const countedCash = activeCashCheck.ok ? activeCashCheck.value : summary.glCashBalance;
  const variance = countedCash - summary.glCashBalance;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCashCheck.ok) {
      setFormError(activeCashCheck.error ?? tx(language, 'Invalid cash count.', 'अमान्य नगद संख्या।'));
      return;
    }
    if (!depositCheck.ok) {
      setFormError(depositCheck.error ?? tx(language, 'Invalid bank deposit amount.', 'अमान्य बैंक जम्मा रकम।'));
      return;
    }
    if (depositCheck.value > activeCashCheck.value) {
      setFormError(
        tx(
          language,
          'Bank deposit cannot exceed the counted drawer cash.',
          'बैंक जम्मा गल्लाको नगदभन्दा बढी हुन सक्दैन।'
        )
      );
      return;
    }
    setFormError(null);
    onConfirmCloseDaybook({
      dateAd,
      countedDrawerCash: activeCashCheck.value,
      depositToBankAmount: depositCheck.value,
      note: note.trim(),
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tx(language, `Close Daybook · ${formatBsDisplay(summary.dateBs, language)}`, `दिन खाता बन्द · ${formatBsDisplay(summary.dateBs, language)}`)}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <label htmlFor="daybook-date" className="font-medium text-slate-700 dark:text-slate-300">
              {tx(language, 'Closing Date (AD):', 'मिति (AD):')}
            </label>
            <input
              id="daybook-date"
              type="date"
              value={dateAd}
              onChange={(e) => setDateAd(e.target.value)}
              className="h-9 px-2.5 font-mono text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
            />
          </div>
          {summary.alreadyClosed && (
            <span className="text-amber-700 dark:text-amber-400 font-medium">
              {tx(language, 'Already closed once — saves a new checkpoint', 'पहिले नै बन्द गरिएको — नयाँ चेकपोइन्ट बन्नेछ')}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md p-3">
            <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Cash Sales', 'नगद बिक्री')}</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{formatNpr(summary.cashSales, true, language)}</p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md p-3">
            <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Bank / QR', 'बैंक / क्यूआर')}</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{formatNpr(summary.qrCollections, true, language)}</p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md p-3">
            <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Credit Sales', 'उधारो बिक्री')}</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{formatNpr(summary.creditSales, true, language)}</p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md p-3">
            <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Expected GL Cash', 'अपेक्षित नगद (1010)')}</p>
            <p className="font-mono tabular-nums font-semibold text-teal-800 dark:text-teal-300 mt-0.5">{formatNpr(summary.glCashBalance, true, language)}</p>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="daybook-cash" className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {tx(language, 'Physical Drawer Count (NPR)', 'गल्लामा भएको वास्तविक नगद')}
            </label>
            <button
              type="button"
              onClick={() => {
                setUseDenoms((v) => !v);
                setFormError(null);
              }}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
            >
              {useDenoms
                ? tx(language, 'Enter total directly', 'सीधै रकम लेख्नुहोस्')
                : tx(language, 'Count by NPR notes', 'नोट गनेर लेख्नुहोस्')}
            </button>
          </div>

          {!useDenoms ? (
            <input
              id="daybook-cash"
              type="text"
              inputMode="decimal"
              value={manualCount}
              aria-invalid={!manualCheck.ok}
              onChange={(e) => {
                setManualCount(e.target.value);
                setFormError(null);
              }}
              placeholder={summary.glCashBalance.toFixed(2)}
              className={`w-full h-11 px-3 text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border rounded-md ${
                manualCheck.ok ? 'border-slate-300 dark:border-slate-700' : 'border-rose-500 bg-rose-50/40 dark:bg-rose-950/30'
              }`}
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {NPR_DENOMS.map((denom) => (
                <label key={denom} className="flex items-center justify-between gap-2 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900">
                  <span className="font-mono text-slate-700 dark:text-slate-300">Rs {denom}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={denomCounts[denom] ?? ''}
                    onChange={(e) => {
                      setDenomCounts((prev) => ({ ...prev, [denom]: e.target.value }));
                      setFormError(null);
                    }}
                    className="w-14 text-right font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600 rounded px-1.5 py-0.5"
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="daybook-deposit" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Optional Deposit to Bank (NPR)', 'बैंक जम्मा (ऐच्छिक)')}
            </label>
            <input
              id="daybook-deposit"
              type="text"
              inputMode="decimal"
              value={depositAmt}
              aria-invalid={!depositCheck.ok}
              onChange={(e) => {
                setDepositAmt(e.target.value);
                setFormError(null);
              }}
              className={`w-full h-11 px-3 text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border rounded-md ${
                depositCheck.ok ? 'border-slate-300 dark:border-slate-700' : 'border-rose-500 bg-rose-50/40 dark:bg-rose-950/30'
              }`}
            />
          </div>
          <div>
            <label htmlFor="daybook-note" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'Closing Note', 'कैफियत')}
            </label>
            <input
              id="daybook-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Handed over safe key..."
              className="w-full h-11 px-3 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
            />
          </div>
        </div>

        {formError && (
          <div role="alert" className="px-3 py-2 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-md text-xs text-rose-800 dark:text-rose-200">
            {formError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-700 dark:text-slate-300">
          <span>
            {tx(language, 'Counted:', 'गनेको:')} <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatNpr(countedCash, true, language)}</strong>
          </span>
          <span className={Math.abs(variance) < 0.01 ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
            {tx(language, 'Variance:', 'फरक:')} <span className="font-mono tabular-nums">{formatNpr(variance, true, language)}</span>
          </span>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tx(
            language,
            'Closing records an immutable SHA-256 audit checkpoint, posts any cash over/short variance automatically, and saves a rotating local IndexedDB snapshot.',
            'दिन खाता बन्द गर्दा अडिट लग, नगद फरक भौचर र स्थानीय ब्याकअप स्न्यापसट सुरक्षित हुन्छ।'
          )}
        </p>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <Button type="button" variant="secondary" onClick={onClose}>
            {tx(language, 'Cancel', 'रद्द')}
          </Button>
          <Button type="submit" variant="primary" disabled={!activeCashCheck.ok || !depositCheck.ok}>
            {tx(language, 'Close Daybook & Save Snapshot', 'बन्द गरी स्न्यापसट राख्नुहोस्')}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

