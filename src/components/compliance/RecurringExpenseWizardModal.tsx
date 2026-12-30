import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Play } from 'lucide-react';
import { adToBs, formatBsDisplay, formatNpr, resolveActiveDateAd } from '../../core/bikramSambat';
import { NEPAL_TDS_RULES, roundPaisa } from '../../core/doubleEntry';
import { tx } from '../../core/i18n';
import { parseStrictAmount } from '../../core/money';
import type {
  Account,
  Language,
  Party,
  RecurringCadence,
  RecurringTemplate,
  TdsCategoryCode,
} from '../../core/types';
import { Button, DualDateField, Modal, SelectField, TextField } from '../ui';

interface ExpensePreset {
  id: string;
  labelEn: string;
  labelNe: string;
  descEn: string;
  descNe: string;
  defaultNameEn: string;
  defaultNameNe: string;
  accountHint: string;
  defaultTds: TdsCategoryCode | 'NONE';
  defaultVat: boolean;
  defaultDay: number;
  kind: 'PURCHASE_TDS' | 'MANUAL_JOURNAL';
  suggestedCrCode?: string;
}

const EXPENSE_PRESETS: ExpensePreset[] = [
  {
    id: 'rent',
    labelEn: 'Shop / Office Rent',
    labelNe: 'पसल / कार्यालय भाडा',
    descEn: 'Monthly premises rent with 10% TDS',
    descNe: '१०% भाडा कर (TDS) सहित मासिक भाडा',
    defaultNameEn: 'Monthly Shop Rent',
    defaultNameNe: 'मासिक पसल भाडा',
    accountHint: 'rent',
    defaultTds: 'RENT_10',
    defaultVat: false,
    defaultDay: 1,
    kind: 'PURCHASE_TDS',
  },
  {
    id: 'electricity',
    labelEn: 'Electricity (NEA)',
    labelNe: 'बिजुली (नेपाल विद्युत प्राधिकरण)',
    descEn: 'Monthly NEA utility bill',
    descNe: 'मासिक बिजुली महसुल भुक्तानी',
    defaultNameEn: 'Monthly Electricity Bill (NEA)',
    defaultNameNe: 'मासिक बिजुली महसुल',
    accountHint: 'electric',
    defaultTds: 'NONE',
    defaultVat: false,
    defaultDay: 5,
    kind: 'PURCHASE_TDS',
  },
  {
    id: 'water_util',
    labelEn: 'Water & Utilities (KUKL)',
    labelNe: 'खानेपानी र उपयोगिता',
    descEn: 'Water, waste, and maintenance charges',
    descNe: 'खानेपानी, सरसफाइ र मर्मत खर्च',
    defaultNameEn: 'Monthly Water & Utilities',
    defaultNameNe: 'मासिक खानेपानी तथा उपयोगिता',
    accountHint: 'util',
    defaultTds: 'NONE',
    defaultVat: false,
    defaultDay: 7,
    kind: 'PURCHASE_TDS',
  },
  {
    id: 'internet',
    labelEn: 'Internet / Telecom',
    labelNe: 'इन्टरनेट / टेलिकम',
    descEn: 'ISP or phone bill with 13% VAT',
    descNe: '१३% भ्याट सहित इन्टरनेट / फोन बिल',
    defaultNameEn: 'Monthly Internet & Telecom',
    defaultNameNe: 'मासिक इन्टरनेट तथा टेलिकम',
    accountHint: 'internet',
    defaultTds: 'NONE',
    defaultVat: true,
    defaultDay: 10,
    kind: 'PURCHASE_TDS',
  },
  {
    id: 'vendor_retainer',
    labelEn: 'Vendor Service / Retainer',
    labelNe: 'सेवा / भेन्डर भुक्तानी',
    descEn: 'Audit, security, or IT payout with 1.5% TDS',
    descNe: 'अडिट, सुरक्षा वा IT सेवा (१.५% TDS)',
    defaultNameEn: 'Monthly Vendor Retainer',
    defaultNameNe: 'मासिक भेन्डर सेवा शुल्क',
    accountHint: 'professional',
    defaultTds: 'SERVICE_VAT_1_5',
    defaultVat: true,
    defaultDay: 15,
    kind: 'PURCHASE_TDS',
  },
  {
    id: 'custom_journal',
    labelEn: 'Fixed Payout / Loan EMI',
    labelNe: 'निश्चित किस्ता / जर्नल',
    descEn: 'Direct Dr Expense/Liability, Cr Bank/Cash',
    descNe: 'सिधा बैंक/नगदबाट जर्नल भौचर',
    defaultNameEn: 'Monthly Fixed Bank Payout',
    defaultNameNe: 'मासिक निश्चित बैंक भुक्तानी',
    accountHint: 'misc',
    defaultTds: 'NONE',
    defaultVat: false,
    defaultDay: 20,
    kind: 'MANUAL_JOURNAL',
    suggestedCrCode: '1020',
  },
];

