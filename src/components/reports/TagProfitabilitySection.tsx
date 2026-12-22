import React, { useMemo } from 'react';
import { BarChart3 } from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import {
  computeTagProfitability,
  roundPaisa,
  type ProfitabilityTagDimension,
  type TagProfitabilityRow,
} from '../../core/doubleEntry';
import { tx } from '../../core/i18n';
import type { KoshLedgerState, Language } from '../../core/types';
import { DataTable, SegmentedTabs, StatusLabel, type DataTableColumn } from '../ui';

interface TagProfitabilitySectionProps {
  state: KoshLedgerState;
  language?: Language;
  dimension: ProfitabilityTagDimension;
  onChangeDimension: (dim: ProfitabilityTagDimension) => void;
  fiscalYear?: string;
}

export const TagProfitabilitySection: React.FC<TagProfitabilitySectionProps> = ({
  state,
  language = 'en',
  dimension,
  onChangeDimension,
  fiscalYear,
}) => {
  const rows = useMemo(
    () =>
      computeTagProfitability(
        state,
        dimension,
        fiscalYear && fiscalYear !== 'ALL' ? fiscalYear : undefined
      ),
    [state, dimension, fiscalYear]
  );

  const totals = useMemo(() => {
    const netSales = roundPaisa(rows.reduce((s, r) => s + r.netSalesRevenue, 0));
    const cogs = roundPaisa(rows.reduce((s, r) => s + r.cogsAmount, 0));
    const grossProfit = roundPaisa(netSales - cogs);
    const marginPercent = netSales > 0 ? Math.round((grossProfit / netSales) * 1000) / 10 : 0;
    return { netSales, cogs, grossProfit, marginPercent };
  }, [rows]);

  const dimensionLabel =
    dimension === 'salesman'
      ? tx(language, 'Salesman / Representative', 'बिक्रेता / प्रतिनिधि')
      : dimension === 'area'
        ? tx(language, 'Area / Sales Route', 'क्षेत्र / बजार मार्ग')
        : tx(language, 'Project / Cost Center', 'परियोजना / लागत केन्द्र');

  const columns: DataTableColumn<TagProfitabilityRow>[] = [
    {
      key: 'tag',
      header: dimensionLabel,
      primary: true,
      footer: tx(language, 'Total Portfolio', 'कुल जम्मा'),
      cell: (r) => <span className="font-medium text-slate-900 dark:text-slate-100">{r.tag}</span>,
    },
    {
      key: 'docs',
      header: tx(language, 'Bills / CN', 'बीजक / CN'),
      align: 'right',
      numeric: true,
      hideOnMobile: true,
      cell: (r) => (
        <span className="font-mono text-slate-600 dark:text-slate-400">
          {r.invoiceCount} / {r.creditNoteCount}
        </span>
      ),
    },
    {
      key: 'netSales',
      header: tx(language, 'Net Revenue (Excl. Tax)', 'खुद आम्दानी (कर बाहेक)'),
      align: 'right',
      numeric: true,
      footer: formatNpr(totals.netSales, false, language),
      cell: (r) => <span className="font-mono">{formatNpr(r.netSalesRevenue, false, language)}</span>,
    },
    {
      key: 'cogs',
      header: tx(language, 'COGS', 'बिक्री लागत'),
      align: 'right',
      numeric: true,
      hideOnMobile: true,
      footer: formatNpr(totals.cogs, false, language),
      cell: (r) => <span className="font-mono text-slate-700 dark:text-slate-300">{formatNpr(r.cogsAmount, false, language)}</span>,
    },
    {
      key: 'grossProfit',
      header: tx(language, 'Gross Profit', 'कुल नाफा'),
      align: 'right',
      numeric: true,
      footer: formatNpr(totals.grossProfit, false, language),
      cell: (r) => (
        <span className={`font-mono font-semibold ${r.grossProfit >= 0 ? 'text-teal-800 dark:text-teal-300' : 'text-rose-700 dark:text-rose-400'}`}>
          {formatNpr(r.grossProfit, false, language)}
        </span>
      ),
    },
    {
      key: 'margin',
      header: tx(language, 'Margin %', 'नाफा %'),
      align: 'right',
      numeric: true,
      footer: `${totals.marginPercent.toFixed(1)}%`,
      cell: (r) => (
        <StatusLabel
          tone={r.marginPercent >= 15 ? 'positive' : r.marginPercent >= 0 ? 'caution' : 'critical'}
          showIcon={false}
        >
          {r.marginPercent.toFixed(1)}%
        </StatusLabel>
      ),
    },
    {
      key: 'grossBilled',
      header: tx(language, 'Gross Billed (Incl. Tax)', 'कुल बिल (कर सहित)'),
      align: 'right',
      numeric: true,
      hideOnMobile: true,
      cell: (r) => <span className="font-mono text-slate-600 dark:text-slate-400">{formatNpr(r.grossBilledInclTax, false, language)}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {tx(language, 'Profitability by Salesman, Area & Cost Center', 'बिक्रेता, क्षेत्र र परियोजना अनुसार नाफा विश्लेषण')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tx(
                  language,
                  'Deducts Credit Notes and isolates tax-exclusive revenue against FIFO/weighted-average COGS.',
                  'क्रेडिट नोट घटाएर कर-बाहेक खुद बिक्री र मौज्दात लागत (COGS) बीचको वास्तविक नाफा देखाउँछ।'
                )}
              </p>
            </div>
          </div>

          <SegmentedTabs
            value={dimension}
            onChange={onChangeDimension}
            ariaLabel={tx(language, 'Profitability grouping dimension', 'नाफा वर्गीकरण आधार')}
            items={[
              { id: 'salesman', label: tx(language, 'Salesman', 'बिक्रेता') },
              { id: 'area', label: tx(language, 'Area / Route', 'क्षेत्र / मार्ग') },
              { id: 'projectTag', label: tx(language, 'Project / Cost Center', 'परियोजना / केन्द्र') },
            ]}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md">
            <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Net Revenue (Excl. Tax)', 'खुद बिक्री (कर बाहेक)')}</p>
            <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatNpr(totals.netSales, true, language)}
            </p>
          </div>
          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md">
            <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Net COGS', 'खुद बिक्री लागत (COGS)')}</p>
            <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatNpr(totals.cogs, true, language)}
            </p>
          </div>
          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md">
            <p className="text-slate-500 dark:text-slate-400">{tx(language, 'Gross Profit & Margin', 'कुल नाफा र मार्जिन')}</p>
            <p className={`mt-1 text-lg font-semibold font-mono tabular-nums ${totals.grossProfit >= 0 ? 'text-teal-800 dark:text-teal-300' : 'text-rose-700 dark:text-rose-400'}`}>
              {formatNpr(totals.grossProfit, true, language)} · {totals.marginPercent.toFixed(1)}%
            </p>
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="p-3 md:p-0">
          <DataTable
            size="xs"
            showFooter
            caption={tx(language, 'Tag profitability breakdown', 'ट्याग अनुसार नाफा विवरण')}
            rows={rows}
            rowKey={(r) => r.tag}
            emptyTitle={tx(language, 'No invoices in the selected period.', 'छानिएको अवधिमा कुनै बिक्री बीजक छैन।')}
            columns={columns}
          />
        </div>
      </section>
    </div>
  );
};
