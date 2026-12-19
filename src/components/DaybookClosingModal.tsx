import React, { useMemo, useState } from 'react';
import { computeDaybookSummary } from '../core/automationEngine';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { tx } from '../core/i18n';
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

  const summary = useMemo(() => computeDaybookSummary(state, dateAd), [state, dateAd]);

  const denomTotal = useMemo(
    () => NPR_DENOMS.reduce((sum, d) => sum + d * Math.max(0, Number(denomCounts[d]) || 0), 0),
    [denomCounts]
  );

  const countedCash = useDenoms
    ? denomTotal
    : manualCount.trim() === ''
      ? summary.glCashBalance
      : Math.max(0, Number(manualCount) || 0);
  const variance = countedCash - summary.glCashBalance;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirmCloseDaybook({
      dateAd,
      countedDrawerCash: countedCash,
      depositToBankAmount: Math.max(0, Number(depositAmt) || 0),
      note: note.trim(),
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tx(language, `Close Daybook · ${formatBsDisplay(summary.dateBs)}`, `दिन खाता बन्द · ${formatBsDisplay(summary.dateBs)}`)}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <label htmlFor="daybook-date" className="font-medium text-slate-700">
              {tx(language, 'Closing Date (AD):', 'मिति (AD):')}
            </label>
            <input
              id="daybook-date"
              type="date"
              value={dateAd}
              onChange={(e) => setDateAd(e.target.value)}
              className="h-9 px-2.5 font-mono text-xs border border-slate-300 rounded-md"
            />
          </div>
          {summary.alreadyClosed && (
            <span className="text-amber-700 font-medium">
              {tx(language, 'Already closed once — saves a new checkpoint', 'पहिले नै बन्द गरिएको — नयाँ चेकपोइन्ट बन्नेछ')}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
            <p className="text-slate-500">{tx(language, 'Cash Sales', 'नगद बिक्री')}</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">{formatNpr(summary.cashSales)}</p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
            <p className="text-slate-500">{tx(language, 'Bank / QR', 'बैंक / क्यूआर')}</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">{formatNpr(summary.qrCollections)}</p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
            <p className="text-slate-500">{tx(language, 'Credit Sales', 'उधारो बिक्री')}</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">{formatNpr(summary.creditSales)}</p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
            <p className="text-slate-500">{tx(language, 'Expected GL Cash', 'अपेक्षित नगद (1010)')}</p>
            <p className="font-mono tabular-nums font-semibold text-teal-800 mt-0.5">{formatNpr(summary.glCashBalance)}</p>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-700">
              {tx(language, 'Physical Drawer Count (NPR)', 'गल्लामा भएको वास्तविक नगद')}
            </span>
            <button
              type="button"
              onClick={() => setUseDenoms((v) => !v)}
              className="text-xs font-medium text-teal-700 hover:underline"
            >
              {useDenoms
                ? tx(language, 'Enter total directly', 'सीधै रकम लेख्नुहोस्')
                : tx(language, 'Count by NPR notes', 'नोट गनेर लेख्नुहोस्')}
            </button>
          </div>

          {!useDenoms ? (
            <input
              id="daybook-cash"
              type="number"
              step="0.01"
              min={0}
              value={manualCount}
              onChange={(e) => setManualCount(e.target.value)}
              placeholder={summary.glCashBalance.toFixed(2)}
              className="w-full h-11 px-3 text-xs font-mono border border-slate-300 rounded-md"
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {NPR_DENOMS.map((denom) => (
                <label key={denom} className="flex items-center justify-between gap-2 border border-slate-200 rounded-md px-2.5 py-1.5 text-xs">
                  <span className="font-mono text-slate-700">Rs {denom}</span>
                  <input
                    type="number"
                    min={0}
                    value={denomCounts[denom] ?? ''}
                    onChange={(e) => setDenomCounts((prev) => ({ ...prev, [denom]: e.target.value }))}
                    className="w-14 text-right font-mono border border-slate-300 rounded px-1.5 py-0.5"
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="daybook-deposit" className="block text-xs font-medium text-slate-700 mb-1">
              {tx(language, 'Optional Deposit to Bank (NPR)', 'बैंक जम्मा (ऐच्छिक)')}
            </label>
            <input
              id="daybook-deposit"
              type="number"
              step="0.01"
              min={0}
              value={depositAmt}
              onChange={(e) => setDepositAmt(e.target.value)}
              className="w-full h-11 px-3 text-xs font-mono border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="daybook-note" className="block text-xs font-medium text-slate-700 mb-1">
              {tx(language, 'Closing Note', 'कैफियत')}
            </label>
            <input
              id="daybook-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Handed over safe key..."
              className="w-full h-11 px-3 text-xs border border-slate-300 rounded-md"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50 border border-slate-200 rounded-md text-xs">
          <span>
            {tx(language, 'Counted:', 'गनेको:')} <strong className="font-mono tabular-nums">{formatNpr(countedCash)}</strong>
          </span>
          <span className={Math.abs(variance) < 0.01 ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
            {tx(language, 'Variance:', 'फरक:')} <span className="font-mono tabular-nums">{formatNpr(variance)}</span>
          </span>
        </div>

        <p className="text-xs text-slate-500">
          {tx(
            language,
            'Closing records an immutable SHA-256 audit checkpoint, posts any cash over/short variance automatically, and saves a rotating local IndexedDB snapshot.',
            'दिन खाता बन्द गर्दा अडिट लग, नगद फरक भौचर र स्थानीय ब्याकअप स्न्यापसट सुरक्षित हुन्छ।'
          )}
        </p>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
          <Button type="button" variant="secondary" onClick={onClose}>
            {tx(language, 'Cancel', 'रद्द')}
          </Button>
          <Button type="submit" variant="primary">
            {tx(language, 'Close Daybook & Save Snapshot', 'बन्द गरी स्न्यापसट राख्नुहोस्')}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
