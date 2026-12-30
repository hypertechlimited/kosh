import React, { useMemo, useState } from 'react';
import { CalendarClock, Play, Plus, Trash2 } from 'lucide-react';
import {
  getDueRecurringTemplates,
  getUpcomingRecurringTemplates,
} from '../../core/automationEngine';
import { formatBsDisplay, formatNpr, resolveActiveDateAd } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { parseStrictAmount } from '../../core/money';
import type {
  KoshLedgerState,
  Language,
  RecurringCadence,
  RecurringKind,
  RecurringTemplate,
  TdsCategoryCode,
} from '../../core/types';
import { Button, DualDateField, Modal, SelectField, StatusLabel, TextField } from '../ui';

interface RecurringSchedulerModalProps {
  open: boolean;
  onClose: () => void;
  state: KoshLedgerState;
  language: Language;
  onCreateRecurring?: (
    input: Omit<RecurringTemplate, 'id' | 'createdAtIso' | 'nextDueDateBs'>,
    options?: { postNow?: boolean }
  ) => void;
  onToggleRecurring?: (id: string) => void;
  onDeleteRecurring?: (id: string) => void;
  onPostRecurring?: (ids: string[]) => void;
  onPostAllDue?: () => void;
}

export const RecurringSchedulerModal: React.FC<RecurringSchedulerModalProps> = ({
  open,
  onClose,
  state,
  language,
  onCreateRecurring,
  onToggleRecurring,
  onDeleteRecurring,
  onPostRecurring,
  onPostAllDue,
}) => {
  const activeDateAd = resolveActiveDateAd(state.company.activeDateAd);
  const templates = state.recurringTemplates ?? [];
  const dueTemplates = useMemo(
    () => getDueRecurringTemplates(state, activeDateAd),
    [state, activeDateAd]
  );
  const dueIds = useMemo(() => new Set(dueTemplates.map((t) => t.id)), [dueTemplates]);
  const upcomingCount = useMemo(
    () => getUpcomingRecurringTemplates(state, activeDateAd).length,
    [state, activeDateAd]
  );

  const [showBuilder, setShowBuilder] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<RecurringKind>('TAX_INVOICE');
  const [cadence, setCadence] = useState<RecurringCadence>('MONTHLY');
  const [nextDueDateAd, setNextDueDateAd] = useState(activeDateAd);
  const [partyId, setPartyId] = useState(state.parties[0]?.id ?? '');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('15000');
  const [vatApplicable, setVatApplicable] = useState(true);
  const [tdsCategory, setTdsCategory] = useState<TdsCategoryCode | 'NONE'>('RENT_10');
  const [debitCode, setDebitCode] = useState('5030');
  const [creditCode, setCreditCode] = useState('1020');
  const [autoPostOnOpen, setAutoPostOnOpen] = useState(false);
  const [error, setError] = useState('');

  const customers = useMemo(
    () => state.parties.filter((p) => p.role === 'CUSTOMER' || p.role === 'BOTH'),
    [state.parties]
  );
  const suppliers = useMemo(
    () => state.parties.filter((p) => p.role === 'SUPPLIER' || p.role === 'BOTH'),
    [state.parties]
  );
  const partyOptions = kind === 'TAX_INVOICE' ? customers : suppliers;

  const handleSubmit = (postNow: boolean) => {
    if (!onCreateRecurring) return;
    setError('');
    const parsedAmt = parseStrictAmount(amount, { allowZero: false });
    if (!parsedAmt.ok) {
      setError(parsedAmt.error ?? tx(language, 'Enter a valid amount.', 'सही रकम लेख्नुहोस्।'));
      return;
    }
    const cleanName = name.trim();
    if (!cleanName) {
      setError(tx(language, 'Enter a schedule name.', 'तालिकाको नाम लेख्नुहोस्।'));
      return;
    }
    const resolvedParty = partyId || partyOptions[0]?.id || '';
    try {
      if (kind === 'TAX_INVOICE') {
        onCreateRecurring(
          {
            name: cleanName,
            kind,
            cadence,
            enabled: true,
            autoRemind: true,
            autoPostOnOpen,
            nextDueDateAd,
            partyId: resolvedParty,
            paymentMode: 'UDHARO_CREDIT',
            invoiceLines: [
              {
                description: description.trim() || cleanName,
                unit: 'Month',
                quantity: 1,
                unitPrice: parsedAmt.value,
                isVatExempt: !vatApplicable,
              },
            ],
          },
          { postNow }
        );
      } else if (kind === 'PURCHASE_TDS') {
        onCreateRecurring(
          {
            name: cleanName,
            kind,
            cadence,
            enabled: true,
            autoRemind: true,
            autoPostOnOpen,
            nextDueDateAd,
            partyId: resolvedParty,
            expenseAccountCode: '5030',
            baseAmount: parsedAmt.value,
            vatApplicable,
            tdsCategory,
            paymentStatus: 'PAYABLE',
          },
          { postNow }
        );
      } else {
        onCreateRecurring(
          {
            name: cleanName,
            kind,
            cadence,
            enabled: true,
            autoRemind: true,
            autoPostOnOpen,
            nextDueDateAd,
            journalNarration: description.trim() || cleanName,
            journalLines: [
              { accountCode: debitCode, debit: parsedAmt.value, credit: 0 },
              { accountCode: creditCode, debit: 0, credit: parsedAmt.value },
            ],
          },
          { postNow }
        );
      }
      setName('');
      setDescription('');
      setShowBuilder(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save schedule.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tx(language, 'Recurring Billing & Auto-Journal Scheduler', 'आवर्ती बिलिङ र अटो-जर्नल तालिका')}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-md bg-surface-muted border border-border-hairline">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink-primary">
              <CalendarClock className="w-4 h-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              {dueTemplates.length} {tx(language, 'Due Now', 'पोस्ट बाँकी')}
            </span>
            <span className="text-ink-muted">
              {upcomingCount} {tx(language, 'Scheduled', 'तय')} · {templates.length}{' '}
              {tx(language, 'Total', 'जम्मा')}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {dueTemplates.length > 0 && onPostAllDue && (
              <Button type="button" size="xs" variant="primary" onClick={onPostAllDue}>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Run All Due Billing', 'बाँकी सबै पोस्ट')}
              </Button>
            )}
            {onCreateRecurring && (
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={() => setShowBuilder((v) => !v)}
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {showBuilder
                  ? tx(language, 'Close Form', 'बन्द')
                  : tx(language, 'New Schedule', 'नयाँ तालिका')}
              </Button>
            )}
          </div>
        </div>

        {showBuilder && onCreateRecurring && (
          <div className="p-3.5 rounded-md border border-border-strong bg-surface-panel space-y-3">
            {error && (
              <p className="p-2 rounded border border-status-critical-border bg-status-critical-soft text-status-critical">
                {error}
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <SelectField
                id="rec-kind"
                label={tx(language, 'Schedule Type', 'प्रकार')}
                value={kind}
                onChange={(e) => {
                  const nextKind = e.target.value as RecurringKind;
                  setKind(nextKind);
                  const list = nextKind === 'TAX_INVOICE' ? customers : suppliers;
                  setPartyId(list[0]?.id ?? '');
                }}
              >
                <option value="TAX_INVOICE">{tx(language, 'Subscription / Rent Invoice', 'सेवा / भाडा बीजक')}</option>
                <option value="PURCHASE_TDS">{tx(language, 'Expense / Rent Bill + TDS', 'भाडा / खर्च + TDS')}</option>
                <option value="MANUAL_JOURNAL">{tx(language, 'Fixed Auto-Journal', 'निश्चित जर्नल')}</option>
              </SelectField>
              <SelectField
                id="rec-cadence"
                label={tx(language, 'Frequency', 'अवधि')}
                value={cadence}
                onChange={(e) => setCadence(e.target.value as RecurringCadence)}
              >
                <option value="MONTHLY">{tx(language, 'Monthly', 'मासिक')}</option>
                <option value="QUARTERLY">{tx(language, 'Quarterly', 'त्रैमासिक')}</option>
                <option value="WEEKLY">{tx(language, 'Weekly', 'साप्ताहिक')}</option>
              </SelectField>
              <DualDateField
                id="rec-date"
                label={tx(language, 'Next Due Date', 'अर्को मिति')}
                value={nextDueDateAd}
                onChange={setNextDueDateAd}
                language={language}
                compact
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TextField
                id="rec-name"
                type="text"
                label={tx(language, 'Schedule Name', 'तालिका नाम')}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tx(language, 'e.g. Monthly Office Retainer Fee', 'उदा. मासिक सेवा शुल्क')}
              />
              <TextField
                id="rec-amount"
                type="number"
                min="1"
                step="0.01"
                label={tx(language, 'Amount (NPR, excl. VAT)', 'रकम (भ्याट बाहेक)')}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="font-mono"
              />
            </div>

            {kind !== 'MANUAL_JOURNAL' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SelectField
                  id="rec-party"
                  label={kind === 'TAX_INVOICE' ? tx(language, 'Customer', 'ग्राहक') : tx(language, 'Vendor', 'आपूर्तिकर्ता')}
                  value={partyId}
                  onChange={(e) => setPartyId(e.target.value)}
                >
                  {partyOptions.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </SelectField>
                {kind === 'PURCHASE_TDS' ? (
                  <SelectField
                    id="rec-tds"
                    label={tx(language, 'TDS Rate', 'TDS दर')}
                    value={tdsCategory}
                    onChange={(e) => setTdsCategory(e.target.value as TdsCategoryCode | 'NONE')}
                  >
                    <option value="RENT_10">{tx(language, 'Rent 10% TDS', 'भाडा १०% TDS')}</option>
                    <option value="SERVICE_15">{tx(language, 'Service 15% TDS', 'सेवा १५% TDS')}</option>
                    <option value="GOODS_1_5">{tx(language, 'Contract 1.5% TDS', 'ठेक्का १.५% TDS')}</option>
                    <option value="NONE">{tx(language, 'No TDS', 'TDS छैन')}</option>
                  </SelectField>
                ) : (
                  <TextField
                    id="rec-desc"
                    type="text"
                    label={tx(language, 'Invoice Line Description', 'बिल विवरण')}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={tx(language, 'Monthly service fee', 'मासिक सेवा शुल्क')}
                  />
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SelectField
                  id="rec-dr"
                  label={tx(language, 'Debit Account', 'डेबिट खाता')}
                  value={debitCode}
                  onChange={(e) => setDebitCode(e.target.value)}
                >
                  {state.accounts.map((a) => (
                    <option key={a.code} value={a.code}>{a.code} · {a.name}</option>
                  ))}
                </SelectField>
                <SelectField
                  id="rec-cr"
                  label={tx(language, 'Credit Account', 'क्रेडिट खाता')}
                  value={creditCode}
                  onChange={(e) => setCreditCode(e.target.value)}
                >
                  {state.accounts.map((a) => (
                    <option key={a.code} value={a.code}>{a.code} · {a.name}</option>
                  ))}
                </SelectField>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-3">
                {kind !== 'MANUAL_JOURNAL' && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={vatApplicable}
                    onClick={() => setVatApplicable((v) => !v)}
                    className={`px-2.5 py-1 rounded border font-medium ${
                      vatApplicable
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-surface-muted text-ink-secondary border-border-hairline'
                    }`}
                  >
                    {vatApplicable ? tx(language, '13% VAT ON', '१३% भ्याट सक्रिय') : tx(language, '0% VAT', '०% भ्याट')}
                  </button>
                )}
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoPostOnOpen}
                  onClick={() => setAutoPostOnOpen((v) => !v)}
                  className={`px-2.5 py-1 rounded border font-medium ${
                    autoPostOnOpen
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-surface-muted text-ink-secondary border-border-hairline'
                  }`}
                >
                  {autoPostOnOpen
                    ? tx(language, 'Auto-Post On Due', 'मितिमा अटो-पोस्ट')
                    : tx(language, 'Manual Approve', 'म्यानुअल स्वीकृति')}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" size="xs" variant="secondary" onClick={() => handleSubmit(false)}>
                  {tx(language, 'Save Schedule', 'सेभ')}
                </Button>
                <Button type="button" size="xs" variant="primary" onClick={() => handleSubmit(true)}>
                  {tx(language, 'Save & Post Now', 'सेभ र पोस्ट')}
                </Button>
              </div>
            </div>
          </div>
        )}

        <div className="divide-y divide-border-hairline border border-border-hairline rounded-md">
          {templates.length === 0 ? (
            <div className="p-6 text-center text-ink-muted">
              {tx(
                language,
                'No recurring invoices, rent bills, or auto-journals scheduled yet.',
                'अहिलेसम्म कुनै आवर्ती बिल वा जर्नल तालिका छैन।'
              )}
            </div>
          ) : (
            templates.map((tpl) => {
              const isDue = dueIds.has(tpl.id);
              const amt =
                tpl.kind === 'TAX_INVOICE'
                  ? (tpl.invoiceLines ?? []).reduce((s, l) => s + l.quantity * l.unitPrice, 0)
                  : tpl.kind === 'PURCHASE_TDS'
                    ? tpl.baseAmount ?? 0
                    : (tpl.journalLines ?? []).reduce((s, l) => s + l.debit, 0);
              return (
                <div
                  key={tpl.id}
                  className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink-primary">{tpl.name}</span>
                      <StatusLabel tone={!tpl.enabled ? 'neutral' : isDue ? 'caution' : 'positive'}>
                        {!tpl.enabled
                          ? tx(language, 'Paused', 'रोकिएको')
                          : isDue
                            ? tx(language, 'Due', 'बाँकी')
                            : tx(language, 'Active', 'सक्रिय')}
                      </StatusLabel>
                      {tpl.autoPostOnOpen && (
                        <span className="px-1.5 py-0.5 rounded bg-surface-muted border border-border-hairline text-ink-secondary font-medium">
                          Auto
                        </span>
                      )}
                    </div>
                    <p className="text-ink-muted font-mono">
                      {tpl.kind} · {tpl.cadence} · {formatNpr(amt, false, language)} ·{' '}
                      {tx(language, 'Next', 'अर्को')}: {formatBsDisplay(tpl.nextDueDateBs, language)}
                      {tpl.lastPostedRef ? ` · Last: ${tpl.lastPostedRef}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {tpl.enabled && onPostRecurring && (
                      <Button
                        type="button"
                        size="xs"
                        variant={isDue ? 'primary' : 'secondary'}
                        onClick={() => onPostRecurring([tpl.id])}
                      >
                        <Play className="w-3 h-3" aria-hidden="true" />
                        {tx(language, 'Post', 'पोस्ट')}
                      </Button>
                    )}
                    {onToggleRecurring && (
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => onToggleRecurring(tpl.id)}
                      >
                        {tpl.enabled ? tx(language, 'Pause', 'रोक्नुहोस्') : tx(language, 'Resume', 'सुरु')}
                      </Button>
                    )}
                    {onDeleteRecurring && (
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        aria-label={tx(language, 'Delete schedule', 'तालिका मेटाउनुहोस्')}
                        onClick={() => onDeleteRecurring(tpl.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-status-critical" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
};
