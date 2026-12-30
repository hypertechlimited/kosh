import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Download, Printer, SlidersHorizontal, Upload } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import { downloadTextFile } from '../../core/excelExport';
import { tx } from '../../core/i18n';
import { parseStrictAmount } from '../../core/money';
import { calculateNepalSalaryTds2083, getDefaultTaxRulePack, SalaryTdsInput } from '../../core/nepalTaxSuite';
import { KoshLedgerState, Language, PayrollRecord, TaxSlabScheme } from '../../core/types';
import { Button, DataTable, SelectField, StatusLabel, TextField } from '../ui';

const TaxSlabConfigModal = lazy(() =>
  import('./TaxSlabConfigModal').then((m) => ({ default: m.TaxSlabConfigModal }))
);

export interface PayrollTdsPanelProps {
  state: KoshLedgerState;
  language: Language;
  activeDateAd: string;
  focusTarget?: string;
  readOnlyAuditor: boolean;
  pendingPayrollCount: number;
  onOpenChallan: () => void;
  onOpenPayslip: (record: PayrollRecord) => void;
  onPostPayroll: (
    input: SalaryTdsInput & {
      dateAd: string;
      employeeName: string;
      panNo?: string;
    }
  ) => void;
  onApplyTaxRulePack?: (rawJson: string) => void;
}

