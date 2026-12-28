import React from 'react';
import { formatFiscalYear, formatNpr } from '../../core/bikramSambat';
import type { computeBalanceSheet } from '../../core/doubleEntry';
import { tx } from '../../core/i18n';
import type { Language } from '../../core/types';
import { StatusLabel } from '../ui';

export interface BalanceSheetSectionProps {
  fiscalYear: string;
  language: Language;
  balanceSheet: ReturnType<typeof computeBalanceSheet>;
  onSelectAccount: (code: string) => void;
}

export const BalanceSheetSection: React.FC<BalanceSheetSectionProps> = ({
  fiscalYear,
  language,
  balanceSheet,
  onSelectAccount,
}) => (
  <div className="space-y-4">
    <div className="bg-surface-panel border border-border-hairline rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
      <span className="font-semibold text-ink-primary">
        {tx(
          language,
          `Statement of Financial Position (Balance Sheet — FY ${formatFiscalYear(fiscalYear, language)})`,
          `वित्तीय अवस्थाको विवरण (वासलात — आ.व. ${formatFiscalYear(fiscalYear, language)})`
        )}
      </span>
      <StatusLabel tone={balanceSheet.isBalanced ? 'positive' : 'critical'}>
        {balanceSheet.isBalanced
          ? tx(
              language,
              `Balanced: Assets (${formatNpr(balanceSheet.totalAssets, true, language)}) = Liabilities + Equity (${formatNpr(balanceSheet.totalLiabilitiesAndEquity, true, language)})`,
              `सन्तुलित: सम्पत्ति (${formatNpr(balanceSheet.totalAssets, true, language)}) = दायित्व + पूँजी (${formatNpr(balanceSheet.totalLiabilitiesAndEquity, true, language)})`
            )
          : tx(language, 'Imbalance Detected', 'असन्तुलन देखियो')}
      </StatusLabel>
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      <section className="bg-surface-panel border border-border-hairline rounded-lg p-5 space-y-3">
        <h3 className="text-sm font-semibold text-ink-primary border-b border-border-hairline pb-2">
          {tx(language, 'Assets', 'सम्पत्तिहरू (Assets)')}
        </h3>
        <div className="divide-y divide-border-hairline text-xs">
          {balanceSheet.assets.map((line) => (
            <button
              key={line.code}
              type="button"
              onClick={() => onSelectAccount(line.code)}
              className="w-full py-2.5 flex justify-between gap-3 text-left hover:bg-surface-muted/60 px-1 rounded"
            >
              <span className="text-ink-secondary">
                <span className="font-mono text-ink-muted mr-2">{line.code}</span>
                {line.name}
              </span>
              <span
                className={`font-mono tabular-nums ${
                  line.amount < 0 ? 'text-status-critical' : 'text-ink-primary'
                }`}
              >
                {formatNpr(line.amount, true, language)}
              </span>
            </button>
          ))}
        </div>
        <div className="pt-3 border-t-2 border-border-strong flex justify-between text-sm font-bold text-ink-primary">
          <span>{tx(language, 'Total Assets', 'जम्मा सम्पत्ति')}</span>
          <span className="font-mono tabular-nums">{formatNpr(balanceSheet.totalAssets, true, language)}</span>
        </div>
      </section>

      <section className="bg-surface-panel border border-border-hairline rounded-lg p-5 space-y-5">
        <div>
          <h3 className="text-sm font-semibold text-ink-primary border-b border-border-hairline pb-2">
            {tx(language, 'Liabilities', 'दायित्वहरू (Liabilities)')}
          </h3>
          <div className="divide-y divide-border-hairline text-xs mt-1">
            {balanceSheet.liabilities.length === 0 ? (
              <p className="py-3 text-ink-muted">{tx(language, 'No outstanding liabilities', 'बाँकी दायित्व छैन')}</p>
            ) : (
              balanceSheet.liabilities.map((line) => (
                <button
                  key={line.code}
                  type="button"
                  onClick={() => onSelectAccount(line.code)}
                  className="w-full py-2.5 flex justify-between gap-3 text-left hover:bg-surface-muted/60 px-1 rounded"
                >
                  <span className="text-ink-secondary">
                    <span className="font-mono text-ink-muted mr-2">{line.code}</span>
                    {line.name}
                  </span>
                  <span className="font-mono tabular-nums text-ink-primary">
                    {formatNpr(line.amount, true, language)}
                  </span>
                </button>
              ))
            )}
          </div>
          <div className="pt-2 border-t border-border-hairline flex justify-between text-xs font-semibold text-ink-primary">
            <span>{tx(language, 'Total Liabilities', 'जम्मा दायित्व')}</span>
            <span className="font-mono tabular-nums">{formatNpr(balanceSheet.totalLiabilities, true, language)}</span>
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-ink-primary border-b border-border-hairline pb-2">
            {tx(language, 'Equity & Reserves', 'पूँजी र जगेडा')}
          </h3>
          <div className="divide-y divide-border-hairline text-xs mt-1">
            {balanceSheet.equity.map((line) => (
              <div key={line.code} className="py-2.5 flex justify-between gap-3 px-1">
                <span className="text-ink-secondary">
                  <span className="font-mono text-ink-muted mr-2">{line.code}</span>
                  {line.name}
                </span>
                <span className="font-mono tabular-nums text-ink-primary">{formatNpr(line.amount, true, language)}</span>
              </div>
            ))}
          </div>
          <div className="pt-3 border-t-2 border-border-strong flex justify-between text-sm font-bold text-ink-primary">
            <span>{tx(language, 'Total Liabilities & Equity', 'जम्मा दायित्व र पूँजी')}</span>
            <span className="font-mono tabular-nums">
              {formatNpr(balanceSheet.totalLiabilitiesAndEquity, true, language)}
            </span>
          </div>
        </div>
      </section>
    </div>
  </div>
);
