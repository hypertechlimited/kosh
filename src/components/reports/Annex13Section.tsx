import React from 'react';
import { formatNpr } from '../../core/bikramSambat';
import type { Annex13Row } from '../../core/doubleEntry';
import { tx } from '../../core/i18n';
import type { Language } from '../../core/types';
import { DataTable } from '../ui';

interface Annex13SectionProps {
  rows: Annex13Row[];
  language: Language;
  annexThresholdOnly: boolean;
  onToggleThreshold: (checked: boolean) => void;
}

export const Annex13Section: React.FC<Annex13SectionProps> = ({
  rows,
  language,
  annexThresholdOnly,
  onToggleThreshold,
}) => (
  <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
    <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          {tx(language, 'Annex 13 — Counterparty Transaction Schedule', 'अनुसूची १३ — असामी कारोबार विवरण')}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {tx(
            language,
            'Annual PAN-grouped totals net of Credit Notes & Debit Notes. Rows marked ≥1L exceed the NPR 1,00,000 IRD disclosure threshold.',
            'क्रेडिट र डेबिट नोट घटाएर वार्षिक PAN अनुसारको कुल कारोबार। ≥1L चिन्हित पङ्क्ति रू १,००,००० भन्दा माथिका हुन्।'
          )}
        </p>
      </div>
      <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer min-h-11 md:min-h-0">
        <input
          type="checkbox"
          checked={annexThresholdOnly}
          onChange={(e) => onToggleThreshold(e.target.checked)}
        />
        {tx(language, 'Show Only ≥ NPR 1,00,000', '≥ रू १,००,००० मात्र देखाउनुहोस्')}
      </label>
    </div>
    <div className="p-3 md:p-0">
      <DataTable
        caption={tx(language, 'Annex 13 counterparty schedule', 'अनुसूची १३ असामी विवरण')}
        rows={rows}
        rowKey={(row, idx) => `${row.panVatNo}-${row.type}-${idx}`}
        emptyTitle={tx(language, 'No Annex 13 counterparties match this filter.', 'यो फिल्टरमा अनुसूची १३ असामी फेला परेन।')}
        columns={[
          {
            key: 'pan',
            header: tx(language, 'PAN / VAT No', 'PAN / VAT नं.'),
            cell: (row) => <span className="font-mono text-slate-700 dark:text-slate-300">{row.panVatNo}</span>,
          },
          {
            key: 'party',
            header: tx(language, 'Counterparty Name', 'असामीको नाम'),
            primary: true,
            cell: (row) => (
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {row.partyName}
                {row.totalAmount >= 100000 ? (
                  <span className="ml-2 text-xs font-mono text-teal-800 dark:text-teal-300">· ≥1L Annex 13</span>
                ) : null}
              </span>
            ),
          },
          {
            key: 'nature',
            header: tx(language, 'Nature', 'प्रकार'),
            muted: true,
            cell: (row) => `${row.type} (${row.txCount})`,
          },
          {
            key: 'taxable',
            header: tx(language, 'Taxable Value', 'करयोग्य रकम'),
            align: 'right',
            numeric: true,
            hideOnMobile: true,
            cell: (row) => formatNpr(row.taxableSalesOrPurchase, false, language),
          },
          {
            key: 'exempt',
            header: tx(language, 'Exempt', 'करछुट'),
            align: 'right',
            numeric: true,
            hideOnMobile: true,
            cell: (row) => formatNpr(row.exemptAmount, false, language),
          },
          {
            key: 'vat',
            header: tx(language, 'VAT (13%)', 'भ्याट (१३%)'),
            align: 'right',
            numeric: true,
            cell: (row) => formatNpr(row.vatAmount, false, language),
          },
          {
            key: 'total',
            header: tx(language, 'Net Total (NPR)', 'खुद जम्मा (रु)'),
            align: 'right',
            numeric: true,
            cell: (row) => <span className="font-semibold text-slate-900 dark:text-slate-100">{formatNpr(row.totalAmount, false, language)}</span>,
          },
        ]}
      />
    </div>
  </section>
);
