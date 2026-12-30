import React, { useMemo, useRef, useState } from 'react';
import { Printer, Usb } from 'lucide-react';
import { formatAdDisplay, formatBsDisplay, formatCount, formatNpr } from '../../core/bikramSambat';
import { roundPaisa } from '../../core/doubleEntry';
import { tx } from '../../core/i18n';
import {
  detectEscPosCapabilities,
  printElementIsolated,
  sendEscPosViaSerial,
} from '../../core/printEngine';
import { computeCashierShiftSummary } from '../../core/shiftReport';
import type { KoshLedgerState, Language } from '../../core/types';
import { Button, Modal, SegmentedTabs } from '../ui';

export interface DailySalesSummaryModalProps {
  open: boolean;
  onClose: () => void;
  state: KoshLedgerState;
  dateAd: string;
  operatorName?: string;
  language: Language;
}

type ThermalWidthPreset = '58mm' | '80mm';

const CHANNEL_LABELS: Record<string, [string, string]> = {
  CASH: ['Cash', 'नगद'],
  FONEPAY_QR: ['Fonepay QR', 'Fonepay QR'],
  ESEWA: ['eSewa', 'eSewa'],
  KHALTI: ['Khalti', 'Khalti'],
  CONNECTIPS: ['connectIPS', 'connectIPS'],
  CARD: ['Card', 'कार्ड'],
  BANK_TRANSFER: ['Bank Transfer', 'बैंक ट्रान्सफर'],
  UDHARO_CREDIT: ['Udharo Credit', 'उधारो'],
};

function formatChannelLabel(channel: string, language: Language): string {
  const pair = CHANNEL_LABELS[channel];
  return pair ? tx(language, pair[0], pair[1]) : channel.replace(/_/g, ' ');
}

