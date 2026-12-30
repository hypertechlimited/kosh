import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Download, FileSpreadsheet, Printer, Search } from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import { downloadTextFile } from '../../core/excelExport';
import { tx } from '../../core/i18n';
import {
  buildInventoryValuationCsv,
  buildInventoryValuationXlsx,
  computeInventoryMethodValuation,
  type SkuValuationRow,
} from '../../core/inventoryValuation';
import { printElementIsolated } from '../../core/printEngine';
import type { KoshLedgerState, Language } from '../../core/types';
import { downloadBinaryFile } from '../../core/xlsxWriter';
import { Button, SegmentedTabs, StatusLabel, TextField } from '../ui';

interface InventoryValuationSectionProps {
  state: KoshLedgerState;
  language: Language;
}

type ValuationMode = 'compare' | 'fifo' | 'wac' | 'lifo';

const SOURCE_LABELS: Record<SkuValuationRow['layerSource'], [string, string]> = {
  MOVEMENTS: ['Movements', 'कारोबार'],
  BATCH_FALLBACK: ['Batches', 'ब्याच'],
  WAC_FALLBACK: ['Opening WAC', 'प्रारम्भिक WAC'],
};

export const InventoryValuationSection: React.FC<InventoryValuationSectionProps> = ({
  state,
  language,
}) => {
  const [mode, setMode] = useState<ValuationMode>('compare');
  const [query, setQuery] = useState('');
  const [hideZero, setHideZero] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const printRef = useRef<HTMLDivElement>(null);

  const report = useMemo(() => computeInventoryMethodValuation(state), [state]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return report.rows.filter((r) => {
      if (hideZero && r.stockQty <= 0.0001) return false;
      if (!q) return true;
      return r.sku.toLowerCase().includes(q) || r.name.toLowerCase().includes(q);
    });
  }, [report.rows, query, hideZero]);

  const glReconciled = Math.abs(report.glReconciliationDelta) <= 1;

  const handleExportCsv = () => {
    downloadTextFile(
      `kosh-inventory-valuation-${state.company.fiscalYear}.csv`,
      buildInventoryValuationCsv(report),
      'text/csv;charset=utf-8'
    );
  };

  const handleExportXlsx = () => {
    downloadBinaryFile(
      `kosh-inventory-valuation-${state.company.fiscalYear}.xlsx`,
      buildInventoryValuationXlsx(report, state.company.legalName, state.company.fiscalYear),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  };

  const handlePrintPdf = () => {
    if (!printRef.current) return;
    printElementIsolated({
      element: printRef.current,
      format: 'a4',
      title: `Inventory-Valuation-${state.company.fiscalYear}`,
    });
  };

  return (
    <section
      id="inventory-valuation-report"
      className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden"
    >
      {/* Header & Actions */}
      <div className="px-5 py-4 border-b border-border-hairline flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink-primary">
            {tx(
              language,
              'Inventory Valuation Report (FIFO · LIFO · WAC)',
              'मौज्दात मूल्यांकन प्रतिवेदन (FIFO · LIFO · WAC)'
            )}
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {report.skuCount} {tx(language, 'SKUs', 'वस्तु')}
            <span aria-hidden="true"> · </span>
            {report.totalUnits} {tx(language, 'units on hand', 'थान मौज्दात')}
            <span aria-hidden="true"> · </span>
            {tx(
              language,
              'NFRS / NAS 2 permits FIFO & WAC; LIFO shown for audit comparison only.',
              'नेपाल लेखामान (NAS 2) ले FIFO र WAC मात्र मान्य गर्छ; LIFO तुलनाका लागि मात्र।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <Button size="xs" variant="secondary" onClick={handleExportCsv}>
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            CSV
          </Button>
          <Button size="xs" variant="secondary" onClick={handleExportXlsx}>
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            XLSX
          </Button>
          <Button size="xs" variant="primary" onClick={handlePrintPdf}>
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Print / PDF', 'प्रिन्ट / PDF')}
          </Button>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="px-5 py-3 border-b border-border-hairline flex flex-wrap items-center justify-between gap-3 no-print">
        <SegmentedTabs
          size="xs"
          value={mode}
          onChange={setMode}
          ariaLabel={tx(language, 'Valuation method view', 'मूल्यांकन विधि')}
          items={[
            { id: 'compare', label: tx(language, 'Compare All', 'सबै तुलना') },
            { id: 'fifo', label: tx(language, 'FIFO (NAS 2)', 'FIFO (NAS 2)') },
            { id: 'wac', label: tx(language, 'WAC (NAS 2)', 'WAC (NAS 2)') },
            { id: 'lifo', label: tx(language, 'LIFO (Audit Ref)', 'LIFO (तुलना)') },
          ]}
        />
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-52">
            <Search
              className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <TextField
              id="val-search"
              type="search"
              label={tx(language, 'Filter SKU', 'वस्तु खोज')}
              hideLabel
              placeholder={tx(language, 'Search SKU or name...', 'SKU वा नाम खोज्नुहोस्...')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-8"
            />
          </div>
          <Button
            type="button"
            size="xs"
            variant={hideZero ? 'primary' : 'secondary'}
            aria-pressed={hideZero}
            onClick={() => setHideZero((v) => !v)}
          >
            {hideZero
              ? tx(language, 'In-stock only', 'मौज्दात मात्र')
              : tx(language, 'Showing zero stock', 'शून्य सहित')}
          </Button>
        </div>
      </div>

      {/* Printable Report Body */}
      <div ref={printRef} className="space-y-0">
        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-border-hairline divide-y lg:divide-y-0 sm:divide-x divide-border-hairline">
          <div className="px-5 py-3.5">
            <p className="text-xs text-ink-muted">
              {tx(language, 'FIFO Value (NAS 2)', 'FIFO मूल्य (NAS 2)')}
            </p>
            <p className="text-base font-semibold font-mono tabular-nums text-ink-primary mt-1">
              {formatNpr(report.totalFifoValue, true, language)}
            </p>
            <p className="text-xs font-mono tabular-nums text-ink-muted mt-0.5">
              {tx(language, 'vs WAC:', 'WAC फरक:')}{' '}
              {report.fifoVsWacSpread >= 0 ? '+' : ''}
              {formatNpr(report.fifoVsWacSpread, false, language)}
            </p>
          </div>

          <div className="px-5 py-3.5">
            <p className="text-xs text-ink-muted">
              {tx(language, 'WAC Value (GL 1300)', 'WAC मूल्य (GL 1300)')}
            </p>
            <p className="text-base font-semibold font-mono tabular-nums text-ink-primary mt-1">
              {formatNpr(report.totalWacValue, true, language)}
            </p>
            <p className="text-xs mt-0.5">
              <StatusLabel tone={glReconciled ? 'positive' : 'caution'}>
                {glReconciled
                  ? tx(language, 'Reconciled to GL 1300', 'GL 1300 सँग मिलान')
                  : tx(
                      language,
                      `Delta ${formatNpr(report.glReconciliationDelta, false, language)}`,
                      `फरक ${formatNpr(report.glReconciliationDelta, false, language)}`
                    )}
              </StatusLabel>
            </p>
          </div>

          <div className="px-5 py-3.5">
            <p className="text-xs text-ink-muted">
              {tx(language, 'LIFO Reference (Audit)', 'LIFO सन्दर्भ (अडिट)')}
            </p>
            <p className="text-base font-semibold font-mono tabular-nums text-ink-primary mt-1">
              {formatNpr(report.totalLifoValue, true, language)}
            </p>
            <p className="text-xs font-mono tabular-nums text-ink-muted mt-0.5">
              {tx(language, 'vs WAC:', 'WAC फरक:')}{' '}
              {report.lifoVsWacSpread >= 0 ? '+' : ''}
              {formatNpr(report.lifoVsWacSpread, false, language)}
            </p>
          </div>

          <div className="px-5 py-3.5">
            <p className="text-xs text-ink-muted">
              {tx(language, 'FIFO − LIFO Spread', 'FIFO − LIFO अन्तर')}
            </p>
            <p className="text-base font-semibold font-mono tabular-nums text-ink-primary mt-1">
              {formatNpr(report.fifoVsLifoSpread, true, language)}
            </p>
            <p className="text-xs text-ink-muted mt-0.5">
              {report.nrvAlertCount > 0
                ? tx(
                    language,
                    `${report.nrvAlertCount} SKU(s) cost > selling price`,
                    `${report.nrvAlertCount} वस्तुको लागत > बिक्री मूल्य`
                  )
                : tx(language, 'All SKUs pass NRV check', 'सबै वस्तु NRV जाँच पास')}
            </p>
          </div>
        </div>

        {/* High-Density Breakdown Table */}
        <div className="overflow-x-auto">
          <table
            data-print-table="true"
            className="w-full text-xs border-collapse text-ink-primary"
          >
            <thead className="bg-surface-muted border-b border-border-hairline text-ink-secondary">
              <tr>
                <th className="py-2.5 pl-5 pr-2 text-left font-medium w-6 no-print" />
                <th className="py-2.5 px-3 text-left font-medium">
                  {tx(language, 'SKU / Item', 'SKU / वस्तु')}
                </th>
                <th className="py-2.5 px-3 text-right font-medium">
                  {tx(language, 'Qty', 'परिमाण')}
                </th>
                {(mode === 'compare' || mode === 'wac') && (
                  <>
                    <th className="py-2.5 px-3 text-right font-medium">
                      {tx(language, 'WAC Cost', 'WAC दर')}
                    </th>
                    <th className="py-2.5 px-3 text-right font-medium">
                      {tx(language, 'WAC Value', 'WAC मूल्य')}
                    </th>
                  </>
                )}
                {(mode === 'compare' || mode === 'fifo') && (
                  <>
                    <th className="py-2.5 px-3 text-right font-medium">
                      {tx(language, 'FIFO Cost', 'FIFO दर')}
                    </th>
                    <th className="py-2.5 px-3 text-right font-medium">
                      {tx(language, 'FIFO Value', 'FIFO मूल्य')}
                    </th>
                  </>
                )}
                {(mode === 'compare' || mode === 'lifo') && (
                  <>
                    <th className="py-2.5 px-3 text-right font-medium">
                      {tx(language, 'LIFO Cost', 'LIFO दर')}
                    </th>
                    <th className="py-2.5 px-3 text-right font-medium">
                      {tx(language, 'LIFO Value', 'LIFO मूल्य')}
                    </th>
                  </>
                )}
                {mode === 'compare' && (
                  <th className="py-2.5 px-3 text-right font-medium">
                    {tx(language, 'FIFO − LIFO', 'अन्तर')}
                  </th>
                )}
                <th className="py-2.5 pl-3 pr-5 text-left font-medium">
                  {tx(language, 'Basis', 'आधार')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline font-mono tabular-nums">
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={11}
                    className="py-10 px-5 text-center font-sans text-xs text-ink-muted"
                  >
                    {tx(
                      language,
                      'No inventory items match the current filter.',
                      'हालको फिल्टरसँग मिल्ने कुनै मौज्दात भेटिएन।'
                    )}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const isOpen = expandedId === row.itemId;
                  const srcLabel = SOURCE_LABELS[row.layerSource];
                  const activeLayers = mode === 'lifo' ? row.lifoLayers : row.fifoLayers;
                  return (
                    <React.Fragment key={row.itemId}>
                      <tr className="hover:bg-surface-muted/60 transition-colors">
                        <td className="py-2.5 pl-5 pr-2 no-print">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isOpen ? null : row.itemId)}
                            aria-expanded={isOpen}
                            aria-label={tx(language, `Inspect cost layers for ${row.sku}`, `${row.sku} लागत तह हेर्नुहोस्`)}
                            className="p-0.5 text-ink-muted hover:text-ink-primary"
                          >
                            {isOpen ? (
                              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 font-sans">
                          <p className="font-medium text-ink-primary">
                            {row.name}
                            {row.nrvAlert && (
                              <span className="ml-2 text-xs font-medium text-status-critical">
                                · NRV
                              </span>
                            )}
                          </p>
                          <p className="text-xs font-mono text-ink-muted">
                            {row.sku} · {row.unit}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-right">{row.stockQty}</td>
                        {(mode === 'compare' || mode === 'wac') && (
                          <>
                            <td className="py-2.5 px-3 text-right text-ink-secondary">
                              {formatNpr(row.wacUnitCost, false, language)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold">
                              {formatNpr(row.wacValue, false, language)}
                            </td>
                          </>
                        )}
                        {(mode === 'compare' || mode === 'fifo') && (
                          <>
                            <td className="py-2.5 px-3 text-right text-ink-secondary">
                              {formatNpr(row.fifoUnitCost, false, language)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold">
                              {formatNpr(row.fifoValue, false, language)}
                            </td>
                          </>
                        )}
                        {(mode === 'compare' || mode === 'lifo') && (
                          <>
                            <td className="py-2.5 px-3 text-right text-ink-secondary">
                              {formatNpr(row.lifoUnitCost, false, language)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold">
                              {formatNpr(row.lifoValue, false, language)}
                            </td>
                          </>
                        )}
                        {mode === 'compare' && (
                          <td className="py-2.5 px-3 text-right text-ink-secondary">
                            {row.fifoVsLifoDelta >= 0 ? '+' : ''}
                            {formatNpr(row.fifoVsLifoDelta, false, language)}
                          </td>
                        )}
                        <td className="py-2.5 pl-3 pr-5 font-sans text-ink-muted whitespace-nowrap">
                          {language === 'ne' ? srcLabel[1] : srcLabel[0]}
                        </td>
                      </tr>

                      {isOpen && (
                        <tr className="bg-surface-muted/40 no-print">
                          <td colSpan={11} className="px-6 py-3">
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2 font-sans text-xs">
                                <span className="font-semibold text-ink-primary">
                                  {tx(
                                    language,
                                    `${mode === 'lifo' ? 'LIFO' : 'FIFO'} Active Cost Layers (${activeLayers.length})`,
                                    `${mode === 'lifo' ? 'LIFO' : 'FIFO'} सक्रिय लागत तहहरू (${activeLayers.length})`
                                  )}
                                </span>
                                <span className="text-ink-muted font-mono tabular-nums">
                                  {tx(language, 'COGS — FIFO:', 'COGS — FIFO:')} {formatNpr(row.fifoCogs, false, language)}
                                  {' · '}WAC: {formatNpr(row.wacCogs, false, language)}
                                  {' · '}LIFO: {formatNpr(row.lifoCogs, false, language)}
                                </span>
                              </div>
                              {activeLayers.length === 0 ? (
                                <p className="text-xs font-sans text-ink-muted">
                                  {tx(language, 'No remaining inbound layers.', 'कुनै बाँकी लागत तह छैन।')}
                                </p>
                              ) : (
                                <table data-print-table="true" className="w-full text-xs border border-border-hairline bg-surface-panel">
                                  <thead className="border-b border-border-hairline text-ink-muted font-sans">
                                    <tr>
                                      <th className="py-1.5 px-3 text-left font-medium">{tx(language, 'Date (BS)', 'मिति')}</th>
                                      <th className="py-1.5 px-3 text-left font-medium">{tx(language, 'Reference', 'सन्दर्भ')}</th>
                                      <th className="py-1.5 px-3 text-right font-medium">{tx(language, 'Rem. Qty', 'बाँकी')}</th>
                                      <th className="py-1.5 px-3 text-right font-medium">{tx(language, 'Unit Cost', 'दर')}</th>
                                      <th className="py-1.5 px-3 text-right font-medium">{tx(language, 'Layer Value', 'मूल्य')}</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-border-hairline">
                                    {activeLayers.map((l) => (
                                      <tr key={l.id}>
                                        <td className="py-1.5 px-3">{l.dateBs}</td>
                                        <td className="py-1.5 px-3 text-ink-secondary">
                                          {l.referenceNo}
                                          {l.batchNo ? ` (${l.batchNo})` : ''}
                                        </td>
                                        <td className="py-1.5 px-3 text-right">{l.remainingQty}</td>
                                        <td className="py-1.5 px-3 text-right">
                                          {formatNpr(l.unitCost, false, language)}
                                        </td>
                                        <td className="py-1.5 px-3 text-right font-medium">
                                          {formatNpr(l.totalValue, false, language)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
            {filteredRows.length > 0 && (
              <tfoot className="bg-surface-muted border-t border-border-hairline font-mono tabular-nums font-semibold">
                <tr>
                  <td className="py-2.5 pl-5 pr-2 no-print" />
                  <td className="py-2.5 px-3 font-sans">
                    {tx(language, 'Portfolio Total (All SKUs)', 'कुल मौज्दात')}
                  </td>
                  <td className="py-2.5 px-3 text-right">{report.totalUnits}</td>
                  {(mode === 'compare' || mode === 'wac') && (
                    <>
                      <td className="py-2.5 px-3 text-right text-ink-muted">—</td>
                      <td className="py-2.5 px-3 text-right">
                        {formatNpr(report.totalWacValue, false, language)}
                      </td>
                    </>
                  )}
                  {(mode === 'compare' || mode === 'fifo') && (
                    <>
                      <td className="py-2.5 px-3 text-right text-ink-muted">—</td>
                      <td className="py-2.5 px-3 text-right">
                        {formatNpr(report.totalFifoValue, false, language)}
                      </td>
                    </>
                  )}
                  {(mode === 'compare' || mode === 'lifo') && (
                    <>
                      <td className="py-2.5 px-3 text-right text-ink-muted">—</td>
                      <td className="py-2.5 px-3 text-right">
                        {formatNpr(report.totalLifoValue, false, language)}
                      </td>
                    </>
                  )}
                  {mode === 'compare' && (
                    <td className="py-2.5 px-3 text-right">
                      {report.fifoVsLifoSpread >= 0 ? '+' : ''}
                      {formatNpr(report.fifoVsLifoSpread, false, language)}
                    </td>
                  )}
                  <td className="py-2.5 pl-3 pr-5 font-sans text-xs text-ink-muted font-normal">
                    GL 1300: {formatNpr(report.glInventoryBalance, false, language)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </section>
  );
};
