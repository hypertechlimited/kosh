import { addAdDays, adToBs, isValidAdIsoDate, resolveActiveDateAd } from './bikramSambat';
import { assertFiniteAmount, roundPaisa } from './doubleEntry';
import { appendAuditLog } from './ird/auditAndSeq';
import { fromPaisa, toPaisa } from './money';
import type {
  CrmFollowUpChannel,
  CrmFollowUpEntry,
  CrmFollowUpOutcome,
  KoshLedgerState,
  ProformaQuotation,
} from './types';

export interface RecordCrmFollowUpInput {
  partyId: string;
  dateAd?: string;
  channel: CrmFollowUpChannel;
  outcome: CrmFollowUpOutcome;
  summary: string;
  promisedAmountNpr?: number;
  nextFollowUpDateAd?: string;
  actor?: string;
  timestampIso?: string;
}

/**
 * Records an immutable CRM customer/supplier follow-up (call, WhatsApp reminder, visit, or email)
 * with optional promise-to-pay amount & callback date, chained into the SHA-256 audit log.
 */
export function recordCrmFollowUp(
  state: KoshLedgerState,
  input: RecordCrmFollowUpInput
): { state: KoshLedgerState; entry: CrmFollowUpEntry } {
  const party = state.parties.find((p) => p.id === input.partyId);
  if (!party) throw new Error('Selected party does not exist.');

  const cleanSummary = input.summary.trim();
  if (!cleanSummary) throw new Error('Follow-up summary note is required.');

  const dateAd = resolveActiveDateAd(input.dateAd ?? state.company.activeDateAd);
  const dateBs = adToBs(dateAd).formatted;

  let promisedAmountNpr: number | undefined;
  if (input.promisedAmountNpr !== undefined) {
    const safeAmt = assertFiniteAmount(input.promisedAmountNpr, 'Promised amount');
    if (safeAmt < 0) throw new Error('Promised amount cannot be negative.');
    promisedAmountNpr = roundPaisa(safeAmt);
  }

  let nextFollowUpDateAd: string | undefined;
  if (input.nextFollowUpDateAd && input.nextFollowUpDateAd.trim()) {
    const trimmed = input.nextFollowUpDateAd.trim();
    if (!isValidAdIsoDate(trimmed)) {
      throw new Error(`Invalid follow-up date "${trimmed}". Expected YYYY-MM-DD.`);
    }
    nextFollowUpDateAd = trimmed;
  }

  const nowIso = input.timestampIso ?? new Date().toISOString();
  const actor = input.actor?.trim() || state.company.operatorName;
  const seq = (state.crmFollowUps?.length ?? 0) + 1;

  const entry: CrmFollowUpEntry = {
    id: `crm_${dateBs.replace(/-/g, '')}_${seq}_${Math.random().toString(36).slice(2, 6)}`,
    partyId: party.id,
    partyName: party.name,
    dateAd,
    dateBs,
    channel: input.channel,
    outcome: input.outcome,
    summary: cleanSummary,
    ...(promisedAmountNpr !== undefined ? { promisedAmountNpr } : {}),
    ...(nextFollowUpDateAd ? { nextFollowUpDateAd } : {}),
    resolved: input.outcome === 'PAID',
    actor,
    createdAtIso: nowIso,
  };

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs,
    action: 'CRM_FOLLOW_UP',
    entityType: 'PARTY',
    entityRef: party.id,
    actor,
    summary: `CRM ${entry.channel} (${entry.outcome}) with ${party.name}: ${cleanSummary}`,
    payloadSnapshot: JSON.stringify({
      id: entry.id,
      partyId: party.id,
      outcome: entry.outcome,
      promisedAmountNpr,
      nextFollowUpDateAd,
    }),
  });

  return {
    entry,
    state: {
      ...state,
      crmFollowUps: [entry, ...(state.crmFollowUps ?? [])],
      auditLogs,
    },
  };
}

