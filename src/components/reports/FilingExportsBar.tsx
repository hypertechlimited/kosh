import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FileCode2, FileSpreadsheet, Printer } from 'lucide-react';
import {
  buildGeneralLedgerCsv,
  buildGeneralLedgerXlsx,
  buildTrialBalanceCsv,
  buildTrialBalanceXlsx,
  downloadTextFile,
  type ReportExportPeriod,
} from '../../core/excelExport';
import { tx } from '../../core/i18n';
import { buildAnnex13FilingCsv, buildEtdsFilingCsv } from '../../core/shareTemplates';
import { buildTallyXmlExport } from '../../core/tallyExport';
import type { KoshLedgerState, Language } from '../../core/types';
import { downloadBinaryFile } from '../../core/xlsxWriter';
import { Button } from '../ui';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

interface FilingExportsBarProps {
  state: KoshLedgerState;
  language: Language;
  fiscalYear?: string;
  exportPeriod?: ReportExportPeriod;
  onExportExcel?: () => void;
  onExportCsv?: () => void;
  onOpenFySummaryPrint?: () => void;
  onPrintRegister?: () => void;
}

/**
 * Monochrome single-button export menu consolidating Trial Balance & General Ledger
 * CSV/XLSX exports (honoring date range filter), Excel IRD pack, e-TDS, Annex 13,
 * Tally XML, and print views.
 */
