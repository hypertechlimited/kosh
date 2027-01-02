import React, { useMemo, useState } from 'react';
import { CheckCircle2, GitBranch, Plus, Trash2 } from 'lucide-react';
import {
  allocateNextSeriesBillNo,
  checkSeriesOverlap,
  createCounterBillSeries,
  detectCrossTerminalBillCollisions,
  type CounterBillSeries,
} from '../../core/ird/billSeriesPartition';
import { tx } from '../../core/i18n';
import type { Language } from '../../core/types';
import { Button, StatusLabel, TextField } from '../ui';

export interface CounterSeriesPanelProps {
  fiscalYear: string;
  existingBillNos?: readonly string[];
  activeTerminalId?: string;
  language: Language;
  onApplyTerminalId?: (terminalId: string) => void;
}

export const CounterSeriesPanel: React.FC<CounterSeriesPanelProps> = ({
  fiscalYear,
  existingBillNos = [],
  activeTerminalId,
  language,
  onApplyTerminalId,
}) => {
  const [seriesList, setSeriesList] = useState<CounterBillSeries[]>(() => {
    const initial: CounterBillSeries[] = [];
    const a = createCounterBillSeries({
      terminalId: activeTerminalId?.trim() || 'POSA',
      fiscalYear,
      rangeStart: 1,
      rangeEnd: 5000,
      docPrefix: 'TI',
    });
    if (a.ok) initial.push(a.value);
    const b = createCounterBillSeries({
      terminalId: 'POSB',
      fiscalYear,
      rangeStart: 5001,
      rangeEnd: 10000,
      docPrefix: 'TI',
    });
    if (b.ok && b.value.terminalId !== initial[0]?.terminalId) initial.push(b.value);
    return initial;
  });

  const [terminalDraft, setTerminalDraft] = useState('');
  const [startDraft, setStartDraft] = useState('10001');
  const [endDraft, setEndDraft] = useState('15000');
  const [prefixDraft, setPrefixDraft] = useState('TI');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewBill, setPreviewBill] = useState<string | null>(null);

  const ledgerCollisions = useMemo(
    () => detectCrossTerminalBillCollisions(existingBillNos),
    [existingBillNos]
  );

  const handleAddSeries = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const start = Number(startDraft);
    const end = Number(endDraft);
    const created = createCounterBillSeries({
      terminalId: terminalDraft,
      fiscalYear,
      rangeStart: start,
      rangeEnd: end,
      docPrefix: prefixDraft,
    });
    if (!created.ok) {
      setErrorMsg(created.error.message);
      return;
    }
    const overlap = checkSeriesOverlap(seriesList, created.value);
    if (!overlap.ok) {
      setErrorMsg(overlap.error.message);
      return;
    }
    setSeriesList((prev) => [...prev, created.value]);
    setTerminalDraft('');
    setStartDraft(String(end + 1));
    setEndDraft(String(end + 5000));
  };

  const handleSimulateNext = (terminalId: string) => {
    setErrorMsg(null);
    setSeriesList((prev) =>
      prev.map((s) => {
        if (s.terminalId !== terminalId) return s;
        const allocated = allocateNextSeriesBillNo(s);
        if (!allocated.ok) {
          setErrorMsg(allocated.error.message);
          return s;
        }
        setPreviewBill(allocated.value.billNo);
        return allocated.value.updatedSeries;
      })
    );
  };

  const handleRemove = (terminalId: string) => {
    setSeriesList((prev) => prev.filter((s) => s.terminalId !== terminalId));
  };

  return (
    <section className="bg-surface-panel border border-border-hairline rounded-lg p-5 space-y-4 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-hairline pb-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <GitBranch className="w-4 h-4 text-ink-secondary mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-ink-primary">
              {tx(language, 'Multi-Counter Offline Bill Series', 'बहु-काउन्टर अफलाइन बिल श्रृंखला')}
            </h3>
            <p className="text-ink-muted mt-0.5">
              {tx(
                language,
                `Assign non-overlapping invoice ranges for FY ${fiscalYear} so offline counters never collide when syncing.`,
                `आ.व. ${fiscalYear} मा अफलाइन काउन्टरका बिल नम्बर नदोहोरिने गरी फरक-फरक श्रृंखला तोक्नुहोस्।`
              )}
            </p>
          </div>
        </div>
        <StatusLabel tone={ledgerCollisions.length === 0 ? 'positive' : 'critical'}>
          {ledgerCollisions.length === 0
            ? tx(language, 'Zero Collisions', 'कुनै टकराव छैन')
            : tx(language, `${ledgerCollisions.length} Collision(s)`, `${ledgerCollisions.length} दोहोरिएको`)}
        </StatusLabel>
      </div>

      {errorMsg && (
        <p role="alert" className="p-2.5 rounded border bg-status-critical-soft border-status-critical-border text-status-critical">
          {errorMsg}
        </p>
      )}

      {previewBill && (
        <p role="status" className="p-2.5 rounded border bg-status-positive-soft border-status-positive-border text-status-positive flex items-center gap-2 font-mono">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{tx(language, 'Preview next bill:', 'अर्को बिल नमुना:')} {previewBill}</span>
        </p>
      )}

      <div className="divide-y divide-border-hairline rounded-md border border-border-hairline">
        {seriesList.map((s) => (
          <div key={`${s.fiscalYear}-${s.terminalId}`} className="p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono font-semibold text-ink-primary">
                {s.prefix}-{s.fiscalYear}
              </p>
              <p className="font-mono text-ink-muted tabular-nums mt-0.5">
                {tx(language, 'Range', 'दायरा')} {s.rangeStart}–{s.rangeEnd} · {tx(language, 'Next', 'अर्को')} #{s.nextSeq}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button size="xs" variant="secondary" onClick={() => handleSimulateNext(s.terminalId)}>
                {tx(language, 'Preview Next', 'नमुना')}
              </Button>
              {onApplyTerminalId && (
                <Button size="xs" variant="secondary" onClick={() => onApplyTerminalId(s.terminalId)}>
                  {tx(language, 'Use Counter', 'प्रयोग')}
                </Button>
              )}
              <Button
                size="xs"
                variant="ghost"
                aria-label={tx(language, `Remove counter ${s.terminalId}`, `काउन्टर ${s.terminalId} हटाउनुहोस्`)}
                onClick={() => handleRemove(s.terminalId)}
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={handleAddSeries} className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 items-end pt-1">
        <TextField
          id="cs-terminal"
          label={tx(language, 'Counter ID', 'काउन्टर ID')}
          value={terminalDraft}
          onChange={(e) => setTerminalDraft(e.target.value.toUpperCase())}
          placeholder="POSC"
          maxLength={8}
          className="font-mono"
        />
        <TextField
          id="cs-prefix"
          label={tx(language, 'Prefix', 'प्रिफिक्स')}
          value={prefixDraft}
          onChange={(e) => setPrefixDraft(e.target.value.toUpperCase())}
          maxLength={4}
          className="font-mono"
        />
        <TextField
          id="cs-start"
          label={tx(language, 'Start #', 'सुरु #')}
          type="number"
          min="1"
          value={startDraft}
          onChange={(e) => setStartDraft(e.target.value)}
          className="font-mono tabular-nums"
        />
        <TextField
          id="cs-end"
          label={tx(language, 'End #', 'अन्त्य #')}
          type="number"
          min="1"
          value={endDraft}
          onChange={(e) => setEndDraft(e.target.value)}
          className="font-mono tabular-nums"
        />
        <Button type="submit" size="sm" variant="primary" className="h-11 col-span-2 sm:col-span-1">
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'Allocate', 'थप्नुहोस्')}
        </Button>
      </form>
    </section>
  );
};
