import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import {
  matchStatementRowsToLedger,
  MatchedStatementRow,
  parseBankStatementCsv,
  STATEMENT_PRESET_META,
  StatementPreset,
} from '../core/bankCsvImport';
import { formatNpr } from '../core/bikramSambat';
import { tx } from '../core/i18n';
import { IMPORT_LIMITS } from '../core/security';
import { BankReconEntry, KoshLedgerState, Language } from '../core/types';
import { Button, DataTable, type DataTableColumn } from './ui';

interface BankCsvReconPanelProps {
  state: KoshLedgerState;
  language: Language;
  onPostBatch: (
    items: Array<{
      dateAd: string;
      channel: BankReconEntry['channel'];
      referenceId: string;
      grossSettlement: number;
      mdrFee: number;
      linkedDocNo?: string;
    }>
  ) => void;
}

const SAMPLE_CSV = `Date,PRN,Description,Gross,MDR,Net
2026-12-17,FP-AUTO-101,INV-2083/84-0001 QR payment,11300.00,113.00,11187.00
2026-12-17,KHL-88201,Counter Khalti settlement,2500.00,25.00,2475.00`;

export const BankCsvReconPanel: React.FC<BankCsvReconPanelProps> = ({
  state,
  language,
  onPostBatch,
}) => {
  const [preset, setPreset] = useState<StatementPreset>('FONEPAY');
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<MatchedStatementRow[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [feeOverrides, setFeeOverrides] = useState<Record<number, string>>({});

  const fallbackDateAd = state.company.activeDateAd ?? new Date().toISOString().slice(0, 10);

  const runParse = (csvText: string, nextPreset: StatementPreset) => {
    setError(null);
    const parsed = parseBankStatementCsv(csvText, nextPreset, fallbackDateAd);
    if (parsed.error) {
      setMatches([]);
      setSelected(new Set());
      setError(parsed.error);
      return;
    }
    const result = matchStatementRowsToLedger(parsed.rows, state);
    setMatches(result);
    const autoPick = new Set<number>();
    result.forEach((m) => {
      if (m.status !== 'DUPLICATE' && m.status !== 'SUGGESTED') autoPick.add(m.row.rowIndex);
    });
    setSelected(autoPick);
    setFeeOverrides({});
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > IMPORT_LIMITS.MAX_CSV_BYTES) {
      setMatches([]);
      setSelected(new Set());
      setError(
        tx(
          language,
          `Statement CSV exceeds ${Math.round(IMPORT_LIMITS.MAX_CSV_BYTES / (1024 * 1024))} MB limit.`,
          'CSV फाइलको आकार सीमा भन्दा ठूलो छ।'
        )
      );
      e.target.value = '';
      return;
    }
    try {
      const text = await file.text();
      runParse(text, preset);
    } catch {
      setError(tx(language, 'Could not read CSV file.', 'CSV फाइल पढ्न सकिएन।'));
    }
    e.target.value = '';
  };

  const toggleRow = (rowIndex: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(rowIndex)) next.delete(rowIndex);
      else next.add(rowIndex);
      return next;
    });
  };

  const summary = useMemo(() => {
    const autoMatched = matches.filter((m) => m.status === 'AUTO_MATCHED').length;
    const review = matches.filter((m) => m.status === 'REVIEW').length;
    const suggested = matches.filter((m) => m.status === 'SUGGESTED').length;
    const duplicates = matches.filter((m) => m.status === 'DUPLICATE').length;
    const selectedCount = matches.filter(
      (m) => m.status !== 'DUPLICATE' && selected.has(m.row.rowIndex)
    ).length;
    return { autoMatched, review, suggested, duplicates, selectedCount };
  }, [matches, selected]);

  const handlePostSelected = () => {
    const items = matches
      .filter((m) => m.status !== 'DUPLICATE' && selected.has(m.row.rowIndex))
      .map((m) => {
        const override = feeOverrides[m.row.rowIndex];
        const mdrFee =
          override !== undefined && override.trim() !== ''
            ? Math.max(0, Number(override) || 0)
            : m.suggestedMdrFee;
        return {
          dateAd: m.row.dateAd,
          channel: m.row.channel,
          referenceId: m.row.referenceId,
          grossSettlement: m.row.grossAmount,
          mdrFee: mdrFee >= m.row.grossAmount ? 0 : mdrFee,
          linkedDocNo: m.matchedDocNo,
        };
      });
    if (items.length === 0) return;
    onPostBatch(items);
    setMatches([]);
    setSelected(new Set());
    setFeeOverrides({});
  };

  const columns: DataTableColumn<MatchedStatementRow>[] = [
    {
      key: 'pick',
      header: tx(language, 'Pick', 'छान्नु'),
      cell: (m) => (
        <input
          type="checkbox"
          disabled={m.status === 'DUPLICATE'}
          checked={selected.has(m.row.rowIndex) && m.status !== 'DUPLICATE'}
          onChange={() => toggleRow(m.row.rowIndex)}
          aria-label={`Select statement row ${m.row.referenceId}`}
        />
      ),
    },
    {
      key: 'ref',
      header: tx(language, 'Reference & Date', 'सन्दर्भ र मिति'),
      primary: true,
      cell: (m) => (
        <div>
          <p className="font-mono font-medium text-slate-900">{m.row.referenceId}</p>
          <p className="text-xs text-slate-500">
            {m.row.dateAd} {m.row.description ? `· ${m.row.description}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'match',
      header: tx(language, 'Match Status', 'मिलान अवस्था'),
      cell: (m) => (
        <div>
          <p
            className={`text-xs font-medium ${
              m.status === 'AUTO_MATCHED'
                ? 'text-emerald-700'
                : m.status === 'REVIEW'
                  ? 'text-amber-700'
                  : m.status === 'SUGGESTED'
                    ? 'text-sky-700'
                    : m.status === 'DUPLICATE'
                      ? 'text-slate-400'
                      : 'text-slate-700'
            }`}
          >
            {m.status === 'AUTO_MATCHED'
              ? tx(
                  language,
                  m.prnExactMatch
                    ? `PRN Exact Match (${m.confidence}%)`
                    : `Auto-Matched (${m.confidence}%)`,
                  m.prnExactMatch
                    ? `PRN ठ्याक्कै मिल्यो (${m.confidence}%)`
                    : `स्वतः मिल्यो (${m.confidence}%)`
                )
              : m.status === 'REVIEW'
                ? tx(language, `Review (${m.confidence}%)`, `जाँच (${m.confidence}%)`)
                : m.status === 'SUGGESTED'
                  ? tx(language, `Suggested (${m.confidence}%)`, `सुझाव (${m.confidence}%)`)
                  : m.status === 'DUPLICATE'
                    ? tx(language, 'Already Reconciled', 'पहिले मिलान भएको')
                    : tx(language, 'Standalone', 'स्वतन्त्र')}
          </p>
          <p className="text-xs text-slate-500">
            {m.matchedDocNo ? `${m.matchedDocNo} · ` : ''}
            {m.reason}
          </p>
        </div>
      ),
    },
    {
      key: 'gross',
      header: tx(language, 'Gross', 'कुल'),
      align: 'right',
      numeric: true,
      cell: (m) => formatNpr(m.row.grossAmount),
    },
    {
      key: 'mdr',
      header: tx(language, 'MDR Fee', 'MDR शुल्क'),
      align: 'right',
      numeric: true,
      cell: (m) => (
        <input
          type="number"
          step="0.01"
          min={0}
          disabled={m.status === 'DUPLICATE'}
          value={feeOverrides[m.row.rowIndex] ?? String(m.suggestedMdrFee)}
          onChange={(e) =>
            setFeeOverrides((prev) => ({ ...prev, [m.row.rowIndex]: e.target.value }))
          }
          aria-label={`MDR fee for ${m.row.referenceId}`}
          className="w-24 text-right font-mono text-xs px-2 py-1 border border-slate-300 rounded disabled:bg-slate-50"
        />
      ),
    },
  ];

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            {tx(
              language,
              'Auto Bank & Wallet CSV Reconciliation',
              'बैंक र वालेट CSV स्वतः मिलान'
            )}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {tx(
              language,
              'Supports Fonepay, eSewa, Khalti, IME Pay, connectIPS, Nabil, NIC Asia & Global IME. Matching PRN rows verify invoices as Statement Matched.',
              'Fonepay, eSewa, Khalti, IME Pay, connectIPS, Nabil, NIC Asia र Global IME समर्थन गर्दछ। मिल्ने PRN बिलहरू स्टेटमेन्ट मिलान हुन्छन्।'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => runParse(SAMPLE_CSV, preset)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:underline"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'Load Sample Preview', 'नमुना CSV हेर्नुहोस्')}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div>
          <label htmlFor="csv-preset" className="sr-only">
            {tx(language, 'Statement provider preset', 'प्रदायक')}
          </label>
          <select
            id="csv-preset"
            value={preset}
            onChange={(e) => setPreset(e.target.value as StatementPreset)}
            className="h-11 px-3 text-xs border border-slate-300 rounded-md bg-white"
          >
            {STATEMENT_PRESET_META.map((meta) => (
              <option key={meta.code} value={meta.code}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>

        <label className="inline-flex items-center gap-2 h-11 px-4 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-md cursor-pointer hover:bg-slate-100">
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{tx(language, 'Choose Statement CSV', 'CSV फाइल छान्नुहोस्')}</span>
          <input type="file" accept=".csv,text/csv" onChange={handleFile} className="sr-only" />
        </label>

        {matches.length > 0 && (
          <Button
            size="md"
            variant="primary"
            disabled={summary.selectedCount === 0}
            onClick={handlePostSelected}
          >
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            {tx(
              language,
              `Post ${summary.selectedCount} Reconciled`,
              `${summary.selectedCount} मिलान पोस्ट`
            )}
          </Button>
        )}
      </div>

      {error && <p className="text-xs text-rose-700">{error}</p>}

      {matches.length > 0 && (
        <div className="space-y-3">
          <p className="text-xs text-slate-600 font-mono tabular-nums">
            {tx(language, 'Auto-matched:', 'स्वतः मिलान:')} {summary.autoMatched} ·{' '}
            {tx(language, 'Review:', 'जाँच:')} {summary.review} ·{' '}
            {tx(language, 'Suggested:', 'सुझाव:')} {summary.suggested} ·{' '}
            {tx(language, 'Duplicates skipped:', 'दोहोरिएका:')} {summary.duplicates}
          </p>
          <DataTable
            columns={columns}
            rows={matches}
            rowKey={(m) => `${m.row.rowIndex}-${m.row.referenceId}`}
            caption={tx(language, 'Parsed bank statement rows', 'बैंक स्टेटमेन्ट विवरण')}
          />
        </div>
      )}
    </section>
  );
};
