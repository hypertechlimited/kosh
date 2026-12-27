import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import {
  mapCustomParserCandidatesToStatementRows,
  matchStatementRowsToLedger,
  MatchedStatementRow,
  parseBankStatementCsv,
  STATEMENT_PRESET_META,
  StatementPreset,
} from '../core/bankCsvImport';
import { formatNpr, resolveActiveDateAd } from '../core/bikramSambat';
import { tx } from '../core/i18n';
import { fromPaisa, parseStrictAmount, toPaisa } from '../core/money';
import { getSavedCustomBankParsers } from '../core/plugins/harness';
import { runSandboxedBankParserSpec } from '../core/plugins/workerSandbox';
import { IMPORT_LIMITS } from '../core/security';
import { BankReconEntry, KoshLedgerState, Language } from '../core/types';
import { Button, DataTable, SegmentedTabs, type DataTableColumn } from './ui';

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

type ReconFilter = 'all' | 'exceptions' | 'matched' | 'duplicates';

const SAMPLE_CSV = `Date,PRN,Description,Gross,MDR,Net
2026-12-17,FP-AUTO-101,INV-2083/84-0001 QR payment,11300.00,113.00,11187.00
2026-12-17,KHL-88201,Counter Khalti settlement,2500.00,25.00,2475.00`;

