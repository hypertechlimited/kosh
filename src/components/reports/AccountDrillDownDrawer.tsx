import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileDown, Printer, Search, X } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import { downloadTextFile, escapeCsvCell, withUtf8Bom } from '../../core/excelExport';
import { tx } from '../../core/i18n';
import { buildAccountLedgerBinaryPdf, downloadPdfFile } from '../../core/pdfWriter';
import type { Account, CompanyProfile, Language } from '../../core/types';
import { Button, DataTable, TextField, useDialogA11y } from '../ui';

export interface AccountLedgerRow {
  entryId: string;
  dateBs: string;
  dateAd?: string;
  voucherNo: string;
  narration: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

export interface AccountDrillDownDrawerProps {
  open: boolean;
  onClose: () => void;
  account: Account | null | undefined;
  rows: AccountLedgerRow[];
  totalDebit: number;
  totalCredit: number;
  fiscalYearLabel: string;
  openingBalance?: number | undefined;
  company?: CompanyProfile | undefined;
  dateAd?: string | undefined;
  language?: Language;
}

/**
 * Context-preserving right-hand slide-over inspector (bottom sheet on mobile)
 * for drilling from Trial Balance / statements straight into an account's
 * chronological journal lines without losing parent report filters.
 */
export const AccountDrillDownDrawer: React.FC<AccountDrillDownDrawerProps> = ({
  open,
  onClose,
  account,
  rows,
  totalDebit,
  totalCredit,
  fiscalYearLabel,
  openingBalance,
  company,
  dateAd,
  language = 'en',
}) => {
  const [filterQuery, setFilterQuery] = useState('');
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  useDialogA11y({ open, onClose, panelRef: drawerRef, initialFocusRef: closeBtnRef });

  useEffect(() => {
    if (open) setFilterQuery('');
  }, [open]);

  const filteredRows = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.voucherNo.toLowerCase().includes(q) ||
        r.narration.toLowerCase().includes(q) ||
        r.dateBs.toLowerCase().includes(q)
    );
  }, [rows, filterQuery]);

  const closingBalance = rows.length > 0 ? rows[rows.length - 1].runningBalance : 0;

  const handleExportCsv = () => {
    if (!account) return;
    const header = ['Date (BS)', 'Voucher No', 'Narration', 'Debit (NPR)', 'Credit (NPR)', 'Running Balance (NPR)', 'Side'];
    const csvLines = [
      header.map(escapeCsvCell).join(','),
      ...filteredRows.map((r) =>
        [
          r.dateBs,
          r.voucherNo,
          r.narration,
          r.debit.toFixed(2),
          r.credit.toFixed(2),
          Math.abs(r.runningBalance).toFixed(2),
          r.runningBalance >= 0 ? 'Dr' : 'Cr',
        ]
          .map(escapeCsvCell)
          .join(',')
      ),
    ];
    downloadTextFile(
      `kosh-ledger-${account.code}-${fiscalYearLabel.replace(/\//g, '-')}.csv`,
      withUtf8Bom(csvLines.join('\n')),
      'text/csv;charset=utf-8'
    );
  };

  const handleDownloadBinaryPdf = () => {
    if (!account) return;
    const bytes = buildAccountLedgerBinaryPdf({
      company,
      language,
      account,
      scopeLabel: fiscalYearLabel,
      openingBalance,
      rows: filteredRows,
      totalDebit,
      totalCredit,
      dateAd,
    });
    downloadPdfFile(`kosh-ledger-${account.code}-${fiscalYearLabel.replace(/\//g, '-')}.pdf`, bytes);
  };

  const handleExportPdf = async () => {
    if (!account) return;
    const { buildAccountLedgerPdfHtml, printSanitizedHtmlReport } = await import('../../core/ledgerPdfExport');
    const html = buildAccountLedgerPdfHtml({
      company,
      language,
      account,
      scopeLabel: fiscalYearLabel,
      openingBalance,
      rows: filteredRows,
      totalDebit,
      totalCredit,
      dateAd,
    });
    printSanitizedHtmlReport({
      rawHtml: html,
      title: `kosh-ledger-${account.code}-${fiscalYearLabel}`,
      format: 'a4',
    });
  };

  if (!open || !account || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drilldown-drawer-title"
    >
      <button
        type="button"
        aria-label={tx(language, 'Close account ledger drawer', 'लेजर विवरण बन्द गर्नुहोस्')}
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/45 dark:bg-slate-950/75 backdrop-blur-[1px]"
      />
      <div ref={drawerRef} tabIndex={-1} className="relative z-10 w-full sm:max-w-3xl max-h-[88dvh] sm:max-h-full bg-surface-panel border-t sm:border-t-0 sm:border-l border-border-hairline flex flex-col rounded-t-xl sm:rounded-none shadow-xl overscroll-contain focus:outline-none">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-border-hairline flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="drilldown-drawer-title"
              className="text-base font-semibold text-ink-primary truncate"
            >
              {account.code} · {language === 'ne' ? account.nameNe : account.name}
            </h2>
            <p className="text-xs text-ink-muted mt-0.5 truncate">
              {language === 'ne' ? account.name : account.nameNe} · {account.type} · {fiscalYearLabel}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="xs"
              variant="secondary"
              onClick={handleExportCsv}
              disabled={filteredRows.length === 0}
              className="whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              CSV
            </Button>
            <Button
              type="button"
              size="xs"
              variant="primary"
              onClick={handleDownloadBinaryPdf}
              disabled={filteredRows.length === 0}
              className="whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'PDF', 'PDF')}
            </Button>
            <Button
              type="button"
              size="xs"
              variant="secondary"
              onClick={() => void handleExportPdf()}
              disabled={filteredRows.length === 0}
              className="whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Print', 'प्रिन्ट')}
            </Button>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label={tx(language, 'Close', 'बन्द')}
              className="touch-target inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink-primary hover:bg-surface-muted"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Summary strip */}
        <div className="grid grid-cols-3 divide-x divide-border-hairline border-b border-border-hairline bg-surface-muted text-xs shrink-0">
          <div className="px-4 py-3">
            <p className="text-ink-muted">{tx(language, 'Total Debit', 'कुल डेबिट')}</p>
            <p className="font-mono tabular-nums font-semibold text-ink-primary mt-0.5">
              {formatNpr(totalDebit, true, language)}
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="text-ink-muted">{tx(language, 'Total Credit', 'कुल क्रेडिट')}</p>
            <p className="font-mono tabular-nums font-semibold text-ink-primary mt-0.5">
              {formatNpr(totalCredit, true, language)}
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="text-ink-muted">{tx(language, 'Closing Balance', 'अन्तिम बाँकी')}</p>
            <p className="font-mono tabular-nums font-semibold text-emerald-800 dark:text-emerald-400 mt-0.5">
              {formatNpr(Math.abs(closingBalance), true, language)} {closingBalance >= 0 ? 'Dr' : 'Cr'}
            </p>
          </div>
        </div>

        {/* Search filter */}
        <div className="px-4 sm:px-6 py-3 border-b border-border-hairline shrink-0">
          <div className="relative">
            <Search
              className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none z-10"
              aria-hidden="true"
            />
            <TextField
              id="ledger-drilldown-filter"
              label={tx(language, 'Filter account ledger rows', 'लेजर प्रविष्टि खोज्नुहोस्')}
              hideLabel
              type="search"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder={tx(
                language,
                'Filter by voucher number, BS date, or narration…',
                'भौचर नं., मिति वा विवरण खोज्नुहोस्…'
              )}
              className="min-h-10 pl-9 pr-3 py-2 text-xs"
            />
          </div>
        </div>

        {/* Scrollable ledger body */}
        <div className="flex-1 overflow-y-auto overscroll-y-contain px-4 sm:px-6 py-4 pb-safe">
          {filteredRows.length === 0 ? (
            <p className="text-xs text-ink-muted py-10 text-center">
              {rows.length === 0
                ? tx(language, 'No posted journal lines for this GL account in the selected scope.', 'यस खातामा कुनै भौचर प्रविष्टि भेटिएन।')
                : tx(language, 'No ledger lines match your filter.', 'तपाईंको खोज अनुसार कुनै विवरण भेटिएन।')}
            </p>
          ) : (
            <DataTable
              size="xs"
              caption={tx(language, 'Account ledger running balance', 'खाता लेजर क्रमशः बाँकी')}
              rows={filteredRows}
              rowKey={(r, idx?) => `${r.entryId}-${idx ?? 0}`}
              emptyTitle={tx(language, 'No posted journal lines for this GL account.', 'यस खातामा कुनै भौचर प्रविष्टि भेटिएन।')}
              columns={[
                {
                  key: 'date',
                  header: tx(language, 'Date (BS)', 'मिति (बि.सं.)'),
                  muted: true,
                  cell: (r) => <span className="font-mono tabular-nums">{formatBsDisplay(r.dateBs, language)}</span>,
                },
                {
                  key: 'voucher',
                  header: tx(language, 'Voucher', 'भौचर'),
                  cell: (r) => <span className="font-mono tabular-nums">{r.voucherNo}</span>,
                },
                {
                  key: 'narration',
                  header: tx(language, 'Narration', 'विवरण'),
                  primary: true,
                  cell: (r) => r.narration,
                },
                {
                  key: 'debit',
                  header: tx(language, 'Debit', 'डेबिट'),
                  align: 'right',
                  numeric: true,
                  hideOnMobile: true,
                  cell: (r) => (r.debit > 0 ? formatNpr(r.debit, false, language) : '-'),
                },
                {
                  key: 'credit',
                  header: tx(language, 'Credit', 'क्रेडिट'),
                  align: 'right',
                  numeric: true,
                  hideOnMobile: true,
                  cell: (r) => (r.credit > 0 ? formatNpr(r.credit, false, language) : '-'),
                },
                {
                  key: 'balance',
                  header: tx(language, 'Balance', 'बाँकी'),
                  align: 'right',
                  numeric: true,
                  cell: (r) => (
                    <>
                      {formatNpr(Math.abs(r.runningBalance), false, language)}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        {r.runningBalance >= 0 ? 'Dr' : 'Cr'}
                      </span>
                    </>
                  ),
                },
              ]}
            />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
