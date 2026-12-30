import React, { useMemo, useState } from 'react';
import { PackageSearch, Plus, Search } from 'lucide-react';
import { tx } from '../../core/i18n';
import type { BatchTraceEventType, BatchTraceRecord, Language } from '../../core/types';
import {
  buildBatchLotSummaries,
  type BatchLotSummary,
  type RecordBatchEventInput,
} from '../../core/verticals/batchTraceEngine';
import {
  Button,
  DataTable,
  SelectField,
  StatusLabel,
  TextField,
  type DataTableColumn,
} from '../ui';

interface BatchTraceabilityPanelProps {
  records: readonly BatchTraceRecord[];
  activeDateAd: string;
  language: Language;
  readOnly: boolean;
  onRecordEvent: (input: RecordBatchEventInput) => void;
}

const EVENT_TYPES: BatchTraceEventType[] = [
  'PROCURED',
  'PRODUCED',
  'TRANSFERRED',
  'CONSUMED',
  'SOLD',
  'EXPIRED',
  'WRITTEN_OFF',
];

function bucketTone(bucket: BatchLotSummary['expiryBucket']): 'positive' | 'caution' | 'critical' | 'neutral' {
  if (bucket === 'EXPIRED') return 'critical';
  if (bucket === 'CRITICAL_30D' || bucket === 'WATCH_90D') return 'caution';
  if (bucket === 'HEALTHY') return 'positive';
  return 'neutral';
}

