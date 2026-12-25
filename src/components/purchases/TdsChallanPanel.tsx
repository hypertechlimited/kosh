import React from 'react';
import { Landmark } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import { roundPaisa } from '../../core/doubleEntry';
import { tx } from '../../core/i18n';
import type { Language, PayrollRecord, PurchaseBill } from '../../core/types';
import { Button, DataTable } from '../ui';

export interface TdsChallanPanelProps {
  language: Language;
  focusTarget?: string;
  statutorySummary: {
    vendorTds: number;
    salaryTds: number;
    ssfPayable: number;
  };
  challanRef: string;
  onChangeChallanRef: (val: string) => void;
  challanError: string;
  pendingVendorTdsBills: PurchaseBill[];
  pendingPayrollStatutory: PayrollRecord[];
  onDepositTds: (purchaseId: string) => void;
  onDepositPayroll: (payrollId: string, kind: 'SALARY_TDS' | 'SSF_PF' | 'BOTH') => void;
}

export const TdsChallanPanel: React.FC<TdsChallanPanelProps> = ({
  language,
  focusTarget,
  statutorySummary,
  challanRef,
  onChangeChallanRef,
  challanError,
  pendingVendorTdsBills,
  pendingPayrollStatutory,
  onDepositTds,
  onDepositPayroll,
}) => {
  return (
    <div
      id="tds-deposit-card"
      className={`space-y-6 ${focusTarget === 'tds-deposit-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
    >
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {tx(language, 'Pending Vendor/Rent TDS (GL 2200)', 'बाँकी आपूर्तिकर्ता/भाडा TDS (GL 2200)')}
          </p>
          <p className="mt-1.5 text-xl font-semibold text-amber-700 dark:text-amber-400 font-mono tabular-nums">
            {formatNpr(statutorySummary.vendorTds, true, language)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {tx(language, 'Pending Salary TDS (Heading 11112)', 'बाँकी पारिश्रमिक TDS (शीर्षक ११११२)')}
          </p>
          <p className="mt-1.5 text-xl font-semibold text-amber-700 dark:text-amber-400 font-mono tabular-nums">
            {formatNpr(statutorySummary.salaryTds, true, language)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {tx(language, 'Pending SSF / EPF Payable (GL 2300)', 'बाँकी SSF / सञ्चय कोष (GL 2300)')}
          </p>
          <p className="mt-1.5 text-xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {formatNpr(statutorySummary.ssfPayable, true, language)}
          </p>
        </div>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Landmark className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
              {tx(language, 'IRD e-TDS & SSF Challan Remittance Desk', 'IRD e-TDS र SSF दाखिला डेस्क')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                language,
                'Deposit withheld taxes by the 25th of next BS month to clear GL 2200 / GL 2300 against Bank (GL 1020).',
                'बैंक (GL 1020) बाट अर्को महिनाको २५ गते भित्र कट्टा कर दाखिला गरी GL 2200 / 2300 फर्स्योट गर्नुहोस्।'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="challan-ref-input" className="text-slate-600 dark:text-slate-300 whitespace-nowrap">
              {tx(language, 'Bank / e-TDS Voucher Ref:', 'बैंक / e-TDS भौचर नं:')}
            </label>
            <input
              id="challan-ref-input"
              type="text"
              value={challanRef}
              onChange={(e) => onChangeChallanRef(e.target.value)}
              placeholder={tx(language, 'Optional Challan No', 'ऐच्छिक भौचर नं')}
              className="min-h-10 px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono w-44"
            />
          </div>
        </div>

        {challanError && (
          <div
            role="alert"
            className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-md"
          >
            {challanError}
          </div>
        )}

        <div className="space-y-4">
          <div>
            <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
              {tx(language, '1. Pending Vendor / Service / Rent TDS', '१. बाँकी सेवा / आपूर्तिकर्ता / घरभाडा TDS')} ({pendingVendorTdsBills.length})
            </h3>
            {pendingVendorTdsBills.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 p-3 bg-slate-50 dark:bg-slate-950 rounded border border-slate-200 dark:border-slate-800">
                {tx(language, 'All vendor & rent TDS withholdings are deposited.', 'सबै सेवा तथा घरभाडा TDS दाखिला भइसकेको छ।')}
              </p>
            ) : (
              <div className="md:border md:border-slate-200 dark:md:border-slate-800 md:rounded-md md:overflow-hidden">
                <DataTable
                  size="xs"
                  rows={pendingVendorTdsBills}
                  rowKey={(p) => p.id}
                  caption={tx(language, 'Pending vendor TDS bills', 'बाँकी सेवा तथा आपूर्तिकर्ता TDS बिल')}
                  columns={[
                    {
                      key: 'ref',
                      primary: true,
                      header: tx(language, 'Ref No', 'सन्दर्भ नं'),
                      cell: (p) => <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{p.billRefNo}</span>,
                    },
                    {
                      key: 'supplier',
                      header: tx(language, 'Supplier & PAN', 'आपूर्तिकर्ता र प्यान'),
                      cell: (p) => `${p.supplierName} (${p.supplierPan || 'N/A'})`,
                    },
                    {
                      key: 'due',
                      header: tx(language, 'Due By (BS)', 'अन्तिम म्याद (वि.सं.)'),
                      cell: (p) => (
                        <span className="text-amber-800 dark:text-amber-400 font-mono">{formatBsDisplay(p.tdsDueDateBs, language)}</span>
                      ),
                    },
                    {
                      key: 'remaining',
                      header: tx(language, 'Remaining TDS', 'बाँकी TDS'),
                      align: 'right',
                      numeric: true,
                      cell: (p) => (
                        <span className="font-semibold">
                          {formatNpr(roundPaisa(p.tdsAmount - (p.tdsReversedAmount ?? 0)), false, language)}
                        </span>
                      ),
                    },
                    {
                      key: 'action',
                      header: tx(language, 'Action', 'कार्य'),
                      align: 'right',
                      cell: (p) => (
                        <Button
                          size="xs"
                          variant="primary"
                          onClick={() => onDepositTds(p.id)}
                        >
                          {tx(language, 'Deposit Vendor TDS', 'TDS दाखिला गर्नुहोस्')}
                        </Button>
                      ),
                    },
                  ]}
                />
              </div>
            )}
          </div>

          <div>
            <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
              {tx(language, '2. Pending Salary TDS (11112) & SSF/PF Remittances', '२. बाँकी पारिश्रमिक TDS (११११२) र SSF/PF दाखिला')} ({pendingPayrollStatutory.length})
            </h3>
            {pendingPayrollStatutory.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 p-3 bg-slate-50 dark:bg-slate-950 rounded border border-slate-200 dark:border-slate-800">
                {tx(language, 'All posted payroll Salary TDS and SSF/PF liabilities are remitted.', 'सबै पारिश्रमिक TDS र SSF/PF दायित्व दाखिला भइसकेको छ।')}
              </p>
            ) : (
              <div className="md:border md:border-slate-200 dark:md:border-slate-800 md:rounded-md md:overflow-hidden">
                <DataTable
                  size="xs"
                  rows={pendingPayrollStatutory}
                  rowKey={(pr) => pr.id}
                  caption={tx(language, 'Pending salary TDS and SSF remittances', 'बाँकी पारिश्रमिक TDS र SSF/PF दाखिला')}
                  columns={[
                    {
                      key: 'payrollNo',
                      primary: true,
                      header: tx(language, 'Payroll No', 'तलब नं'),
                      cell: (pr) => <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{pr.payrollNo}</span>,
                    },
                    {
                      key: 'employee',
                      header: tx(language, 'Employee', 'कर्मचारी'),
                      cell: (pr) => `${pr.employeeName} · ${formatBsDisplay(pr.dateBs, language)}`,
                    },
                    {
                      key: 'tds',
                      header: tx(language, 'Salary TDS', 'तलब कर'),
                      align: 'right',
                      numeric: true,
                      cell: (pr) => {
                        const hasTds = !pr.tdsDeposited && pr.monthlySalaryTds > 0;
                        return hasTds ? (
                          formatNpr(pr.monthlySalaryTds, false, language)
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-400">{tx(language, 'Paid', 'भुक्तान')}</span>
                        );
                      },
                    },
                    {
                      key: 'ssf',
                      header: tx(language, 'SSF / PF (31%)', 'SSF / PF (३१%)'),
                      align: 'right',
                      numeric: true,
                      cell: (pr) => {
                        const ssfTotal = roundPaisa(pr.monthlyRetirementEmployee + pr.monthlyRetirementEmployer);
                        const hasSsf = !pr.ssfDeposited && ssfTotal > 0;
                        return hasSsf ? (
                          formatNpr(ssfTotal, false, language)
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-400">{tx(language, 'Paid', 'भुक्तान')}</span>
                        );
                      },
                    },
                    {
                      key: 'action',
                      header: tx(language, 'Remit Action', 'दाखिला कार्य'),
                      align: 'right',
                      cell: (pr) => {
                        const ssfTotal = roundPaisa(pr.monthlyRetirementEmployee + pr.monthlyRetirementEmployer);
                        const hasTds = !pr.tdsDeposited && pr.monthlySalaryTds > 0;
                        const hasSsf = !pr.ssfDeposited && ssfTotal > 0;
                        return (
                          <div className="inline-flex flex-wrap justify-end items-center gap-1.5 whitespace-nowrap">
                            {hasTds && (
                              <Button
                                size="xs"
                                variant="subtle"
                                onClick={() => onDepositPayroll(pr.id, 'SALARY_TDS')}
                              >
                                {tx(language, 'Deposit TDS', 'TDS दाखिला')}
                              </Button>
                            )}
                            {hasSsf && (
                              <Button
                                size="xs"
                                variant="secondary"
                                onClick={() => onDepositPayroll(pr.id, 'SSF_PF')}
                              >
                                {tx(language, 'Remit SSF', 'SSF दाखिला')}
                              </Button>
                            )}
                            {hasTds && hasSsf && (
                              <Button
                                size="xs"
                                variant="primary"
                                onClick={() => onDepositPayroll(pr.id, 'BOTH')}
                              >
                                {tx(language, 'Deposit Both', 'दुवै दाखिला')}
                              </Button>
                            )}
                          </div>
                        );
                      },
                    },
                  ]}
                />
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
