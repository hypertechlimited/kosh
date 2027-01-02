import React, { useMemo, useState } from 'react';
import {
  authorizeB2bGate,
  buildB2bDunningPlan,
  buildDeferredRevenueSchedule,
  computeEngagementMargin,
  computeRetainerOffsetSettlement,
  computeServiceMilestoneInvoice,
  evaluateB2bCreditHold,
  type B2bTdsMode,
  type BalancedJournalLine,
  type DeferredRevenuePeriod,
} from '../../core/b2bServiceCore';
import { tx } from '../../core/i18n';
import type { RolePermissionMatrix, StaffRole } from '../../core/security';
import type { Language } from '../../core/types';
import {
  CheckboxField,
  DataTable,
  SegmentedTabs,
  SelectField,
  StatusLabel,
  TextField,
  type DataTableColumn,
} from '../ui';

type B2bTabId = 'milestone' | 'deferred' | 'credit' | 'dunning';

interface B2bServiceWorkbenchPanelProps {
  language: Language;
  activeStaffRole: StaffRole | null;
  roleMatrix?: RolePermissionMatrix;
}

const fmtNpr = (n: number) =>
  `NPR ${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const numOr = (raw: string, fallback: number): number => {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

const CARD_CLS = 'p-3.5 rounded-lg border border-border-hairline bg-surface-panel';
const GRID_CLS = 'grid gap-3 p-4 rounded-lg border border-border-hairline bg-surface-panel';

const Stat: React.FC<{ label: string; value: string; compact?: boolean }> = ({
  label,
  value,
  compact,
}) => (
  <div className={CARD_CLS}>
    <p className="text-xs text-ink-muted">{label}</p>
    <p
      className={`${compact ? 'text-sm' : 'text-base'} font-semibold font-mono tabular-nums text-ink-primary mt-0.5`}
    >
      {value}
    </p>
  </div>
);

export const B2bServiceWorkbenchPanel: React.FC<B2bServiceWorkbenchPanelProps> = ({
  language,
  activeStaffRole,
  roleMatrix,
}) => {
  const [subTab, setSubTab] = useState<B2bTabId>('milestone');

  const [grossFee, setGrossFee] = useState('100000');
  const [discount, setDiscount] = useState('0');
  const [vatOn, setVatOn] = useState(true);
  const [tdsMode, setTdsMode] = useState<B2bTdsMode>('SERVICE_VAT_1_5');

  const [contractTotal, setContractTotal] = useState('120000');
  const [periodsCount, setPeriodsCount] = useState('12');

  const [invoiceDue, setInvoiceDue] = useState('85000');
  const [advanceAvail, setAdvanceAvail] = useState('30000');
  const [creditLimit, setCreditLimit] = useState('200000');
  const [currentAr, setCurrentAr] = useState('150000');
  const [holdOverdueDays, setHoldOverdueDays] = useState('15');
  const [activeDispute, setActiveDispute] = useState(false);

  const [overdueAmt, setOverdueAmt] = useState('75000');
  const [overdueDays, setOverdueDays] = useState('45');
  const [annualRate, setAnnualRate] = useState('12');
  const [directCost, setDirectCost] = useState('48000');
  const [vendorCost, setVendorCost] = useState('10000');

  const milestoneGate = useMemo(
    () => authorizeB2bGate(activeStaffRole, 'milestone_billing', roleMatrix),
    [activeStaffRole, roleMatrix]
  );
  const deferredGate = useMemo(
    () => authorizeB2bGate(activeStaffRole, 'deferred_release', roleMatrix),
    [activeStaffRole, roleMatrix]
  );
  const creditGate = useMemo(
    () => authorizeB2bGate(activeStaffRole, 'credit_override', roleMatrix),
    [activeStaffRole, roleMatrix]
  );

  const milestone = useMemo(() => {
    try {
      const fee = Math.max(0.01, numOr(grossFee, 100000));
      return computeServiceMilestoneInvoice({
        grossFeeNpr: fee,
        discountNpr: Math.min(fee, numOr(discount, 0)),
        vatApplicable: vatOn,
        tdsMode,
        label: 'Milestone',
      });
    } catch {
      return null;
    }
  }, [grossFee, discount, vatOn, tdsMode]);

  const schedule = useMemo(() => {
    try {
      return buildDeferredRevenueSchedule(
        Math.max(1, numOr(contractTotal, 120000)),
        Math.min(36, Math.max(1, Math.round(numOr(periodsCount, 12)))),
        'AMC'
      );
    } catch {
      return null;
    }
  }, [contractTotal, periodsCount]);

  const retainer = useMemo(() => {
    try {
      return computeRetainerOffsetSettlement({
        invoiceNetDueNpr: numOr(invoiceDue, 0),
        availableAdvanceNpr: numOr(advanceAvail, 0),
      });
    } catch {
      return null;
    }
  }, [invoiceDue, advanceAvail]);

  const creditHold = useMemo(() => {
    try {
      return evaluateB2bCreditHold({
        creditLimitNpr: numOr(creditLimit, 0),
        currentReceivableNpr: numOr(currentAr, 0),
        proposedInvoiceNpr: retainer?.netBalanceDueNpr ?? 0,
        maxOverdueDays: Math.round(numOr(holdOverdueDays, 0)),
        hasActiveDispute: activeDispute,
      });
    } catch {
      return null;
    }
  }, [creditLimit, currentAr, retainer?.netBalanceDueNpr, holdOverdueDays, activeDispute]);

  const dunning = useMemo(() => {
    try {
      return buildB2bDunningPlan({
        overdueAmountNpr: numOr(overdueAmt, 0),
        overdueDays: Math.round(numOr(overdueDays, 0)),
        annualInterestRatePercent: Math.min(100, numOr(annualRate, 0)),
      });
    } catch {
      return null;
    }
  }, [overdueAmt, overdueDays, annualRate]);

  const margin = useMemo(() => {
    try {
      return computeEngagementMargin({
        billedRevenueNpr: numOr(grossFee, 0),
        directLaborCostNpr: numOr(directCost, 0),
        directVendorCostNpr: numOr(vendorCost, 0),
      });
    } catch {
      return null;
    }
  }, [grossFee, directCost, vendorCost]);

  const glColumns: DataTableColumn<BalancedJournalLine>[] = [
    { key: 'acct', header: tx(language, 'GL Code', 'लेखा कोड'), cell: (r) => <span className="font-mono">{r.accountCode}</span> },
    { key: 'desc', header: tx(language, 'Narration', 'विवरण'), cell: (r) => r.narration },
    { key: 'dr', header: tx(language, 'Debit', 'डेबिट'), align: 'right', cell: (r) => <span className="font-mono tabular-nums">{r.debit > 0 ? fmtNpr(r.debit) : '—'}</span> },
    { key: 'cr', header: tx(language, 'Credit', 'क्रेडिट'), align: 'right', cell: (r) => <span className="font-mono tabular-nums">{r.credit > 0 ? fmtNpr(r.credit) : '—'}</span> },
  ];

  const scheduleColumns: DataTableColumn<DeferredRevenuePeriod>[] = [
    { key: 'p', header: tx(language, 'Period', 'अवधि'), cell: (r) => <span className="font-mono">P{r.periodIndex}</span> },
    { key: 'rec', header: tx(language, 'Recognized (Dr 2300 / Cr 4010)', 'मान्यता प्राप्त'), align: 'right', cell: (r) => <span className="font-mono tabular-nums">{fmtNpr(r.recognizedNpr)}</span> },
    { key: 'rem', header: tx(language, 'Remaining Deferred', 'बाँकी स्थगित'), align: 'right', cell: (r) => <span className="font-mono tabular-nums">{fmtNpr(r.remainingDeferredNpr)}</span> },
  ];

  const gateBadges: Array<[string, boolean, string, string]> = [
    [tx(language, 'Milestone:', 'माइलस्टोन:'), milestoneGate.ok, tx(language, 'Permitted', 'अनुमति छ'), tx(language, 'Approval required', 'स्वीकृति चाहिन्छ')],
    [tx(language, 'Deferred:', 'स्थगित:'), deferredGate.ok, tx(language, 'Permitted', 'अनुमति छ'), tx(language, 'Approval required', 'स्वीकृति चाहिन्छ')],
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-ink-primary">
            {tx(language, 'B2B Service Accounting Workbench', 'B2B सेवा लेखा कार्यक्षेत्र')}
          </h3>
          <p className="text-xs text-ink-muted mt-0.5">
            {tx(language, 'Integer-paisa TDS milestones, deferred revenue, retainers, credit holds, and dunning.', 'माइलस्टोन TDS, स्थगित आम्दानी, रिटेनर, उधारो रोक र डनिङ गणना।')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
          {gateBadges.map(([lbl, ok, yes, no]) => (
            <span key={lbl}>
              {lbl}{' '}
              <StatusLabel tone={ok ? 'positive' : 'caution'} showIcon={false}>
                {ok ? yes : no}
              </StatusLabel>
            </span>
          ))}
          <span>
            {tx(language, 'Credit override:', 'उधारो रोक:')}{' '}
            <StatusLabel tone={creditGate.ok ? 'positive' : 'critical'} showIcon={false}>
              {creditGate.ok ? tx(language, 'Owner ready', 'मालिक अनुमति') : tx(language, 'Owner PIN only', 'मालिक पिन मात्र')}
            </StatusLabel>
          </span>
        </div>
      </div>

      <SegmentedTabs<B2bTabId>
        ariaLabel={tx(language, 'B2B workbench views', 'B2B कार्यक्षेत्र खण्ड')}
        value={subTab}
        onChange={setSubTab}
        items={[
          { id: 'milestone', label: tx(language, 'Milestone & TDS', 'माइलस्टोन र TDS') },
          { id: 'deferred', label: tx(language, 'Deferred Revenue', 'स्थगित आम्दानी') },
          { id: 'credit', label: tx(language, 'Retainer & Credit Hold', 'रिटेनर र उधारो रोक') },
          { id: 'dunning', label: tx(language, 'Dunning & Margin', 'डनिङ र मार्जिन') },
        ]}
      />

      {subTab === 'milestone' && (
        <div className="space-y-4">
          <div className={`${GRID_CLS} grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`}>
            <TextField label={tx(language, 'Gross Service Fee (NPR)', 'कुल सेवा शुल्क (रु)')} inputMode="decimal" value={grossFee} onChange={(e) => setGrossFee(e.target.value)} />
            <TextField label={tx(language, 'Discount (NPR)', 'छुट (रु)')} inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} />
            <SelectField label={tx(language, 'Service TDS Mode', 'सेवा TDS दर')} value={tdsMode} onChange={(e) => setTdsMode(e.target.value as B2bTdsMode)}>
              <option value="SERVICE_VAT_1_5">{tx(language, '1.5% VAT Service', '१.५% भ्याट सेवा')}</option>
              <option value="CONTRACT_1_5">{tx(language, '1.5% Contract (Sec 89)', '१.५% ठेक्का')}</option>
              <option value="SERVICE_NON_VAT_15">{tx(language, '15% Non-VAT Service', '१५% गैर-भ्याट सेवा')}</option>
              <option value="NONE">{tx(language, 'No TDS', 'TDS नभएको')}</option>
            </SelectField>
            <div className="flex items-end pb-2">
              <CheckboxField label={tx(language, 'Apply 13% VAT', '१३% भ्याट लागू')} checked={vatOn} onChange={(e) => setVatOn(e.target.checked)} />
            </div>
          </div>

          {milestone && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Stat label={tx(language, 'Taxable Base', 'करयोग्य आधार')} value={fmtNpr(milestone.taxableAmountNpr)} />
                <Stat label={tx(language, 'Output VAT (13%)', 'आउटपुट भ्याट')} value={fmtNpr(milestone.vatAmountNpr)} />
                <Stat label={tx(language, `TDS Withheld (${milestone.tdsRatePercent}%)`, 'TDS कट्टी')} value={fmtNpr(milestone.tdsWithheldNpr)} />
                <Stat label={tx(language, 'Net Receivable', 'खुद प्राप्य')} value={fmtNpr(milestone.netReceivableFromClientNpr)} />
              </div>
              <div className="rounded-lg border border-border-hairline bg-surface-panel overflow-hidden">
                <DataTable rows={[...milestone.journalLines]} columns={glColumns} rowKey={(r) => `${r.accountCode}-${r.debit}-${r.credit}`} caption={tx(language, 'Balanced milestone double-entry preview', 'सन्तुलित माइलस्टोन भौचर')} />
              </div>
            </>
          )}
        </div>
      )}

      {subTab === 'deferred' && (
        <div className="space-y-4">
          <div className={`${GRID_CLS} grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`}>
            <TextField label={tx(language, 'Upfront Contract Total (NPR)', 'अग्रिम सम्झौता रकम (रु)')} inputMode="decimal" value={contractTotal} onChange={(e) => setContractTotal(e.target.value)} />
            <TextField label={tx(language, 'Periods (1–36)', 'अवधि संख्या (१–३६)')} inputMode="numeric" value={periodsCount} onChange={(e) => setPeriodsCount(e.target.value)} />
            <div className="flex flex-col justify-end pb-1 text-xs text-ink-muted">
              {schedule && (
                <span>
                  {tx(language, 'Total scheduled:', 'जम्मा तालिका:')}{' '}
                  <span className="font-mono tabular-nums text-ink-primary font-semibold">{fmtNpr(schedule.totalScheduledNpr)}</span>
                </span>
              )}
            </div>
          </div>
          {schedule && (
            <div className="rounded-lg border border-border-hairline bg-surface-panel overflow-hidden">
              <DataTable rows={[...schedule.periods]} columns={scheduleColumns} rowKey={(r) => String(r.periodIndex)} caption={tx(language, 'Hamilton largest-remainder deferred revenue schedule', 'स्थगित आम्दानी तालिका')} />
            </div>
          )}
        </div>
      )}

      {subTab === 'credit' && (
        <div className="space-y-4">
          <div className={`${GRID_CLS} grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`}>
            <TextField label={tx(language, 'Open Invoice Due (NPR)', 'बाँकी बिल रकम (रु)')} inputMode="decimal" value={invoiceDue} onChange={(e) => setInvoiceDue(e.target.value)} />
            <TextField label={tx(language, 'Retainer Advance (NPR)', 'उपलब्ध रिटेनर (रु)')} inputMode="decimal" value={advanceAvail} onChange={(e) => setAdvanceAvail(e.target.value)} />
            <TextField label={tx(language, 'Credit Limit (NPR)', 'उधारो सीमा (रु)')} inputMode="decimal" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} />
            <TextField label={tx(language, 'Current AR Exposure (NPR)', 'हालको उधारो (रु)')} inputMode="decimal" value={currentAr} onChange={(e) => setCurrentAr(e.target.value)} />
            <TextField label={tx(language, 'Max Overdue Days', 'भाखा नाघेको दिन')} inputMode="numeric" value={holdOverdueDays} onChange={(e) => setHoldOverdueDays(e.target.value)} />
            <div className="flex items-end pb-2">
              <CheckboxField label={tx(language, 'Active billing dispute', 'विवादित बिल छ')} checked={activeDispute} onChange={(e) => setActiveDispute(e.target.checked)} />
            </div>
          </div>
          {retainer && creditHold && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Stat compact label={tx(language, 'Advance Applied / Net Due', 'रिटेनर मिलान / खुद बाँकी')} value={`${fmtNpr(retainer.advanceAppliedNpr)} / ${fmtNpr(retainer.netBalanceDueNpr)}`} />
              <Stat compact label={tx(language, 'Projected Exposure / Headroom', 'अनुमानित उधारो / बाँकी सीमा')} value={`${fmtNpr(creditHold.projectedExposureNpr)} / ${fmtNpr(creditHold.headroomNpr)}`} />
              <div className={`${CARD_CLS} flex flex-col justify-between gap-1`}>
                <p className="text-xs text-ink-muted">{tx(language, 'Credit Decision', 'उधारो निर्णय')}</p>
                <div>
                  <StatusLabel tone={creditHold.decision === 'ALLOW' ? 'positive' : creditHold.decision === 'WARN_SOFT' ? 'caution' : 'critical'}>
                    {creditHold.decision === 'ALLOW'
                      ? tx(language, 'Allow invoice', 'स्वीकृत')
                      : creditHold.decision === 'WARN_SOFT'
                        ? tx(language, 'Soft warning', 'सामान्य चेतावनी')
                        : tx(language, 'Hold — Owner override', 'रोक — मालिक अनुमति')}
                  </StatusLabel>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === 'dunning' && (
        <div className="space-y-4">
          <div className={`${GRID_CLS} grid-cols-1 sm:grid-cols-2 lg:grid-cols-5`}>
            <TextField label={tx(language, 'Overdue Amount (NPR)', 'भाखा नाघेको रकम (रु)')} inputMode="decimal" value={overdueAmt} onChange={(e) => setOverdueAmt(e.target.value)} />
            <TextField label={tx(language, 'Overdue Days', 'नाघेको दिन')} inputMode="numeric" value={overdueDays} onChange={(e) => setOverdueDays(e.target.value)} />
            <TextField label={tx(language, 'Annual Interest (%)', 'वार्षिक ब्याज (%)')} inputMode="decimal" value={annualRate} onChange={(e) => setAnnualRate(e.target.value)} />
            <TextField label={tx(language, 'Direct Labor Cost (NPR)', 'प्रत्यक्ष श्रम (रु)')} inputMode="decimal" value={directCost} onChange={(e) => setDirectCost(e.target.value)} />
            <TextField label={tx(language, 'Vendor Cost (NPR)', 'भेन्डर खर्च (रु)')} inputMode="decimal" value={vendorCost} onChange={(e) => setVendorCost(e.target.value)} />
          </div>
          {dunning && margin && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className={CARD_CLS}>
                <p className="text-xs text-ink-muted">{tx(language, 'Escalation Stage', 'डनिङ चरण')}</p>
                <div className="mt-1">
                  <StatusLabel tone={dunning.freezeNewCredit ? 'critical' : dunning.stage === 'CURRENT' ? 'positive' : 'caution'}>
                    {dunning.stage}
                  </StatusLabel>
                </div>
              </div>
              <Stat label={tx(language, 'Accrued Interest', 'सञ्चित ब्याज')} value={fmtNpr(dunning.accruedInterestNpr)} />
              <Stat label={tx(language, 'Total Due w/ Interest', 'ब्याज सहित कुल रकम')} value={fmtNpr(dunning.totalWithInterestNpr)} />
              <Stat label={tx(language, 'Engagement Margin', 'सेवा नाफा मार्जिन')} value={`${margin.grossMarginPercent}% (${fmtNpr(margin.grossMarginNpr)})`} />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
