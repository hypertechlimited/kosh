import React, { useMemo, useState } from 'react';
import { BriefcaseBusiness, Plus } from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import type {
  DailyServiceRecord,
  DailyVerticalKind,
  DailyVerticalStatus,
  Language,
} from '../../core/types';
import {
  ALL_DAILY_VERTICAL_KINDS,
  computeDairyRatePerLiter,
  DAILY_VERTICAL_META,
  summarizeDailyVerticals,
  type RecordDailyVerticalInput,
} from '../../core/verticals/dailyVerticalsEngine';
import {
  Button,
  DataTable,
  SelectField,
  StatusLabel,
  TextField,
  type DataTableColumn,
} from '../ui';

interface DailyServicesPanelProps {
  records: readonly DailyServiceRecord[];
  language: Language;
  readOnly: boolean;
  onRecordEntry: (input: RecordDailyVerticalInput) => void;
  onUpdateStatus: (input: { recordId: string; status: DailyVerticalStatus }) => void;
}

function nextStatus(status: DailyVerticalStatus): DailyVerticalStatus | null {
  if (status === 'OPEN') return 'IN_PROGRESS';
  if (status === 'IN_PROGRESS') return 'COMPLETED';
  if (status === 'COMPLETED') return 'SETTLED';
  return null;
}

