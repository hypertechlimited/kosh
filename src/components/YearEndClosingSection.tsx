import React, { useMemo, useState } from 'react';
import { CalendarCheck2, CheckCircle2, AlertTriangle, Lock } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { previewFiscalYearClose } from '../core/fiscalClosingEngine';
import { KoshLedgerState } from '../core/types';

interface YearEndClosingSectionProps {
  state: KoshLedgerState;
  onCloseFiscalYear: (allowPendingCbms: boolean) => void;
}

export const YearEndClosingSection: React.FC<YearEndClosingSectionProps> = ({
  state,
  onCloseFiscalYear,
}) => {
  const [ackPendingCbms, setAckPendingCbms] = useState(false);
  const [confirmReady, setConfirmReady] = useState(false);
  const [closeError, setCloseError] = useState('');

  const preview = useMemo(() => previewFiscalYearClose(state), [state]);
  const closedYears = state.closedFiscalYears ?? [];

  const handleConfirmClose = () => {
    setCloseError('');
    try {
      onCloseFiscalYear(ackPendingCbms);
      setConfirmReady(false);
      setAckPendingCbms(false);
    } catch (err) {
      setCloseError(err instanceof Error ? err.message : 'Unable to close fiscal year.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Active Fiscal Year Close & Rollover Wizard */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Fiscal Year Closing & Rollover (FY {preview.closingFiscalYear} → FY {preview.nextFiscalYear})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Closes Income & Expense accounts into Retained Earnings (3020), locks {preview.closingFiscalYear}, and resets IRD billing sequence to 0001 for Shrawan 1.
              </p>
            </div>
            <CalendarCheck2 className="w-5 h-5 text-teal-700 shrink-0" aria-hidden="true" />
          </div>

          {/* Pre-Close Readiness Checklist */}
          <div className="border border-slate-200 rounded-md divide-y divide-slate-100 text-xs">
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-700">Double-Entry Trial Balance</span>
              <span className={`inline-flex items-center gap-1 font-medium ${preview.trialBalanceBalanced ? 'text-emerald-700' : 'text-red-700'}`}>
                {preview.trialBalanceBalanced ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                {preview.trialBalanceBalanced ? 'Balanced (Dr = Cr)' : 'Unbalanced'}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-700">Balance Sheet Equality (Assets = L + E)</span>
              <span className={`inline-flex items-center gap-1 font-medium ${preview.balanceSheetBalanced ? 'text-emerald-700' : 'text-red-700'}`}>
                {preview.balanceSheetBalanced ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                {preview.balanceSheetBalanced ? 'Verified' : 'Variance Found'}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-700">SHA-256 Audit Chain Integrity</span>
              <span className={`inline-flex items-center gap-1 font-medium ${preview.auditChainValid ? 'text-emerald-700' : 'text-red-700'}`}>
                {preview.auditChainValid ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                {preview.auditChainValid ? 'Intact' : 'Broken'}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-700">Offline CBMS Sync Queue</span>
              <span className={`font-medium ${preview.pendingCbmsCount === 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                {preview.pendingCbmsCount === 0
                  ? 'All documents synced'
                  : `${preview.pendingCbmsCount} offline bill(s) queued`}
              </span>
            </div>
          </div>

          {/* Rollover Numbers Preview */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
              <p className="text-slate-500 font-medium">Closing Summary ({preview.closingFiscalYear})</p>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">Closing Date (BS)</span>
                <span className="font-mono text-slate-900 shrink-0">{formatBsDisplay(preview.closingDateBs)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">Net Sales</span>
                <span className="font-mono tabular-nums text-slate-900 shrink-0">{formatNpr(preview.netSales)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">Total Expenses</span>
                <span className="font-mono tabular-nums text-slate-900 shrink-0">{formatNpr(preview.totalExpenses)}</span>
              </div>
              <div className="flex justify-between gap-2 font-semibold border-t border-slate-200 pt-1.5">
                <span className="text-slate-900">To 3020 Retained</span>
                <span className={`font-mono tabular-nums shrink-0 ${preview.netProfitToTransfer >= 0 ? 'text-teal-800' : 'text-red-700'}`}>
                  {formatNpr(preview.netProfitToTransfer)}
                </span>
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
              <p className="text-slate-500 font-medium">Opening Carry-Forward ({preview.nextFiscalYear})</p>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">Opening Date (BS)</span>
                <span className="font-mono text-slate-900 shrink-0">{formatBsDisplay(preview.nextOpeningDateBs)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">Total Assets</span>
                <span className="font-mono tabular-nums text-slate-900 shrink-0">{formatNpr(preview.totalAssets)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">Total Liabilities</span>
                <span className="font-mono tabular-nums text-slate-900 shrink-0">{formatNpr(preview.totalLiabilities)}</span>
              </div>
              <div className="flex justify-between gap-2 font-semibold border-t border-slate-200 pt-1.5">
                <span className="text-slate-900">Equity & Reserves</span>
                <span className="font-mono tabular-nums text-slate-900 shrink-0">{formatNpr(preview.totalEquity)}</span>
              </div>
            </div>
          </div>

          {preview.pendingCbmsCount > 0 && (
            <label className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900 cursor-pointer">
              <input
                type="checkbox"
                checked={ackPendingCbms}
                onChange={(e) => setAckPendingCbms(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                Proceed with {preview.pendingCbmsCount} queued offline CBMS document(s) (they will remain queued until you click Sync CBMS).
              </span>
            </label>
          )}

          {closeError && (
            <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">
              {closeError}
            </div>
          )}

          {!confirmReady ? (
            <button
              type="button"
              disabled={!preview.canClose || (preview.pendingCbmsCount > 0 && !ackPendingCbms)}
              onClick={() => {
                setCloseError('');
                setConfirmReady(true);
              }}
              className="w-full py-2.5 px-4 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50"
            >
              Close FY {preview.closingFiscalYear} & Rollover to {preview.nextFiscalYear}
            </button>
          ) : (
            <div className="p-3.5 bg-slate-50 border border-slate-300 rounded-md space-y-3 text-xs">
              <p className="font-medium text-slate-900">
                Confirm permanent Fiscal Year closing? {preview.closingFiscalYear} will lock against new entries and active billing will advance to 01 Shrawan {preview.nextFiscalYear.slice(0, 4)}.
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReady(false)}
                  className="px-3.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmClose}
                  className="px-4 py-1.5 font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  Confirm & Execute Closing
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Closed Fiscal Years Archive */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Closed Fiscal Years Archive</h3>
              <p className="text-xs text-slate-500 mt-0.5">Locked periods & retained earnings transfers</p>
            </div>
            <Lock className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>

          {closedYears.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">
              No fiscal years closed yet. Active period: <span className="font-mono font-medium text-slate-800">FY {state.company.fiscalYear}</span>.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {closedYears.map((rec) => (
                <div key={rec.fiscalYear} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-slate-900">FY {rec.fiscalYear}</span>
                    <span className="text-emerald-700 font-medium">Closed & Locked</span>
                  </div>
                  <p className="text-slate-600">
                    Closing Voucher: <span className="font-mono text-slate-800">{rec.closingVoucherNo}</span> · {formatBsDisplay(rec.closedDateBs)}
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-slate-600">
                    <div>
                      <span>Transferred P&L: </span>
                      <span className="font-mono tabular-nums text-slate-900 font-medium">
                        {formatNpr(rec.netProfitTransferred)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span>Assets: </span>
                      <span className="font-mono tabular-nums text-slate-900 font-medium">
                        {formatNpr(rec.totalAssets)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