export function resolveCrmFollowUp(
  state: KoshLedgerState,
  followUpId: string,
  actor = state.company.operatorName,
  timestampIso?: string
): KoshLedgerState {
  const list = state.crmFollowUps ?? [];
  const target = list.find((e) => e.id === followUpId);
  if (!target || target.resolved) return state;

  const nowIso = timestampIso ?? new Date().toISOString();
  const dateAd = resolveActiveDateAd(state.company.activeDateAd);
  const dateBs = adToBs(dateAd).formatted;

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs,
    action: 'CRM_FOLLOW_UP_RESOLVED',
    entityType: 'PARTY',
    entityRef: target.partyId,
    actor,
    summary: `Resolved CRM follow-up with ${target.partyName} (${target.channel})`,
    payloadSnapshot: JSON.stringify({ id: followUpId, partyId: target.partyId }),
  });

  return {
    ...state,
    crmFollowUps: list.map((e) => (e.id === followUpId ? { ...e, resolved: true } : e)),
    auditLogs,
  };
}

export interface DueCrmFollowUps {
  overdue: CrmFollowUpEntry[];
  dueToday: CrmFollowUpEntry[];
  upcoming: CrmFollowUpEntry[];
  totalPromisedDueNpr: number;
}

/**
 * Partitions unresolved CRM follow-ups into overdue, due today, and upcoming callback buckets.
 */
export function getDueCrmFollowUps(
  state: Readonly<KoshLedgerState>,
  asOfDateAd?: string
): DueCrmFollowUps {
  const todayAd = resolveActiveDateAd(asOfDateAd ?? state.company.activeDateAd);
  const open = (state.crmFollowUps ?? []).filter((e) => !e.resolved);

  const overdue: CrmFollowUpEntry[] = [];
  const dueToday: CrmFollowUpEntry[] = [];
  const upcoming: CrmFollowUpEntry[] = [];
  let promisedPaisa = 0;

  for (const e of open) {
    const due = e.nextFollowUpDateAd;
    if (!due) continue;
    if (due < todayAd) {
      overdue.push(e);
      if (e.promisedAmountNpr) promisedPaisa += toPaisa(e.promisedAmountNpr);
    } else if (due === todayAd) {
      dueToday.push(e);
      if (e.promisedAmountNpr) promisedPaisa += toPaisa(e.promisedAmountNpr);
    } else {
      upcoming.push(e);
    }
  }

  const byDate = (a: CrmFollowUpEntry, b: CrmFollowUpEntry) =>
    (a.nextFollowUpDateAd ?? '').localeCompare(b.nextFollowUpDateAd ?? '');

  return {
    overdue: overdue.sort(byDate),
    dueToday: dueToday.sort(byDate),
    upcoming: upcoming.sort(byDate),
    totalPromisedDueNpr: fromPaisa(promisedPaisa),
  };
}

export interface QuotationPipelineSummary {
  openCount: number;
  openValueNpr: number;
  convertedCount: number;
  convertedValueNpr: number;
  cancelledCount: number;
  conversionRatePct: number;
  expiringSoonCount: number;
  expiredOpenCount: number;
}

/**
 * Aggregates proforma quotations into a sales pipeline summary using integer-paisa math.
 */
export function computeQuotationPipelineSummary(
  quotations: readonly ProformaQuotation[],
  asOfDateAd?: string
): QuotationPipelineSummary {
  const todayAd = resolveActiveDateAd(asOfDateAd);
  const weekAheadAd = addAdDays(todayAd, 7);

  let openCount = 0;
  let openPaisa = 0;
  let convertedCount = 0;
  let convertedPaisa = 0;
  let cancelledCount = 0;
  let expiringSoonCount = 0;
  let expiredOpenCount = 0;

  for (const q of quotations) {
    const amtPaisa = toPaisa(q.totalAmount);
    if (q.status === 'CONVERTED') {
      convertedCount++;
      convertedPaisa += amtPaisa;
    } else if (q.status === 'CANCELLED') {
      cancelledCount++;
    } else {
      openCount++;
      openPaisa += amtPaisa;
      if (q.validUntilAd && isValidAdIsoDate(q.validUntilAd)) {
        if (q.validUntilAd < todayAd) {
          expiredOpenCount++;
        } else if (q.validUntilAd <= weekAheadAd) {
          expiringSoonCount++;
        }
      }
    }
  }

  const decided = convertedCount + cancelledCount;
  const conversionRatePct =
    decided > 0 ? Math.round((convertedCount / decided) * 1000) / 10 : 0;

  return {
    openCount,
    openValueNpr: fromPaisa(openPaisa),
    convertedCount,
    convertedValueNpr: fromPaisa(convertedPaisa),
    cancelledCount,
    conversionRatePct,
    expiringSoonCount,
    expiredOpenCount,
  };
}