export const DailySalesSummaryModal: React.FC<DailySalesSummaryModalProps> = ({
  open,
  onClose,
  state,
  dateAd,
  operatorName,
  language,
}) => {
  const [width, setWidth] = useState<ThermalWidthPreset>(() =>
    state.company.defaultPrintFormat === '58mm' ? '58mm' : '80mm'
  );
  const [printStatus, setPrintStatus] = useState<string | null>(null);
  const receiptRef = useRef<HTMLDivElement | null>(null);

  const summary = useMemo(
    () => computeCashierShiftSummary(state, dateAd, operatorName),
    [state, dateAd, operatorName]
  );

  const netVat = roundPaisa(summary.vatCollected - summary.vatReturns);
  const escPosCaps = useMemo(() => detectEscPosCapabilities(), []);

  const handlePrintThermal = () => {
    if (!receiptRef.current) return;
    setPrintStatus(null);
    const ok = printElementIsolated({
      element: receiptRef.current,
      format: width,
      title: `daily-sales-summary-${summary.dateAd}-${width}`,
    });
    setPrintStatus(
      ok
        ? tx(language, `Opened ${width} print preview.`, `${width} प्रिन्ट पूर्वावलोकन खुल्यो।`)
        : tx(language, 'Unable to open thermal print frame.', 'थर्मल प्रिन्ट फ्रेम खोल्न सकिएन।')
    );
  };

  const handleEscPosPrint = async () => {
    const sep = '-'.repeat(width === '58mm' ? 32 : 42);
    const lines = [
      state.company.legalName,
      `PAN/VAT: ${state.company.panVatNo}`,
      'DAILY SALES SUMMARY',
      sep,
      `BS: ${summary.dateBs} | AD: ${summary.dateAd}`,
      `Operator: ${summary.operatorName}`,
      `Invoices: ${summary.invoiceCount}  CN: ${summary.creditNoteCount}`,
      summary.firstBillNo ? `Range: ${summary.firstBillNo} -> ${summary.lastBillNo}` : 'No bills issued',
      sep,
      `Taxable Sales:   NPR ${summary.taxableSales.toFixed(2)}`,
      `Non-Taxable:     NPR ${summary.nonTaxableSales.toFixed(2)}`,
      `13% VAT:         NPR ${summary.vatCollected.toFixed(2)}`,
      `Gross Sales:     NPR ${summary.grossSales.toFixed(2)}`,
      `Returns (CN):   -NPR ${summary.returnsTotal.toFixed(2)}`,
      `NET SALES:       NPR ${summary.netSales.toFixed(2)}`,
      sep,
      'PAYMENT SPLIT',
      ...summary.byChannel.map(
        (c) => `${formatChannelLabel(c.channel, 'en')} (${c.count}): NPR ${c.amount.toFixed(2)}`
      ),
      sep,
      `Expected Cash:   NPR ${summary.expectedCashInDrawer.toFixed(2)}`,
      sep,
      'Printed from Kosh Offline ERP',
    ];
    const res = await sendEscPosViaSerial(lines);
    setPrintStatus(
      res.ok
        ? tx(language, 'Sent directly to ESC/POS printer.', 'ESC/POS प्रिन्टरमा पठाइयो।')
        : res.error ?? tx(language, 'ESC/POS print failed.', 'ESC/POS प्रिन्ट असफल भयो।')
    );
  };

  const isCompact = width === '58mm';
  const row = (label: string, value: string, cls = '') => (
    <div className={`flex justify-between gap-2 ${cls}`}>
      <span className={cls ? '' : 'text-slate-600'}>{label}</span>
      <span className="whitespace-nowrap">{value}</span>
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={tx(language, 'Daily Sales Summary (Thermal)', 'दैनिक बिक्री सारांश (थर्मल)')}
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-ink-muted">{printStatus}</div>
          <div className="flex flex-wrap items-center gap-2">
            {escPosCaps.webSerial && (
              <Button size="sm" variant="secondary" onClick={() => void handleEscPosPrint()}>
                <Usb className="w-3.5 h-3.5" aria-hidden="true" />
                ESC/POS
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={onClose}>
              {tx(language, 'Close', 'बन्द')}
            </Button>
            <Button size="sm" variant="primary" onClick={handlePrintThermal}>
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, `Print ${width}`, `${width} प्रिन्ट`)}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-ink-secondary">
            {tx(language, 'Paper width', 'कागजको चौडाइ')}
          </span>
          <SegmentedTabs
            variant="segmented"
            size="xs"
            value={width}
            onChange={setWidth}
            ariaLabel={tx(language, 'Thermal receipt paper width', 'थर्मल कागज चौडाइ')}
            items={[
              { id: '58mm', label: tx(language, '58mm Compact', '५८ मिमी') },
              { id: '80mm', label: tx(language, '80mm Standard', '८० मिमी') },
            ]}
          />
        </div>

        {/* Always crisp white paper regardless of dark mode (physical thermal print preview) */}
        <div className="flex justify-center bg-surface-muted border border-border-hairline rounded-md p-4 overflow-x-auto">
          <div
            ref={receiptRef}
            className={`bg-white text-slate-950 font-mono border border-slate-300 shadow-xs ${
              isCompact ? 'w-[219px] p-2.5 text-xs leading-snug' : 'w-[302px] p-4 text-xs leading-relaxed'
            }`}
          >
            <div className="text-center pb-2 border-b border-dashed border-slate-400">
              <p className="font-bold text-sm leading-tight">{state.company.legalName}</p>
              {state.company.branchName && (
                <p className="text-slate-700 mt-0.5">{state.company.branchName}</p>
              )}
              <p className="text-slate-700 tabular-nums">
                {tx(language, 'PAN/VAT', 'प्यान/भ्याट')}: {state.company.panVatNo || '—'}
              </p>
              <p className="font-bold mt-1.5 tracking-tight">
                {tx(language, 'Daily Sales Summary', 'दैनिक बिक्री सारांश')}
              </p>
            </div>

            <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5 tabular-nums">
              {row(tx(language, 'Date (BS)', 'मिति (वि.सं.)'), formatBsDisplay(summary.dateBs, language))}
              {row(tx(language, 'Date (AD)', 'मिति (ई.सं.)'), formatAdDisplay(summary.dateAd, language))}
              {row(tx(language, 'Operator', 'सञ्चालक'), summary.operatorName)}
              {row(
                tx(language, 'Bills / CN', 'बीजक / CN'),
                `${formatCount(summary.invoiceCount, language)} / ${formatCount(summary.creditNoteCount, language)}`
              )}
              {summary.firstBillNo &&
                row(tx(language, 'Range', 'दायरा'), `${summary.firstBillNo}–${summary.lastBillNo}`)}
            </div>

            <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5 tabular-nums">
              <p className="font-bold text-slate-900 mb-1">
                {tx(language, 'VAT & Sales Totals', 'भ्याट र बिक्री विवरण')}
              </p>
              {row(tx(language, 'Taxable', 'करयोग्य'), formatNpr(summary.taxableSales, false, language))}
              {row(tx(language, 'Non-Taxable', 'कर छुट'), formatNpr(summary.nonTaxableSales, false, language))}
              {row(tx(language, '13% VAT', '१३% भ्याट'), formatNpr(summary.vatCollected, false, language))}
              {row(tx(language, 'Gross Sales', 'कुल बिक्री'), formatNpr(summary.grossSales, false, language), 'font-medium pt-0.5 border-t border-dotted border-slate-300')}
              {row(tx(language, 'Returns (CN)', 'बिक्री फिर्ता'), `-${formatNpr(summary.returnsTotal, false, language)}`)}
              {summary.vatReturns > 0 &&
                row(tx(language, 'Net VAT', 'खुद भ्याट'), formatNpr(netVat, false, language))}
              {row(tx(language, 'Net Sales', 'खुद बिक्री'), formatNpr(summary.netSales, true, language), 'font-bold text-sm pt-1 border-t border-slate-900')}
            </div>

            <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5 tabular-nums">
              <p className="font-bold text-slate-900 mb-1">
                {tx(language, 'Payment Split', 'भुक्तानी विभाजन')}
              </p>
              {summary.byChannel.length === 0 ? (
                <p className="text-slate-500">
                  {tx(language, 'No sales recorded today.', 'आज बिक्री दर्ता भएको छैन।')}
                </p>
              ) : (
                summary.byChannel.map((ch) => (
                  <React.Fragment key={ch.channel}>
                    {row(
                      `${formatChannelLabel(ch.channel, language)} (${formatCount(ch.count, language)})`,
                      formatNpr(ch.amount, false, language)
                    )}
                  </React.Fragment>
                ))
              )}
              {row(tx(language, 'Expected Cash', 'अपेक्षित नगद'), formatNpr(summary.expectedCashInDrawer, true, language), 'font-bold pt-1 mt-1 border-t border-dotted border-slate-400')}
            </div>

            <p className="text-center text-slate-600 pt-2">
              {tx(language, 'Kosh Offline Ledger · Thermal Copy', 'कोष अफलाइन खाता · थर्मल प्रति')}
            </p>
          </div>
        </div>
      </div>
    </Modal>
  );
};