export interface RecurringExpenseWizardModalProps {
  open: boolean;
  onClose: () => void;
  language: Language;
  activeDateAd?: string | undefined;
  parties: Party[];
  accounts: Account[];
  onComplete: (
    input: Omit<RecurringTemplate, 'id' | 'createdAtIso' | 'nextDueDateBs'>,
    options: { postNow: boolean }
  ) => void;
}

function findBestExpenseAccount(accounts: Account[], hint: string): string {
  const expenses = accounts.filter((a) => a.type === 'EXPENSE');
  const match = expenses.find(
    (a) =>
      a.name.toLowerCase().includes(hint) ||
      (a.nameNe ?? '').toLowerCase().includes(hint)
  );
  return match?.code ?? expenses[0]?.code ?? '5030';
}

export const RecurringExpenseWizardModal: React.FC<RecurringExpenseWizardModalProps> = ({
  open,
  onClose,
  language,
  activeDateAd,
  parties,
  accounts,
  onComplete,
}) => {
  const startDate = resolveActiveDateAd(activeDateAd);
  const expenseAccounts = useMemo(
    () => accounts.filter((a) => a.type === 'EXPENSE'),
    [accounts]
  );
  const defaultSupplier = useMemo(
    () => parties.find((p) => p.role === 'SUPPLIER' || p.role === 'BOTH')?.id ?? parties[0]?.id ?? '',
    [parties]
  );

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [presetId, setPresetId] = useState<string>('rent');
  const [name, setName] = useState<string>(tx(language, 'Monthly Shop Rent', 'मासिक पसल भाडा'));
  const [cadence, setCadence] = useState<RecurringCadence>('MONTHLY');
  const [nextDateAd, setNextDateAd] = useState<string>(startDate);
  const [dayOfMonth, setDayOfMonth] = useState<string>('1');
  const [partyId, setPartyId] = useState<string>(defaultSupplier);
  const [expenseCode, setExpenseCode] = useState<string>(() => findBestExpenseAccount(accounts, 'rent'));
  const [creditCode, setCreditCode] = useState<string>('1020');
  const [amount, setAmount] = useState<string>('25000');
  const [vatApplicable, setVatApplicable] = useState<boolean>(false);
  const [tdsCategory, setTdsCategory] = useState<TdsCategoryCode | 'NONE'>('RENT_10');
  const [paymentStatus, setPaymentStatus] = useState<'PAYABLE' | 'PAID'>('PAYABLE');
  const [postNow, setPostNow] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const selectedPreset = EXPENSE_PRESETS.find((p) => p.id === presetId) ?? EXPENSE_PRESETS[0]!;
  const isJournal = selectedPreset.kind === 'MANUAL_JOURNAL';

  const applyPreset = (preset: ExpensePreset) => {
    setPresetId(preset.id);
    setName(language === 'ne' ? preset.defaultNameNe : preset.defaultNameEn);
    setExpenseCode(findBestExpenseAccount(accounts, preset.accountHint));
    setTdsCategory(preset.defaultTds);
    setVatApplicable(preset.defaultVat);
    setDayOfMonth(String(preset.defaultDay));
    if (preset.suggestedCrCode) setCreditCode(preset.suggestedCrCode);
    if (!partyId && defaultSupplier) setPartyId(defaultSupplier);
    setError('');
  };

  const parsedAmount = parseStrictAmount(amount, { allowZero: false });
  const baseAmt = parsedAmount.ok ? parsedAmount.value : 0;
  const vatAmt = !isJournal && vatApplicable ? roundPaisa(baseAmt * 0.13) : 0;
  const tdsRate =
    !isJournal && tdsCategory !== 'NONE' ? (NEPAL_TDS_RULES[tdsCategory]?.ratePercent ?? 0) : 0;
  const tdsAmt = roundPaisa((baseAmt * tdsRate) / 100);
  const netPayable = roundPaisa(baseAmt + vatAmt - tdsAmt);

  const accountName = (code: string) => {
    const acc = accounts.find((a) => a.code === code);
    return acc ? `${acc.code} — ${acc.name}` : code;
  };

  const previewLines = useMemo(() => {
    if (baseAmt <= 0) return [];
    if (isJournal) {
      return [
        { code: expenseCode, label: accountName(expenseCode), dr: baseAmt, cr: 0 },
        { code: creditCode, label: accountName(creditCode), dr: 0, cr: baseAmt },
      ];
    }
    const lines: Array<{ code: string; label: string; dr: number; cr: number }> = [
      { code: expenseCode, label: accountName(expenseCode), dr: baseAmt, cr: 0 },
    ];
    if (vatAmt > 0) {
      lines.push({ code: '1200', label: accountName('1200'), dr: vatAmt, cr: 0 });
    }
    if (tdsAmt > 0) {
      lines.push({ code: '2200', label: `${accountName('2200')} (${tdsRate}%)`, dr: 0, cr: tdsAmt });
    }
    const settleCode = paymentStatus === 'PAID' ? '1020' : '2010';
    lines.push({
      code: settleCode,
      label:
        paymentStatus === 'PAID'
          ? accountName('1020')
          : `${accountName('2010')} (${tx(language, 'Vendor Payable', 'भेन्डर तिर्नुपर्ने')})`,
      dr: 0,
      cr: netPayable,
    });
    return lines;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseAmt, vatAmt, tdsAmt, netPayable, expenseCode, creditCode, paymentStatus, isJournal, tdsRate, accounts, language]);

  const totalDr = roundPaisa(previewLines.reduce((s, l) => s + l.dr, 0));
  const totalCr = roundPaisa(previewLines.reduce((s, l) => s + l.cr, 0));
  const isBalanced = totalDr > 0 && Math.abs(totalDr - totalCr) <= 0.01;

  const validateStep2 = (): boolean => {
    setError('');
    if (!name.trim()) {
      setError(tx(language, 'Enter a schedule name.', 'तालिकाको नाम लेख्नुहोस्।'));
      return false;
    }
    if (!parsedAmount.ok) {
      setError(tx(language, 'Enter a valid positive NPR amount.', 'मान्य रकम लेख्नुहोस्।'));
      return false;
    }
    const parsedDay = parseStrictAmount(dayOfMonth, {
      allowEmpty: true,
      emptyValue: 1,
      allowZero: false,
      maxDecimals: 0,
    });
    if (!parsedDay.ok || parsedDay.value > 28) {
      setError(tx(language, 'Enter a BS day between 1 and 28.', '१ देखि २८ भित्रको गते राख्नुहोस्।'));
      return false;
    }
    if (!isJournal && !partyId) {
      setError(
        tx(
          language,
          'Select a vendor/party first (or use Fixed Payout / Loan EMI).',
          'पहिले भेन्डर/पार्टी छान्नुहोस्।'
        )
      );
      return false;
    }
    return true;
  };

  const handleActivate = () => {
    if (!validateStep2() || !isBalanced) return;
    const dayNum = Math.max(1, Math.min(28, Number(dayOfMonth) || 1));
    const base: Omit<RecurringTemplate, 'id' | 'createdAtIso' | 'nextDueDateBs'> = {
      name: name.trim(),
      kind: selectedPreset.kind,
      cadence,
      dayOfMonth: dayNum,
      enabled: true,
      autoRemind: true,
      nextDueDateAd: nextDateAd,
    };

    if (isJournal) {
      base.journalNarration = name.trim();
      base.journalLines = [
        { accountCode: expenseCode, debit: baseAmt, credit: 0, narration: name.trim() },
        { accountCode: creditCode, debit: 0, credit: baseAmt, narration: name.trim() },
      ];
    } else {
      base.partyId = partyId;
      base.expenseAccountCode = expenseCode;
      base.baseAmount = baseAmt;
      base.vatApplicable = vatApplicable;
      base.tdsCategory = tdsCategory;
      base.paymentStatus = paymentStatus;
    }

    onComplete(base, { postNow });
    setStep(1);
    setPostNow(false);
    setError('');
    onClose();
  };

  const resetAndClose = () => {
    setError('');
    setStep(1);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={resetAndClose}
      title={tx(
        language,
        'Recurring Expense Automation Wizard',
        'नियमित खर्च स्वचालन विजार्ड'
      )}
      size="lg"
    >
      <div className="space-y-5">
        {/* Stepper */}
        <ol className="grid grid-cols-3 border-b border-border-hairline text-xs">
          {[
            { n: 1, label: tx(language, '1. Expense Type', '१. खर्च प्रकार') },
            { n: 2, label: tx(language, '2. Vendor & Tax', '२. भेन्डर र कर') },
            { n: 3, label: tx(language, '3. Preview & Activate', '३. भौचर जाँच') },
          ].map((s) => (
            <li
              key={s.n}
              className={`pb-2.5 text-center font-medium border-b-2 transition-colors ${
                step === s.n
                  ? 'border-ink-primary text-ink-primary font-semibold'
                  : step > s.n
                    ? 'border-border-strong text-ink-secondary'
                    : 'border-transparent text-ink-muted'
              }`}
            >
              {s.label}
            </li>
          ))}
        </ol>

        {/* Step 1: Presets */}
        {step === 1 && (
          <div className="space-y-3">
            <p className="text-xs text-ink-secondary">
              {tx(
                language,
                'Choose a Nepal recurring expense preset. You can customize accounts, VAT, and TDS in the next step.',
                'नेपाल व्यवसायका लागि नियमित खर्च टेम्प्लेट छान्नुहोस्।'
              )}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {EXPENSE_PRESETS.map((preset) => {
                const selected = presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`text-left p-3.5 rounded-lg border transition-colors ${
                      selected
                        ? 'border-slate-900 dark:border-slate-100 bg-surface-muted'
                        : 'border-border-hairline bg-surface-panel hover:bg-surface-muted/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-ink-primary">
                        {language === 'ne' ? preset.labelNe : preset.labelEn}
                      </span>
                      {selected && <Check className="w-3.5 h-3.5 text-ink-primary shrink-0" aria-hidden="true" />}
                    </div>
                    <p className="text-xs text-ink-muted mt-1">
                      {language === 'ne' ? preset.descNe : preset.descEn}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 2: Details & Tax */}
        {step === 2 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div className="sm:col-span-2">
              <TextField
                id="wiz-exp-name"
                type="text"
                label={tx(language, 'Schedule Name', 'तालिकाको नाम')}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Putalisadak Shop Rent"
              />
            </div>

            {!isJournal && (
              <SelectField
                id="wiz-exp-party"
                label={tx(language, 'Landlord / Utility / Vendor', 'घरबेटी / सेवा प्रदायक / भेन्डर')}
                value={partyId}
                onChange={(e) => setPartyId(e.target.value)}
              >
                {parties.length === 0 && (
                  <option value="">{tx(language, 'No parties yet — add in Udharo', 'पार्टी उपलब्ध छैन')}</option>
                )}
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.role})
                  </option>
                ))}
              </SelectField>
            )}

            <TextField
              id="wiz-exp-amount"
              type="number"
              step="0.01"
              label={tx(language, 'Base Amount (NPR)', 'आधार रकम (NPR)')}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="font-mono tabular-nums"
            />

            <SelectField
              id="wiz-exp-account"
              label={tx(language, 'Expense Account (Debit)', 'खर्च खाता (डेबिट)')}
              value={expenseCode}
              onChange={(e) => setExpenseCode(e.target.value)}
            >
              {expenseAccounts.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.code} — {a.name}
                </option>
              ))}
            </SelectField>

            {isJournal ? (
              <SelectField
                id="wiz-exp-cr"
                label={tx(language, 'Paid From Account (Credit)', 'भुक्तानी खाता (क्रेडिट)')}
                value={creditCode}
                onChange={(e) => setCreditCode(e.target.value)}
              >
                {accounts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.name}
                  </option>
                ))}
              </SelectField>
            ) : (
              <SelectField
                id="wiz-exp-status"
                label={tx(language, 'Default Posting Settlement', 'भुक्तानी स्थिति')}
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as 'PAYABLE' | 'PAID')}
              >
                <option value="PAYABLE">{tx(language, 'Record as Payable (AP 2010)', 'तिर्नुपर्ने (AP 2010)')}</option>
                <option value="PAID">{tx(language, 'Paid Immediately (Bank 1020)', 'बैंकबाट भुक्तानी (1020)')}</option>
              </SelectField>
            )}

            <SelectField
              id="wiz-exp-cadence"
              label={tx(language, 'Frequency', 'आवृत्ति')}
              value={cadence}
              onChange={(e) => setCadence(e.target.value as RecurringCadence)}
            >
              <option value="MONTHLY">{tx(language, 'Monthly (BS)', 'मासिक (बि.सं.)')}</option>
              <option value="QUARTERLY">{tx(language, 'Quarterly (BS)', 'त्रैमासिक (बि.सं.)')}</option>
              <option value="WEEKLY">{tx(language, 'Weekly', 'साप्ताहिक')}</option>
            </SelectField>

            <TextField
              id="wiz-exp-day"
              type="number"
              min={1}
              max={28}
              label={tx(language, 'BS Day of Month (1–28)', 'बि.सं. महिनाको गते (१–२८)')}
              value={dayOfMonth}
              onChange={(e) => setDayOfMonth(e.target.value)}
              className="font-mono tabular-nums"
            />

            <div className="sm:col-span-2">
              <DualDateField
                id="wiz-exp-start"
                label={tx(language, 'First Scheduled Due Date', 'पहिलो भुक्तानी मिति')}
                value={nextDateAd}
                onChange={setNextDateAd}
                language={language}
              />
            </div>

            {!isJournal && (
              <>
                <SelectField
                  id="wiz-exp-tds"
                  label={tx(language, 'Nepal TDS Withholding', 'TDS कर कट्टी')}
                  value={tdsCategory}
                  onChange={(e) => setTdsCategory(e.target.value as TdsCategoryCode | 'NONE')}
                >
                  <option value="NONE">{tx(language, 'No TDS', 'TDS छैन')}</option>
                  {Object.values(NEPAL_TDS_RULES).map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </SelectField>

                <button
                  type="button"
                  role="checkbox"
                  aria-checked={vatApplicable}
                  onClick={() => setVatApplicable((v) => !v)}
                  className={`flex items-center gap-2 self-end px-3 py-2 rounded-md border text-xs transition-colors ${
                    vatApplicable
                      ? 'border-ink-primary bg-surface-muted text-ink-primary font-medium'
                      : 'border-border-hairline bg-surface-panel text-ink-secondary hover:bg-surface-muted/60'
                  }`}
                >
                  <span
                    className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center ${
                      vatApplicable ? 'border-ink-primary bg-ink-primary text-surface-panel' : 'border-border-strong'
                    }`}
                    aria-hidden="true"
                  >
                    {vatApplicable && <Check className="w-2.5 h-2.5" />}
                  </span>
                  {tx(language, 'Add 13% Input VAT (Tax Invoice)', '१३% इनपुट भ्याट जोड्नुहोस्')}
                </button>
              </>
            )}
          </div>
        )}

        {/* Step 3: Double-Entry Preview */}
        {step === 3 && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 border border-border-hairline divide-y sm:divide-y-0 sm:divide-x divide-border-hairline rounded-lg">
              <div className="p-3">
                <p className="text-ink-muted">{tx(language, 'Schedule', 'तालिका')}</p>
                <p className="font-semibold text-ink-primary mt-0.5 truncate">{name}</p>
              </div>
              <div className="p-3">
                <p className="text-ink-muted">{tx(language, 'Cadence', 'आवृत्ति')}</p>
                <p className="font-semibold text-ink-primary mt-0.5">
                  {cadence} · {tx(language, `Day ${dayOfMonth}`, `गते ${dayOfMonth}`)}
                </p>
              </div>
              <div className="p-3">
                <p className="text-ink-muted">{tx(language, 'First Due (BS)', 'पहिलो मिति')}</p>
                <p className="font-mono font-semibold text-ink-primary mt-0.5 tabular-nums">
                  {formatBsDisplay(adToBs(nextDateAd).formatted, language)}
                </p>
              </div>
              <div className="p-3">
                <p className="text-ink-muted">{tx(language, 'Net Payout', 'खुद भुक्तानी')}</p>
                <p className="font-mono font-semibold text-ink-primary mt-0.5 tabular-nums">
                  {formatNpr(isJournal ? baseAmt : netPayable, true, language)}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-ink-primary">
                  {tx(language, 'Automated Double-Entry Preview', 'स्वचालित दोहोरो लेखा पूर्वावलोकन')}
                </p>
                <span className="font-mono text-ink-muted">
                  {isBalanced
                    ? tx(language, 'Balanced (Dr = Cr)', 'सन्तुलित (Dr = Cr)')
                    : tx(language, 'Check amounts', 'रकम जाँच गर्नुहोस्')}
                </span>
              </div>
              <div className="border border-border-hairline rounded-lg overflow-hidden">
                <table data-print-table="true" className="w-full text-xs">
                  <thead className="bg-surface-muted border-b border-border-hairline text-ink-secondary">
                    <tr>
                      <th className="py-2 px-3 text-left font-medium">{tx(language, 'GL Account', 'लेखा खाता')}</th>
                      <th className="py-2 px-3 text-right font-medium">{tx(language, 'Debit (Dr)', 'डेबिट')}</th>
                      <th className="py-2 px-3 text-right font-medium">{tx(language, 'Credit (Cr)', 'क्रेडिट')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline font-mono tabular-nums">
                    {previewLines.map((line, i) => (
                      <tr key={`${line.code}-${i}`}>
                        <td className="py-2 px-3 font-sans text-ink-primary">{line.label}</td>
                        <td className="py-2 px-3 text-right">
                          {line.dr > 0 ? formatNpr(line.dr, false, language) : '—'}
                        </td>
                        <td className="py-2 px-3 text-right">
                          {line.cr > 0 ? formatNpr(line.cr, false, language) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-surface-muted border-t border-border-hairline font-mono tabular-nums font-semibold">
                    <tr>
                      <td className="py-2 px-3 font-sans">{tx(language, 'Voucher Total', 'कुल योग')}</td>
                      <td className="py-2 px-3 text-right">{formatNpr(totalDr, false, language)}</td>
                      <td className="py-2 px-3 text-right">{formatNpr(totalCr, false, language)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <button
              type="button"
              role="checkbox"
              aria-checked={postNow}
              onClick={() => setPostNow((v) => !v)}
              className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-md border text-xs text-left transition-colors ${
                postNow
                  ? 'border-ink-primary bg-surface-muted text-ink-primary font-medium'
                  : 'border-border-hairline bg-surface-panel text-ink-secondary hover:bg-surface-muted/60'
              }`}
            >
              <span
                className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center shrink-0 ${
                  postNow ? 'border-ink-primary bg-ink-primary text-surface-panel' : 'border-border-strong'
                }`}
                aria-hidden="true"
              >
                {postNow && <Check className="w-2.5 h-2.5" />}
              </span>
              {tx(
                language,
                'Save schedule and immediately post the first double-entry voucher now',
                'तालिका सेभ गरी पहिलो भौचर अहिले नै पोस्ट गर्नुहोस्'
              )}
            </button>
          </div>
        )}

        {error && (
          <p role="alert" className="text-xs text-status-critical font-medium">
            {error}
          </p>
        )}

        {/* Footer Controls */}
        <div className="flex items-center justify-between gap-2 pt-3 border-t border-border-hairline">
          <div>
            {step > 1 ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setError('');
                  setStep((s) => (s === 3 ? 2 : 1));
                }}
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Back', 'पछाडि')}
              </Button>
            ) : (
              <Button type="button" variant="ghost" size="sm" onClick={resetAndClose}>
                {tx(language, 'Cancel', 'रद्द')}
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {step < 3 ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => {
                  if (step === 2 && !validateStep2()) return;
                  setError('');
                  setStep((s) => (s === 1 ? 2 : 3));
                }}
              >
                {tx(language, 'Next', 'अर्को')}
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={!isBalanced}
                onClick={handleActivate}
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                {postNow
                  ? tx(language, 'Activate & Post Now', 'सक्रिय गरी पोस्ट')
                  : tx(language, 'Activate Schedule', 'तालिका सक्रिय')}
              </Button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};
