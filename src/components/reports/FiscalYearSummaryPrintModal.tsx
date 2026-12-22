import { Printer } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import {
  computeBalanceSheet,
  computeFinancialSummary,
  computePartyBalances,
  computeTrialBalance,
  roundPaisa,
} from '../../core/doubleEntry';
import { tx } from '../../core/i18n';
import { calculateSchedule2Depreciation } from '../../core/nepalTaxSuite';
import { verifyAuditChain } from '../../core/irdEngine';
import type { KoshLedgerState, Language } from '../../core/types';
import { Button, Modal } from '../ui';

export interface FiscalYearSummaryPrintModalProps {
  open: boolean;
  onClose: () => void;
  state: KoshLedgerState;
  language: Language;
}

export function FiscalYearSummaryPrintModal({
  open,
  onClose,
  state,
  language,
}: FiscalYearSummaryPrintModalProps) {
  if (!open) return null;

  const summary = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);
  const trial = computeTrialBalance(state.accounts, state.journalEntries);
  const balanceSheet = computeBalanceSheet(state.accounts, state.journalEntries, state.purchases);
  const partyBalances = computePartyBalances(
    state.parties,
    state.invoices,
    state.creditNotes,
    state.purchases,
    state.udharoSettlements,
    state.debitNotes ?? [],
    state.pdcCheques ?? [],
    state.advances ?? []
  );
  const schedule2 = calculateSchedule2Depreciation(state.fixedAssets ?? [], state.company.fiscalYear);
  const audit = verifyAuditChain(state.auditLogs);

  const receivableTotal = roundPaisa(
    partyBalances.reduce((sum, p) => sum + (p.receivableBalance > 0 ? p.receivableBalance : 0), 0)
  );
  const payableTotal = roundPaisa(
    partyBalances.reduce((sum, p) => sum + (p.payableBalance > 0 ? p.payableBalance : 0), 0)
  );
  const pendingVendorTds = roundPaisa(
    state.purchases
      .filter((p) => p.tdsAmount > 0 && !p.tdsDeposited)
      .reduce((sum, p) => sum + Math.max(0, p.tdsAmount - (p.tdsReversedAmount ?? 0)), 0)
  );
  const pendingSalaryTds = roundPaisa(
    (state.payrollRecords ?? [])
      .filter((pr) => !pr.tdsDeposited && pr.monthlySalaryTds > 0)
      .reduce((sum, pr) => sum + pr.monthlySalaryTds, 0)
  );
  const pendingSsf = roundPaisa(
    (state.payrollRecords ?? [])
      .filter((pr) => !pr.ssfDeposited)
      .reduce((sum, pr) => sum + pr.monthlyRetirementEmployee + pr.monthlyRetirementEmployer, 0)
  );
  const totalPurchasesBase = roundPaisa(state.purchases.reduce((sum, p) => sum + p.baseAmount, 0));
  const totalDebitNotes = roundPaisa((state.debitNotes ?? []).reduce((sum, d) => sum + d.baseAmount, 0));
  const totalAssetsWdv = roundPaisa(
    schedule2.rows.reduce((sum, r) => sum + Math.max(0, r.wdvOpening - r.annualDepreciation), 0)
  );
  const latestBsDate = state.journalEntries[0]?.dateBs
    ? formatBsDisplay(state.journalEntries[0].dateBs, language)
    : `FY ${state.company.fiscalYear}`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="fy-summary-print-title"
      title={tx(
        language,
        `Nepali BS Fiscal-Year Summary (FY ${state.company.fiscalYear})`,
        `नेपाली वि.सं. आर्थिक वर्ष सारांश (आ.व. ${state.company.fiscalYear})`
      )}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 no-print border-b border-slate-200 dark:border-slate-800 pb-3">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {tx(
              language,
              'A4 bilingual statutory summary formatted for your CA/Auditor and IRD annual filing.',
              'लेखापरीक्षक (CA) तथा वार्षिक कर विवरणको लागि A4 द्विभाषिक सारांश प्रतिवेदन।'
            )}
          </p>
          <Button size="sm" variant="primary" onClick={() => window.print()}>
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Print A4 Summary', 'A4 प्रिन्ट गर्नुहोस्')}
          </Button>
        </div>

        <article className="print-a4-invoice bg-white border border-slate-200 dark:border-slate-700 rounded-md p-6 space-y-5 text-xs text-slate-800">
          {/* Header */}
          <header className="flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-4">
            <div className="space-y-0.5">
              <h2 className="text-base font-bold text-slate-900">{state.company.legalName}</h2>
              <p className="text-slate-600">{state.company.address}</p>
              <p className="font-mono text-slate-700">
                {tx(language, 'PAN / VAT No:', 'पान / भ्याट नं:')} {state.company.panVatNo}
                {state.company.phone ? ` · ${state.company.phone}` : ''}
              </p>
            </div>
            <div className="text-right space-y-0.5 shrink-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
                {tx(language, 'Annual Financial & Tax Summary', 'वार्षिक वित्तीय तथा कर सारांश')}
              </p>
              <p className="font-mono font-semibold text-slate-900">
                {tx(language, 'FY', 'आ.व.')} {state.company.fiscalYear} (BS)
              </p>
              <p className="text-slate-500">
                {tx(language, 'Latest Entry:', 'पछिल्लो प्रविष्टि:')} {latestBsDate}
              </p>
            </div>
          </header>

          {/* Trading & VAT Summary Table */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              {tx(language, '1. Sales, Purchases & 13% VAT Position', '१. बिक्री, खरिद र १३% भ्याट स्थिति')}
            </h3>
            <table data-print-table="true" className="w-full text-left border-collapse border border-slate-300 text-xs">
              <thead className="bg-slate-50">
                <tr>
                  <th className="py-2 px-3 border border-slate-300 font-semibold">{tx(language, 'Particulars', 'विवरण')}</th>
                  <th className="py-2 px-3 border border-slate-300 font-semibold text-right">{tx(language, 'Count', 'संख्या')}</th>
                  <th className="py-2 px-3 border border-slate-300 font-semibold text-right">{tx(language, 'Amount (NPR)', 'रकम (रु)')}</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums">
                <tr>
                  <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'Gross Sales (Tax Invoices)', 'कुल बिक्री (कर बीजक)')}</td>
                  <td className="py-1.5 px-3 border border-slate-200 text-right">{state.invoices.length}</td>
                  <td className="py-1.5 px-3 border border-slate-200 text-right">{formatNpr(summary.totalRevenue, false, language)}</td>
                </tr>
                <tr>
                  <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'Less: Sales Returns (Credit Notes)', 'घट: बिक्री फिर्ता (क्रेडिट नोट)')}</td>
                  <td className="py-1.5 px-3 border border-slate-200 text-right">{state.creditNotes.length}</td>
                  <td className="py-1.5 px-3 border border-slate-200 text-right">-{formatNpr(summary.salesReturns, false, language)}</td>
                </tr>
                <tr className="bg-slate-50/70 font-semibold">
                  <td className="py-1.5 px-3 border border-slate-300 font-sans">{tx(language, 'Net Sales Revenue', 'खुद बिक्री आम्दानी')}</td>
                  <td className="py-1.5 px-3 border border-slate-300 text-right">—</td>
                  <td className="py-1.5 px-3 border border-slate-300 text-right">{formatNpr(summary.netSales, false, language)}</td>
                </tr>
                <tr>
                  <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'Gross Purchases (Base Amount)', 'कुल खरिद (आधार रकम)')}</td>
                  <td className="py-1.5 px-3 border border-slate-200 text-right">{state.purchases.length}</td>
                  <td className="py-1.5 px-3 border border-slate-200 text-right">{formatNpr(totalPurchasesBase, false, language)}</td>
                </tr>
                <tr>
                  <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'Less: Purchase Returns (Debit Notes)', 'घट: खरिद फिर्ता (डेबिट नोट)')}</td>
                  <td className="py-1.5 px-3 border border-slate-200 text-right">{(state.debitNotes ?? []).length}</td>
                  <td className="py-1.5 px-3 border border-slate-200 text-right">-{formatNpr(totalDebitNotes, false, language)}</td>
                </tr>
                <tr>
                  <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'Output VAT Collected (GL 2100)', 'उठाएको बिक्री भ्याट (GL 2100)')}</td>
                  <td className="py-1.5 px-3 border border-slate-200 text-right">—</td>
                  <td className="py-1.5 px-3 border border-slate-200 text-right">{formatNpr(summary.outputVat, false, language)}</td>
                </tr>
                <tr>
                  <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'Input VAT Credit (GL 1200)', 'दाबी योग्य खरिद भ्याट (GL 1200)')}</td>
                  <td className="py-1.5 px-3 border border-slate-200 text-right">—</td>
                  <td className="py-1.5 px-3 border border-slate-200 text-right">{formatNpr(summary.inputVat, false, language)}</td>
                </tr>
                <tr className="bg-teal-50/60 font-semibold text-teal-900">
                  <td className="py-1.5 px-3 border border-slate-300 font-sans">
                    {summary.netVatPayable >= 0
                      ? tx(language, 'Net VAT Payable to IRD', 'तिर्नुपर्ने खुद भ्याट')
                      : tx(language, 'VAT Credit Carry-Forward', 'भ्याट क्रेडिट बाँकी')}
                  </td>
                  <td className="py-1.5 px-3 border border-slate-300 text-right">—</td>
                  <td className="py-1.5 px-3 border border-slate-300 text-right">{formatNpr(Math.abs(summary.netVatPayable), false, language)}</td>
                </tr>
              </tbody>
            </table>
          </section>

          {/* Statutory & Balance Snapshot */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                {tx(language, '2. Profit, Assets & Working Capital', '२. नाफा, सम्पत्ति र चालु पूँजी')}
              </h3>
              <table data-print-table="true" className="w-full text-left border-collapse border border-slate-300 text-xs">
                <tbody className="font-mono tabular-nums">
                  <tr>
                    <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'Total Expenses', 'जम्मा खर्च')}</td>
                    <td className="py-1.5 px-3 border border-slate-200 text-right">{formatNpr(summary.totalExpenses, false, language)}</td>
                  </tr>
                  <tr className="font-semibold bg-slate-50/70">
                    <td className="py-1.5 px-3 border border-slate-300 font-sans">{tx(language, 'Net Profit / (Loss)', 'खुद नाफा / (नोक्सान)')}</td>
                    <td className="py-1.5 px-3 border border-slate-300 text-right">{formatNpr(summary.netProfit, false, language)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'Cash & Bank Balance', 'नगद र बैंक मौज्दात')}</td>
                    <td className="py-1.5 px-3 border border-slate-200 text-right">{formatNpr(summary.cashAndBank, false, language)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'Udharo Receivable (AR)', 'लिनुपर्ने उधारो')}</td>
                    <td className="py-1.5 px-3 border border-slate-200 text-right">{formatNpr(receivableTotal, false, language)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'Suppliers Payable (AP)', 'तिर्नुपर्ने साहु')}</td>
                    <td className="py-1.5 px-3 border border-slate-200 text-right">{formatNpr(payableTotal, false, language)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'Fixed Assets Closing WDV', 'स्थिर सम्पत्ति खुद मूल्य')}</td>
                    <td className="py-1.5 px-3 border border-slate-200 text-right">{formatNpr(totalAssetsWdv, false, language)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                {tx(language, '3. Pending TDS, SSF & Integrity Check', '३. बाँकी कर, SSF र अडिट जाँच')}
              </h3>
              <table data-print-table="true" className="w-full text-left border-collapse border border-slate-300 text-xs">
                <tbody className="font-mono tabular-nums">
                  <tr>
                    <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'Pending Vendor/Rent TDS', 'बाँकी सेवा/भाडा TDS')}</td>
                    <td className="py-1.5 px-3 border border-slate-200 text-right">{formatNpr(pendingVendorTds, false, language)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'Pending Salary TDS (11112)', 'बाँकी तलब TDS')}</td>
                    <td className="py-1.5 px-3 border border-slate-200 text-right">{formatNpr(pendingSalaryTds, false, language)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'Pending SSF / EPF (GL 2300)', 'बाँकी SSF / सञ्चय कोष')}</td>
                    <td className="py-1.5 px-3 border border-slate-200 text-right">{formatNpr(pendingSsf, false, language)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'Trial Balance Total (Dr = Cr)', 'सन्तुलन परीक्षण (डे.=क्रे.)')}</td>
                    <td className="py-1.5 px-3 border border-slate-200 text-right">
                      {trial.isBalanced ? tx(language, 'Balanced', 'मिलेको छ') : tx(language, 'Mismatch', 'असन्तुलित')}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'Balance Sheet Total', 'वासलात जम्मा')}</td>
                    <td className="py-1.5 px-3 border border-slate-200 text-right">{formatNpr(balanceSheet.totalAssets, false, language)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 border border-slate-200 font-sans">{tx(language, 'SHA-256 Audit Chain', 'SHA-256 अडिट चेन')}</td>
                    <td className="py-1.5 px-3 border border-slate-200 text-right">
                      {audit.valid
                        ? `${tx(language, 'Verified', 'प्रमाणित')} (${state.auditLogs.length})`
                        : tx(language, 'Broken', 'त्रुटि')}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Signature Footer */}
          <footer className="grid grid-cols-3 gap-6 pt-8 mt-4 border-t border-slate-200 text-center text-xs text-slate-600 print-break-avoid">
            <div>
              <div className="border-t border-slate-400 pt-1.5 font-medium text-slate-800">
                {tx(language, 'Prepared By', 'तयार पार्ने')}
              </div>
              <p className="text-slate-500 mt-0.5">{state.company.operatorName || 'Accountant'}</p>
            </div>
            <div>
              <div className="border-t border-slate-400 pt-1.5 font-medium text-slate-800">
                {tx(language, 'Checked By (Owner / Director)', 'जाँच गर्ने (मालिक / निर्देशक)')}
              </div>
              <p className="text-slate-500 mt-0.5">{state.company.legalName}</p>
            </div>
            <div>
              <div className="border-t border-slate-400 pt-1.5 font-medium text-slate-800">
                {tx(language, 'Auditor / CA Stamp', 'लेखापरीक्षक / CA छाप')}
              </div>
              <p className="text-slate-500 mt-0.5">ICAN Membership No.</p>
            </div>
          </footer>
        </article>
      </div>
    </Modal>
  );
}
