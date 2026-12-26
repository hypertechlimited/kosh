import React, { useMemo, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Download,
  FileCheck2,
  Printer,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { runCaAuditVerification, type CaAuditCheckItem } from '../../core/auditPack';
import {
  adToBs,
  formatAdDisplay,
  formatBsDisplay,
  formatCount,
  formatFiscalYear,
  formatNpr,
  resolveActiveDateBs,
} from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { printElementIsolated } from '../../core/printEngine';
import { runPluginConformanceSuite } from '../../core/plugins/harness';
import type { KoshLedgerState, Language } from '../../core/types';
import { Button, StatusLabel } from '../ui';

export interface AuditReportPanelProps {
  state: KoshLedgerState;
  language: Language;
  activeOperatorName?: string;
  activeStaffRoleLabel?: string;
}

const CATEGORY_LABELS: Record<CaAuditCheckItem['category'], { en: string; ne: string }> = {
  DOUBLE_ENTRY: { en: 'Double-Entry GL', ne: 'दोहोरो प्रविष्टि' },
  SUBLEDGER: { en: 'Subledgers & Stock', ne: 'उप-खाता र स्टक' },
  TAX_BOOK: { en: 'Tax & IRD Compliance', ne: 'कर र IRD नियम' },
  SEQUENCE: { en: 'Bill Sequences', ne: 'बिल क्रम' },
  INTEGRITY: { en: 'Hash & Audit Trail', ne: 'ह्यास र अडिट चेन' },
};

export const AuditReportPanel: React.FC<AuditReportPanelProps> = ({
  state,
  language,
  activeOperatorName,
  activeStaffRoleLabel,
}) => {
  const [auditNonce, setAuditNonce] = useState(0);
  const printTargetRef = useRef<HTMLDivElement | null>(null);

  const report = useMemo(() => {
    void auditNonce;
    return runCaAuditVerification(state);
  }, [state, auditNonce]);

  const conformance = useMemo(() => {
    void auditNonce;
    return runPluginConformanceSuite(state);
  }, [state, auditNonce]);

  const generatedAd = report.generatedAtIso.slice(0, 10);
  const generatedBs = useMemo(() => {
    try {
      return adToBs(generatedAd).formatted;
    } catch {
      return state.journalEntries[0]?.dateBs ?? resolveActiveDateBs(state.company.activeDateAd);
    }
  }, [generatedAd, state.journalEntries, state.company.activeDateAd]);

  const passCount = report.checks.filter((c) => c.status === 'PASS').length;
  const warnCount = report.checks.filter((c) => c.status === 'WARN').length;
  const failCount = report.checks.filter((c) => c.status === 'FAIL').length;

  const handleDownloadJson = () => {
    const payload = {
      ...report,
      conformance: {
        passed: conformance.passed,
        checkedPlugins: conformance.checkedPlugins,
        sealedCoreVerified: conformance.sealedCoreVerified,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kosh-ca-audit-report-${state.company.panVatNo}-${state.company.fiscalYear.replace('/', '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintReport = () => {
    if (!printTargetRef.current) return;
    printElementIsolated({
      title: `${state.company.legalName} — CA Audit Report (FY ${state.company.fiscalYear})`,
      element: printTargetRef.current,
      format: 'a4',
    });
  };

  const verdictTone =
    report.overallStatus === 'VERIFIED'
      ? 'positive'
      : report.overallStatus === 'ATTENTION'
        ? 'caution'
        : 'critical';

  const verdictLabel =
    report.overallStatus === 'VERIFIED'
      ? tx(language, 'VERIFIED — AUDIT READY', 'प्रमाणित — अडिटका लागि तयार')
      : report.overallStatus === 'ATTENTION'
        ? tx(language, 'ATTENTION — REVIEW WARNINGS', 'ध्यान दिनुपर्ने — समीक्षा बाँकी')
        : tx(language, 'ACTION REQUIRED — EXCEPTIONS FOUND', 'सुधार आवश्यक — त्रुटि भेटियो');

  const preparerName = activeOperatorName || state.company.operatorName || tx(language, 'Accountant', 'लेखापाल');

  return (
    <div id="ca-audit-report-panel" className="space-y-5">
      {/* Control Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(
                language,
                'Chartered Accountant (CA) Statutory Self-Audit Report',
                'चार्टर्ड एकाउन्टेन्ट (CA) वैधानिक स्व-अडिट प्रतिवेदन'
              )}
            </h2>
            <StatusLabel tone={verdictTone}>{verdictLabel}</StatusLabel>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {tx(
              language,
              `${passCount} passed · ${warnCount} review warning(s) · ${failCount} failure(s) · ${conformance.checkedPlugins} plugin verifier(s) checked`,
              `${formatCount(passCount, language)} पास · ${formatCount(warnCount, language)} समीक्षा · ${formatCount(failCount, language)} त्रुटि · ${formatCount(conformance.checkedPlugins, language)} प्लग जाँच`
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button size="sm" variant="secondary" onClick={() => setAuditNonce((n) => n + 1)}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Re-run Checks', 'पुनः जाँच गर्नुहोस्')}
          </Button>
          <Button size="sm" variant="secondary" onClick={handleDownloadJson}>
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Export JSON', 'JSON डाउनलोड')}
          </Button>
          <Button size="sm" variant="primary" onClick={handlePrintReport}>
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Print / Save PDF', 'प्रिन्ट / PDF')}
          </Button>
        </div>
      </div>

      {/* Printable A4 Audit Report Sheet */}
      <div
        ref={printTargetRef}
        className="print-a4-invoice bg-white border border-slate-200 dark:border-slate-700 rounded-lg p-6 space-y-6 text-xs text-slate-800"
      >
        {/* Letterhead & Audit Metadata */}
        <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b-2 border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
              <h3 className="text-base font-bold text-slate-900">
                {state.company.legalName}
                {state.company.branchName ? ` — ${state.company.branchName}` : ''}
              </h3>
            </div>
            <p className="text-slate-600">{state.company.address}</p>
            <p className="font-mono text-slate-700">
              {tx(language, 'PAN / VAT:', 'प्यान / भ्याट:')} {formatCount(state.company.panVatNo, language)} ·{' '}
              {tx(language, 'Phone:', 'फोन:')} {formatCount(state.company.phone, language)}
            </p>
          </div>

          <div className="sm:text-right space-y-1 shrink-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
              {tx(language, 'Statutory Compliance & Audit Pack', 'वैधानिक अनुपालन तथा अडिट प्रतिवेदन')}
            </p>
            <p className="font-mono font-semibold text-slate-900">
              {tx(language, 'Fiscal Year:', 'आर्थिक वर्ष:')} {formatFiscalYear(report.fiscalYear, language)}
            </p>
            <p className="text-slate-600">
              {tx(language, 'Audit Date:', 'जाँच मिति:')} {formatBsDisplay(generatedBs, language)} (
              {formatAdDisplay(generatedAd, language)})
            </p>
            <p className="text-slate-500">
              {tx(language, 'Prepared by:', 'तयार गर्ने:')} {preparerName}
              {activeStaffRoleLabel ? ` (${activeStaffRoleLabel})` : ''}
            </p>
          </div>
        </header>

        {/* Financial Tie-Out Snapshot */}
        <section className="space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            {tx(language, '1. Financial Control & General Ledger Summary', '१. वित्तीय नियन्त्रण र मुख्य खाता सारांश')}
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
              <p className="text-slate-500">{tx(language, 'Trial Debit / Credit', 'ट्रायल डे./क्रे.')}</p>
              <p className="mt-1 font-mono tabular-nums font-semibold text-slate-900">
                {formatNpr(report.financialSnapshot.trialDebit, true, language)}
              </p>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
              <p className="text-slate-500">{tx(language, 'Net Sales Revenue', 'खुद बिक्री आम्दानी')}</p>
              <p className="mt-1 font-mono tabular-nums font-semibold text-slate-900">
                {formatNpr(report.financialSnapshot.netSales, true, language)}
              </p>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
              <p className="text-slate-500">{tx(language, 'Net Operating Profit', 'खुद सञ्चालन नाफा')}</p>
              <p
                className={`mt-1 font-mono tabular-nums font-semibold ${
                  report.financialSnapshot.netProfit >= 0 ? 'text-teal-800' : 'text-rose-700'
                }`}
              >
                {formatNpr(report.financialSnapshot.netProfit, true, language)}
              </p>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
              <p className="text-slate-500">{tx(language, 'Cash & Bank Balance', 'नगद र बैंक मौज्दात')}</p>
              <p className="mt-1 font-mono tabular-nums font-semibold text-slate-900">
                {formatNpr(report.financialSnapshot.cashAndBank, true, language)}
              </p>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
              <p className="text-slate-500">{tx(language, 'Inventory GL 1300', 'मौज्दात GL १३००')}</p>
              <p className="mt-1 font-mono tabular-nums font-semibold text-slate-900">
                {formatNpr(report.financialSnapshot.inventoryValue, true, language)}
              </p>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
              <p className="text-slate-500">{tx(language, 'Net VAT + TDS Due', 'भ्याट र TDS दायित्व')}</p>
              <p className="mt-1 font-mono tabular-nums font-semibold text-slate-900">
                {formatNpr(
                  report.financialSnapshot.netVatPayable + report.financialSnapshot.pendingTdsSsf,
                  true,
                  language
                )}
              </p>
            </div>
          </div>
        </section>

        {/* Document Sequence & Subledger Footprint */}
        <section className="space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            {tx(language, '2. Document Volume & Sequence Footprint', '२. कागजात संख्या र क्रम विवरण')}
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs">
            <div className="p-2.5 border border-slate-200 rounded">
              <p className="text-slate-500">{tx(language, 'Invoices (INV)', 'कर बीजक')}</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5">
                {formatCount(report.metrics.invoiceCount, language)}
              </p>
            </div>
            <div className="p-2.5 border border-slate-200 rounded">
              <p className="text-slate-500">{tx(language, 'Credit Notes', 'क्रेडिट नोट')}</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5">
                {formatCount(report.metrics.creditNoteCount, language)}
              </p>
            </div>
            <div className="p-2.5 border border-slate-200 rounded">
              <p className="text-slate-500">{tx(language, 'Challans (DC)', 'चलानी (DC)')}</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5">
                {formatCount(report.metrics.challanCount, language)}
              </p>
            </div>
            <div className="p-2.5 border border-slate-200 rounded">
              <p className="text-slate-500">{tx(language, 'Gate Passes', 'गेट पास')}</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5">
                {formatCount(report.metrics.gatePassCount, language)}
              </p>
            </div>
            <div className="p-2.5 border border-slate-200 rounded">
              <p className="text-slate-500">{tx(language, 'Purchase Bills', 'खरिद बिल')}</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5">
                {formatCount(report.metrics.purchaseCount, language)}
              </p>
            </div>
            <div className="p-2.5 border border-slate-200 rounded">
              <p className="text-slate-500">{tx(language, 'Vouchers (JV)', 'जर्नल भौचर')}</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5">
                {formatCount(report.metrics.journalEntryCount, language)}
              </p>
            </div>
            <div className="p-2.5 border border-slate-200 rounded">
              <p className="text-slate-500">{tx(language, 'Audit Links', 'अडिट चेन')}</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5">
                {formatCount(report.metrics.auditLogCount, language)}
              </p>
            </div>
            <div className="p-2.5 border border-slate-200 rounded">
              <p className="text-slate-500">{tx(language, 'Daybook Overrides', 'बन्द सच्याइ')}</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5">
                {formatCount(report.metrics.daybookOverrideCount, language)}
              </p>
            </div>
          </div>
        </section>

        {/* 10-Point Statutory Audit Control Matrix */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              {tx(
                language,
                '3. 10-Point Statutory & Internal Control Checklist',
                '३. १०-बुँदे वैधानिक तथा आन्तरिक नियन्त्रण जाँच सूची'
              )}
            </h4>
            <span className="font-mono text-slate-500">
              {tx(language, 'Sealed Core:', 'कोर सुरक्षा:')}{' '}
              {conformance.sealedCoreVerified
                ? tx(language, 'Intact', 'सुरक्षित')
                : tx(language, 'Alert', 'त्रुटि')}
            </span>
          </div>

          <table
            data-print-table="true"
            className="w-full text-left border-collapse border border-slate-300 text-xs"
          >
            <thead className="bg-slate-50">
              <tr>
                <th className="py-2 px-3 border border-slate-300 font-semibold w-10">
                  {tx(language, '#', 'क्र.सं.')}
                </th>
                <th className="py-2 px-3 border border-slate-300 font-semibold">
                  {tx(language, 'Category', 'वर्ग')}
                </th>
                <th className="py-2 px-3 border border-slate-300 font-semibold">
                  {tx(language, 'Audit Control & Verification Detail', 'अडिट नियन्त्रण र विवरण')}
                </th>
                <th className="py-2 px-3 border border-slate-300 font-semibold text-right w-28">
                  {tx(language, 'Result', 'नतिजा')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {report.checks.map((item, idx) => {
                const cat = CATEGORY_LABELS[item.category];
                return (
                  <tr key={item.id}>
                    <td className="py-2 px-3 border border-slate-200 font-mono text-slate-500">
                      {formatCount(idx + 1, language)}
                    </td>
                    <td className="py-2 px-3 border border-slate-200 whitespace-nowrap font-medium text-slate-700">
                      {tx(language, cat.en, cat.ne)}
                    </td>
                    <td className="py-2 px-3 border border-slate-200">
                      <p className="font-semibold text-slate-900">{item.title}</p>
                      <p className="text-slate-600 mt-0.5">{item.detail}</p>
                    </td>
                    <td className="py-2 px-3 border border-slate-200 text-right whitespace-nowrap">
                      <StatusLabel
                        tone={
                          item.status === 'PASS'
                            ? 'positive'
                            : item.status === 'WARN'
                              ? 'caution'
                              : 'critical'
                        }
                        showIcon={false}
                      >
                        {item.status}
                      </StatusLabel>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* Active Plugin Audit Findings (if any enabled) */}
        {report.pluginFindings.length > 0 && (
          <section className="space-y-2.5 print-break-avoid">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600 flex items-center gap-1.5">
              <FileCheck2 className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              {tx(language, '4. Enabled Compliance Plug Checks', '४. सक्रिय प्लग अनुपालन जाँच')}
            </h4>
            <table
              data-print-table="true"
              className="w-full text-left border-collapse border border-slate-300 text-xs"
            >
              <tbody className="divide-y divide-slate-200">
                {report.pluginFindings.map((pf, idx) => (
                  <tr key={`${pf.pluginId}-${pf.code}-${idx}`}>
                    <td className="py-2 px-3 border border-slate-200">
                      <p className="font-semibold text-slate-900">
                        {pf.title} <span className="font-mono text-slate-500">({pf.pluginId})</span>
                      </p>
                      <p className="text-slate-600 mt-0.5">{pf.detail}</p>
                    </td>
                    <td className="py-2 px-3 border border-slate-200 text-right w-28 whitespace-nowrap">
                      <StatusLabel
                        tone={
                          pf.severity === 'PASS'
                            ? 'positive'
                            : pf.severity === 'WARN'
                              ? 'caution'
                              : 'critical'
                        }
                        showIcon={false}
                      >
                        {pf.severity}
                      </StatusLabel>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {/* Signature Block */}
        <footer className="grid grid-cols-3 gap-6 pt-8 mt-4 border-t border-slate-200 text-center text-xs text-slate-600 print-break-avoid">
          <div>
            <div className="border-t border-slate-400 pt-1.5 font-medium text-slate-800">
              {tx(language, 'Prepared By', 'तयार पार्ने')}
            </div>
            <p className="text-slate-500 mt-0.5">
              {preparerName}
              {activeStaffRoleLabel ? ` · ${activeStaffRoleLabel}` : ''}
            </p>
          </div>
          <div>
            <div className="border-t border-slate-400 pt-1.5 font-medium text-slate-800">
              {tx(language, 'Management Sign-off', 'व्यवस्थापन स्वीकृति')}
            </div>
            <p className="text-slate-500 mt-0.5">{state.company.legalName}</p>
          </div>
          <div>
            <div className="border-t border-slate-400 pt-1.5 font-medium text-slate-800">
              {tx(language, 'Statutory Auditor / CA Stamp', 'लेखापरीक्षक / CA छाप')}
            </div>
            <p className="text-slate-500 mt-0.5 flex items-center justify-center gap-1">
              <CheckCircle2 className="w-3 h-3 text-teal-700" aria-hidden="true" />
              {tx(language, 'ICAN Membership No.', 'ICAN सदस्यता नं.')}
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
};
