import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { computeCashierShiftSummary } from '../../core/shiftReport';
import type { KoshLedgerState, Language } from '../../core/types';
import { useScrollLock } from '../../hooks/useScrollLock';

interface CashierZReportModalProps {
  open: boolean;
  state: KoshLedgerState;
  language: Language;
  operatorName?: string;
  onClose: () => void;
}

export const CashierZReportModal: React.FC<CashierZReportModalProps> = ({
  open,
  state,
  language,
  operatorName,
  onClose,
}) => {
  const defaultDate = state.company.activeDateAd ?? new Date().toISOString().slice(0, 10);
  const [dateAd, setDateAd] = useState(defaultDate);
  const [format, setFormat] = useState<'80mm' | 'a4'>('80mm');
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const summary = useMemo(
    () => computeCashierShiftSummary(state, dateAd, operatorName),
    [state, dateAd, operatorName]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 dark:bg-slate-950/75 p-4 overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="z-report-title"
    >
      <div
        className={`bg-white text-slate-900 border border-slate-300 rounded-lg w-full max-h-[90dvh] overflow-y-auto overscroll-y-contain ${
          format === '80mm' ? 'max-w-sm p-4 space-y-3 print-thermal-80mm' : 'max-w-xl p-6 space-y-4 print-a4-invoice'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 no-print">
          <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded text-[11px]">
            <button
              type="button"
              onClick={() => setFormat('80mm')}
              className={`px-2 py-1 rounded font-medium ${format === '80mm' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              80mm
            </button>
            <button
              type="button"
              onClick={() => setFormat('a4')}
              className={`px-2 py-1 rounded font-medium ${format === 'a4' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              A4
            </button>
          </div>
          <input
            type="date"
            value={dateAd}
            onChange={(e) => setDateAd(e.target.value)}
            aria-label={tx(language, 'Shift date', 'शिफ्ट मिति')}
            className="px-2 py-1 text-xs border border-slate-300 rounded"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={tx(language, 'Close Z-report', 'बन्द गर्नुहोस्')}
            className="p-1 text-slate-500 hover:text-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={`space-y-3 ${format === '80mm' ? 'font-mono text-[11px]' : 'text-xs'} text-slate-900`}>
          <div className="text-center border-b border-dashed border-slate-300 pb-2">
            <p id="z-report-title" className="font-bold tracking-wide text-xs uppercase">
              {tx(language, 'Cashier End-of-Shift Z-Report', 'क्यासियर शिफ्ट Z-रिपोर्ट')}
            </p>
            <p className="font-bold text-sm mt-0.5">{state.company.legalName}</p>
            <p className="text-slate-600">PAN: {state.company.panVatNo}</p>
            <p className="text-slate-600">
              {formatBsDisplay(summary.dateBs, language)} ({summary.dateAd})
            </p>
            <p className="text-slate-600">
              {tx(language, 'Cashier:', 'क्यासियर:')} {summary.operatorName}
            </p>
          </div>

          <div className="space-y-1 border-b border-dashed border-slate-300 pb-2">
            <div className="flex justify-between">
              <span>{tx(language, 'Bills Issued', 'जारी बीजक')}</span>
              <span className="font-semibold tabular-nums">{summary.invoiceCount}</span>
            </div>
            {summary.firstBillNo && (
              <div className="flex justify-between text-[10px] text-slate-600">
                <span>{tx(language, 'Bill Range', 'बीजक दायरा')}</span>
                <span>{summary.firstBillNo} → {summary.lastBillNo}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>{tx(language, 'Credit Notes / Returns', 'फिर्ता / क्रेडिट नोट')}</span>
              <span className="tabular-nums">{summary.creditNoteCount} ({formatNpr(summary.returnsTotal, true, language)})</span>
            </div>
          </div>

          <div className="space-y-1 border-b border-dashed border-slate-300 pb-2">
            <p className="font-semibold">{tx(language, 'Collection by Channel', 'माध्यम अनुसार संकलन')}</p>
            {summary.byChannel.length === 0 ? (
              <p className="text-slate-500">{tx(language, 'No sales recorded for this date.', 'यस मितिमा कुनै बिक्री छैन।')}</p>
            ) : (
              summary.byChannel.map((row) => (
                <div key={row.channel} className="flex justify-between gap-2">
                  <span>{row.channel.replace('_', ' ')} ({row.count})</span>
                  <span className="tabular-nums">{formatNpr(row.amount, true, language)}</span>
                </div>
              ))
            )}
          </div>

          <div className="space-y-1">
            <div className="flex justify-between">
              <span>{tx(language, 'Gross Sales', 'कुल बिक्री')}</span>
              <span className="tabular-nums">{formatNpr(summary.grossSales, true, language)}</span>
            </div>
            <div className="flex justify-between">
              <span>{tx(language, 'VAT Collected', 'संकलित भ्याट')}</span>
              <span className="tabular-nums">{formatNpr(summary.vatCollected, true, language)}</span>
            </div>
            <div className="flex justify-between font-bold border-t border-slate-900 pt-1">
              <span>{tx(language, 'Net Sales', 'खुद बिक्री')}</span>
              <span className="tabular-nums">{formatNpr(summary.netSales, true, language)}</span>
            </div>
            <div className="flex justify-between font-bold text-teal-900 bg-teal-50 px-2 py-1 rounded">
              <span>{tx(language, 'Expected Cash in Drawer', 'गल्लामा हुनुपर्ने नगद')}</span>
              <span className="tabular-nums">{formatNpr(summary.expectedCashInDrawer, true, language)}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6 pt-6 border-t border-dashed border-slate-300 text-[10px] text-slate-600">
            <div className="text-center">
              <div className="border-b border-slate-400 h-6 mb-1" />
              <p>{tx(language, 'Cashier Sign', 'क्यासियर सही')}</p>
            </div>
            <div className="text-center">
              <div className="border-b border-slate-400 h-6 mb-1" />
              <p>{tx(language, 'Manager Sign', 'प्रबन्धक सही')}</p>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Print Z-Report', 'Z-रिपोर्ट प्रिन्ट')}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            {tx(language, 'Close', 'बन्द')}
          </button>
        </div>
      </div>
    </div>
  );
};
