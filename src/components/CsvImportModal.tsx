import React, { useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { CsvImportSkippedRow } from '../core/csvImport';
import { tx } from '../core/i18n';
import { Language } from '../core/types';
import { Modal } from './ui';

interface CsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  titleEn: string;
  titleNe: string;
  descriptionEn: string;
  descriptionNe: string;
  sampleCsv: string;
  sampleFilename: string;
  onImportCsv: (csvText: string) => { importedCount: number; skippedRows: CsvImportSkippedRow[] };
}

export const CsvImportModal: React.FC<CsvImportModalProps> = ({
  isOpen,
  onClose,
  language,
  titleEn,
  titleNe,
  descriptionEn,
  descriptionNe,
  sampleCsv,
  sampleFilename,
  onImportCsv,
}) => {
  const [csvText, setCsvText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [resultSummary, setResultSummary] = useState<{
    importedCount: number;
    skippedRows: CsvImportSkippedRow[];
  } | null>(null);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setResultSummary(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
      }
    };
    reader.onerror = () => {
      setErrorMsg(tx(language, 'Unable to read selected CSV file.', 'छानिएको CSV फाइल पढ्न सकिएन।'));
    };
    reader.readAsText(file);
  };

  const handleDownloadSample = () => {
    const blob = new Blob([sampleCsv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sampleFilename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunImport = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setResultSummary(null);
    if (!csvText.trim()) {
      setErrorMsg(tx(language, 'Upload a CSV file or paste CSV rows first.', 'पहिले CSV फाइल अपलोड गर्नुहोस् वा डेटा पेस्ट गर्नुहोस्।'));
      return;
    }
    try {
      const res = onImportCsv(csvText);
      setResultSummary(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tx(language, 'CSV import failed.', 'CSV आयात असफल भयो।'));
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      labelledBy="csv-import-title"
      title={tx(language, titleEn, titleNe)}
      maxWidthClass="max-w-xl"
    >
      <p className="text-xs text-slate-600 dark:text-slate-400 -mt-2">{tx(language, descriptionEn, descriptionNe)}</p>
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md text-xs">
          <label className="inline-flex items-center gap-2 font-medium text-teal-800 dark:text-teal-300 cursor-pointer hover:underline">
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{tx(language, 'Choose .CSV File', '.CSV फाइल छान्नुहोस्')}</span>
            <input type="file" accept=".csv,text/csv" onChange={handleFileChange} className="sr-only" />
          </label>
          <button
            type="button"
            onClick={handleDownloadSample}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Sample CSV', 'नमूना CSV')}
          </button>
        </div>

        {errorMsg && (
          <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded">
            {errorMsg}
          </div>
        )}

        {resultSummary && (
          <div className="p-3 bg-teal-50/70 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-md text-xs space-y-2">
            <p className="font-semibold text-teal-900 dark:text-teal-200">
              {tx(
                language,
                `Imported ${resultSummary.importedCount} row(s) successfully (${resultSummary.skippedRows.length} skipped).`,
                `${resultSummary.importedCount} पङ्क्ति सफलतापूर्वक आयात भयो (${resultSummary.skippedRows.length} छोडियो)।`
              )}
            </p>
            {resultSummary.skippedRows.length > 0 && (
              <div className="max-h-32 overflow-y-auto space-y-1 text-xs text-amber-900 dark:text-amber-200 bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded p-2">
                {resultSummary.skippedRows.map((row) => (
                  <p key={`${row.rowNumber}-${row.identifier}`}>
                    <span className="font-mono font-semibold">#{row.rowNumber} ({row.identifier}):</span> {row.reason}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleRunImport} className="space-y-3">
          <div>
            <label htmlFor="csv-raw-text" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {tx(language, 'CSV Data Preview / Paste', 'CSV डेटा पूर्वावलोकन / पेस्ट गर्नुहोस्')}
            </label>
            <textarea
              id="csv-raw-text"
              rows={7}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={sampleCsv}
              className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              {tx(language, 'Close', 'बन्द गर्नुहोस्')}
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 dark:bg-teal-600 rounded-md hover:bg-teal-800 dark:hover:bg-teal-500"
            >
              {tx(language, 'Import Valid Rows', 'मान्य पङ्क्ति आयात गर्नुहोस्')}
            </button>
          </div>
        </form>
    </Modal>
  );
};
