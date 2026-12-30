import { adToBs, resolveActiveDateAd } from '../bikramSambat';
import { fromPaisa, roundNpr, toPaisa } from '../money';
import type {
  DailyServiceRecord,
  DailyVerticalKind,
  DailyVerticalStatus,
  KoshLedgerState,
} from '../types';
import { commitVerticalOps, getVerticalOps, nextVerticalSeq } from './storeHelpers';

export interface DailyVerticalMeta {
  kind: DailyVerticalKind;
  pluginId: string;
  labelEn: string;
  labelNe: string;
  prefix: string;
  defaultUnit: string;
  partyLabelEn: string;
  subjectLabelEn: string;
  metricALabelEn?: string;
  metricBLabelEn?: string;
}

export const DAILY_VERTICAL_META: Record<DailyVerticalKind, DailyVerticalMeta> = {
  DAIRY_COLLECTION: {
    kind: 'DAIRY_COLLECTION',
    pluginId: 'plug-dairy-fat-snf',
    labelEn: 'Dairy Collection (Fat/SNF)',
    labelNe: 'डेरी संकलन (फ्याट/SNF)',
    prefix: 'DRY',
    defaultUnit: 'L',
    partyLabelEn: 'Farmer / Co-op Member',
    subjectLabelEn: 'Milk Type (Cow / Buffalo)',
    metricALabelEn: 'Fat %',
    metricBLabelEn: 'SNF %',
  },
  AUTO_WORKSHOP: {
    kind: 'AUTO_WORKSHOP',
    pluginId: 'plug-auto-workshop-jobcard',
    labelEn: 'Auto Workshop Job Cards',
    labelNe: 'वर्कसप जब कार्ड',
    prefix: 'JOB',
    defaultUnit: 'Job',
    partyLabelEn: 'Vehicle Owner / Party',
    subjectLabelEn: 'Service & Parts Summary',
    metricALabelEn: 'Odometer (km)',
  },
  CLINIC_TOKEN: {
    kind: 'CLINIC_TOKEN',
    pluginId: 'plug-clinic-diagnostic-queue',
    labelEn: 'Clinic & Lab Tokens',
    labelNe: 'क्लिनिक र ल्याब टोकन',
    prefix: 'CLN',
    defaultUnit: 'Visit',
    partyLabelEn: 'Patient Name',
    subjectLabelEn: 'Consultation / Test',
  },
  HOTEL_FOLIO: {
    kind: 'HOTEL_FOLIO',
    pluginId: 'plug-hotel-lodge-folio',
    labelEn: 'Hotel & Lodge Folios',
    labelNe: 'होटल र लज कोठा खाता',
    prefix: 'HTL',
    defaultUnit: 'Night',
    partyLabelEn: 'Guest Name',
    subjectLabelEn: 'Room No & Plan',
    metricALabelEn: 'Guests',
  },
  BAKERY_BATCH: {
    kind: 'BAKERY_BATCH',
    pluginId: 'plug-bakery-production-yield',
    labelEn: 'Bakery & Production Yield',
    labelNe: 'बेकरी र उत्पादन ब्याच',
    prefix: 'BKR',
    defaultUnit: 'Kg',
    partyLabelEn: 'Line / Baker',
    subjectLabelEn: 'Recipe / Finished Product',
    metricALabelEn: 'Input Wt (kg)',
    metricBLabelEn: 'Scrap / Loss %',
  },
  SCHOOL_FEE: {
    kind: 'SCHOOL_FEE',
    pluginId: 'plug-school-tuition-tracker',
    labelEn: 'School & Tuition Fees',
    labelNe: 'विद्यालय र ट्युसन शुल्क',
    prefix: 'FEE',
    defaultUnit: 'Month',
    partyLabelEn: 'Student / Guardian',
    subjectLabelEn: 'Class & Fee Head',
  },
  SALON_BOOKING: {
    kind: 'SALON_BOOKING',
    pluginId: 'plug-salon-appointment-ops',
    labelEn: 'Salon & Spa Bookings',
    labelNe: 'सैलुन र स्पा बुकिङ',
    prefix: 'SLN',
    defaultUnit: 'Session',
    partyLabelEn: 'Client Name',
    subjectLabelEn: 'Service Package',
  },
};

export const ALL_DAILY_VERTICAL_KINDS: readonly DailyVerticalKind[] = [
  'DAIRY_COLLECTION',
  'AUTO_WORKSHOP',
  'CLINIC_TOKEN',
  'HOTEL_FOLIO',
  'BAKERY_BATCH',
  'SCHOOL_FEE',
  'SALON_BOOKING',
];

export interface RecordDailyVerticalInput {
  kind: DailyVerticalKind;
  dateAd?: string;
  partyOrCustomer: string;
  subject: string;
  quantity: number;
  unit?: string;
  unitRate: number;
  referenceCode?: string;
  metricA?: number;
  metricB?: number;
  note?: string;
  actor?: string;
  timestampIso?: string;
}

export function computeDairyRatePerLiter(fatPct: number, snfPct: number, basePerFat = 7.2, basePerSnf = 4.6): number {
  const f = Number.isFinite(fatPct) ? Math.max(0, fatPct) : 0;
  const s = Number.isFinite(snfPct) ? Math.max(0, snfPct) : 0;
  return roundNpr(f * basePerFat + s * basePerSnf);
}

