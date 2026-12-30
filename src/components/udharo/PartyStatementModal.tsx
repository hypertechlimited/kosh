import React, { useMemo, useRef, useState } from 'react';
import { Download, FileDown, MessageCircle, Printer, X } from 'lucide-react';
import { adToBs, diffBsDays, formatBsDisplay, formatNpr, resolveActiveDateAd } from '../../core/bikramSambat';
import { computePartyStatement, roundPaisa } from '../../core/doubleEntry';
import { downloadTextFile, escapeCsvCell, withUtf8Bom } from '../../core/excelExport';
import { tx } from '../../core/i18n';
import { printElementIsolated } from '../../core/printEngine';
import {
  buildBalanceConfirmation,
  buildUdharoReminderMessage,
  buildWhatsAppHref,
  normalizeNepalPhoneForShare,
} from '../../core/shareTemplates';
import type { KoshLedgerState, Language, Party } from '../../core/types';
import { DataTable, useDialogA11y } from '../ui';

interface PartyStatementModalProps {
  party: Party | null;
  state: KoshLedgerState;
  language: Language;
  onClose: () => void;
}

const ROW_TYPE_LABELS: Record<string, [string, string]> = {
  TAX_INVOICE: ['Tax Invoice', 'बिक्री बीजक'],
  CREDIT_NOTE: ['Credit Note', 'क्रेडिट नोट'],
  PURCHASE_BILL: ['Purchase Bill', 'खरिद बिल'],
  DEBIT_NOTE: ['Debit Note', 'डेबिट नोट'],
  SETTLEMENT: ['Receipt / Payment', 'भुक्तानी रसिद'],
  PDC_CHEQUE: ['PDC Cheque', 'चेक (PDC)'],
  ADVANCE_APPLIED: ['Advance Applied', 'पेश्की मिलान'],
};

