import React from 'react';
import { Download, Eye, FileDown, FileSpreadsheet, Plus, SlidersHorizontal } from 'lucide-react';
import { formatFiscalYear, formatNpr } from '../../core/bikramSambat';
import type { FinancialSummary, TrialBalanceRow } from '../../core/doubleEntry';
import { tx } from '../../core/i18n';
import type { Language } from '../../core/types';
import { Button, DataTable, StatusLabel } from '../ui';

interface TrialBalanceSectionProps {
  language: Language;
  focusTarget?: string;
  fyFilter: string;
  companyFiscalYear: string;
  journalCount: number;
  tb: {
    rows: TrialBalanceRow[];
    totalDebit: number;
    totalCredit: number;
    isBalanced: boolean;
  };
  hasCreateCustomAccount: boolean;
  onSelectAccount: (code: string) => void;
  onExportTrialCsv: () => void;
  onExportTrialXlsx: () => void;
  onExportGlCsv: () => void;
  onExportGlXlsx: () => void;
  onDownloadTrialPdf: () => void;
  onDownloadGlPdf: () => void;
  onOpenPdfOptions: () => void;
  onOpenAddAccount: () => void;
}

export const TrialBalanceSection: React.FC<TrialBalanceSectionProps> = ({
  language,
  focusTarget,
  fyFilter,
  companyFiscalYear,
  journalCount,
  tb,
  hasCreateCustomAccount,
  onSelectAccount,
  onExportTrialCsv,
  onExportTrialXlsx,
  onExportGlCsv,
  onExportGlXlsx,
  onDownloadTrialPdf,
  onDownloadGlPdf,
  onOpenPdfOptions,
  onOpenAddAccount,
}) => (
  <section
    id="gl-reports-card"
    className={`bg-surface-panel border border-border-hairline rounded-lg overflow-hidden ${focusTarget === 'gl-reports-card' ? 'kosh-focus-highlight' : ''}`}
  >
    <div className="px-5 py-4 border-b border-border-hairline flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-base font-semibold text-ink-primary">
          {tx(language, 'Trial Balance', 'सन्तुलन परीक्षण (Trial Balance)')} (
          {fyFilter === 'ALL'
            ? tx(language, `Cumulative · Active FY ${companyFiscalYear}`, `एकीकृत · सक्रिय आ.व. ${companyFiscalYear}`)
            : tx(language, `FY ${fyFilter} Operational`, `आ.व. ${fyFilter} सञ्चालन`)}
          )
        </h2>
        <p className="text-xs text-ink-muted mt-0.5">
          {journalCount} {tx(language, 'posted vouchers · Status:', 'भौचर प्रविष्ट · अवस्था:')}{' '}
          <StatusLabel tone={tb.isBalanced ? 'positive' : 'critical'} className="align-middle">
            {tb.isBalanced
              ? tx(language, 'Balanced (Dr = Cr)', 'सन्तुलित (Dr = Cr)')
              : tx(language, 'Imbalance Detected', 'असन्तुलन देखियो')}
          </StatusLabel>{' '}
          · {tx(language, 'Click any account to inspect its running Khata ledger.', 'खाता विवरण हेर्न कुनै पनि लेजरमा क्लिक गर्नुहोस्।')}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 no-print">
        <Button size="xs" variant="secondary" onClick={onExportTrialCsv}>
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'TB CSV', 'TB CSV')}
        </Button>
        <Button size="xs" variant="secondary" onClick={onExportTrialXlsx}>
          <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'TB XLSX', 'TB XLSX')}
        </Button>
        <Button size="xs" variant="secondary" onClick={onExportGlCsv}>
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'GL CSV', 'GL CSV')}
        </Button>
        <Button size="xs" variant="secondary" onClick={onExportGlXlsx}>
          <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'GL XLSX', 'GL XLSX')}
        </Button>
        <Button size="xs" variant="primary" onClick={onDownloadTrialPdf}>
          <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'TB PDF', 'TB PDF')}
        </Button>
        <Button size="xs" variant="secondary" onClick={onDownloadGlPdf}>
          <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'GL PDF', 'GL PDF')}
        </Button>
        <Button size="xs" variant="subtle" onClick={onOpenPdfOptions}>
          <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'PDF Options', 'PDF विकल्प')}
        </Button>
        {hasCreateCustomAccount && (
          <Button size="sm" variant="secondary" onClick={onOpenAddAccount}>
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Add GL Account', 'नयाँ GL खाता')}
          </Button>
        )}
      </div>
    </div>

    <DataTable
      caption={tx(language, 'Trial Balance', 'सन्तुलन परीक्षण')}
      rows={tb.rows}
      rowKey={(row) => row.accountCode}
      onRowClick={(row) => onSelectAccount(row.accountCode)}
      showFooter
      emptyTitle={tx(language, 'No posted vouchers in the selected scope.', 'छानिएको दायरामा कुनै भौचर छैन।')}
      columns={[
        {
          key: 'code',
          header: tx(language, 'Code', 'कोड'),
          muted: true,
          cell: (row) => <span className="font-mono">{row.accountCode}</span>,
        },
        {
          key: 'name',
          header: tx(language, 'Account Head', 'खाताको शीर्षक'),
          primary: true,
          cell: (row) => (language === 'ne' ? row.accountNameNe : row.accountName),
        },
        {
          key: 'class',
          header: tx(language, 'Class', 'वर्ग'),
          muted: true,
          cell: (row) => row.accountType,
        },
        {
          key: 'debit',
          header: tx(language, 'Net Debit (NPR)', 'खुद डेबिट (रु)'),
          align: 'right',
          numeric: true,
          hideOnMobile: true,
          cell: (row) => (row.netDebit > 0 ? formatNpr(row.netDebit, false, language) : '-'),
          footer: formatNpr(tb.totalDebit, language === 'ne', language),
        },
        {
          key: 'credit',
          header: tx(language, 'Net Credit (NPR)', 'खुद क्रेडिट (रु)'),
          align: 'right',
          numeric: true,
          cell: (row) => (row.netCredit > 0 ? formatNpr(row.netCredit, false, language) : '-'),
          footer: formatNpr(tb.totalCredit, language === 'ne', language),
        },
        {
          key: 'ledger',
          header: tx(language, 'Khata', 'खाता'),
          align: 'right',
          hideOnMobile: true,
          cell: (row) => (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectAccount(row.accountCode);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-primary hover:underline"
            >
              <Eye className="w-3 h-3 text-ink-muted" aria-hidden="true" />
              {tx(language, 'Ledger', 'खाता')}
            </button>
          ),
        },
      ]}
    />
  </section>
);