export const PayrollTdsPanel: React.FC<PayrollTdsPanelProps> = ({
  state,
  language,
  activeDateAd,
  focusTarget,
  readOnlyAuditor,
  pendingPayrollCount,
  onOpenChallan,
  onOpenPayslip,
  onPostPayroll,
  onApplyTaxRulePack,
}) => {
  const [rulePackMsg, setRulePackMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showSlabConfig, setShowSlabConfig] = useState(false);
  const [empName, setEmpName] = useState('');
  const [empPan, setEmpPan] = useState('');
  const [annualGross, setAnnualGross] = useState('840000');
  const [annualRet, setAnnualRet] = useState('186000');
  const [annualLifeIns, setAnnualLifeIns] = useState('25000');
  const [annualHealthIns, setAnnualHealthIns] = useState('0');
  const [isCouple, setIsCouple] = useState(false);
  const [isSsf, setIsSsf] = useState(true);
  const [isFemale, setIsFemale] = useState(false);
  const [taxSlabScheme, setTaxSlabScheme] = useState<TaxSlabScheme>(
    state.company.taxSlabScheme ?? 'FY_2083_84_UNIFIED'
  );
  useEffect(() => {
    if (state.company.taxSlabScheme) {
      setTaxSlabScheme(state.company.taxSlabScheme);
    }
  }, [state.company.taxSlabScheme]);
  const [payrollError, setPayrollError] = useState('');

  const parseSalaryFields = () => {
    const gross = parseStrictAmount(annualGross, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const ret = parseStrictAmount(annualRet, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const life = parseStrictAmount(annualLifeIns, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const health = parseStrictAmount(annualHealthIns, { allowEmpty: true, emptyValue: 0, allowZero: true });
    return { gross, ret, life, health };
  };

  const liveSalary = useMemo(() => {
    const gross = parseStrictAmount(annualGross, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const ret = parseStrictAmount(annualRet, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const life = parseStrictAmount(annualLifeIns, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const health = parseStrictAmount(annualHealthIns, { allowEmpty: true, emptyValue: 0, allowZero: true });
    return calculateNepalSalaryTds2083({
      annualGrossSalary: gross.ok ? gross.value : 0,
      isMarriedCouple: isCouple,
      isSsfEnrolled: isSsf,
      isFemaleResident: isFemale,
      annualRetirementContribution: ret.ok ? ret.value : 0,
      annualLifeInsurancePremium: life.ok ? life.value : 0,
      annualHealthInsurancePremium: health.ok ? health.value : 0,
      taxSlabScheme,
      rulePack: state.taxRulePack,
    });
  }, [annualGross, isCouple, isSsf, isFemale, annualRet, annualLifeIns, annualHealthIns, taxSlabScheme, state.taxRulePack]);

  const altScheme: TaxSlabScheme =
    taxSlabScheme === 'FY_2083_84_UNIFIED' ? 'FY_2082_83_CLASSIC' : 'FY_2083_84_UNIFIED';

  const altSalary = useMemo(() => {
    const gross = parseStrictAmount(annualGross, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const ret = parseStrictAmount(annualRet, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const life = parseStrictAmount(annualLifeIns, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const health = parseStrictAmount(annualHealthIns, { allowEmpty: true, emptyValue: 0, allowZero: true });
    return calculateNepalSalaryTds2083({
      annualGrossSalary: gross.ok ? gross.value : 0,
      isMarriedCouple: isCouple,
      isSsfEnrolled: isSsf,
      isFemaleResident: isFemale,
      annualRetirementContribution: ret.ok ? ret.value : 0,
      annualLifeInsurancePremium: life.ok ? life.value : 0,
      annualHealthInsurancePremium: health.ok ? health.value : 0,
      taxSlabScheme: altScheme,
      ...(state.taxRulePack ? { rulePack: state.taxRulePack } : {}),
    });
  }, [annualGross, isCouple, isSsf, isFemale, annualRet, annualLifeIns, annualHealthIns, altScheme, state.taxRulePack]);

  const effectiveRatePct =
    liveSalary.annualGrossSalary > 0
      ? (liveSalary.netAnnualTax / liveSalary.annualGrossSalary) * 100
      : 0;
  const takeHomePct =
    liveSalary.monthlyGross > 0
      ? (liveSalary.monthlyNetPay / liveSalary.monthlyGross) * 100
      : 0;
  const regimeDeltaAnnual = liveSalary.netAnnualTax - altSalary.netAnnualTax;

  const handleSubmitPayroll = (e: React.FormEvent) => {
    e.preventDefault();
    setPayrollError('');
    const { gross, ret, life, health } = parseSalaryFields();
    if (!gross.ok || gross.value <= 0) {
      setPayrollError(tx(language, 'Enter a valid positive annual gross salary.', 'मान्य वार्षिक कुल तलब राख्नुहोस्।'));
      return;
    }
    if (!ret.ok || !life.ok || !health.ok) {
      setPayrollError(
        tx(language, 'Enter valid non-negative retirement and insurance amounts.', 'मान्य अवकाश कोष र बीमा रकम राख्नुहोस्।')
      );
      return;
    }
    try {
      onPostPayroll({
        dateAd: activeDateAd,
        employeeName: empName,
        panNo: empPan,
        annualGrossSalary: gross.value,
        isMarriedCouple: isCouple,
        isSsfEnrolled: isSsf,
        isFemaleResident: isFemale,
        annualRetirementContribution: ret.value,
        annualLifeInsurancePremium: life.value,
        annualHealthInsurancePremium: health.value,
        taxSlabScheme,
      });
      setEmpName('');
      setEmpPan('');
    } catch (err) {
      setPayrollError(err instanceof Error ? err.message : 'Failed to post payroll.');
    }
  };

  return (
    <div
      id="payroll-engine-card"
      className={`grid grid-cols-1 lg:grid-cols-12 gap-6 items-start ${focusTarget === 'payroll-engine-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
    >
      <section className="lg:col-span-5 bg-surface-panel border border-border-hairline rounded-lg p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
            {tx(language, `FY ${state.company.fiscalYear} Payroll & Salary TDS`, `आ.व. ${state.company.fiscalYear} तलब र आयकर`)}
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {tx(
              language,
              'Supports Finance Act 2083/84 Unified Schedule (10L/15L/25L/40L) & 2082/83 Classic slabs (1% SST waived for SSF, 10% female rebate).',
              'आर्थिक ऐन २०८३/८४ एकीकृत स्ल्याब (१०–४० लाख) र २०८२/८३ स्ल्याब समर्थन गर्छ (SSF मा १% SST छुट, महिला १०% छुट)।'
            )}
          </p>
        </div>

        {payrollError && (
          <div className="p-2.5 text-xs text-status-critical bg-status-critical-soft border border-status-critical-border/60 rounded">
            {payrollError}
          </div>
        )}

        <form onSubmit={handleSubmitPayroll} className="space-y-3 text-xs">
          <SelectField
            id="pay-scheme"
            label={tx(language, 'Statutory Tax Slab Schedule', 'वैधानिक आयकर स्ल्याब तालिका')}
            value={taxSlabScheme}
            onChange={(e) => setTaxSlabScheme(e.target.value as TaxSlabScheme)}
          >
            <option value="FY_2083_84_UNIFIED">
              {tx(language, 'FY 2083/84 Unified Schedule (10L / 15L / 25L / 40L · 1%–29%)', 'आ.व. २०८३/८४ एकीकृत (१०लाख / १५लाख / २५लाख / ४०लाख · १%–२९%)')}
            </option>
            <option value="FY_2082_83_CLASSIC">
              {tx(language, 'FY 2082/83 Classic Schedule (5L Single / 6L Couple · 1%–39%)', 'आ.व. २०८२/८३ पुरानो स्ल्याब (५लाख एकल / ६लाख दम्पती · १%–३९%)')}
            </option>
          </SelectField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TextField
              id="pay-emp"
              label={tx(language, 'Employee Name', 'कर्मचारीको नाम')}
              type="text"
              value={empName}
              onChange={(e) => setEmpName(e.target.value)}
              placeholder="Sita Sharma"
            />
            <TextField
              id="pay-pan"
              label={tx(language, 'Personal PAN', 'व्यक्तिगत प्यान')}
              type="text"
              maxLength={9}
              value={empPan}
              onChange={(e) => setEmpPan(e.target.value)}
              placeholder="108492014"
              className="font-mono"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TextField
              id="pay-gross"
              label={tx(language, 'Annual Gross Salary', 'वार्षिक कुल तलब')}
              type="number"
              min="0"
              value={annualGross}
              onChange={(e) => setAnnualGross(e.target.value)}
              className="font-mono tabular-nums"
            />
            <TextField
              id="pay-ret"
              label={tx(language, 'Annual SSF / EPF / CIT', 'वार्षिक SSF / EPF / CIT')}
              type="number"
              min="0"
              value={annualRet}
              onChange={(e) => setAnnualRet(e.target.value)}
              className="font-mono tabular-nums"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TextField
              id="pay-life"
              label={tx(language, 'Life Insurance (Max 40k)', 'जीवन बीमा (अधिकतम ४० हजार)')}
              type="number"
              min="0"
              value={annualLifeIns}
              onChange={(e) => setAnnualLifeIns(e.target.value)}
              className="font-mono tabular-nums"
            />
            <TextField
              id="pay-health"
              label={tx(language, 'Health Insurance (Max 20k)', 'स्वास्थ्य बीमा (अधिकतम २० हजार)')}
              type="number"
              min="0"
              value={annualHealthIns}
              onChange={(e) => setAnnualHealthIns(e.target.value)}
              className="font-mono tabular-nums"
            />
          </div>

          <div className="flex flex-wrap gap-4 pt-1 text-ink-secondary">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={isSsf} onChange={(e) => setIsSsf(e.target.checked)} />
              {tx(language, 'Enrolled in SSF (Waives 1% SST)', 'SSF मा दर्ता (१% सामाजिक सुरक्षा कर छुट)')}
            </label>
            {taxSlabScheme === 'FY_2082_83_CLASSIC' && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={isCouple} onChange={(e) => setIsCouple(e.target.checked)} />
                {tx(language, 'Couple Slab (6L)', 'दम्पती स्ल्याब (६ लाख)')}
              </label>
            )}
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={isFemale} onChange={(e) => setIsFemale(e.target.checked)} />
              {tx(language, 'Resident Female (-10% Rebate)', 'आवासीय महिला (-१०% कर छुट)')}
            </label>
          </div>

          <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-border-hairline rounded-md space-y-1.5">
            <div className="flex justify-between text-ink-secondary">
              <span>{tx(language, 'Assessable Taxable Income', 'करयोग्य वार्षिक आय')}</span>
              <span className="font-mono tabular-nums">{formatNpr(liveSalary.taxableIncome, true, language)}</span>
            </div>
            <div className="flex justify-between text-ink-secondary">
              <span>{tx(language, 'Annual Tax (Net of Female Rebate)', 'खुद वार्षिक आयकर')}</span>
              <span className="font-mono tabular-nums">{formatNpr(liveSalary.netAnnualTax, true, language)}</span>
            </div>
            <div className="flex justify-between text-amber-800 dark:text-amber-400">
              <span>{tx(language, 'Monthly Salary TDS (GL 2200)', 'मासिक तलब कर TDS (GL 2200)')}</span>
              <span className="font-mono tabular-nums">{formatNpr(liveSalary.monthlySalaryTds, true, language)}</span>
            </div>
            <div className="flex justify-between text-ink-secondary">
              <span>{tx(language, 'Monthly SSF/PF Deduction (Employee + Employer)', 'मासिक SSF/PF कट्टी (कर्मचारी + रोजगारदाता)')}</span>
              <span className="font-mono tabular-nums">
                {formatNpr(liveSalary.monthlyRetirementEmployee + liveSalary.monthlyRetirementEmployer, true, language)}
              </span>
            </div>
            <div className="flex justify-between font-semibold text-ink-primary border-t border-border-hairline pt-1.5">
              <span>{tx(language, 'Monthly Net Salary Payout (GL 1020)', 'मासिक खुद भुक्तानी तलब (GL 1020)')}</span>
              <span className="font-mono tabular-nums text-teal-800 dark:text-teal-400">
                {formatNpr(liveSalary.monthlyNetPay, true, language)}
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 pt-1.5 border-t border-border-hairline text-ink-muted font-mono tabular-nums">
              <span>
                {tx(language, 'Eff. Tax', 'प्रभावी कर')}: <strong className="text-ink-primary">{effectiveRatePct.toFixed(1)}%</strong>
              </span>
              <span>
                {tx(language, 'Take-Home', 'हातमा आउने')}: <strong className="text-ink-primary">{takeHomePct.toFixed(1)}%</strong>
              </span>
              <span>
                {tx(language, 'vs', 'बनाम')} {altScheme === 'FY_2083_84_UNIFIED' ? '2083/84' : '2082/83'}:{' '}
                <strong className={regimeDeltaAnnual <= 0 ? 'text-status-positive' : 'text-status-caution'}>
                  {regimeDeltaAnnual <= 0 ? '-' : '+'}{formatNpr(Math.abs(regimeDeltaAnnual), false, language)}/yr
                </strong>
              </span>
            </div>
          </div>

          <Button type="submit" size="sm" variant="primary" className="w-full" disabled={readOnlyAuditor}>
            {tx(language, 'Post Monthly Payroll Voucher', 'मासिक तलब भौचर पोस्ट गर्नुहोस्')}
          </Button>
        </form>

        {/* Versioned FY Tax Rule Pack JSON Override */}
        <div className="pt-4 border-t border-border-hairline space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-ink-primary">
                {tx(language, 'Versioned FY Tax Rule Pack', 'संस्करणकृत आ.व. कर नियम प्याक')}
              </p>
              <p className="text-ink-muted">
                {state.taxRulePack
                  ? `${state.taxRulePack.title} (FY ${state.taxRulePack.effectiveFy})`
                  : tx(language, 'Built-in Finance Act 2083/84 Unified Slabs', 'आन्तरिक आर्थिक ऐन २०८३/८४ स्ल्याब')}
              </p>
            </div>
            <StatusLabel
              tone={
                state.taxRulePack
                  ? state.taxRulePack.trustLevel === 'VERIFIED_BUILTIN'
                    ? 'positive'
                    : 'caution'
                  : 'neutral'
              }
              showIcon={false}
            >
              {state.taxRulePack
                ? state.taxRulePack.trustLevel === 'VERIFIED_BUILTIN'
                  ? state.taxRulePack.packId
                  : `${state.taxRulePack.packId} · ${tx(language, 'CUSTOM', 'कस्टम')}`
                : 'BUILT-IN'}
            </StatusLabel>
          </div>

          {rulePackMsg && (
            <div
              className={`p-2 rounded border ${
                rulePackMsg.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-status-positive-border/60 text-status-positive'
                  : 'bg-status-critical-soft border-status-critical-border/60 text-status-critical'
              }`}
            >
              {rulePackMsg.text}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {onApplyTaxRulePack && !readOnlyAuditor && (
              <Button
                type="button"
                size="xs"
                variant="primary"
                onClick={() => {
                  setRulePackMsg(null);
                  setShowSlabConfig(true);
                }}
              >
                <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                {tx(language, 'Configure Slabs', 'स्ल्याब कन्फिग')}
              </Button>
            )}
            <Button
              type="button"
              size="xs"
              variant="secondary"
              onClick={() => {
                const pack = state.taxRulePack ?? getDefaultTaxRulePack(state.company.fiscalYear);
                downloadTextFile(
                  `kosh-tax-rule-pack-${pack.effectiveFy.replace('/', '-')}.json`,
                  JSON.stringify(pack, null, 2),
                  'application/json;charset=utf-8;'
                );
              }}
            >
              <Download className="w-3 h-3" aria-hidden="true" />
              {tx(language, 'Download Rule JSON', 'नियम JSON डाउनलोड')}
            </Button>

            {onApplyTaxRulePack && !readOnlyAuditor && (
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/60 rounded cursor-pointer hover:bg-teal-100 dark:hover:bg-teal-900/50">
                <Upload className="w-3 h-3" aria-hidden="true" />
                <span>{tx(language, 'Import Custom FY JSON', 'नयाँ आ.व. JSON आयात')}</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  className="sr-only"
                  onChange={async (e) => {
                    setRulePackMsg(null);
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    try {
                      const raw = await file.text();
                      onApplyTaxRulePack(raw);
                      setRulePackMsg({
                        ok: true,
                        text: tx(language, `Loaded rule pack "${file.name}".`, `कर नियम प्याक "${file.name}" लागू गरियो।`),
                      });
                    } catch (err) {
                      setRulePackMsg({
                        ok: false,
                        text:
                          err instanceof Error
                            ? err.message
                            : tx(language, 'Invalid Tax Rule Pack JSON.', 'अमान्य कर नियम JSON।'),
                      });
                    }
                  }}
                />
              </label>
            )}
          </div>
        </div>
      </section>

      <section className="lg:col-span-7 bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-ink-primary">
            {tx(language, 'Posted Payroll & Salary TDS Register', 'पोस्ट गरिएको तलब र कर दर्ता')}
          </h3>
          {pendingPayrollCount > 0 && (
            <button
              type="button"
              onClick={onOpenChallan}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              {tx(language, 'Open TDS/SSF Challan', 'TDS/SSF दाखिला खोल्नुहोस्')} ({pendingPayrollCount}) →
            </button>
          )}
        </div>
        <div className="p-3 md:p-0">
          <DataTable
            rows={state.payrollRecords ?? []}
            rowKey={(pr) => pr.id}
            caption={tx(language, 'Posted payroll and salary TDS register', 'पोस्ट गरिएको तलब र कर दर्ता')}
            emptyTitle={tx(language, 'No payroll vouchers posted yet.', 'अहिलेसम्म कुनै तलब भौचर पोस्ट भएको छैन।')}
            columns={[
              {
                key: 'payrollNo',
                primary: true,
                header: tx(language, 'Payroll No', 'तलब नं'),
                cell: (pr) => (
                  <span className="font-mono font-medium text-ink-primary whitespace-nowrap">
                    {pr.payrollNo}
                  </span>
                ),
              },
              {
                key: 'date',
                header: tx(language, 'Date (BS)', 'मिति (वि.सं.)'),
                muted: true,
                cell: (pr) => <span className="whitespace-nowrap">{formatBsDisplay(pr.dateBs, language)}</span>,
              },
              {
                key: 'employee',
                header: tx(language, 'Employee', 'कर्मचारी'),
                cell: (pr) => (
                  <div>
                    <div className="font-medium text-ink-primary">{pr.employeeName}</div>
                    <div className="text-xs text-ink-muted font-mono">
                      {pr.isSsfEnrolled ? 'SSF 31%' : tx(language, 'Standard', 'सामान्य')} · {tx(language, 'PAN', 'प्यान')}{' '}
                      {pr.panNo || 'N/A'}
                    </div>
                  </div>
                ),
              },
              {
                key: 'gross',
                header: tx(language, 'Monthly Gross', 'मासिक कुल'),
                align: 'right',
                numeric: true,
                cell: (pr) => formatNpr(pr.monthlyGross, false, language),
              },
              {
                key: 'tds',
                header: tx(language, 'Salary TDS', 'तलब TDS'),
                align: 'right',
                numeric: true,
                cell: (pr) => <span className="text-amber-800 dark:text-amber-400">{formatNpr(pr.monthlySalaryTds, false, language)}</span>,
              },
              {
                key: 'net',
                header: tx(language, 'Net Paid', 'खुद भुक्तान'),
                align: 'right',
                numeric: true,
                cell: (pr) => <span className="font-semibold text-ink-primary">{formatNpr(pr.monthlyNetPay, false, language)}</span>,
              },
              {
                key: 'status',
                header: tx(language, 'Statutory Status', 'दाखिला अवस्था'),
                cell: (pr) => (
                  <div className="inline-flex items-center gap-2 whitespace-nowrap">
                    <StatusLabel tone={pr.tdsDeposited ? 'positive' : 'caution'} showIcon={false}>
                      TDS: {pr.tdsDeposited ? tx(language, 'Paid', 'दाखिला') : tx(language, 'Due', 'बाँकी')}
                    </StatusLabel>
                    <StatusLabel tone={pr.ssfDeposited ? 'positive' : 'caution'} showIcon={false}>
                      SSF: {pr.ssfDeposited ? tx(language, 'Paid', 'दाखिला') : tx(language, 'Due', 'बाँकी')}
                    </StatusLabel>
                  </div>
                ),
              },
              {
                key: 'payslip',
                header: tx(language, 'Payslip', 'तलब पुर्जी'),
                align: 'right',
                cell: (pr) => (
                  <Button size="xs" variant="secondary" onClick={() => onOpenPayslip(pr)}>
                    <Printer className="w-3 h-3" aria-hidden="true" />
                    {tx(language, 'Payslip', 'पुर्जी')}
                  </Button>
                ),
              },
            ]}
          />
        </div>
      </section>

      {showSlabConfig && onApplyTaxRulePack && (
        <Suspense fallback={null}>
          <TaxSlabConfigModal
            open={showSlabConfig}
            onClose={() => setShowSlabConfig(false)}
            language={language}
            company={state.company}
            activePack={state.taxRulePack}
            fiscalYear={state.company.fiscalYear}
            onSaveRulePack={(rawJson) => {
              onApplyTaxRulePack(rawJson);
              setRulePackMsg({
                ok: true,
                text: tx(
                  language,
                  'Custom IRD tax slabs applied and logged to audit trail.',
                  'कस्टम कर स्ल्याब लागू भई अडिट लगमा सुरक्षित गरियो।'
                ),
              });
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
