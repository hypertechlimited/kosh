import React, { useMemo, useState } from 'react';
import { CheckCircle2, Columns3, FileSpreadsheet, Upload } from 'lucide-react';
import {
  autoDetectBankCsvConfig,
  ColumnMappingOverride,
  mapCustomParserCandidatesToStatementRows,
  matchStatementRowsToLedger,
  MatchedStatementRow,
  parseBankStatementCsv,
  ReconMatchTargetType,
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
import { Button, DataTable, SegmentedTabs, SelectField, StatusLabel, TextField, type DataTableColumn } from './ui';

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
      matchTargetType?: ReconMatchTargetType;
      matchedPartyId?: string;
      matchedJournalVoucherNo?: string;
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
  const [lastCsvText, setLastCsvText] = useState<string>('');
  const [detectedHeaders, setDetectedHeaders] = useState<string[]>([]);
  const [detectedPresetLabel, setDetectedPresetLabel] = useState<string>('');
  const [showMapper, setShowMapper] = useState(false);
  const [includeDebits, setIncludeDebits] = useState(false);
  const [columnMapping, setColumnMapping] = useState<ColumnMappingOverride>({});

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

  const runParse = async (
    csvText: string,
    nextPreset: string,
    opts?: { mapping?: ColumnMappingOverride; withDebits?: boolean; skipAutoDetect?: boolean }
  ) => {
    setError(null);
    setLastCsvText(csvText);

    if (nextPreset.startsWith('custom:')) {
      setDetectedPresetLabel('');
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

    let effectivePreset = nextPreset as StatementPreset;
    let effectiveMapping = opts?.mapping ?? columnMapping;
    if (!opts?.skipAutoDetect) {
      const detected = autoDetectBankCsvConfig(csvText);
      effectivePreset = detected.preset;
      setPreset(detected.preset);
      setDetectedHeaders(detected.headers);
      effectiveMapping = detected.mapping;
      setColumnMapping(detected.mapping);
      const meta = STATEMENT_PRESET_META.find((p) => p.code === detected.preset);
      setDetectedPresetLabel(meta?.label ?? detected.preset);
    }

    const parsed = parseBankStatementCsv(csvText, effectivePreset, fallbackDateAd, {
      columnMapping: effectiveMapping,
      includeDebits: opts?.withDebits ?? includeDebits,
    });
    if (parsed.headers.length > 0) {
      setDetectedHeaders(parsed.headers);
    }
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
      await runParse(text, preset, { skipAutoDetect: preset.startsWith('custom:') });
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
        matchTargetType: m.matchTargetType,
        matchedPartyId: m.matchedPartyId,
        matchedJournalVoucherNo: m.matchedJournalVoucherNo,
      }));
    if (items.length === 0) return;
    onPostBatch(items);
    setMatches([]);
    setSelected(new Set());
    setFeeOverrides({});
    setLastCsvText('');
    setDetectedPresetLabel('');
    setShowMapper(false);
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
          <p className="font-mono font-medium text-ink-primary">{m.row.referenceId}</p>
          <p className="text-xs text-ink-muted">
            {m.row.dateAd} {m.row.description ? `· ${m.row.description}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'match',
      header: tx(language, '3-Way Match', 'तीन-तर्फी मिलान'),
      cell: (m) => {
        const targetTone =
          m.matchTargetType === 'INVOICE'
            ? 'positive'
            : m.matchTargetType === 'UDHARO_PARTY'
              ? 'caution'
              : m.matchTargetType === 'JOURNAL_ENTRY'
                ? 'neutral'
                : 'neutral';
        const targetLabel =
          m.matchTargetType === 'INVOICE'
            ? tx(language, 'Invoice', 'बीजक')
            : m.matchTargetType === 'UDHARO_PARTY'
              ? tx(language, 'Udharo Party', 'उधारो असामी')
              : m.matchTargetType === 'JOURNAL_ENTRY'
                ? tx(language, 'Journal', 'भौचर')
                : tx(language, 'Standalone', 'स्वतन्त्र');
        return (
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusLabel tone={targetTone}>{targetLabel}</StatusLabel>
              <span
                className={`text-xs font-medium ${
                  m.status === 'AUTO_MATCHED'
                    ? 'text-status-positive'
                    : m.status === 'REVIEW'
                      ? 'text-status-caution'
                      : m.status === 'SUGGESTED'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : m.status === 'DUPLICATE'
                          ? 'text-ink-muted'
                          : 'text-ink-secondary'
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
                        : tx(language, 'Unmatched', 'नमिलेको')}
              </span>
            </div>
            <p className="text-xs text-ink-muted">
              {m.matchedDocNo ? `${m.matchedDocNo} · ` : ''}
              {m.matchedPartyName ? `${m.matchedPartyName} · ` : ''}
              {m.matchedJournalVoucherNo ? `${m.matchedJournalVoucherNo} · ` : ''}
              {m.reason}
            </p>
          </div>
        );
      },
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
          <TextField
            id={`mdr-override-${m.row.rowIndex}`}
            label={`MDR fee for ${m.row.referenceId}`}
            hideLabel
            wrapperClassName="w-24 ml-auto"
            type="text"
            inputMode="decimal"
            disabled={m.status === 'DUPLICATE'}
            aria-invalid={isInvalid}
            value={feeOverrides[m.row.rowIndex] ?? String(m.suggestedMdrFee)}
            onChange={(e) => {
              setError(null);
              setFeeOverrides((prev) => ({ ...prev, [m.row.rowIndex]: e.target.value }));
            }}
            className={`min-h-8 px-2 py-1 text-right font-mono tabular-nums text-xs ${
              isInvalid ? 'border-rose-500 bg-rose-50/40 dark:bg-rose-950/30' : ''
            }`}
          />
        );
      },
    },
  ];

  return (
    <section className="bg-surface-panel border border-border-hairline rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-ink-primary">
            {tx(
              language,
              'Exception-First Bank & Wallet Reconciliation',
              'बैंक र वालेट CSV स्वतः मिलान'
            )}
          </h3>
          <p className="text-xs text-ink-muted mt-0.5">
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
          className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'Load Sample Preview', 'नमुना CSV हेर्नुहोस्')}
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-52">
          <SelectField
            id="csv-preset"
            label={tx(language, 'Statement provider preset', 'प्रदायक')}
            value={preset}
            onChange={(e) => {
              const next = e.target.value;
              setPreset(next);
              if (lastCsvText) {
                void runParse(lastCsvText, next, { skipAutoDetect: true });
              }
            }}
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
          </SelectField>
        </div>

        <label className="inline-flex items-center gap-2 h-11 px-4 text-xs font-medium text-ink-secondary bg-surface-muted border border-border-strong rounded-md cursor-pointer hover:bg-surface-muted">
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{tx(language, 'Choose Statement CSV', 'CSV फाइल छान्नुहोस्')}</span>
          <input type="file" accept=".csv,text/csv" onChange={handleFile} className="sr-only" />
        </label>

        {detectedHeaders.length > 0 && (
          <Button
            size="md"
            variant={showMapper ? 'subtle' : 'secondary'}
            onClick={() => setShowMapper((v) => !v)}
          >
            <Columns3 className="w-4 h-4" aria-hidden="true" />
            {tx(language, 'Map CSV Columns', 'स्तम्भ मिलाउनुहोस्')}
          </Button>
        )}

        <Button
          size="md"
          variant={includeDebits ? 'subtle' : 'ghost'}
          onClick={() => {
            const next = !includeDebits;
            setIncludeDebits(next);
            if (lastCsvText) {
              void runParse(lastCsvText, preset, { withDebits: next, skipAutoDetect: true });
            }
          }}
        >
          {includeDebits
            ? tx(language, 'Debits: Included', 'खर्च: समावेश')
            : tx(language, 'Credits Only', 'जम्मा मात्र')}
        </Button>

        {detectedPresetLabel && (
          <StatusLabel tone="positive">
            {tx(language, `Auto: ${detectedPresetLabel}`, `स्वतः पहिचान: ${detectedPresetLabel}`)}
          </StatusLabel>
        )}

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

      {showMapper && detectedHeaders.length > 0 && (
        <div className="bg-surface-muted/60 border border-border-hairline rounded-lg p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-ink-primary">
              {tx(language, 'Override Statement CSV Column Mapping', 'बैंक स्टेटमेन्ट स्तम्भ मिलान')}
            </p>
            <Button
              size="xs"
              variant="primary"
              onClick={() => {
                if (lastCsvText) {
                  void runParse(lastCsvText, preset, {
                    mapping: columnMapping,
                    withDebits: includeDebits,
                    skipAutoDetect: true,
                  });
                }
              }}
            >
              {tx(language, 'Apply Mapping', 'लागू गर्नुहोस्')}
            </Button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {(
              [
                { key: 'dateColumn', label: tx(language, 'Date Column', 'मिति स्तम्भ') },
                { key: 'referenceColumn', label: tx(language, 'Reference / PRN', 'सन्दर्भ / PRN') },
                { key: 'descriptionColumn', label: tx(language, 'Description / Remarks', 'विवरण') },
                { key: 'creditColumn', label: tx(language, 'Credit / Deposit', 'जम्मा / आम्दानी') },
                { key: 'debitColumn', label: tx(language, 'Debit / Withdrawal', 'खर्च / निकासी') },
                { key: 'mdrColumn', label: tx(language, 'MDR / Fee', 'MDR शुल्क') },
                { key: 'netColumn', label: tx(language, 'Net Settled', 'खुद जम्मा') },
              ] as Array<{ key: keyof ColumnMappingOverride; label: string }>
            ).map((field) => (
              <SelectField
                key={field.key}
                id={`map-${field.key}`}
                label={field.label}
                value={columnMapping[field.key] ?? ''}
                onChange={(e) =>
                  setColumnMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                }
              >
                <option value="">{tx(language, 'Auto-detect', 'स्वतः पहिचान')}</option>
                {detectedHeaders.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </SelectField>
            ))}
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-status-critical bg-status-critical-soft border border-status-critical-border rounded px-3 py-2">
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
            <p className="text-xs text-ink-secondary font-mono tabular-nums">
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