export const BatchTraceabilityPanel: React.FC<BatchTraceabilityPanelProps> = ({
  records,
  activeDateAd,
  language,
  readOnly,
  onRecordEvent,
}) => {
  const [query, setQuery] = useState('');
  const [selectedBatchNo, setSelectedBatchNo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Event form state
  const [batchNo, setBatchNo] = useState('');
  const [sku, setSku] = useState('');
  const [itemName, setItemName] = useState('');
  const [eventType, setEventType] = useState<BatchTraceEventType>('PROCURED');
  const [qty, setQty] = useState('10');
  const [unit, setUnit] = useState('Unit');
  const [expiryDateAd, setExpiryDateAd] = useState('');
  const [sourceOrParty, setSourceOrParty] = useState('');
  const [godownOrLocation, setGodownOrLocation] = useState('');

  const allLots = useMemo(
    () => buildBatchLotSummaries(records, activeDateAd),
    [records, activeDateAd]
  );

  const filteredLots = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allLots;
    return allLots.filter(
      (l) =>
        l.batchNo.toLowerCase().includes(q) ||
        l.sku.toLowerCase().includes(q) ||
        l.itemName.toLowerCase().includes(q) ||
        l.affectedParties.some((p) => p.toLowerCase().includes(q))
    );
  }, [allLots, query]);

  const selectedLot = allLots.find((l) => l.batchNo === selectedBatchNo) ?? null;

  const expiredCount = allLots.filter((l) => l.expiryBucket === 'EXPIRED').length;
  const criticalCount = allLots.filter((l) => l.expiryBucket === 'CRITICAL_30D').length;
  const negCount = allLots.filter((l) => l.balanceQty < 0).length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      onRecordEvent({
        batchNo,
        sku,
        itemName,
        eventType,
        qty: Number(qty),
        unit,
        expiryDateAd: expiryDateAd || undefined,
        sourceOrParty: sourceOrParty || undefined,
        godownOrLocation: godownOrLocation || undefined,
      });
      setQty('10');
      setSourceOrParty('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log batch event.');
    }
  };

  const columns: DataTableColumn<BatchLotSummary>[] = [
    {
      key: 'batch',
      header: tx(language, 'Batch / Item', 'ब्याच / सामान'),
      primary: true,
      cell: (l) => (
        <div className="space-y-0.5">
          <div className="font-mono font-semibold text-ink-primary">{l.batchNo} · {l.itemName}</div>
          <div className="text-xs text-ink-muted">{l.sku} · {l.eventCount} {tx(language, 'event(s)', 'घटना')}</div>
        </div>
      ),
    },
    {
      key: 'bal',
      header: tx(language, 'Balance', 'बाँकी'),
      align: 'right',
      numeric: true,
      cell: (l) => (
        <StatusLabel tone={l.balanceQty < 0 ? 'critical' : 'neutral'} showIcon={false}>
          {l.balanceQty} {l.unit}
        </StatusLabel>
      ),
    },
    {
      key: 'expiry',
      header: tx(language, 'FEFO Status', 'म्याद स्थिति'),
      cell: (l) => (
        <StatusLabel tone={bucketTone(l.expiryBucket)} showIcon={false}>
          {l.expiryDateAd ? `${l.expiryBucket} (${l.expiryDateAd})` : l.expiryBucket}
        </StatusLabel>
      ),
    },
    {
      key: 'parties',
      header: tx(language, 'Parties (Recall)', 'प्रभावित पक्ष'),
      hideOnMobile: true,
      cell: (l) => (l.affectedParties.length > 0 ? l.affectedParties.join(', ') : '—'),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-border-hairline bg-surface-panel p-3.5 sm:p-4">
          <p className="text-xs text-ink-muted">{tx(language, 'Tracked Lots', 'ट्र्याक भएका लट')}</p>
          <p className="mt-1 text-lg sm:text-xl font-semibold font-mono tabular-nums text-ink-primary">{allLots.length}</p>
        </div>
        <div className="rounded-lg border border-border-hairline bg-surface-panel p-3.5 sm:p-4">
          <p className="text-xs text-ink-muted">{tx(language, 'Expired Lots', 'म्याद सकिएका')}</p>
          <p className="mt-1 text-lg sm:text-xl font-semibold font-mono tabular-nums text-ink-primary">{expiredCount}</p>
        </div>
        <div className="rounded-lg border border-border-hairline bg-surface-panel p-3.5 sm:p-4">
          <p className="text-xs text-ink-muted">{tx(language, 'Expiring <= 30 Days', '३० दिन भित्र')}</p>
          <p className="mt-1 text-lg sm:text-xl font-semibold font-mono tabular-nums text-ink-primary">{criticalCount}</p>
        </div>
        <div className="rounded-lg border border-border-hairline bg-surface-panel p-3.5 sm:p-4">
          <p className="text-xs text-ink-muted">{tx(language, 'Negative Balance Flags', 'ऋणात्मक ब्यालेन्स')}</p>
          <p className="mt-1 text-lg sm:text-xl font-semibold font-mono tabular-nums text-ink-primary">{negCount}</p>
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-md border border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-800 px-3 py-2 text-xs text-status-critical">
          {error}
        </div>
      ) : null}

      {!readOnly ? (
        <form onSubmit={handleSubmit} className="rounded-lg border border-border-hairline bg-surface-panel p-4 space-y-3">
          <h3 className="text-sm font-semibold text-ink-primary flex items-center gap-2">
            <PackageSearch className="w-4 h-4 text-ink-muted" aria-hidden="true" />
            {tx(language, 'Record Batch / Lot Trace Event', 'ब्याच / लट घटना दर्ता')}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <TextField label={tx(language, 'Batch / Lot No.', 'ब्याच नं.')} value={batchNo} onChange={(e) => setBatchNo(e.target.value)} placeholder="LOT-2083-A1" required />
            <TextField label={tx(language, 'SKU / Code', 'SKU कोड')} value={sku} onChange={(e) => setSku(e.target.value)} placeholder="CEM-OPC53" />
            <TextField wrapperClassName="sm:col-span-2" label={tx(language, 'Item Name', 'सामानको नाम')} value={itemName} onChange={(e) => setItemName(e.target.value)} required />
            <SelectField label={tx(language, 'Event Type', 'घटना प्रकार')} value={eventType} onChange={(e) => setEventType(e.target.value as BatchTraceEventType)}>
              {EVENT_TYPES.map((ev) => <option key={ev} value={ev}>{ev}</option>)}
            </SelectField>
            <TextField label={tx(language, 'Quantity', 'परिमाण')} type="number" step="0.01" value={qty} onChange={(e) => setQty(e.target.value)} required />
            <TextField label={tx(language, 'Unit', 'एकाइ')} value={unit} onChange={(e) => setUnit(e.target.value)} required />
            <TextField label={tx(language, 'Expiry Date (AD, opt)', 'म्याद मिति (ऐच्छिक)')} type="date" value={expiryDateAd} onChange={(e) => setExpiryDateAd(e.target.value)} />
            <TextField wrapperClassName="sm:col-span-2" label={tx(language, 'Source / Customer / Party', 'स्रोत / ग्राहक')} value={sourceOrParty} onChange={(e) => setSourceOrParty(e.target.value)} />
            <TextField wrapperClassName="sm:col-span-2" label={tx(language, 'Godown / Site Location', 'गोदाम / स्थान')} value={godownOrLocation} onChange={(e) => setGodownOrLocation(e.target.value)} />
          </div>
          <div className="flex justify-end">
            <Button type="submit" size="sm">
              <Plus className="w-4 h-4" aria-hidden="true" />
              {tx(language, 'Log Trace Event', 'घटना राख्नुहोस्')}
            </Button>
          </div>
        </form>
      ) : null}

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-ink-muted absolute left-3 top-3.5 pointer-events-none" aria-hidden="true" />
        <TextField
          label={tx(language, 'Recall / batch lookup', 'ब्याच वा पार्टी खोज्नुहोस्')}
          hideLabel
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tx(language, 'Search batch no., SKU, item, or affected party...', 'ब्याच नं., सामान वा पार्टी खोज्नुहोस्...')}
          className="pl-9"
        />
      </div>

      <div className="rounded-lg border border-border-hairline bg-surface-panel overflow-hidden">
        <DataTable
          columns={columns}
          rows={filteredLots}
          rowKey={(l) => l.batchNo}
          onRowClick={(l) => setSelectedBatchNo(l.batchNo === selectedBatchNo ? null : l.batchNo)}
          emptyTitle={tx(language, 'No matching batch lots', 'कुनै ब्याच लट भेटिएन')}
          emptyDescription={tx(language, 'Click any lot row to inspect its full procurement-to-sale genealogy.', 'पूर्ण इतिहास हेर्न कुनै पनि लटमा क्लिक गर्नुहोस्।')}
        />
      </div>

      {selectedLot ? (
        <div className="rounded-lg border border-border-strong bg-surface-panel p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-ink-primary font-mono">
                {selectedLot.batchNo} — {selectedLot.itemName}
              </h4>
              <p className="text-xs text-ink-muted">
                {tx(language, 'In:', 'भित्र:')} {selectedLot.totalIn} {selectedLot.unit} · {tx(language, 'Out:', 'बाहिर:')} {selectedLot.totalOut} {selectedLot.unit} · {tx(language, 'Affected parties:', 'पक्षहरू:')} {selectedLot.affectedParties.join(', ') || '—'}
              </p>
            </div>
            <Button size="xs" variant="ghost" onClick={() => setSelectedBatchNo(null)}>
              {tx(language, 'Close', 'बन्द')}
            </Button>
          </div>
          <div className="space-y-1.5 border-t border-border-hairline pt-2">
            {selectedLot.events.map((ev) => (
              <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 text-xs py-1 border-b border-border-hairline/60 last:border-b-0">
                <div className="font-mono text-ink-primary">
                  {ev.dateBs} · {ev.eventNo} · {ev.eventType}
                </div>
                <div className="text-ink-muted">
                  {ev.sourceOrParty ?? ev.godownOrLocation ?? '—'}
                </div>
                <div className="font-mono tabular-nums font-semibold text-ink-primary">
                  {ev.qtyDelta > 0 ? `+${ev.qtyDelta}` : ev.qtyDelta} {ev.unit}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
};