export const DailyServicesPanel: React.FC<DailyServicesPanelProps> = ({
  records,
  language,
  readOnly,
  onRecordEntry,
  onUpdateStatus,
}) => {
  const [kind, setKind] = useState<DailyVerticalKind>('DAIRY_COLLECTION');
  const [filterKind, setFilterKind] = useState<'ALL' | DailyVerticalKind>('ALL');
  const [party, setParty] = useState('');
  const [subject, setSubject] = useState('');
  const [qty, setQty] = useState('10');
  const [rate, setRate] = useState('');
  const [metricA, setMetricA] = useState('');
  const [metricB, setMetricB] = useState('');
  const [referenceCode, setReferenceCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const meta = DAILY_VERTICAL_META[kind];
  const summary = useMemo(() => summarizeDailyVerticals(records), [records]);

  const filtered = useMemo(
    () => (filterKind === 'ALL' ? [...records] : records.filter((r) => r.kind === filterKind)),
    [records, filterKind]
  );

  const liveDairyRate =
    kind === 'DAIRY_COLLECTION' && metricA && metricB
      ? computeDairyRatePerLiter(Number(metricA), Number(metricB))
      : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      onRecordEntry({
        kind,
        partyOrCustomer: party,
        subject,
        quantity: Number(qty),
        unit: meta.defaultUnit,
        unitRate: Number(rate) || 0,
        referenceCode: referenceCode || undefined,
        metricA: metricA.trim() !== '' ? Number(metricA) : undefined,
        metricB: metricB.trim() !== '' ? Number(metricB) : undefined,
      });
      setParty('');
      setSubject('');
      setRate('');
      setMetricA('');
      setMetricB('');
      setReferenceCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save entry.');
    }
  };

  const columns: DataTableColumn<DailyServiceRecord>[] = [
    {
      key: 'rec',
      header: tx(language, 'Record', 'अभिलेख'),
      primary: true,
      cell: (r) => (
        <div className="space-y-0.5">
          <div className="font-mono font-semibold text-ink-primary">{r.recordNo} · {r.partyOrCustomer}</div>
          <div className="text-xs text-ink-muted">
            {DAILY_VERTICAL_META[r.kind].labelEn} · {r.subject}
          </div>
        </div>
      ),
    },
    {
      key: 'qty',
      header: tx(language, 'Qty', 'परिमाण'),
      align: 'right',
      numeric: true,
      cell: (r) => `${r.quantity} ${r.unit}`,
    },
    {
      key: 'amt',
      header: tx(language, 'Amount NPR', 'रकम'),
      align: 'right',
      numeric: true,
      cell: (r) => formatNpr(r.amount),
    },
    {
      key: 'status',
      header: tx(language, 'Status', 'स्थिति'),
      cell: (r) => (
        <StatusLabel
          tone={r.status === 'SETTLED' ? 'positive' : r.status === 'COMPLETED' ? 'neutral' : 'caution'}
          showIcon={false}
        >
          {r.status}
        </StatusLabel>
      ),
    },
    {
      key: 'act',
      header: tx(language, 'Next', 'अर्को चरण'),
      align: 'right',
      cell: (r) => {
        const next = nextStatus(r.status);
        if (readOnly || !next) return <span className="text-xs text-ink-muted">{r.dateBs}</span>;
        return (
          <Button size="xs" variant="secondary" onClick={() => onUpdateStatus({ recordId: r.id, status: next })}>
            {next}
          </Button>
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-lg border border-border-hairline bg-surface-panel p-4">
          <p className="text-xs text-ink-muted">{tx(language, 'Total Daily Entries', 'कुल दैनिक अभिलेख')}</p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-ink-primary">{summary.totalCount}</p>
        </div>
        <div className="rounded-lg border border-border-hairline bg-surface-panel p-4">
          <p className="text-xs text-ink-muted">{tx(language, 'Open / In Progress', 'सक्रिय / जारी')}</p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-ink-primary">{summary.openCount}</p>
        </div>
        <div className="rounded-lg border border-border-hairline bg-surface-panel p-4">
          <p className="text-xs text-ink-muted">{tx(language, 'Total Value', 'कुल मूल्य')}</p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-ink-primary">{formatNpr(summary.totalAmount)}</p>
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-md border border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-800 px-3 py-2 text-xs text-status-critical">
          {error}
        </div>
      ) : null}

      {!readOnly ? (
        <form onSubmit={handleSubmit} className="rounded-lg border border-border-hairline bg-surface-panel p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink-primary flex items-center gap-2">
              <BriefcaseBusiness className="w-4 h-4 text-ink-muted" aria-hidden="true" />
              {tx(language, 'Record Daily Life Service Entry', 'दैनिक सेवा अभिलेख दर्ता')}
            </h3>
            {liveDairyRate !== null ? (
              <span className="text-xs font-mono tabular-nums text-status-positive">
                {tx(language, 'Auto rate:', 'स्वतः दर:')} {formatNpr(liveDairyRate)} / L
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <SelectField label={tx(language, 'Service Vertical', 'सेवा प्रकार')} value={kind} onChange={(e) => setKind(e.target.value as DailyVerticalKind)}>
              {ALL_DAILY_VERTICAL_KINDS.map((k) => (
                <option key={k} value={k}>
                  {tx(language, DAILY_VERTICAL_META[k].labelEn, DAILY_VERTICAL_META[k].labelNe)}
                </option>
              ))}
            </SelectField>
            <TextField label={meta.partyLabelEn} value={party} onChange={(e) => setParty(e.target.value)} required />
            <TextField wrapperClassName="sm:col-span-2" label={meta.subjectLabelEn} value={subject} onChange={(e) => setSubject(e.target.value)} required />
            <TextField label={`${tx(language, 'Quantity', 'परिमाण')} (${meta.defaultUnit})`} type="number" step="0.01" value={qty} onChange={(e) => setQty(e.target.value)} required />
            <TextField
              label={tx(language, 'Unit Rate (NPR, 0=auto for dairy)', 'दर (डेरीमा ०=स्वतः)')}
              type="number"
              step="0.01"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
            {meta.metricALabelEn ? (
              <TextField label={meta.metricALabelEn} type="number" step="0.01" value={metricA} onChange={(e) => setMetricA(e.target.value)} />
            ) : (
              <TextField label={tx(language, 'Reference Code (opt)', 'सन्दर्भ कोड')} value={referenceCode} onChange={(e) => setReferenceCode(e.target.value)} />
            )}
            {meta.metricBLabelEn ? (
              <TextField label={meta.metricBLabelEn} type="number" step="0.01" value={metricB} onChange={(e) => setMetricB(e.target.value)} />
            ) : null}
          </div>
          <div className="flex justify-end">
            <Button type="submit" size="sm">
              <Plus className="w-4 h-4" aria-hidden="true" />
              {tx(language, 'Save Entry', 'अभिलेख राख्नुहोस्')}
            </Button>
          </div>
        </form>
      ) : null}

      <div className="max-w-xs">
        <SelectField label={tx(language, 'Filter by vertical', 'प्रकार अनुसार छान्नुहोस्')} value={filterKind} onChange={(e) => setFilterKind(e.target.value as 'ALL' | DailyVerticalKind)}>
          <option value="ALL">{tx(language, 'All 7 Daily Services', 'सबै ७ दैनिक सेवा')}</option>
          {ALL_DAILY_VERTICAL_KINDS.map((k) => (
            <option key={k} value={k}>
              {tx(language, DAILY_VERTICAL_META[k].labelEn, DAILY_VERTICAL_META[k].labelNe)} ({summary.byKind[k].count})
            </option>
          ))}
        </SelectField>
      </div>

      <div className="rounded-lg border border-border-hairline bg-surface-panel overflow-hidden">
        <DataTable
          columns={columns}
          rows={filtered}
          rowKey={(r) => r.id}
          emptyTitle={tx(language, 'No service records yet', 'कुनै सेवा अभिलेख छैन')}
          emptyDescription={tx(language, 'Log dairy Fat/SNF slips, auto workshop job cards, clinic tokens, hotel folios, bakery batches, school fees, or salon bookings.', 'डेरी, वर्कसप, क्लिनिक, होटल, बेकरी, विद्यालय वा सैलुनको दैनिक अभिलेख राख्नुहोस्।')}
        />
      </div>
    </div>
  );
};