export const PnlStatementSection: React.FC<{
  language: Language;
  fyFilter: string;
  summary: FinancialSummary;
}> = ({ language, fyFilter, summary }) => (
  <section className="bg-surface-panel border border-border-hairline rounded-lg p-6 space-y-5 max-w-2xl">
    <div>
      <h2 className="text-base font-semibold text-ink-primary">
        {tx(language, 'Income Statement', 'आय विवरण (नाफा-नोक्सान)')} (
        {fyFilter === 'ALL'
          ? tx(language, 'Profit & Loss · Cumulative', 'नाफा-नोक्सान · एकीकृत')
          : tx(language, `Profit & Loss · FY ${formatFiscalYear(fyFilter, language)}`, `नाफा-नोक्सान · आ.व. ${formatFiscalYear(fyFilter, language)}`)}
        )
      </h2>
      <p className="text-xs text-ink-muted mt-0.5">
        {tx(language, 'Accrual summary excluding recoverable VAT', 'फिर्ता हुने भ्याट बाहेकको एक्रूअल सारांश')}
      </p>
    </div>

    <div className="divide-y divide-border-hairline text-sm">
      <div className="py-3 flex justify-between">
        <span className="text-ink-secondary">{tx(language, 'Gross Sales & Other Income', 'कुल बिक्री र अन्य आम्दानी')}</span>
        <span className="font-mono tabular-nums text-ink-primary">
          {formatNpr(summary.totalRevenue, true, language)}
        </span>
      </div>
      <div className="py-3 flex justify-between">
        <span className="text-ink-secondary">{tx(language, 'Less: Sales Returns (Credit Notes)', 'घटाउ: बिक्री फिर्ता (क्रेडिट नोट)')}</span>
        <span className="font-mono tabular-nums text-status-critical">
          -{formatNpr(summary.salesReturns, true, language)}
        </span>
      </div>
      <div className="py-3 flex justify-between font-semibold">
        <span className="text-ink-primary">{tx(language, 'Net Operating Revenue', 'खुद सञ्चालन आम्दानी')}</span>
        <span className="font-mono tabular-nums text-ink-primary">
          {formatNpr(summary.netSales, true, language)}
        </span>
      </div>
      <div className="py-3 flex justify-between">
        <span className="text-ink-secondary">
          {tx(language, 'Less: COGS, Payroll, Rent, Depreciation & Expenses', 'घटाउ: लागत, तलब, भाडा, ह्रासकट्टी र खर्च')}
        </span>
        <span className="font-mono tabular-nums text-ink-primary">
          -{formatNpr(summary.totalExpenses, true, language)}
        </span>
      </div>
      <div className="py-4 flex justify-between text-base font-bold border-t border-border-strong">
        <span className="text-ink-primary">{tx(language, 'Net Operating Profit / (Loss)', 'खुद सञ्चालन नाफा / (नोक्सान)')}</span>
        <span
          className={`font-mono tabular-nums ${
            summary.netProfit >= 0 ? 'text-status-positive' : 'text-status-critical'
          }`}
        >
          {formatNpr(summary.netProfit, true, language)}
        </span>
      </div>
    </div>
  </section>
);
