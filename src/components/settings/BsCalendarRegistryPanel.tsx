import React, { useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, Search } from 'lucide-react';
import {
  BS_MAX_YEAR,
  BS_MIN_YEAR,
  buildBsRegistry,
  epochDayToAdIso,
  getActiveBsCalendarMode,
  getBsYearWarningText,
  parseStrictIsoEpochDay,
  runBsPlausibilityAudit,
  setActiveBsCalendarMode,
  type BsCalendarMode,
  type BsYearRecord,
} from '../../core/bsCalendarData';
import { tx } from '../../core/i18n';
import type { Language } from '../../core/types';
import { Button, DataTable, SegmentedTabs, StatusLabel, TextField, Tooltip, type DataTableColumn } from '../ui';

export interface BsCalendarRegistryPanelProps {
  language: Language;
}

type StatusFilter = 'ALL' | 'PATCHED' | 'DISPUTED' | 'PROVISIONAL';

export const BsCalendarRegistryPanel: React.FC<BsCalendarRegistryPanelProps> = ({ language }) => {
  const [mode, setMode] = useState<BsCalendarMode>(() => getActiveBsCalendarMode());
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [adProbe, setAdProbe] = useState('2026-04-14');
  const [selfTestResult, setSelfTestResult] = useState<{
    daysChecked: number;
    errors: number;
    warnings: number;
  } | null>(null);

  const registry = useMemo(() => buildBsRegistry(mode), [mode]);
  const auditFindings = useMemo(() => runBsPlausibilityAudit(registry), [registry]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return registry.filter((rec) => {
      if (statusFilter === 'PATCHED' && !rec.differsFromRaw) return false;
      if (statusFilter === 'DISPUTED' && !rec.disputed) return false;
      if (statusFilter === 'PROVISIONAL' && rec.status === 'CONSENSUS') return false;
      if (!q) return true;
      return (
        String(rec.year).includes(q) ||
        rec.baisakh1Ad.toLowerCase().includes(q) ||
        rec.status.toLowerCase().includes(q)
      );
    });
  }, [registry, query, statusFilter]);

  const probeInfo = useMemo(() => {
    const epoch = parseStrictIsoEpochDay(adProbe.trim());
    if (epoch === null) {
      return { ok: false as const, message: tx(language, 'Invalid AD date.', 'अमान्य ई.सं. मिति।') };
    }
    const rec = registry.find((r) => epoch >= r.startEpochDay && epoch <= r.endEpochDay);
    if (!rec) {
      return {
        ok: false as const,
        message: tx(language, `Out of ${BS_MIN_YEAR}–${BS_MAX_YEAR} BS range.`, 'दायरा बाहिरको मिति।'),
      };
    }
    let offset = epoch - rec.startEpochDay;
    let month = 1;
    let day = 1;
    for (let m = 0; m < 12; m += 1) {
      if (offset < rec.months[m]) {
        month = m + 1;
        day = offset + 1;
        break;
      }
      offset -= rec.months[m];
    }
    return {
      ok: true as const,
      bsText: `${rec.year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      adEcho: epochDayToAdIso(epoch),
      warning: getBsYearWarningText(rec, month, language),
      status: rec.status,
    };
  }, [adProbe, registry, language]);

  const handleModeChange = (next: BsCalendarMode) => {
    setMode(next);
    setActiveBsCalendarMode(next);
    setSelfTestResult(null);
  };

  const handleRunSelfTest = () => {
    let daysChecked = 0;
    let roundTripErrors = 0;
    for (const rec of registry) {
      const sum = rec.months.reduce((a, b) => a + b, 0);
      if (sum !== rec.totalDays || rec.totalDays < 365 || rec.totalDays > 366) {
        roundTripErrors += 1;
      }
      daysChecked += rec.totalDays;
    }
    const findings = runBsPlausibilityAudit(registry);
    const hardErrs = findings.filter((f) => f.severity === 'ERROR').length;
    const warns = findings.filter((f) => f.severity === 'WARN').length;
    setSelfTestResult({
      daysChecked,
      errors: roundTripErrors + hardErrs,
      warnings: warns,
    });
  };

  const columns: DataTableColumn<BsYearRecord>[] = useMemo(
    () => [
      {
        key: 'year',
        header: tx(language, 'BS Year', 'बि.सं. वर्ष'),
        primary: true,
        numeric: true,
        cell: (r) => <span className="font-mono font-semibold tabular-nums whitespace-nowrap">{r.year}</span>,
      },
      {
        key: 'baisakh1',
        header: tx(language, 'Baisakh 1 (AD)', 'वैशाख १ (ई.सं.)'),
        numeric: true,
        cell: (r) => <span className="font-mono tabular-nums whitespace-nowrap">{r.baisakh1Ad}</span>,
      },
      {
        key: 'days',
        header: tx(language, 'Days', 'दिन'),
        numeric: true,
        cell: (r) => <span className="font-mono tabular-nums whitespace-nowrap">{r.totalDays}</span>,
      },
      {
        key: 'months',
        header: tx(language, 'Month Lengths', 'महिनाका दिनहरू'),
        hideOnMobile: true,
        cell: (r) => <span className="font-mono text-xs tabular-nums">{r.months.join(', ')}</span>,
      },
      {
        key: 'status',
        header: tx(language, 'Source', 'स्थिति'),
        cell: (r) => (
          <StatusLabel
            tone={
              r.status === 'CONSENSUS'
                ? 'positive'
                : r.differsFromRaw || r.status === 'PATCHED'
                  ? 'caution'
                  : 'neutral'
            }
            showIcon={false}
          >
            {r.differsFromRaw ? 'PATCHED' : r.status}
          </StatusLabel>
        ),
      },
    ],
    [language]
  );

  const errorCount = useMemo(
    () => auditFindings.filter((f) => f.severity === 'ERROR').length,
    [auditFindings]
  );

  return (
    <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
      <div className="px-5 py-4 border-b border-border-hairline flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarDays className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-ink-primary">
            {tx(language, `BS ${BS_MIN_YEAR}–${BS_MAX_YEAR} Calendar Registry`, `बि.सं. ${BS_MIN_YEAR}–${BS_MAX_YEAR} पात्रो`)}
          </h3>
          <Tooltip
            label={tx(language, 'About calendar modes', 'पात्रो मोड जानकारी')}
            text={tx(
              language,
              'PATCHED fixes BS 2096 (364d → 365d). RAW shows original consensus table. ASTRO uses offline Meeus/Lahiri Drik computation.',
              'PATCHED ले बि.सं. २०९६ सच्याउँछ। RAW मूल तालिका हो। ASTRO ले अफलाइन दृक् गणना प्रयोग गर्छ।'
            )}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SegmentedTabs<BsCalendarMode>
            value={mode}
            onChange={handleModeChange}
            ariaLabel={tx(language, 'BS calendar mode', 'पात्रो मोड')}
            items={[
              { id: 'PATCHED', label: 'Patched' },
              { id: 'RAW', label: 'Raw' },
              { id: 'ASTRO', label: 'Astro' },
            ]}
          />
          <Button size="sm" variant="secondary" onClick={handleRunSelfTest}>
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Verify', 'जाँच')}
          </Button>
        </div>
      </div>

      <div className="p-5 space-y-4 text-xs">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <TextField
              id="bs-reg-probe"
              label={tx(language, 'Strict AD → BS Check', 'ई.सं. → बि.सं. जाँच')}
              value={adProbe}
              onChange={(e) => setAdProbe(e.target.value)}
              placeholder="YYYY-MM-DD"
              className="font-mono"
            />
          </div>
          <div className="md:col-span-5 p-2.5 rounded-md border border-border-hairline bg-surface-muted font-mono">
            {probeInfo.ok ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-ink-primary tabular-nums">{probeInfo.bsText} BS</span>
                <span className="text-ink-muted tabular-nums">{probeInfo.status}</span>
              </div>
            ) : (
              <span className="text-status-critical">{probeInfo.message}</span>
            )}
          </div>
          <div className="md:col-span-3 flex items-center justify-end gap-2">
            <StatusLabel tone={errorCount > 0 ? 'critical' : 'positive'} showIcon={false}>
              {errorCount > 0 ? `${errorCount} ERR` : `${registry.length} yrs OK`}
            </StatusLabel>
          </div>
        </div>

        {probeInfo.ok && probeInfo.warning && (
          <p className="text-status-caution">{probeInfo.warning}</p>
        )}

        {selfTestResult && (
          <p
            role="status"
            className={selfTestResult.errors > 0 ? 'text-status-critical font-mono' : 'text-status-positive font-mono'}
          >
            {tx(
              language,
              `Checked ${selfTestResult.daysChecked.toLocaleString('en-US')} days · ${selfTestResult.errors} errors · ${selfTestResult.warnings} source notices.`,
              `${selfTestResult.daysChecked.toLocaleString('en-US')} दिन जाँचियो · ${selfTestResult.errors} त्रुटि · ${selfTestResult.warnings} सूचना।`
            )}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-48 max-w-xs">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <TextField
              id="bs-reg-search"
              label={tx(language, 'Filter Year', 'वर्ष खोज')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="2084"
              className="pl-8 font-mono"
            />
          </div>
          <div className="overflow-x-auto">
            <SegmentedTabs<StatusFilter>
              value={statusFilter}
              onChange={setStatusFilter}
              ariaLabel={tx(language, 'Filter calendar status', 'पात्रो स्थिति फिल्टर')}
              items={[
                { id: 'ALL', label: tx(language, 'All', 'सबै') },
                { id: 'PATCHED', label: 'Patched' },
                { id: 'DISPUTED', label: 'Disputed' },
                { id: 'PROVISIONAL', label: 'Provisional' },
              ]}
            />
          </div>
        </div>

        <div className="max-h-80 overflow-auto border border-border-hairline rounded-lg">
          <DataTable
            columns={columns}
            rows={filteredRows}
            rowKey={(r) => String(r.year)}
            caption={tx(language, 'Bikram Sambat year table', 'बि.सं. वर्ष तालिका')}
            emptyTitle={tx(language, 'No matching BS years.', 'कुनै मिल्दो वर्ष भेटिएन।')}
            size="xs"
          />
        </div>
      </div>
    </section>
  );
};
