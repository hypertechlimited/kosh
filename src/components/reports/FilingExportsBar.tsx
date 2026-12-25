import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FileCode2, Printer } from 'lucide-react';
import { downloadTextFile } from '../../core/excelExport';
import { tx } from '../../core/i18n';
import { buildAnnex13FilingCsv, buildEtdsFilingCsv } from '../../core/shareTemplates';
import { buildTallyXmlExport } from '../../core/tallyExport';
import type { KoshLedgerState, Language } from '../../core/types';
import { Button } from '../ui';

interface FilingExportsBarProps {
  state: KoshLedgerState;
  language: Language;
  fiscalYear?: string;
  onExportExcel?: () => void;
  onExportCsv?: () => void;
  onOpenFySummaryPrint?: () => void;
  onPrintRegister?: () => void;
}

/**
 * Calm single-button export menu consolidating Excel, CSV, e-TDS, Annex 13, Tally XML, and print views.
 * Eliminates the stacked multi-button export bar above financial reports.
 */
export const FilingExportsBar: React.FC<FilingExportsBarProps> = ({
  state,
  language,
  fiscalYear,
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

  const handleEtdsCsv = () => {
    const csv = buildEtdsFilingCsv(state);
    downloadTextFile(
      `kosh-etds-${state.company.panVatNo}-${state.company.fiscalYear.replace('/', '-')}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
    showNotice(tx(language, 'Downloaded e-TDS CSV.', 'ई-टीडीएस CSV डाउनलोड भयो।'));
  };

  const handleAnnex13Csv = () => {
    const csv = buildAnnex13FilingCsv(state);
    downloadTextFile(
      `kosh-annex13-${state.company.panVatNo}-${state.company.fiscalYear.replace('/', '-')}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
    showNotice(tx(language, 'Downloaded Annex 13 CSV.', 'अनुसूची १३ CSV डाउनलोड भयो।'));
  };

  const handleTallyXml = () => {
    const res = buildTallyXmlExport(state, { fiscalYear, includeMasters: true });
    downloadTextFile(
      `kosh-tally-export-${state.company.panVatNo}-${(fiscalYear && fiscalYear !== 'ALL' ? fiscalYear : state.company.fiscalYear).replace('/', '-')}.xml`,
      res.xml,
      'application/xml;charset=utf-8'
    );
    showNotice(
      tx(
        language,
        `Exported Tally XML (${res.voucherCount} vouchers).`,
        `Tally XML निर्यात भयो (${res.voucherCount} भौचर)।`
      )
    );
  };

  return (
    <div ref={menuRef} className="relative inline-flex items-center gap-2 no-print shrink-0">
      {notice && (
        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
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
        <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
        {tx(language, 'Export', 'निर्यात')}
        <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
      </Button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1.5 w-60 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-30 text-xs"
        >
          {onExportExcel && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onExportExcel();
                setOpen(false);
              }}
              className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-800 dark:text-slate-100 font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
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
              className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
              {tx(language, 'Current Report CSV', 'हालको रिपोर्ट CSV')}
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={handleEtdsCsv}
            className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            {tx(language, 'Vendor e-TDS CSV', 'ई-टीडीएस CSV')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={handleAnnex13Csv}
            className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            {tx(language, 'Annex 13 (≥1L) CSV', 'अनुसूची १३ CSV')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={handleTallyXml}
            className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FileCode2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            {tx(language, 'Tally XML Export', 'Tally XML निर्यात')}
          </button>
          {(onOpenFySummaryPrint || onPrintRegister) && (
            <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
          )}
          {onPrintRegister && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onPrintRegister();
                setOpen(false);
              }}
              className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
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
              className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              {tx(language, 'FY BS Summary Print', 'आ.व. सारांश प्रिन्ट')}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
