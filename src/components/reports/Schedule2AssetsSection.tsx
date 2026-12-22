import { Play, Plus, Trash2 } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import type { calculateSchedule2Depreciation } from '../../core/nepalTaxSuite';
import type { FixedAsset, KoshLedgerState, Language } from '../../core/types';
import { Button, DataTable } from '../ui';

export interface Schedule2AssetsSectionProps {
  state: KoshLedgerState;
  language: Language;
  focusTarget?: string;
  schedule2: ReturnType<typeof calculateSchedule2Depreciation>;
  disposedAssets: FixedAsset[];
  depError: string;
  onOpenAddAsset: () => void;
  onRunDepreciation: () => void;
  onOpenDispose?: (asset: FixedAsset, wdvOpening: number) => void;
}

export function Schedule2AssetsSection({
  state,
  language,
  focusTarget,
  schedule2,
  disposedAssets,
  depError,
  onOpenAddAsset,
  onRunDepreciation,
  onOpenDispose,
}: Schedule2AssetsSectionProps) {
  return (
    <div
      id="fixed-assets-card"
      className={`space-y-6 ${focusTarget === 'fixed-assets-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
    >
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {tx(
                language,
                'Schedule 2 Fixed Assets & Tax Depreciation (Pools A–E)',
                'अनुसूची २ स्थिर सम्पत्ति र कर ह्रासकट्टी (समूह A–E)'
              )}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                language,
                'WDV Pool rates (5%/25%/20%/15%/SLM) · Shrawan–Poush 100%, Magh–Chaitra 2/3, Baisakh–Ashadh 1/3 · Pool < NPR 2,000 full write-off.',
                'ह्रास दर (५%/२५%/२०%/१५%/SLM) · साउन–पुस १००%, माघ–चैत २/३, वैशाख–असार १/३ · रू २,००० भन्दा कम पूरा कट्टा।'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button size="sm" variant="secondary" onClick={onOpenAddAsset}>
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Add Asset', 'सम्पत्ति थप्नुहोस्')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={onRunDepreciation}
              disabled={schedule2.totalDepreciation <= 0}
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Post Depreciation', 'ह्रासकट्टी प्रविष्ट')} (
              {formatNpr(schedule2.totalDepreciation, true, language)})
            </Button>
          </div>
        </div>

        {depError && (
          <div className="mx-5 mt-4 p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded">
            {depError}
          </div>
        )}

        <div className="p-3 md:p-0">
          <DataTable
            size="xs"
            caption={tx(language, 'Schedule 2 active fixed assets', 'अनुसूची २ सक्रिय स्थिर सम्पत्ति')}
            rows={schedule2.rows}
            rowKey={(r) => r.asset.id}
            emptyTitle={tx(language, 'No active fixed assets registered.', 'कुनै सक्रिय स्थिर सम्पत्ति दर्ता छैन।')}
            columns={[
              {
                key: 'code',
                header: tx(language, 'Code & Pool', 'कोड र समूह'),
                cell: (r) => (
                  <span className="font-mono">
                    <span className="font-medium text-slate-900 dark:text-slate-100">{r.asset.assetCode}</span>
                    <span className="ml-1.5 text-slate-500 dark:text-slate-400">
                      Pool {r.asset.pool} ({r.asset.ratePercent}%)
                    </span>
                  </span>
                ),
              },
              {
                key: 'name',
                header: tx(language, 'Asset Description', 'सम्पत्ति विवरण'),
                primary: true,
                cell: (r) => (
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {r.asset.name}
                    {r.lowPoolWriteOffApplied ? (
                      <span className="ml-2 text-xs font-normal text-amber-800 dark:text-amber-300">
                        · &lt;2,000 Write-off
                      </span>
                    ) : null}
                  </span>
                ),
              },
              {
                key: 'acquired',
                header: tx(language, 'Acquired (BS)', 'खरिद मिति'),
                muted: true,
                cell: (r) =>
                  `${formatBsDisplay(r.asset.acquiredDateBs, language)} · ${Math.round(r.absorptionFactor * 100)}%`,
              },
              {
                key: 'cost',
                header: tx(language, 'Cost Basis', 'मूल लागत'),
                align: 'right',
                numeric: true,
                hideOnMobile: true,
                cell: (r) => formatNpr(r.asset.costBasis, false, language),
              },
              {
                key: 'accum',
                header: tx(language, 'Accum. Dep', 'संचित ह्रास'),
                align: 'right',
                numeric: true,
                hideOnMobile: true,
                cell: (r) => (
                  <span className="text-slate-600 dark:text-slate-400">
                    {formatNpr(r.asset.accumulatedDepreciation, false, language)}
                  </span>
                ),
              },
              {
                key: 'wdv',
                header: tx(language, 'Opening WDV', 'प्रारम्भिक WDV'),
                align: 'right',
                numeric: true,
                cell: (r) => formatNpr(r.wdvOpening, false, language),
              },
              {
                key: 'fyDep',
                header: `${tx(language, 'FY Dep', 'वार्षिक ह्रास')} (${state.company.fiscalYear})`,
                align: 'right',
                numeric: true,
                cell: (r) => (
                  <span className="font-semibold text-teal-800 dark:text-teal-300">
                    {formatNpr(r.annualDepreciation, false, language)}
                  </span>
                ),
              },
              ...(onOpenDispose
                ? [
                    {
                      key: 'dispose',
                      header: tx(language, 'Dispose', 'निस्कासन'),
                      align: 'right' as const,
                      cell: (r: (typeof schedule2.rows)[number]) => (
                        <Button
                          size="xs"
                          variant="secondary"
                          onClick={() => onOpenDispose(r.asset, r.wdvOpening)}
                          className="text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {tx(language, 'Dispose', 'हटाउनुहोस्')}
                        </Button>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </div>
      </section>

      {disposedAssets.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(
                language,
                'Disposed / Sold Fixed Assets Register',
                'बिक्री / निस्कासन भएका स्थिर सम्पत्तिहरू'
              )}
            </h3>
          </div>
          <div className="p-3 md:p-0">
            <DataTable
              size="xs"
              caption={tx(language, 'Disposed fixed assets', 'निस्कासन भएका स्थिर सम्पत्ति')}
              rows={disposedAssets}
              rowKey={(a) => a.id}
              columns={[
                {
                  key: 'code',
                  header: tx(language, 'Code', 'कोड'),
                  muted: true,
                  cell: (a) => <span className="font-mono">{a.assetCode}</span>,
                },
                {
                  key: 'name',
                  header: tx(language, 'Asset', 'सम्पत्ति'),
                  primary: true,
                  cell: (a) => <span className="font-medium text-slate-900 dark:text-slate-100">{a.name}</span>,
                },
                {
                  key: 'disposed',
                  header: tx(language, 'Disposed (BS)', 'निस्कासन मिति'),
                  muted: true,
                  cell: (a) => (a.disposedDateBs ? formatBsDisplay(a.disposedDateBs, language) : '-'),
                },
                {
                  key: 'cost',
                  header: tx(language, 'Original Cost', 'मूल लागत'),
                  align: 'right',
                  numeric: true,
                  hideOnMobile: true,
                  cell: (a) => formatNpr(a.costBasis, false, language),
                },
                {
                  key: 'accum',
                  header: tx(language, 'Accum. Dep', 'संचित ह्रास'),
                  align: 'right',
                  numeric: true,
                  hideOnMobile: true,
                  cell: (a) => formatNpr(a.accumulatedDepreciation, false, language),
                },
                {
                  key: 'proceeds',
                  header: tx(language, 'Disposal Proceeds', 'बिक्री प्राप्ति'),
                  align: 'right',
                  numeric: true,
                  cell: (a) => (
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {formatNpr(a.disposalProceeds ?? 0, false, language)}
                    </span>
                  ),
                },
              ]}
            />
          </div>
        </section>
      )}
    </div>
  );
}
