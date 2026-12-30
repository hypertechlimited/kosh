import { adToBs, addAdDays, isValidAdIsoDate, resolveActiveDateAd } from '../bikramSambat';
import { roundNpr } from '../money';
import type { BatchTraceEventType, BatchTraceRecord, KoshLedgerState } from '../types';
import { commitVerticalOps, getVerticalOps, nextVerticalSeq } from './storeHelpers';

export interface RecordBatchEventInput {
  dateAd?: string;
  batchNo: string;
  sku: string;
  itemName: string;
  eventType: BatchTraceEventType;
  qty: number;
  unit: string;
  unitCost?: number;
  expiryDateAd?: string;
  sourceOrParty?: string;
  godownOrLocation?: string;
  linkedRef?: string;
  note?: string;
  actor?: string;
  timestampIso?: string;
}

export interface BatchLotSummary {
  batchNo: string;
  sku: string;
  itemName: string;
  unit: string;
  totalIn: number;
  totalOut: number;
  balanceQty: number;
  expiryDateAd?: string;
  expiryBucket: 'EXPIRED' | 'CRITICAL_30D' | 'WATCH_90D' | 'HEALTHY' | 'NO_EXPIRY';
  eventCount: number;
  affectedParties: string[];
  events: BatchTraceRecord[];
}

const OUTBOUND_EVENTS: ReadonlySet<BatchTraceEventType> = new Set([
  'CONSUMED',
  'SOLD',
  'EXPIRED',
  'WRITTEN_OFF',
]);

export function recordBatchTraceEvent(
  state: KoshLedgerState,
  input: RecordBatchEventInput
): { state: KoshLedgerState; event: BatchTraceRecord } {
  const batchNo = input.batchNo.trim().toUpperCase();
  if (!batchNo) throw new Error('Batch / lot number is required.');
  if (!input.itemName.trim()) throw new Error('Item name is required.');
  if (!Number.isFinite(input.qty) || input.qty <= 0) {
    throw new Error('Quantity must be greater than zero.');
  }

  const dateAd = resolveActiveDateAd(input.dateAd ?? state.company.activeDateAd);
  const dateBs = adToBs(dateAd).formatted;
  const store = getVerticalOps(state);
  const seqRes = nextVerticalSeq(store.nextSeq, 'BATCH_TRACE');
  const eventNo = `BT-${String(seqRes.seq).padStart(4, '0')}`;
  const isOut = OUTBOUND_EVENTS.has(input.eventType);
  const qtyAbs = roundNpr(input.qty);
  const qtyDelta = input.eventType === 'TRANSFERRED' ? 0 : isOut ? -qtyAbs : qtyAbs;

  const event: BatchTraceRecord = {
    id: `bt_${seqRes.seq}_${dateAd.replace(/-/g, '')}`,
    eventNo,
    dateAd,
    dateBs,
    batchNo,
    sku: (input.sku.trim() || 'LOT').toUpperCase(),
    itemName: input.itemName.trim(),
    eventType: input.eventType,
    qtyDelta,
    unit: input.unit.trim() || 'Unit',
    unitCost: roundNpr(Math.max(0, input.unitCost ?? 0)),
    ...(input.expiryDateAd && isValidAdIsoDate(input.expiryDateAd.trim())
      ? { expiryDateAd: input.expiryDateAd.trim() }
      : {}),
    ...(input.sourceOrParty?.trim() ? { sourceOrParty: input.sourceOrParty.trim() } : {}),
    ...(input.godownOrLocation?.trim() ? { godownOrLocation: input.godownOrLocation.trim() } : {}),
    ...(input.linkedRef?.trim() ? { linkedRef: input.linkedRef.trim() } : {}),
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    createdAtIso: input.timestampIso ?? new Date().toISOString(),
  };

  return {
    event,
    state: commitVerticalOps(
      state,
      { ...store, batchTraces: [event, ...store.batchTraces], nextSeq: seqRes.updated },
      {
        entityRef: eventNo,
        summary: `Batch ${batchNo}: ${input.eventType} ${qtyAbs} ${event.unit} (${event.itemName})`,
        payload: { eventNo, batchNo, eventType: input.eventType, qtyDelta, sku: event.sku },
        dateAd,
        actor: input.actor,
        timestampIso: input.timestampIso,
      }
    ),
  };
}

export function buildBatchLotSummaries(
  records: readonly BatchTraceRecord[],
  activeDateAd: string
): BatchLotSummary[] {
  const byBatch = new Map<string, BatchTraceRecord[]>();
  for (const r of records) {
    const key = r.batchNo.trim().toUpperCase();
    const list = byBatch.get(key) ?? [];
    list.push(r);
    byBatch.set(key, list);
  }

  const cut30 = addAdDays(activeDateAd, 30);
  const cut90 = addAdDays(activeDateAd, 90);
  const out: BatchLotSummary[] = [];

  for (const [batchNo, events] of byBatch.entries()) {
    const sorted = [...events].sort((a, b) => a.dateAd.localeCompare(b.dateAd));
    const first = sorted[0];
    if (!first) continue;

    let totalIn = 0;
    let totalOut = 0;
    let balanceQty = 0;
    let expiryDateAd: string | undefined;
    const parties = new Set<string>();

    for (const ev of sorted) {
      if (ev.qtyDelta > 0) totalIn += ev.qtyDelta;
      else if (ev.qtyDelta < 0) totalOut += Math.abs(ev.qtyDelta);
      balanceQty += ev.qtyDelta;
      if (ev.expiryDateAd) expiryDateAd = ev.expiryDateAd;
      if (ev.sourceOrParty) parties.add(ev.sourceOrParty);
    }

    let expiryBucket: BatchLotSummary['expiryBucket'] = 'NO_EXPIRY';
    if (expiryDateAd && isValidAdIsoDate(expiryDateAd)) {
      if (expiryDateAd <= activeDateAd) expiryBucket = 'EXPIRED';
      else if (expiryDateAd <= cut30) expiryBucket = 'CRITICAL_30D';
      else if (expiryDateAd <= cut90) expiryBucket = 'WATCH_90D';
      else expiryBucket = 'HEALTHY';
    }

    out.push({
      batchNo,
      sku: first.sku,
      itemName: first.itemName,
      unit: first.unit,
      totalIn: roundNpr(totalIn),
      totalOut: roundNpr(totalOut),
      balanceQty: roundNpr(balanceQty),
      ...(expiryDateAd ? { expiryDateAd } : {}),
      expiryBucket,
      eventCount: sorted.length,
      affectedParties: Array.from(parties),
      events: sorted,
    });
  }

  const rank: Record<BatchLotSummary['expiryBucket'], number> = {
    EXPIRED: 0,
    CRITICAL_30D: 1,
    WATCH_90D: 2,
    HEALTHY: 3,
    NO_EXPIRY: 4,
  };
  return out.sort((a, b) => rank[a.expiryBucket] - rank[b.expiryBucket] || a.batchNo.localeCompare(b.batchNo));
}