export const FilingExportsBar: React.FC<FilingExportsBarProps> = ({
  state,
  language,
  fiscalYear,
  exportPeriod,
  onExportExcel,
  onExportCsv,
  onOpenFySummaryPrint,
  onPrintRegister,
}) => {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setOpen(false);
    window.setTimeout(() => setNotice((curr) => (curr === msg ? '' : curr)), 3500);
  };

  const resolvedPeriod: ReportExportPeriod = exportPeriod ?? { fiscalYear };
  const fileSuffix = (() => {
    const fyPart = (fiscalYear && fiscalYear !== 'ALL' ? fiscalYear : state.company.fiscalYear).replace('/', '-');
    if (resolvedPeriod.fromDateAd || resolvedPeriod.toDateAd) {
      return `${fyPart}-${resolvedPeriod.fromDateAd || 'start'}-to-${resolvedPeriod.toDateAd || 'latest'}`;
    }
    return fyPart;
  })();

  const handleTbCsv = () => {
    const csv = buildTrialBalanceCsv(state, resolvedPeriod);
    downloadTextFile(`kosh-trial-balance-${fileSuffix}.csv`, csv, 'text/csv;charset=utf-8;');
    showNotice(tx(language, 'Downloaded Trial Balance CSV.', 'सन्तुलन परीक्षण CSV डाउनलोड भयो।'));
  };

  const handleTbXlsx = () => {
    const bytes = buildTrialBalanceXlsx(state, resolvedPeriod);
    downloadBinaryFile(`kosh-trial-balance-${fileSuffix}.xlsx`, bytes, XLSX_MIME);
    showNotice(tx(language, 'Downloaded Trial Balance XLSX.', 'सन्तुलन परीक्षण XLSX डाउनलोड भयो।'));
  };

  const handleGlCsv = () => {
    const csv = buildGeneralLedgerCsv(state, resolvedPeriod);
    downloadTextFile(`kosh-general-ledger-${fileSuffix}.csv`, csv, 'text/csv;charset=utf-8;');
    showNotice(tx(language, 'Downloaded General Ledger CSV.', 'जनरल लेजर CSV डाउनलोड भयो।'));
  };

  const handleGlXlsx = () => {
    const bytes = buildGeneralLedgerXlsx(state, resolvedPeriod);
    downloadBinaryFile(`kosh-general-ledger-${fileSuffix}.xlsx`, bytes, XLSX_MIME);
    showNotice(tx(language, 'Downloaded General Ledger XLSX.', 'जनरल लेजर XLSX डाउनलोड भयो।'));
  };

  const handleEtdsCsv = () => {
    const csv = buildEtdsFilingCsv(state);
    downloadTextFile(
      `kosh-etds-${state.company.panVatNo}-${state.company.fiscalYear.replace('/', '-')}.csv`,
      csv,
      'text/csv;charset=utf-8;'
    );
    showNotice(tx(language, 'Downloaded e-TDS CSV.', 'ई-टीडीएस CSV डाउनलोड भयो।'));
  };

  const handleAnnex13Csv = () => {
    const csv = buildAnnex13FilingCsv(state);
    downloadTextFile(
      `kosh-annex13-${state.company.panVatNo}-${state.company.fiscalYear.replace('/', '-')}.csv`,
      csv,
      'text/csv;charset=utf-8;'
    );
    showNotice(tx(language, 'Downloaded Annex 13 CSV.', 'अनुसूची १३ CSV डाउनलोड भयो।'));
  };

  const handleTallyXml = () => {
    const res = buildTallyXmlExport(state, { fiscalYear, includeMasters: true });
    downloadTextFile(
      `kosh-tally-export-${state.company.panVatNo}-${(fiscalYear && fiscalYear !== 'ALL' ? fiscalYear : state.company.fiscalYear).replace('/', '-')}.xml`,
      res.xml,
      'application/xml;charset=utf-8;'
    );
    showNotice(
      tx(
        language,
        `Exported Tally XML (${res.voucherCount} vouchers).`,
        `Tally XML निर्यात भयो (${res.voucherCount} भौचर)।`
      )
    );
  };

  const itemClass =
    'w-full px-3 py-2 text-left flex items-center gap-2 text-ink-secondary hover:bg-surface-muted hover:text-ink-primary transition-colors';

  return (
    <div ref={menuRef} className="relative inline-flex items-center gap-2 no-print shrink-0">
      {notice && (
        <span className="text-xs font-medium text-status-positive whitespace-nowrap">
          {notice}
        </span>
      )}
      <Button
        size="sm"
        variant="secondary"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 text-ink-secondary" aria-hidden="true" />
        {tx(language, 'Export', 'निर्यात')}
        <ChevronDown className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
      </Button>

      {open && (
        <div
          role="menu"
          className="kosh-badge-settle absolute right-0 top-full mt-1.5 w-64 rounded-lg border border-border-hairline bg-surface-panel shadow-sm py-1 z-30 text-xs"
        >
          <p className="px-3 pt-1.5 pb-1 text-xs font-medium text-ink-muted">
            {tx(language, 'Ledgers (Filtered Range)', 'लेजर (छानिएको अवधि)')}
          </p>
          <button type="button" role="menuitem" onClick={handleTbCsv} className={itemClass}>
            <Download className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
            {tx(language, 'Trial Balance (.csv)', 'सन्तुलन परीक्षण (.csv)')}
          </button>
          <button type="button" role="menuitem" onClick={handleTbXlsx} className={itemClass}>
            <FileSpreadsheet className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
            {tx(language, 'Trial Balance (.xlsx)', 'सन्तुलन परीक्षण (.xlsx)')}
          </button>
          <button type="button" role="menuitem" onClick={handleGlCsv} className={itemClass}>
            <Download className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
            {tx(language, 'General Ledger (.csv)', 'जनरल लेजर (.csv)')}
          </button>
          <button type="button" role="menuitem" onClick={handleGlXlsx} className={itemClass}>
            <FileSpreadsheet className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
            {tx(language, 'General Ledger (.xlsx)', 'जनरल लेजर (.xlsx)')}
          </button>

          <div className="my-1 border-t border-border-hairline" />
          <p className="px-3 pt-1 pb-1 text-xs font-medium text-ink-muted">
            {tx(language, 'IRD Filing & Exchange', 'IRD फाइलिङ र साझेदारी')}
          </p>
          {onExportExcel && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onExportExcel();
                setOpen(false);
              }}
              className={`${itemClass} text-ink-primary font-medium`}
            >
              <Download className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
              {tx(language, 'Excel Filing Pack (.xls)', 'एक्सेल फाइलिङ प्याक (.xls)')}
            </button>
          )}
          {onExportCsv && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onExportCsv();
                setOpen(false);
              }}
              className={itemClass}
            >
              <Download className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
              {tx(language, 'Current Report CSV', 'हालको रिपोर्ट CSV')}
            </button>
          )}
          <button type="button" role="menuitem" onClick={handleEtdsCsv} className={itemClass}>
            <Download className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
            {tx(language, 'Vendor e-TDS CSV', 'ई-टीडीएस CSV')}
          </button>
          <button type="button" role="menuitem" onClick={handleAnnex13Csv} className={itemClass}>
            <Download className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
            {tx(language, 'Annex 13 (≥1L) CSV', 'अनुसूची १३ CSV')}
          </button>
          <button type="button" role="menuitem" onClick={handleTallyXml} className={itemClass}>
            <FileCode2 className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
            {tx(language, 'Tally XML Export', 'Tally XML निर्यात')}
          </button>
          {(onOpenFySummaryPrint || onPrintRegister) && (
            <div className="my-1 border-t border-border-hairline" />
          )}
          {onPrintRegister && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onPrintRegister();
                setOpen(false);
              }}
              className={itemClass}
            >
              <Printer className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
              {tx(language, 'Print Register', 'खाता प्रिन्ट')}
            </button>
          )}
          {onOpenFySummaryPrint && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onOpenFySummaryPrint();
                setOpen(false);
              }}
              className={itemClass}
            >
              <Printer className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
              {tx(language, 'FY BS Summary Print', 'आ.व. सारांश प्रिन्ट')}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