export const PartyStatementModal: React.FC<PartyStatementModalProps> = ({
  party,
  state,
  language,
  onClose,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const printSheetRef = useRef<HTMLDivElement>(null);
  const [pdfNotice, setPdfNotice] = useState('');
  const isOpen = Boolean(party);
  useDialogA11y({ open: isOpen, onClose, panelRef });

  const confirmation = useMemo(
    () => (party ? buildBalanceConfirmation(state, party) : null),
    [state, party]
  );

  const ledgerRows = useMemo(
    () => (party ? computePartyStatement(party.id, state) : []),
    [party, state]
  );

  const ledgerTotals = useMemo(() => {
    let debit = 0;
    let credit = 0;
    for (const r of ledgerRows) {
      debit = roundPaisa(debit + r.debitReceivableOrPayableChange);
      credit = roundPaisa(credit + r.creditReceivableOrPayableChange);
    }
    const closing = ledgerRows.length > 0 ? (ledgerRows[ledgerRows.length - 1]?.runningNetReceivable ?? 0) : 0;
    return { debit, credit, closing };
  }, [ledgerRows]);

  const aging = useMemo(() => {
    const empty = { d0_30: 0, d31_60: 0, d61_90: 0, d90p: 0 };
    if (!party) return empty;
    const todayBs = adToBs(resolveActiveDateAd(state.company.activeDateAd)).formatted;
    const buckets = { ...empty };
    const addAge = (dateBs: string, amt: number) => {
      if (amt <= 0) return;
      const age = Math.max(0, diffBsDays(dateBs, todayBs));
      if (age <= 30) buckets.d0_30 = roundPaisa(buckets.d0_30 + amt);
      else if (age <= 60) buckets.d31_60 = roundPaisa(buckets.d31_60 + amt);
      else if (age <= 90) buckets.d61_90 = roundPaisa(buckets.d61_90 + amt);
      else buckets.d90p = roundPaisa(buckets.d90p + amt);
    };
    for (const inv of state.invoices) {
      if (
        inv.partyId === party.id &&
        inv.status !== 'REVERSED' &&
        inv.paymentMode !== 'CASH' &&
        inv.paymentMode !== 'BANK_QR'
      ) {
        addAge(inv.dateBs, inv.paymentMode === 'SPLIT' ? (inv.splitBreakdown?.udharo ?? 0) : inv.totalAmount);
      }
    }
    return buckets;
  }, [party, state]);

  if (!party || !confirmation) return null;

  const waPhone = normalizeNepalPhoneForShare(party.phone);
  const waHref =
    waPhone && confirmation.receivableBalance > 0
      ? buildWhatsAppHref(
          party.phone,
          buildUdharoReminderMessage(state, party, confirmation.receivableBalance, language)
        )
      : '';

  const docTitle = `Udharo-Statement-${party.name.replace(/\s+/g, '-')}-${confirmation.generatedDateBs}`;

  const handlePrintPdf = () => {
    const el = printSheetRef.current;
    if (!el) return;
    const ok = printElementIsolated({
      element: el,
      format: 'a4',
      title: docTitle,
    });
    if (ok) {
      setPdfNotice(
        tx(
          language,
          'PDF print dialog opened — choose "Save as PDF" to download.',
          'PDF प्रिन्ट संवाद खुल्यो — डाउनलोड गर्न "Save as PDF" छान्नुहोस्।'
        )
      );
      window.setTimeout(() => setPdfNotice(''), 5000);
    }
  };

  const handleExportCsv = () => {
    const headers = ['Date (BS)', 'Date (AD)', 'Voucher / Doc #', 'Type', 'Particulars', 'Debit (NPR)', 'Credit (NPR)', 'Balance (NPR)'];
    const lines = [
      [confirmation.company.name, `PAN: ${confirmation.company.panVatNo}`, `FY ${state.company.fiscalYear}`]
        .map(escapeCsvCell)
        .join(','),
      [`Party: ${confirmation.partyName}`, `PAN: ${confirmation.partyPan || 'N/A'}`, `As of ${confirmation.generatedDateBs}`]
        .map(escapeCsvCell)
        .join(','),
      '',
      headers.map(escapeCsvCell).join(','),
      ...ledgerRows.map((r) =>
        [
          r.dateBs,
          r.dateAd,
          r.docNo,
          r.type,
          r.description,
          r.debitReceivableOrPayableChange.toFixed(2),
          r.creditReceivableOrPayableChange.toFixed(2),
          r.runningNetReceivable.toFixed(2),
        ]
          .map(escapeCsvCell)
          .join(',')
      ),
      [
        'TOTAL',
        '',
        '',
        '',
        'Closing Balance (Dr − Cr)',
        ledgerTotals.debit.toFixed(2),
        ledgerTotals.credit.toFixed(2),
        ledgerTotals.closing.toFixed(2),
      ]
        .map(escapeCsvCell)
        .join(','),
    ];
    downloadTextFile(`${docTitle}.csv`, withUtf8Bom(lines.join('\r\n')), 'text/csv;charset=utf-8');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 dark:bg-slate-950/75 p-4 overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="party-stmt-title"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="bg-white text-slate-900 border border-slate-300 rounded-lg w-full max-w-3xl max-h-[92dvh] overflow-y-auto overscroll-y-contain p-6 space-y-4 focus:outline-none"
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 no-print">
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-900">
              {tx(language, 'Branded A4 PDF Statement', 'कम्पनी ब्रान्डेड A4 PDF स्टेटमेन्ट')}
            </span>
            <span aria-hidden="true"> · </span>
            <span>{ledgerRows.length} {tx(language, 'ledger entries', 'प्रविष्टि')}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'CSV', 'CSV')}
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded hover:bg-slate-800 whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Export PDF', 'PDF डाउनलोड')}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={tx(language, 'Close statement', 'बन्द गर्नुहोस्')}
              className="p-1.5 text-slate-500 hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {pdfNotice && (
          <p role="status" className="text-xs text-slate-700 bg-slate-100 border border-slate-200 px-3 py-2 rounded no-print">
            {pdfNotice}
          </p>
        )}

        {/* Isolated A4 Printable / PDF Sheet */}
        <div ref={printSheetRef} className="bg-white text-slate-900 space-y-5 print-a4-invoice">
          {/* Bilingual Nepali Company Letterhead */}
          <div className="border-b-2 border-slate-900 pb-4 flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              {state.company.logoDataUrl && (
                <img
                  src={state.company.logoDataUrl}
                  alt=""
                  className="h-14 w-auto max-w-[110px] object-contain"
                />
              )}
              <div className="space-y-0.5">
                <h2 id="party-stmt-title" className="text-xl font-bold tracking-tight text-slate-900">
                  {confirmation.company.name}
                </h2>
                <p className="text-xs text-slate-600">{confirmation.company.address}</p>
                <p className="text-xs text-slate-700 font-mono tabular-nums">
                  स्था.ले.नं. / PAN-VAT: {confirmation.company.panVatNo}
                  {state.company.phone ? ` · Tel: ${state.company.phone}` : ''}
                </p>
              </div>
            </div>
            <div className="text-right space-y-0.5 shrink-0">
              <p className="text-sm font-bold text-slate-900">ग्राहक उधारो लेखा विवरण</p>
              <p className="text-xs font-medium text-slate-600">
                Customer Udharo Statement &amp; Balance Confirmation
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums pt-0.5">
                आ.व. / FY {state.company.fiscalYear}
              </p>
            </div>
          </div>

          {/* Party & Statement Metadata */}
          <div className="grid grid-cols-2 gap-4 text-xs border-b border-slate-200 pb-4">
            <div className="space-y-0.5">
              <p className="text-slate-500">श्री / To (Party Details)</p>
              <p className="font-semibold text-slate-900 text-sm">{confirmation.partyName}</p>
              <p className="font-mono text-slate-600 tabular-nums">
                स्था.ले.नं. / PAN: {confirmation.partyPan || 'N/A'}
              </p>
              {party.address && <p className="text-slate-600">{party.address}</p>}
              {party.phone && <p className="text-slate-600 font-mono tabular-nums">{party.phone}</p>}
            </div>
            <div className="text-right space-y-0.5">
              <p className="text-slate-500">विवरण मिति / Statement Date</p>
              <p className="font-mono font-semibold text-slate-900 tabular-nums">
                बि.सं. {formatBsDisplay(confirmation.generatedDateBs, 'ne')} ({confirmation.generatedDateBs})
              </p>
              <p className="font-mono text-slate-600 tabular-nums">AD {confirmation.generatedDateAd}</p>
              <p className="text-slate-600">मुद्रा / Currency: NPR (रू)</p>
            </div>
          </div>

          {/* Summary Totals Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-300 divide-y sm:divide-y-0 sm:divide-x divide-slate-300 text-xs">
            <div className="p-3">
              <p className="text-slate-500">कुल डेबिट / Total Dr</p>
              <p className="font-mono font-semibold text-slate-900 tabular-nums mt-1">
                {formatNpr(ledgerTotals.debit, true, language)}
              </p>
            </div>
            <div className="p-3">
              <p className="text-slate-500">कुल क्रेडिट / Total Cr</p>
              <p className="font-mono font-semibold text-slate-900 tabular-nums mt-1">
                {formatNpr(ledgerTotals.credit, true, language)}
              </p>
            </div>
            <div className="p-3">
              <p className="text-slate-500">बाँकी उधारो / Receivable (Dr)</p>
              <p className="font-mono font-bold text-slate-900 tabular-nums mt-1">
                {formatNpr(confirmation.receivableBalance, true, language)}
              </p>
            </div>
            <div className="p-3">
              <p className="text-slate-500">तिर्नुपर्ने / Payable (Cr)</p>
              <p className="font-mono font-bold text-slate-900 tabular-nums mt-1">
                {formatNpr(confirmation.payableBalance, true, language)}
              </p>
            </div>
          </div>

          {/* Aging Bands */}
          {confirmation.receivableBalance > 0 && (
            <div className="space-y-1.5 text-xs print-break-avoid">
              <p className="font-semibold text-slate-800">
                उधारो अवधि विवरण / Receivable Aging Summary (Days)
              </p>
              <div className="grid grid-cols-4 border border-slate-200 divide-x divide-slate-200 text-center font-mono tabular-nums">
                <div className="p-2">
                  <p className="text-slate-500 font-sans">०–३० / 0–30d</p>
                  <p className="font-semibold text-slate-900 mt-0.5">{formatNpr(aging.d0_30, false, language)}</p>
                </div>
                <div className="p-2">
                  <p className="text-slate-500 font-sans">३१–६० / 31–60d</p>
                  <p className="font-semibold text-slate-900 mt-0.5">{formatNpr(aging.d31_60, false, language)}</p>
                </div>
                <div className="p-2">
                  <p className="text-slate-500 font-sans">६१–९० / 61–90d</p>
                  <p className="font-semibold text-slate-900 mt-0.5">{formatNpr(aging.d61_90, false, language)}</p>
                </div>
                <div className="p-2">
                  <p className="text-slate-500 font-sans">९०+ / 90+d</p>
                  <p className="font-semibold text-slate-900 mt-0.5">{formatNpr(aging.d90p, false, language)}</p>
                </div>
              </div>
            </div>
          )}

          {/* Full Running Ledger Table */}
          <div className="border border-slate-300 overflow-hidden">
            <DataTable
              size="xs"
              caption={tx(language, 'Full running party ledger', 'पूर्ण पार्टी खाता विवरण')}
              rows={ledgerRows}
              rowKey={(r) => r.id}
              emptyTitle={tx(language, 'No transactions recorded for this party yet.', 'यो पार्टीको कुनै कारोबार भेटिएन।')}
              columns={[
                {
                  key: 'date',
                  header: 'मिति (BS)',
                  cell: (r) => <span className="font-mono tabular-nums">{r.dateBs}</span>,
                },
                {
                  key: 'docNo',
                  header: 'भौचर / बिल नं.',
                  primary: true,
                  cell: (r) => <span className="font-mono font-medium text-slate-900">{r.docNo}</span>,
                },
                {
                  key: 'desc',
                  header: 'विवरण / Particulars',
                  cell: (r) => {
                    const pair = ROW_TYPE_LABELS[r.type];
                    return (
                      <span>
                        <span className="font-medium text-slate-900">
                          {pair ? (language === 'ne' ? pair[1] : pair[0]) : r.type}
                        </span>
                        <span className="text-slate-500"> · {r.description}</span>
                      </span>
                    );
                  },
                },
                {
                  key: 'dr',
                  header: 'डेबिट (Dr)',
                  align: 'right',
                  numeric: true,
                  cell: (r) =>
                    r.debitReceivableOrPayableChange > 0
                      ? formatNpr(r.debitReceivableOrPayableChange, false, language)
                      : '—',
                },
                {
                  key: 'cr',
                  header: 'क्रेडिट (Cr)',
                  align: 'right',
                  numeric: true,
                  cell: (r) =>
                    r.creditReceivableOrPayableChange > 0
                      ? formatNpr(r.creditReceivableOrPayableChange, false, language)
                      : '—',
                },
                {
                  key: 'bal',
                  header: 'बाँकी (Bal)',
                  align: 'right',
                  numeric: true,
                  cell: (r) => (
                    <span className="font-semibold text-slate-900">
                      {formatNpr(Math.abs(r.runningNetReceivable), false, language)}{' '}
                      <span className="text-slate-500 font-normal">
                        {r.runningNetReceivable >= 0 ? 'Dr' : 'Cr'}
                      </span>
                    </span>
                  ),
                },
              ]}
            />
          </div>

          <p className="text-xs text-slate-600 leading-relaxed print-break-avoid">
            कृपया आन्तरिक राजस्व विभाग (IRD) तथा लेखापरीक्षण प्रयोजनका लागि यो खाता मिलान विवरण जाँच गरी हस्ताक्षर गरिदिनुहोस्। १५ दिनभित्र कुनै फरक जानकारी नआएमा माथिको मौज्दात प्रमाणित मानिनेछ।
            <br />
            <span className="text-slate-500">
              Please verify and sign for statutory audit confirmation. If no discrepancy is notified within 15 days, the closing balance above is treated as confirmed.
            </span>
          </p>

          <div className="grid grid-cols-2 gap-10 pt-8 border-t border-dashed border-slate-300 text-xs text-slate-600 print-break-avoid">
            <div className="text-center">
              <div className="border-b border-slate-400 h-9 mb-1" />
              <p>पार्टीको हस्ताक्षर र छाप / Party Signature &amp; Stamp</p>
            </div>
            <div className="text-center flex flex-col items-center">
              {state.company.stampSignatureDataUrl ? (
                <img
                  src={state.company.stampSignatureDataUrl}
                  alt="Authorized signature"
                  className="h-9 w-auto object-contain mb-1"
                />
              ) : (
                <div className="border-b border-slate-400 h-9 w-full mb-1" />
              )}
              <p>अधिकृत हस्ताक्षर / Authorized Signatory ({confirmation.company.name})</p>
            </div>
          </div>
        </div>

        {/* Footer Action Bar */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200 no-print">
          {waHref && (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Send via WhatsApp', 'WhatsApp मा पठाउनुहोस्')}
            </a>
          )}
          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded hover:bg-slate-800 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'One-Click PDF / Print', 'एक-क्लिक PDF / प्रिन्ट')}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
          >
            {tx(language, 'Close', 'बन्द')}
          </button>
        </div>
      </div>
    </div>
  );
};