export const BankCsvReconPanel: React.FC<BankCsvReconPanelProps> = ({
  state,
  language,
  onPostBatch,
}) => {
  const savedCustomParsers = useMemo(
    () => getSavedCustomBankParsers(state.company),
    [state.company]
  );
  const [preset, setPreset] = useState<string>('FONEPAY');
  const [filter, setFilter] = useState<ReconFilter>('all');
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<MatchedStatementRow[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [feeOverrides, setFeeOverrides] = useState<Record<number, string>>({});

  const fallbackDateAd = resolveActiveDateAd(state.company.activeDateAd);

  const applyMatchResult = (rows: ReturnType<typeof parseBankStatementCsv>['rows']) => {
    const result = matchStatementRowsToLedger(rows, state);
    setMatches(result);
    const hasExceptions = result.some(
      (m) => m.status === 'REVIEW' || m.status === 'SUGGESTED' || m.status === 'UNMATCHED'
    );
    setFilter(hasExceptions ? 'exceptions' : 'all');
    const autoPick = new Set<number>();
    result.forEach((m) => {
      if (m.status !== 'DUPLICATE' && m.status !== 'SUGGESTED') autoPick.add(m.row.rowIndex);
    });
    setSelected(autoPick);
    setFeeOverrides({});
  };

  const runParse = async (csvText: string, nextPreset: string) => {
    setError(null);
    if (nextPreset.startsWith('custom:')) {
      const parserId = nextPreset.slice('custom:'.length);
      const spec = savedCustomParsers.find((p) => p.id === parserId);
      if (!spec) {
        setMatches([]);
        setSelected(new Set());
        setError(tx(language, 'Selected custom bank parser was not found.', 'छानिएको कस्टम पार्सर भेटिएन।'));
        return;
      }
      const res = await runSandboxedBankParserSpec(spec, csvText);
      if (res.error) {
        setMatches([]);
        setSelected(new Set());
        setError(res.error);
        return;
      }
      const mapped = mapCustomParserCandidatesToStatementRows(res.rows, fallbackDateAd);
      if (mapped.length === 0) {
        setMatches([]);
        setSelected(new Set());
        setError(
          tx(
            language,
            res.rejectedCount > 0
              ? `No valid credit rows found (${res.rejectedCount} malformed row(s) rejected).`
              : 'No positive credit/settlement rows found for this custom parser.',
            'यस कस्टम पार्सरका लागि मान्य जम्मा विवरण भेटिएन।'
          )
        );
        return;
      }
      if (res.rejectedCount > 0) {
        setError(
          tx(
            language,
            `Skipped ${res.rejectedCount} malformed row(s) safely during sandboxed parsing.`,
            `${res.rejectedCount} अमान्य हरफ सुरक्षित रूपमा छोडियो।`
          )
        );
      }
      applyMatchResult(mapped);
      return;
    }

    const parsed = parseBankStatementCsv(csvText, nextPreset as StatementPreset, fallbackDateAd);
    if (parsed.error) {
      setMatches([]);
      setSelected(new Set());
      setError(parsed.error);
      return;
    }
    applyMatchResult(parsed.rows);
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
      await runParse(text, preset);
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

  const feeValidation = useMemo(() => {
    const invalidRows = new Set<number>();
    const resolvedFee = new Map<number, number>();
    for (const m of matches) {
      const raw = feeOverrides[m.row.rowIndex];
      if (raw === undefined || raw.trim() === '') {
        resolvedFee.set(m.row.rowIndex, m.suggestedMdrFee);
        continue;
      }
      const check = parseStrictAmount(raw, { label: 'MDR fee', allowEmpty: false });
      if (!check.ok || check.value >= m.row.grossAmount) {
        invalidRows.add(m.row.rowIndex);
      } else {
        resolvedFee.set(m.row.rowIndex, check.value);
      }
    }
    return { invalidRows, resolvedFee };
  }, [matches, feeOverrides]);

  const summary = useMemo(() => {
    const autoMatched = matches.filter((m) => m.status === 'AUTO_MATCHED').length;
    const exceptions = matches.filter(
      (m) => m.status === 'REVIEW' || m.status === 'SUGGESTED' || m.status === 'UNMATCHED'
    ).length;
    const duplicates = matches.filter((m) => m.status === 'DUPLICATE').length;
    let grossPaisa = 0;
    let mdrPaisa = 0;
    let selectedCount = 0;
    let selectedHasInvalidFee = false;

    for (const m of matches) {
      if (m.status === 'DUPLICATE' || !selected.has(m.row.rowIndex)) continue;
      selectedCount += 1;
      grossPaisa += toPaisa(m.row.grossAmount);
      if (feeValidation.invalidRows.has(m.row.rowIndex)) {
        selectedHasInvalidFee = true;
      } else {
        mdrPaisa += toPaisa(feeValidation.resolvedFee.get(m.row.rowIndex) ?? m.suggestedMdrFee);
      }
    }
    return {
      autoMatched,
      exceptions,
      duplicates,
      selectedCount,
      selectedHasInvalidFee,
      selectedGross: fromPaisa(grossPaisa),
      selectedMdr: fromPaisa(mdrPaisa),
      selectedNet: fromPaisa(grossPaisa - mdrPaisa),
    };
  }, [matches, selected, feeValidation]);

  const visibleMatches = useMemo(() => {
    if (filter === 'exceptions') {
      return matches.filter(
        (m) => m.status === 'REVIEW' || m.status === 'SUGGESTED' || m.status === 'UNMATCHED'
      );
    }
    if (filter === 'matched') {
      return matches.filter((m) => m.status === 'AUTO_MATCHED');
    }
    if (filter === 'duplicates') {
      return matches.filter((m) => m.status === 'DUPLICATE');
    }
    return matches;
  }, [matches, filter]);

  const handlePostSelected = () => {
    if (summary.selectedHasInvalidFee) {
      setError(
        tx(
          language,
          'Fix invalid MDR fee overrides (must be a non-negative number less than gross settlement) before posting.',
          'पोस्ट गर्नुअघि अमान्य MDR शुल्क सच्याउनुहोस्।'
        )
      );
      return;
    }
    setError(null);
    const items = matches
      .filter((m) => m.status !== 'DUPLICATE' && selected.has(m.row.rowIndex))
      .map((m) => ({
        dateAd: m.row.dateAd,
        channel: m.row.channel,
        referenceId: m.row.referenceId,
        grossSettlement: m.row.grossAmount,
        mdrFee: feeValidation.resolvedFee.get(m.row.rowIndex) ?? m.suggestedMdrFee,
        linkedDocNo: m.matchedDocNo,
      }));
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
          <p className="font-mono font-medium text-slate-900 dark:text-slate-100">{m.row.referenceId}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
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
                ? 'text-emerald-700 dark:text-emerald-400'
                : m.status === 'REVIEW'
                  ? 'text-amber-700 dark:text-amber-400'
                  : m.status === 'SUGGESTED'
                    ? 'text-teal-700 dark:text-teal-400'
                    : m.status === 'DUPLICATE'
                      ? 'text-slate-400 dark:text-slate-500'
                      : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            {m.status === 'AUTO_MATCHED'
              ? tx(
                  language,
                  m.prnExactMatch ? `PRN Exact (${m.confidence}%)` : `Auto-Matched (${m.confidence}%)`,
                  m.prnExactMatch ? `PRN मिल्यो (${m.confidence}%)` : `स्वतः मिल्यो (${m.confidence}%)`
                )
              : m.status === 'REVIEW'
                ? tx(language, `Review (${m.confidence}%)`, `जाँच (${m.confidence}%)`)
                : m.status === 'SUGGESTED'
                  ? tx(language, `Suggested (${m.confidence}%)`, `सुझाव (${m.confidence}%)`)
                  : m.status === 'DUPLICATE'
                    ? tx(language, 'Already Reconciled', 'पहिले मिलान भएको')
                    : tx(language, 'Standalone', 'स्वतन्त्र')}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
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
      cell: (m) => formatNpr(m.row.grossAmount, true, language),
    },
    {
      key: 'mdr',
      header: tx(language, 'MDR Fee', 'MDR शुल्क'),
      align: 'right',
      numeric: true,
      cell: (m) => {
        const isInvalid = feeValidation.invalidRows.has(m.row.rowIndex);
        return (
          <input
            type="text"
            inputMode="decimal"
            disabled={m.status === 'DUPLICATE'}
            aria-invalid={isInvalid}
            value={feeOverrides[m.row.rowIndex] ?? String(m.suggestedMdrFee)}
            onChange={(e) => {
              setError(null);
              setFeeOverrides((prev) => ({ ...prev, [m.row.rowIndex]: e.target.value }));
            }}
            aria-label={`MDR fee for ${m.row.referenceId}`}
            className={`w-24 text-right font-mono tabular-nums text-xs px-2 py-1 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border rounded disabled:bg-slate-50 dark:disabled:bg-slate-800 ${
              isInvalid ? 'border-rose-500 bg-rose-50/40 dark:bg-rose-950/30' : 'border-slate-300 dark:border-slate-700'
            }`}
          />
        );
      },
    },
  ];

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {tx(
              language,
              'Exception-First Bank & Wallet Reconciliation',
              'बैंक र वालेट CSV स्वतः मिलान'
            )}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tx(
              language,
              'Exceptions surface first. Matching PRN rows verify invoices as Statement Matched with strict MDR fee validation.',
              'पहिले जाँच गर्नुपर्ने विवरण देखिन्छ। मिल्ने PRN बिलहरू स्टेटमेन्ट मिलान हुन्छन्।'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => runParse(SAMPLE_CSV, preset)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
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
            onChange={(e) => setPreset(e.target.value)}
            className="h-11 px-3 text-xs border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          >
            {STATEMENT_PRESET_META.map((meta) => (
              <option key={meta.code} value={meta.code}>
                {meta.label}
              </option>
            ))}
            {savedCustomParsers.map((cp) => (
              <option key={`custom:${cp.id}`} value={`custom:${cp.id}`}>
                {cp.name} ({tx(language, 'Custom Plug', 'कस्टम प्लग')})
              </option>
            ))}
          </select>
        </div>

        <label className="inline-flex items-center gap-2 h-11 px-4 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{tx(language, 'Choose Statement CSV', 'CSV फाइल छान्नुहोस्')}</span>
          <input type="file" accept=".csv,text/csv" onChange={handleFile} className="sr-only" />
        </label>

        {matches.length > 0 && (
          <Button
            size="md"
            variant="primary"
            disabled={summary.selectedCount === 0 || summary.selectedHasInvalidFee}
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

      {error && (
        <p role="alert" className="text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded px-3 py-2">
          {error}
        </p>
      )}

      {matches.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedTabs
              value={filter}
              onChange={setFilter}
              ariaLabel={tx(language, 'Filter reconciliation rows', 'मिलान विवरण छान्नुहोस्')}
              items={[
                { id: 'all', label: tx(language, `All (${matches.length})`, `सबै (${matches.length})`) },
                { id: 'exceptions', label: tx(language, `Exceptions (${summary.exceptions})`, `जाँच (${summary.exceptions})`) },
                { id: 'matched', label: tx(language, `Matched (${summary.autoMatched})`, `मिलेका (${summary.autoMatched})`) },
                { id: 'duplicates', label: tx(language, `Duplicates (${summary.duplicates})`, `दोहोरिएका (${summary.duplicates})`) },
              ]}
            />
            <p className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              {tx(language, 'Selected Net:', 'छानिएको खुद:')} {formatNpr(summary.selectedNet, true, language)} ({tx(language, 'MDR', 'MDR')} {formatNpr(summary.selectedMdr, true, language)})
            </p>
          </div>
          <DataTable
            columns={columns}
            rows={visibleMatches}
            rowKey={(m) => `${m.row.rowIndex}-${m.row.referenceId}`}
            emptyTitle={tx(language, 'No statement rows in this filter.', 'यस फिल्टरमा कुनै विवरण भेटिएन।')}
            caption={tx(language, 'Parsed bank statement rows', 'बैंक स्टेटमेन्ट विवरण')}
          />
        </div>
      )}
    </section>
  );
};
