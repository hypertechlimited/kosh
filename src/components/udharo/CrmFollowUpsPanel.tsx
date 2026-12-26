import React, { useMemo, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { formatBsDisplay, formatNpr, resolveActiveDateAd } from '../../core/bikramSambat';
import { getDueCrmFollowUps, type RecordCrmFollowUpInput } from '../../core/crmEngine';
import { tx } from '../../core/i18n';
import { parseStrictAmount } from '../../core/money';
import type {
  CrmFollowUpChannel,
  CrmFollowUpOutcome,
  KoshLedgerState,
  Language,
} from '../../core/types';
import { Button, DataTable, SelectField, StatusLabel, TextField } from '../ui';

export interface CrmFollowUpsPanelProps {
  state: KoshLedgerState;
  language: Language;
  onRecordFollowUp: (input: RecordCrmFollowUpInput) => void;
  onResolveFollowUp: (followUpId: string) => void;
}

const CHANNEL_LABELS: Record<CrmFollowUpChannel, [string, string]> = {
  PHONE: ['Phone Call', 'फोन कल'],
  WHATSAPP: ['WhatsApp', 'व्हाट्सएप'],
  VISIT: ['In-Person Visit', 'भेटघाट'],
  EMAIL: ['Email', 'इमेल'],
};

const OUTCOME_LABELS: Record<CrmFollowUpOutcome, [string, string]> = {
  PROMISED: ['Promised to Pay', 'भुक्तानी वाचा'],
  NO_ANSWER: ['No Answer', 'जवाफ आएन'],
  DISPUTED: ['Disputed', 'विवादित'],
  FOLLOW_UP: ['Follow Up Later', 'पछि सम्पर्क'],
  PAID: ['Paid / Settled', 'भुक्तानी भयो'],
};

export const CrmFollowUpsPanel: React.FC<CrmFollowUpsPanelProps> = ({
  state,
  language,
  onRecordFollowUp,
  onResolveFollowUp,
}) => {
  const activeDateAd = resolveActiveDateAd(state.company.activeDateAd);
  const [showForm, setShowForm] = useState(false);
  const [partyId, setPartyId] = useState(state.parties[0]?.id ?? '');
  const [channel, setChannel] = useState<CrmFollowUpChannel>('PHONE');
  const [outcome, setOutcome] = useState<CrmFollowUpOutcome>('PROMISED');
  const [summary, setSummary] = useState('');
  const [promisedAmt, setPromisedAmt] = useState('');
  const [nextDateAd, setNextDateAd] = useState('');
  const [error, setError] = useState('');

  const due = useMemo(
    () => getDueCrmFollowUps(state, activeDateAd),
    [state, activeDateAd]
  );

  const followUps = state.crmFollowUps ?? [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsedPromised = parseStrictAmount(promisedAmt, {
      allowEmpty: true,
      emptyValue: undefined,
      allowZero: true,
    });
    if (!parsedPromised.ok) {
      setError(tx(language, `Promised amount: ${parsedPromised.error}`, `वाचा रकम: ${parsedPromised.error}`));
      return;
    }
    try {
      onRecordFollowUp({
        partyId: partyId || state.parties[0]?.id || '',
        dateAd: activeDateAd,
        channel,
        outcome,
        summary,
        ...(parsedPromised.value !== undefined ? { promisedAmountNpr: parsedPromised.value } : {}),
        ...(nextDateAd.trim() ? { nextFollowUpDateAd: nextDateAd.trim() } : {}),
      });
      setSummary('');
      setPromisedAmt('');
      setNextDateAd('');
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : tx(language, 'Could not log follow-up.', 'फलो-अप दर्ता गर्न सकिएन।'));
    }
  };

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {tx(language, 'CRM Follow-Ups & Promise to Pay', 'CRM फलो-अप र भुक्तानी वाचा')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tx(
              language,
              'Track offline calls, WhatsApp reminders, visits, and promised collection dates in the SHA-256 audit log.',
              'फोन, व्हाट्सएप, भेटघाट र भुक्तानी वाचा मितिहरू अफलाइन अडिट लगसहित ट्र्याक गर्नुहोस्।'
            )}
          </p>
        </div>
        <Button
          size="xs"
          variant={showForm ? 'secondary' : 'primary'}
          disabled={state.parties.length === 0}
          onClick={() => {
            if (!partyId && state.parties[0]) setPartyId(state.parties[0].id);
            setError('');
            setShowForm((v) => !v);
          }}
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          {showForm
            ? tx(language, 'Close Form', 'बन्द गर्नुहोस्')
            : tx(language, 'Log Follow-Up', 'फलो-अप दर्ता')}
        </Button>
      </div>

      {/* Inline 3-metric strip */}
      <div className="grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 text-xs">
        <div className="px-4 py-2.5">
          <div className="text-slate-500 dark:text-slate-400">{tx(language, 'Overdue Callbacks', 'म्याद नाघेका')}</div>
          <div className={`font-mono tabular-nums text-sm font-semibold mt-0.5 ${due.overdue.length > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'}`}>
            {due.overdue.length}
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-slate-500 dark:text-slate-400">{tx(language, 'Due Today', 'आजका फलो-अप')}</div>
          <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
            {due.dueToday.length}
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-slate-500 dark:text-slate-400">{tx(language, 'Promised Due (NPR)', 'वाचा रकम (रु)')}</div>
          <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
            {formatNpr(due.totalPromisedDueNpr, false, language)}
          </div>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-3">
          {error && (
            <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <SelectField
              id="crm-party"
              label={tx(language, 'Party', 'असामी')}
              value={partyId || state.parties[0]?.id || ''}
              onChange={(e) => setPartyId(e.target.value)}
            >
              {state.parties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              id="crm-channel"
              label={tx(language, 'Channel', 'माध्यम')}
              value={channel}
              onChange={(e) => setChannel(e.target.value as CrmFollowUpChannel)}
            >
              {(Object.keys(CHANNEL_LABELS) as CrmFollowUpChannel[]).map((ch) => (
                <option key={ch} value={ch}>
                  {tx(language, CHANNEL_LABELS[ch][0], CHANNEL_LABELS[ch][1])}
                </option>
              ))}
            </SelectField>
            <SelectField
              id="crm-outcome"
              label={tx(language, 'Outcome', 'नतिजा')}
              value={outcome}
              onChange={(e) => setOutcome(e.target.value as CrmFollowUpOutcome)}
            >
              {(Object.keys(OUTCOME_LABELS) as CrmFollowUpOutcome[]).map((oc) => (
                <option key={oc} value={oc}>
                  {tx(language, OUTCOME_LABELS[oc][0], OUTCOME_LABELS[oc][1])}
                </option>
              ))}
            </SelectField>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <TextField
                id="crm-summary"
                label={tx(language, 'Summary Note', 'संक्षिप्त विवरण')}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder={tx(language, 'e.g. Will clear via Fonepay Friday morning', 'उदा. शुक्रबार QR बाट तिर्ने वाचा')}
                required
              />
            </div>
            <TextField
              id="crm-promised"
              type="number"
              min="0"
              step="0.01"
              label={tx(language, 'Promised NPR (Optional)', 'वाचा रकम (ऐच्छिक)')}
              value={promisedAmt}
              onChange={(e) => setPromisedAmt(e.target.value)}
              placeholder="0"
              className="font-mono tabular-nums"
            />
            <TextField
              id="crm-next-date"
              type="date"
              label={tx(language, 'Next Callback (AD)', 'अर्को सम्पर्क मिति')}
              value={nextDateAd}
              onChange={(e) => setNextDateAd(e.target.value)}
              className="font-mono tabular-nums"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => setShowForm(false)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" size="sm" variant="primary">
              {tx(language, 'Save Follow-Up', 'सुरक्षित गर्नुहोस्')}
            </Button>
          </div>
        </form>
      )}

      <div className="p-3 md:p-0">
        <DataTable
          caption={tx(language, 'CRM follow-up log', 'CRM फलो-अप सूची')}
          rows={followUps}
          rowKey={(row) => row.id}
          emptyTitle={tx(language, 'No follow-ups logged yet.', 'कुनै फलो-अप दर्ता भएको छैन।')}
          columns={[
            {
              key: 'party',
              header: tx(language, 'Party & Note', 'असामी र विवरण'),
              primary: true,
              cell: (row) => (
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{row.partyName}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{row.summary}</div>
                </div>
              ),
            },
            {
              key: 'channel',
              header: tx(language, 'Channel', 'माध्यम'),
              muted: true,
              cell: (row) => tx(language, CHANNEL_LABELS[row.channel][0], CHANNEL_LABELS[row.channel][1]),
            },
            {
              key: 'status',
              header: tx(language, 'Status', 'स्थिति'),
              cell: (row) => {
                const isOverdue = !row.resolved && row.nextFollowUpDateAd && row.nextFollowUpDateAd < activeDateAd;
                if (row.resolved) {
                  return <StatusLabel tone="positive">{tx(language, 'Resolved', 'सम्पन्न')}</StatusLabel>;
                }
                if (isOverdue) {
                  return <StatusLabel tone="critical">{tx(language, 'Overdue', 'म्याद नाघेको')}</StatusLabel>;
                }
                return <StatusLabel tone="caution">{tx(language, OUTCOME_LABELS[row.outcome][0], OUTCOME_LABELS[row.outcome][1])}</StatusLabel>;
              },
            },
            {
              key: 'date',
              header: tx(language, 'Logged / Next', 'मिति / अर्को'),
              muted: true,
              cell: (row) => (
                <div className="font-mono tabular-nums whitespace-nowrap">
                  <div>{formatBsDisplay(row.dateBs, language)}</div>
                  {row.nextFollowUpDateAd ? (
                    <div className="text-xs text-slate-500 dark:text-slate-400">→ {row.nextFollowUpDateAd}</div>
                  ) : null}
                </div>
              ),
            },
            {
              key: 'promised',
              header: tx(language, 'Promised', 'वाचा रकम'),
              align: 'right',
              numeric: true,
              cell: (row) =>
                row.promisedAmountNpr && row.promisedAmountNpr > 0
                  ? formatNpr(row.promisedAmountNpr, false, language)
                  : '-',
            },
            {
              key: 'action',
              header: tx(language, 'Action', 'कार्य'),
              align: 'right',
              cell: (row) =>
                !row.resolved ? (
                  <Button size="xs" variant="secondary" onClick={() => onResolveFollowUp(row.id)}>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Resolve', 'सम्पन्न')}
                  </Button>
                ) : (
                  <span className="text-xs text-slate-400">—</span>
                ),
            },
          ]}
        />
      </div>
    </section>
  );
};
