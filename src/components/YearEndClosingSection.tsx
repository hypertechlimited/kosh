import React, { useMemo, useState } from 'react';
import { CalendarCheck2, CheckCircle2, AlertTriangle, Lock } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { previewFiscalYearClose } from '../core/fiscalClosingEngine';
import { tx } from '../core/i18n';
import { KoshLedgerState, Language } from '../core/types';

interface YearEndClosingSectionProps {
  state: KoshLedgerState;
  language?: Language;
  onCloseFiscalYear: (allowPendingCbms: boolean) => void;
}

export const YearEndClosingSection: React.FC<YearEndClosingSectionProps> = ({
  state,
  language = 'en',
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
      setCloseError(err instanceof Error ? err.message : tx(language, 'Unable to close fiscal year.', 'आर्थिक वर्ष बन्द गर्न सकिएन।'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Active Fiscal Year Close & Rollover Wizard */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {tx(
                  language,
                  `Fiscal Year Closing & Rollover (FY ${preview.closingFiscalYear} → FY ${preview.nextFiscalYear})`,
                  `आर्थिक वर्ष बन्द र नयाँ वर्ष सुरुवात (आ.व. ${preview.closingFiscalYear} → ${preview.nextFiscalYear})`
                )}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tx(
                  language,
                  `Closes Income & Expense accounts into Retained Earnings (3020), locks ${preview.closingFiscalYear}, and resets IRD billing sequence to 0001 for Shrawan 1.`,
                  `आम्दानी र खर्च खाताहरू संचित नाफा (३०२०) मा सारी ${preview.closingFiscalYear} लक गर्छ र साउन १ देखि बिल क्रम ०००१ बाट सुरु गर्छ।`
                )}
              </p>
            </div>
            <CalendarCheck2 className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
          </div>

          {/* Pre-Close Readiness Checklist */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-700 dark:text-slate-300">{tx(language, 'Double-Entry Trial Balance', 'दोहोरो-प्रविष्टि सन्तुलन परीक्षण')}</span>
              <span className={`inline-flex items-center gap-1 font-medium ${preview.trialBalanceBalanced ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                {preview.trialBalanceBalanced ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                {preview.trialBalanceBalanced ? tx(language, 'Balanced (Dr = Cr)', 'सन्तुलित (Dr = Cr)') : tx(language, 'Unbalanced', 'असन्तुलित')}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-700 dark:text-slate-300">{tx(language, 'Balance Sheet Equality (Assets = L + E)', 'वासलात समता (सम्पत्ति = दायित्व + पूँजी)')}</span>
              <span className={`inline-flex items-center gap-1 font-medium ${preview.balanceSheetBalanced ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                {preview.balanceSheetBalanced ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                {preview.balanceSheetBalanced ? tx(language, 'Verified', 'प्रमाणित') : tx(language, 'Variance Found', 'फरक भेटियो')}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-700 dark:text-slate-300">{tx(language, 'SHA-256 Audit Chain Integrity', 'SHA-256 अडिट चेन शुद्धता')}</span>
              <span className={`inline-flex items-center gap-1 font-medium ${preview.auditChainValid ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                {preview.auditChainValid ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                {preview.auditChainValid ? tx(language, 'Intact', 'अखण्ड') : tx(language, 'Broken', 'त्रुटिपूर्ण')}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-700 dark:text-slate-300">{tx(language, 'Offline CBMS Sync Queue', 'अफलाइन CBMS सिंक लाम')}</span>
              <span className={`font-medium ${preview.pendingCbmsCount === 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
                {preview.pendingCbmsCount === 0
                  ? tx(language, 'All documents synced', 'सबै कागजात सिंक भएका छन्')
                  : tx(language, `${preview.pendingCbmsCount} offline bill(s) queued`, `${preview.pendingCbmsCount} बिल सिंक हुन बाँकी`)}
              </span>
            </div>
          </div>

          {/* Rollover Numbers Preview */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md space-y-1.5">
              <p className="text-slate-500 dark:text-slate-400 font-medium">
                {tx(language, `Closing Summary (${preview.closingFiscalYear})`, `बन्द सारांश (${preview.closingFiscalYear})`)}
              </p>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">{tx(language, 'Closing Date (BS)', 'बन्द मिति (बि.सं.)')}</span>
                <span className="font-mono text-slate-900 dark:text-slate-100 shrink-0">{formatBsDisplay(preview.closingDateBs, language)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">{tx(language, 'Net Sales', 'खुद बिक्री')}</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">{formatNpr(preview.netSales, true, language)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">{tx(language, 'Total Expenses', 'जम्मा खर्च')}</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">{formatNpr(preview.totalExpenses, true, language)}</span>
              </div>
              <div className="flex justify-between gap-2 font-semibold border-t border-slate-200 dark:border-slate-700 pt-1.5">
                <span className="text-slate-900 dark:text-slate-100">{tx(language, 'To 3020 Retained', '३०२० संचित नाफामा')}</span>
                <span className={`font-mono tabular-nums shrink-0 ${preview.netProfitToTransfer >= 0 ? 'text-teal-800 dark:text-teal-300' : 'text-rose-700 dark:text-rose-300'}`}>
                  {formatNpr(preview.netProfitToTransfer, true, language)}
                </span>
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md space-y-1.5">
              <p className="text-slate-500 dark:text-slate-400 font-medium">
                {tx(language, `Opening Carry-Forward (${preview.nextFiscalYear})`, `प्रारम्भिक सरुवा (${preview.nextFiscalYear})`)}
              </p>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">{tx(language, 'Opening Date (BS)', 'सुरुवाती मिति (बि.सं.)')}</span>
                <span className="font-mono text-slate-900 dark:text-slate-100 shrink-0">{formatBsDisplay(preview.nextOpeningDateBs, language)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">{tx(language, 'Total Assets', 'कुल सम्पत्ति')}</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">{formatNpr(preview.totalAssets, true, language)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">{tx(language, 'Total Liabilities', 'कुल दायित्व')}</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">{formatNpr(preview.totalLiabilities, true, language)}</span>
              </div>
              <div className="flex justify-between gap-2 font-semibold border-t border-slate-200 dark:border-slate-700 pt-1.5">
                <span className="text-slate-900 dark:text-slate-100">{tx(language, 'Equity & Reserves', 'पूँजी र जगेडा')}</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">{formatNpr(preview.totalEquity, true, language)}</span>
              </div>
            </div>
          </div>

          {preview.pendingCbmsCount > 0 && (
            <label className="flex items-start gap-2 p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-md text-xs text-amber-900 dark:text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={ackPendingCbms}
                onChange={(e) => setAckPendingCbms(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                {tx(
                  language,
                  `Proceed with ${preview.pendingCbmsCount} queued offline CBMS document(s) (they will remain queued until you click Sync CBMS).`,
                  `${preview.pendingCbmsCount} अफलाइन CBMS बिल लाममै राखेर वर्ष बन्द गर्नुहोस् (पछि सिंक गर्न सकिनेछ)।`
                )}
              </span>
            </label>
          )}

          {closeError && (
            <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded">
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
              {tx(
                language,
                `Close FY ${preview.closingFiscalYear} & Rollover to ${preview.nextFiscalYear}`,
                `आ.व. ${preview.closingFiscalYear} बन्द गरी ${preview.nextFiscalYear} सुरु गर्नुहोस्`
              )}
            </button>
          ) : (
            <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-md space-y-3 text-xs">
              <p className="font-medium text-slate-900 dark:text-slate-100">
                {tx(
                  language,
                  `Confirm permanent Fiscal Year closing? ${preview.closingFiscalYear} will lock against new entries and active billing will advance to 01 Shrawan ${preview.nextFiscalYear.slice(0, 4)}.`,
                  `के तपाईं स्थायी रूपमा आर्थिक वर्ष बन्द गर्न निश्चित हुनुहुन्छ? ${preview.closingFiscalYear} मा नयाँ प्रविष्टि रोकिनेछ र १ साउन ${preview.nextFiscalYear.slice(0, 4)} बाट बिलिङ सुरु हुनेछ।`
                )}
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReady(false)}
                  className="px-3.5 py-1.5 font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-md"
                >
                  {tx(language, 'Cancel', 'रद्द')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmClose}
                  className="px-4 py-1.5 font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
                >
                  {tx(language, 'Confirm & Execute Closing', 'निश्चित गरी बन्द गर्नुहोस्')}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Closed Fiscal Years Archive */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tx(language, 'Closed Fiscal Years Archive', 'बन्द आर्थिक वर्ष अभिलेख')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tx(language, 'Locked periods & retained earnings transfers', 'लक गरिएका अवधि र नाफा सरुवा विवरण')}
              </p>
            </div>
            <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500" aria-hidden="true" />
          </div>

          {closedYears.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
              {tx(language, 'No fiscal years closed yet. Active period:', 'अझै कुनै आर्थिक वर्ष बन्द भएको छैन। सक्रिय अवधि:')}{' '}
              <span className="font-mono font-medium text-slate-800 dark:text-slate-200">FY {state.company.fiscalYear}</span>.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {closedYears.map((rec) => (
                <div key={rec.fiscalYear} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">FY {rec.fiscalYear}</span>
                    <span className="text-emerald-700 dark:text-emerald-300 font-medium">{tx(language, 'Closed & Locked', 'बन्द र लक')}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">
                    {tx(language, 'Closing Voucher:', 'बन्द भौचर:')} <span className="font-mono text-slate-800 dark:text-slate-200">{rec.closingVoucherNo}</span> · {formatBsDisplay(rec.closedDateBs, language)}
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-1 text-xs text-slate-600 dark:text-slate-400">
                    <div>
                      <span>{tx(language, 'Transferred P&L: ', 'सरुवा नाफा/नोक्सान: ')}</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium">
                        {formatNpr(rec.netProfitTransferred, true, language)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span>{tx(language, 'Assets: ', 'सम्पत्ति: ')}</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium">
                        {formatNpr(rec.totalAssets, true, language)}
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
