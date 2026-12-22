import React, { useState } from 'react';
import { Download, FileCode2 } from 'lucide-react';
import { downloadTextFile } from '../../core/excelExport';
import { tx } from '../../core/i18n';
import { buildAnnex13FilingCsv, buildEtdsFilingCsv } from '../../core/shareTemplates';
import { buildTallyXmlExport } from '../../core/tallyExport';
import type { KoshLedgerState, Language } from '../../core/types';

interface FilingExportsBarProps {
  state: KoshLedgerState;
  language: Language;
  fiscalYear?: string;
}

export const FilingExportsBar: React.FC<FilingExportsBarProps> = ({
  state,
  language,
  fiscalYear,
}) => {
  const [notice, setNotice] = useState('');

  const handleEtdsCsv = () => {
    const csv = buildEtdsFilingCsv(state);
    downloadTextFile(
      `kosh-etds-${state.company.panVatNo}-${state.company.fiscalYear.replace('/', '-')}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
    setNotice(tx(language, 'Downloaded Vendor e-TDS CSV.', 'ई-टीडीएस CSV डाउनलोड भयो।'));
  };

  const handleAnnex13Csv = () => {
    const csv = buildAnnex13FilingCsv(state);
    downloadTextFile(
      `kosh-annex13-${state.company.panVatNo}-${state.company.fiscalYear.replace('/', '-')}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
    setNotice(tx(language, 'Downloaded Annex 13 (>=1L) CSV.', 'अनुसूची १३ CSV डाउनलोड भयो।'));
  };

  const handleTallyXml = () => {
    const res = buildTallyXmlExport(state, { fiscalYear, includeMasters: true });
    downloadTextFile(
      `kosh-tally-export-${state.company.panVatNo}-${(fiscalYear && fiscalYear !== 'ALL' ? fiscalYear : state.company.fiscalYear).replace('/', '-')}.xml`,
      res.xml,
      'application/xml;charset=utf-8'
    );
    setNotice(
      tx(
        language,
        `Exported Tally XML (${res.ledgerCount} ledgers, ${res.voucherCount} vouchers).`,
        `Tally XML निर्यात भयो (${res.ledgerCount} खाता, ${res.voucherCount} भौचर)।`
      )
    );
  };

  return (
    <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 no-print">
      <div className="text-xs">
        <p className="font-semibold text-slate-900 dark:text-slate-100">
          {tx(language, 'Portal & CA Export Pack', 'पोर्टल र लेखापरीक्षक निर्यात')}
        </p>
        {notice && <p className="text-emerald-700 dark:text-emerald-400 mt-0.5">{notice}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleEtdsCsv}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/80"
        >
          <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
          {tx(language, 'e-TDS CSV', 'ई-टीडीएस CSV')}
        </button>
        <button
          type="button"
          onClick={handleAnnex13Csv}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700/80"
        >
          <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
          {tx(language, 'Annex 13 CSV', 'अनुसूची १३ CSV')}
        </button>
        <button
          type="button"
          onClick={handleTallyXml}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-800 dark:bg-teal-700 rounded-md hover:bg-slate-900 dark:hover:bg-teal-600"
        >
          <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'Tally XML Export', 'Tally XML निर्यात')}
        </button>
      </div>
    </div>
  );
};