export function recordDailyVerticalEntry(
  state: KoshLedgerState,
  input: RecordDailyVerticalInput
): { state: KoshLedgerState; record: DailyServiceRecord } {
  const meta = DAILY_VERTICAL_META[input.kind];
  if (!input.partyOrCustomer.trim()) {
    throw new Error(`${meta.partyLabelEn} is required.`);
  }
  if (!input.subject.trim()) {
    throw new Error(`${meta.subjectLabelEn} is required.`);
  }
  const qty = roundNpr(Math.max(0, input.quantity));
  if (qty <= 0) throw new Error('Quantity must be greater than zero.');

  let resolvedRate = Number.isFinite(input.unitRate) ? Math.max(0, input.unitRate) : 0;
  if (input.kind === 'DAIRY_COLLECTION' && resolvedRate === 0 && input.metricA && input.metricB) {
    resolvedRate = computeDairyRatePerLiter(input.metricA, input.metricB);
  }
  resolvedRate = roundNpr(resolvedRate);

  const dateAd = resolveActiveDateAd(input.dateAd ?? state.company.activeDateAd);
  const dateBs = adToBs(dateAd).formatted;
  const store = getVerticalOps(state);
  const seqRes = nextVerticalSeq(store.nextSeq, `DAILY_${input.kind}`);
  const recordNo = `${meta.prefix}-${String(seqRes.seq).padStart(4, '0')}`;
  const amount = fromPaisa(Math.round(toPaisa(qty) * resolvedRate));

  const record: DailyServiceRecord = {
    id: `dv_${meta.prefix.toLowerCase()}_${seqRes.seq}_${dateAd.replace(/-/g, '')}`,
    recordNo,
    kind: input.kind,
    dateAd,
    dateBs,
    partyOrCustomer: input.partyOrCustomer.trim(),
    subject: input.subject.trim(),
    quantity: qty,
    unit: input.unit?.trim() || meta.defaultUnit,
    unitRate: resolvedRate,
    amount,
    status: 'OPEN',
    ...(input.referenceCode?.trim() ? { referenceCode: input.referenceCode.trim() } : {}),
    ...(typeof input.metricA === 'number' && Number.isFinite(input.metricA) ? { metricA: roundNpr(input.metricA) } : {}),
    ...(typeof input.metricB === 'number' && Number.isFinite(input.metricB) ? { metricB: roundNpr(input.metricB) } : {}),
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    createdAtIso: input.timestampIso ?? new Date().toISOString(),
  };

  return {
    record,
    state: commitVerticalOps(
      state,
      { ...store, dailyRecords: [record, ...store.dailyRecords], nextSeq: seqRes.updated },
      {
        entityRef: recordNo,
        summary: `Logged ${meta.labelEn} ${recordNo} (${record.partyOrCustomer} · NPR ${amount.toFixed(2)})`,
        payload: { recordNo, kind: input.kind, qty, amount },
        dateAd,
        actor: input.actor,
        timestampIso: input.timestampIso,
      }
    ),
  };
}

export function updateDailyVerticalStatus(
  state: KoshLedgerState,
  input: { recordId: string; status: DailyVerticalStatus; actor?: string }
): KoshLedgerState {
  const store = getVerticalOps(state);
  const target = store.dailyRecords.find((r) => r.id === input.recordId);
  if (!target) throw new Error('Service record not found.');
  const updated: DailyServiceRecord = { ...target, status: input.status };
  return commitVerticalOps(
    state,
    { ...store, dailyRecords: store.dailyRecords.map((r) => (r.id === target.id ? updated : r)) },
    {
      entityRef: target.recordNo,
      summary: `Updated ${target.recordNo} status → ${input.status}`,
      payload: { recordNo: target.recordNo, status: input.status },
      actor: input.actor,
    }
  );
}

export function summarizeDailyVerticals(records: readonly DailyServiceRecord[]): {
  totalCount: number;
  openCount: number;
  totalAmount: number;
  byKind: Record<DailyVerticalKind, { count: number; amount: number }>;
} {
  const byKind: Record<DailyVerticalKind, { count: number; amount: number }> = {
    DAIRY_COLLECTION: { count: 0, amount: 0 },
    AUTO_WORKSHOP: { count: 0, amount: 0 },
    CLINIC_TOKEN: { count: 0, amount: 0 },
    HOTEL_FOLIO: { count: 0, amount: 0 },
    BAKERY_BATCH: { count: 0, amount: 0 },
    SCHOOL_FEE: { count: 0, amount: 0 },
    SALON_BOOKING: { count: 0, amount: 0 },
  };
  let openCount = 0;
  let totalPaisa = 0;

  for (const r of records) {
    byKind[r.kind].count += 1;
    byKind[r.kind].amount = roundNpr(byKind[r.kind].amount + r.amount);
    totalPaisa += toPaisa(r.amount);
    if (r.status === 'OPEN' || r.status === 'IN_PROGRESS') openCount += 1;
  }

  return {
    totalCount: records.length,
    openCount,
    totalAmount: fromPaisa(totalPaisa),
    byKind,
  };
}
