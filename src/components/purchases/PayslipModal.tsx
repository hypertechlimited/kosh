import React, { useEffect, useRef } from 'react';
import { Printer, X } from 'lucide-react';
import { amountToWordsNpr } from '../../core/amountInWords';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import type { CompanyProfile, Language, PayrollRecord } from '../../core/types';
import { useScrollLock } from '../../hooks/useScrollLock';

interface PayslipModalProps {
  record: PayrollRecord | null;
  company: CompanyProfile;
  language: Language;
  onClose: () => void;
}

export const PayslipModal: React.FC<PayslipModalProps> = ({
  record,
  company,
  language,
  onClose,
}) => {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isOpen = Boolean(record);
  useScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  if (!record) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 dark:bg-slate-950/75 p-4 overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payslip-title"
    >
      <div className="bg-white text-slate-900 border border-slate-300 rounded-lg w-full max-w-xl max-h-[90dvh] overflow-y-auto overscroll-y-contain p-6 space-y-4 print-a4-invoice">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-start gap-3">
            {company.logoDataUrl && (
              <img src={company.logoDataUrl} alt="" className="h-11 w-auto object-contain" />
            )}
            <div>
              <p className="text-[11px] font-mono font-semibold text-teal-800 uppercase">
                {tx(language, 'Monthly Salary Payslip', 'मासिक तलब स्लिप')}
              </p>
              <h2 id="payslip-title" className="text-base font-bold text-slate-900">{company.legalName}</h2>
              <p className="text-xs text-slate-600">{company.address} · PAN: {company.panVatNo}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx(language, 'Close payslip', 'बन्द गर्नुहोस्')}
            className="p-1 text-slate-500 hover:text-slate-800 no-print"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded p-3">
          <div>
            <p className="text-slate-500">{tx(language, 'Employee Name', 'कर्मचारीको नाम')}</p>
            <p className="font-semibold text-slate-900">{record.employeeName}</p>
            <p className="font-mono text-slate-600">PAN: {record.panNo || 'N/A'}</p>
          </div>
          <div className="text-right">
            <p className="text-slate-500">{tx(language, 'Payslip No.', 'स्लिप नं.')}</p>
            <p className="font-mono font-semibold text-slate-900">{record.payrollNo}</p>
            <p className="text-slate-600">{formatBsDisplay(record.dateBs, language)} · FY {record.fiscalYear}</p>
          </div>
        </div>

        <table data-print-table="true" className="w-full text-xs border-collapse border border-slate-200">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <th className="py-2 px-3 text-left">{tx(language, 'Component', 'शीर्षक')}</th>
              <th className="py-2 px-3 text-right">{tx(language, 'Amount (NPR)', 'रकम (रु)')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            <tr>
              <td className="py-2 px-3">{tx(language, 'Monthly Gross Salary', 'मासिक कुल तलब')}</td>
              <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNpr(record.monthlyGross, true, language)}</td>
            </tr>
            <tr>
              <td className="py-2 px-3 text-slate-600">
                {record.isSsfEnrolled
                  ? tx(language, 'Employer SSF Contribution (Info)', 'रोजगारदाता SSF योगदान')
                  : tx(language, 'Employer PF/CIT Contribution (Info)', 'रोजगारदाता सञ्चय कोष/CIT')}
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                {formatNpr(record.monthlyRetirementEmployer, true, language)}
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 text-rose-700">
                {record.isSsfEnrolled
                  ? tx(language, 'Less: Employee SSF Deduction (11%)', 'घटाउने: कर्मचारी SSF कटौती (११%)')
                  : tx(language, 'Less: Employee PF/CIT Deduction', 'घटाउने: कर्मचारी कोष कटौती')}
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-700">
                -{formatNpr(record.monthlyRetirementEmployee, true, language)}
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 text-rose-700">
                {tx(language, 'Less: Monthly Salary TDS Withheld', 'घटाउने: मासिक तलब टीडीएस')}
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-700">
                -{formatNpr(record.monthlySalaryTds, true, language)}
              </td>
            </tr>
            <tr className="bg-teal-50 font-bold text-slate-900">
              <td className="py-2.5 px-3">{tx(language, 'Net Take-Home Pay', 'खुद भुक्तानी तलब')}</td>
              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sm text-teal-900">
                {formatNpr(record.monthlyNetPay, true, language)}
              </td>
            </tr>
          </tbody>
        </table>

        <div className="text-[11px] text-slate-600 space-y-0.5">
          <p>{amountToWordsNpr(record.monthlyNetPay, 'en')}</p>
          <p>{amountToWordsNpr(record.monthlyNetPay, 'ne')}</p>
        </div>

        <div className="grid grid-cols-2 gap-8 pt-6 border-t border-dashed border-slate-200 text-xs text-slate-600">
          <div className="text-center">
            <div className="border-b border-slate-400 h-8 mb-1" />
            <p>{tx(language, "Employee's Signature", 'कर्मचारीको हस्ताक्षर')}</p>
          </div>
          <div className="text-center flex flex-col items-center">
            {company.stampSignatureDataUrl ? (
              <img src={company.stampSignatureDataUrl} alt="" className="h-8 w-auto object-contain mb-1" />
            ) : (
              <div className="border-b border-slate-400 h-8 w-full mb-1" />
            )}
            <p>{tx(language, 'Authorized Signatory', 'अधिकृत हस्ताक्षर')}</p>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Print Payslip', 'स्लिप प्रिन्ट')}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            {tx(language, 'Close', 'बन्द')}
          </button>
        </div>
      </div>
    </div>
  );
};
