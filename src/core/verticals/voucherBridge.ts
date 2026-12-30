import { assertBalancedJournal, roundPaisa } from '../doubleEntry';
import { postManualJournal } from '../fiscalClosingEngine';
import type {
  DailyServiceRecord,
  FuelPumpShiftRecord,
  KoshLedgerState,
  ProjectCostEntry,
  ProjectMusterEntry,
  RestaurantOrder,
  VerticalVoucherDraft,
  VerticalVoucherDraftLine,
  VerticalVoucherSourceType,
} from '../types';
import { commitVerticalOps, getVerticalOps, nextVerticalSeq } from './storeHelpers';

const DAILY_PLUGIN_BY_KIND: Record<DailyServiceRecord['kind'], string> = {
  DAIRY_COLLECTION: 'plug-dairy-fat-snf',
  AUTO_WORKSHOP: 'plug-auto-workshop-jobcard',
  CLINIC_TOKEN: 'plug-clinic-diagnostic-queue',
  HOTEL_FOLIO: 'plug-hotel-lodge-folio',
  BAKERY_BATCH: 'plug-bakery-production-yield',
  SCHOOL_FEE: 'plug-school-tuition-tracker',
  SALON_BOOKING: 'plug-salon-appointment-ops',
};

function draftKey(type: VerticalVoucherSourceType, ref: string): string {
  return `${type}:${ref}`;
}

function addNonZeroLine(
  lines: VerticalVoucherDraftLine[],
  accountCode: string,
  debit: number,
  credit: number,
  narration?: string
): void {
  const dr = roundPaisa(debit);
  const cr = roundPaisa(credit);
  if (dr === 0 && cr === 0) return;
  lines.push({ accountCode, debit: dr, credit: cr, ...(narration ? { narration } : {}) });
}

function buildFuelShiftLines(shift: FuelPumpShiftRecord): {
  lines: VerticalVoucherDraftLine[];
  totalAmount: number;
} | null {
  const gross = roundPaisa(shift.grossAmount);
  if (gross <= 0) return null;

  const cash = roundPaisa(Math.max(0, shift.cashCollected));
  const qr = roundPaisa(Math.max(0, shift.digitalQrAmount));
  const credit = roundPaisa(Math.max(0, shift.creditFleetAmount));
  const collected = roundPaisa(cash + qr + credit);
  const diff = roundPaisa(gross - collected);

  const lines: VerticalVoucherDraftLine[] = [];
  addNonZeroLine(lines, '1010', cash, 0, `${shift.shiftNo} cash collection`);
  addNonZeroLine(lines, '1020', qr, 0, `${shift.shiftNo} QR/digital collection`);
  addNonZeroLine(lines, '1100', credit, 0, `${shift.shiftNo} fleet credit slip`);
  if (diff > 0) {
    addNonZeroLine(lines, '5060', diff, 0, `${shift.shiftNo} shift cash shortage`);
  } else if (diff < 0) {
    addNonZeroLine(lines, '4030', 0, Math.abs(diff), `${shift.shiftNo} shift cash overage`);
  }
  addNonZeroLine(lines, '4010', 0, gross, `${shift.shiftNo} ${shift.fuelType} sales`);
  const totals = assertBalancedJournal(lines);
  return { lines, totalAmount: totals.totalDebit };
}

function buildRestaurantOrderLines(order: RestaurantOrder): {
  lines: VerticalVoucherDraftLine[];
  totalAmount: number;
} | null {
  if (order.status !== 'BILLED') return null;
  const total = roundPaisa(order.totalAmount);
  const vat = roundPaisa(Math.max(0, order.vatAmount));
  const revenue = roundPaisa(total - vat);
  if (total <= 0 || revenue < 0) return null;

  const debitAccount =
    order.paymentMode === 'BANK_QR'
      ? '1020'
      : order.paymentMode === 'UDHARO_CREDIT'
        ? '1100'
        : '1010';
  const lines: VerticalVoucherDraftLine[] = [];
  addNonZeroLine(lines, debitAccount, total, 0, `${order.orderNo} (${order.paymentMode ?? 'CASH'})`);
  addNonZeroLine(lines, '4010', 0, revenue, `${order.orderNo} food & service revenue`);
  addNonZeroLine(lines, '2100', 0, vat, `${order.orderNo} output VAT 13%`);
  const totals = assertBalancedJournal(lines);
  return { lines, totalAmount: totals.totalDebit };
}

function buildProjectCostLines(cost: ProjectCostEntry): {
  lines: VerticalVoucherDraftLine[];
  totalAmount: number;
} | null {
  const amt = roundPaisa(cost.totalCost);
  if (amt <= 0) return null;
  const debitAccount =
    cost.category === 'FUEL' || cost.category === 'EQUIPMENT'
      ? '5040'
      : cost.category === 'LABOR' || cost.category === 'OVERHEAD'
        ? '5050'
        : '5010';
  const lines: VerticalVoucherDraftLine[] = [];
  addNonZeroLine(lines, debitAccount, amt, 0, `${cost.entryNo} ${cost.category}`);
  addNonZeroLine(lines, '2010', 0, amt, `${cost.entryNo} supplier payable`);
  const totals = assertBalancedJournal(lines);
  return { lines, totalAmount: totals.totalDebit };
}

function buildProjectMusterLines(muster: ProjectMusterEntry): {
  lines: VerticalVoucherDraftLine[];
  totalAmount: number;
} | null {
  const wage = roundPaisa(muster.totalWage);
  if (wage <= 0) return null;
  const creditAccount = muster.paidStatus === 'PAID' ? '1010' : '2010';
  const lines: VerticalVoucherDraftLine[] = [];
  addNonZeroLine(lines, '5050', wage, 0, `${muster.crewLabel} (${muster.workerCount} workers)`);
  addNonZeroLine(lines, creditAccount, 0, wage, `Muster ${muster.paidStatus.toLowerCase()}`);
  const totals = assertBalancedJournal(lines);
  return { lines, totalAmount: totals.totalDebit };
}

function buildDailyServiceLines(rec: DailyServiceRecord): {
  lines: VerticalVoucherDraftLine[];
  totalAmount: number;
} | null {
  if (rec.status !== 'COMPLETED' && rec.status !== 'SETTLED') return null;
  const amt = roundPaisa(rec.amount);
  if (amt <= 0) return null;
  const lines: VerticalVoucherDraftLine[] = [];
  if (rec.kind === 'DAIRY_COLLECTION') {
    addNonZeroLine(lines, '5010', amt, 0, `${rec.recordNo} milk procurement`);
    addNonZeroLine(lines, '2010', 0, amt, `${rec.recordNo} farmer payable`);
  } else {
    const debitAccount = rec.status === 'SETTLED' ? '1010' : '1100';
    addNonZeroLine(lines, debitAccount, amt, 0, `${rec.recordNo} ${rec.kind}`);
    addNonZeroLine(lines, '4010', 0, amt, `${rec.recordNo} service revenue`);
  }
  const totals = assertBalancedJournal(lines);
  return { lines, totalAmount: totals.totalDebit };
}

interface CandidateDraftSpec {
  sourcePluginId: string;
  sourceEntityType: VerticalVoucherSourceType;
  sourceEntityRef: string;
  dateAd: string;
  dateBs: string;
  narration: string;
  lines: VerticalVoucherDraftLine[];
  totalAmount: number;
}

/**
 * Discovers unproposed operational records and converts them into balanced Dr=Cr draft vouchers.
 * Never mutates the sealed GL or creates duplicate proposals for the same source entity.
 */
export function buildPendingDraftCandidates(state: Readonly<KoshLedgerState>): CandidateDraftSpec[] {
  const store = getVerticalOps(state);
  const existing = new Set(
    (store.voucherDrafts ?? []).map((d) => draftKey(d.sourceEntityType, d.sourceEntityRef))
  );
  const candidates: CandidateDraftSpec[] = [];

  for (const shift of store.fuelShifts) {
    if (existing.has(draftKey('FUEL_SHIFT', shift.shiftNo))) continue;
    const built = buildFuelShiftLines(shift);
    if (!built) continue;
    candidates.push({
      sourcePluginId: 'plug-petrol-pump-ops',
      sourceEntityType: 'FUEL_SHIFT',
      sourceEntityRef: shift.shiftNo,
      dateAd: shift.dateAd,
      dateBs: shift.dateBs,
      narration: `Fuel shift ${shift.shiftNo} · ${shift.nozzleCode} (${shift.fuelType})`,
      ...built,
    });
  }

  for (const order of store.restaurantOrders) {
    if (existing.has(draftKey('RESTAURANT_ORDER', order.orderNo))) continue;
    const built = buildRestaurantOrderLines(order);
    if (!built) continue;
    candidates.push({
      sourcePluginId: 'plug-restaurant-kot-ops',
      sourceEntityType: 'RESTAURANT_ORDER',
      sourceEntityRef: order.orderNo,
      dateAd: order.dateAd,
      dateBs: order.dateBs,
      narration: `Restaurant order ${order.orderNo} · ${order.tableLabel}`,
      ...built,
    });
  }

  for (const cost of store.projectCosts) {
    if (existing.has(draftKey('PROJECT_COST', cost.entryNo))) continue;
    const built = buildProjectCostLines(cost);
    if (!built) continue;
    candidates.push({
      sourcePluginId: 'plug-construction-project-track',
      sourceEntityType: 'PROJECT_COST',
      sourceEntityRef: cost.entryNo,
      dateAd: cost.dateAd,
      dateBs: cost.dateBs,
      narration: `Project cost ${cost.entryNo} · ${cost.description}`,
      ...built,
    });
  }

  for (const muster of store.projectMusters) {
    if (existing.has(draftKey('PROJECT_MUSTER', muster.id))) continue;
    const built = buildProjectMusterLines(muster);
    if (!built) continue;
    candidates.push({
      sourcePluginId: 'plug-construction-project-track',
      sourceEntityType: 'PROJECT_MUSTER',
      sourceEntityRef: muster.id,
      dateAd: muster.dateAd,
      dateBs: muster.dateBs,
      narration: `Site muster roll · ${muster.crewLabel} (${muster.workerCount})`,
      ...built,
    });
  }

  for (const rec of store.dailyRecords) {
    if (existing.has(draftKey('DAILY_SERVICE', rec.recordNo))) continue;
    const built = buildDailyServiceLines(rec);
    if (!built) continue;
    candidates.push({
      sourcePluginId: DAILY_PLUGIN_BY_KIND[rec.kind],
      sourceEntityType: 'DAILY_SERVICE',
      sourceEntityRef: rec.recordNo,
      dateAd: rec.dateAd,
      dateBs: rec.dateBs,
      narration: `${rec.recordNo} · ${rec.subject} (${rec.partyOrCustomer})`,
      ...built,
    });
  }

  return candidates;
}

export function generatePendingVoucherDrafts(
  state: KoshLedgerState,
  opts?: { actor?: string; timestampIso?: string }
): { state: KoshLedgerState; created: VerticalVoucherDraft[] } {
  const candidates = buildPendingDraftCandidates(state);
  if (candidates.length === 0) {
    return { state, created: [] };
  }

  const store = getVerticalOps(state);
  const nowIso = opts?.timestampIso ?? new Date().toISOString();
  let nextSeq = store.nextSeq;
  const created: VerticalVoucherDraft[] = [];

  for (const cand of candidates) {
    const step = nextVerticalSeq(nextSeq, 'voucherDraft');
    nextSeq = step.updated;
    const draftNo = `DV-${String(step.seq).padStart(4, '0')}`;
    created.push({
      id: `vdr_${cand.sourceEntityType.toLowerCase()}_${step.seq}`,
      draftNo,
      sourcePluginId: cand.sourcePluginId,
      sourceEntityType: cand.sourceEntityType,
      sourceEntityRef: cand.sourceEntityRef,
      dateAd: cand.dateAd,
      dateBs: cand.dateBs,
      narration: cand.narration,
      totalAmount: cand.totalAmount,
      lines: cand.lines,
      status: 'PENDING',
      createdAtIso: nowIso,
    });
  }

  const nextStore = {
    ...store,
    voucherDrafts: [...(store.voucherDrafts ?? []), ...created],
    nextSeq,
  };
  const nextState = commitVerticalOps(state, nextStore, {
    entityRef: created[0].draftNo,
    summary: `Proposed ${created.length} balanced draft voucher(s) for review`,
    payload: { count: created.length, refs: created.map((c) => c.sourceEntityRef) },
    actor: opts?.actor,
    timestampIso: nowIso,
  });

  return { state: nextState, created };
}

export function approveAndPostVoucherDraft(
  state: KoshLedgerState,
  draftId: string,
  opts?: { actor?: string; timestampIso?: string }
): { state: KoshLedgerState; voucherNo: string; draft: VerticalVoucherDraft } {
  const store = getVerticalOps(state);
  const drafts = store.voucherDrafts ?? [];
  const target = drafts.find((d) => d.id === draftId);
  if (!target) {
    throw new Error('Draft voucher not found.');
  }
  if (target.status !== 'PENDING') {
    throw new Error(`Draft ${target.draftNo} is already ${target.status.toLowerCase()}.`);
  }

  assertBalancedJournal(target.lines);
  const nowIso = opts?.timestampIso ?? new Date().toISOString();
  const actor = opts?.actor?.trim() || state.company.operatorName || 'Operator';

  const posted = postManualJournal(state, {
    dateAd: target.dateAd,
    narration: `${target.narration} [Ref: ${target.sourceEntityRef}]`,
    lines: target.lines,
    timestampIso: nowIso,
  });

  const updatedDraft: VerticalVoucherDraft = {
    ...target,
    status: 'POSTED',
    postedVoucherNo: posted.journal.voucherNo,
    reviewedBy: actor,
    reviewedAtIso: nowIso,
  };

  const nextStore = {
    ...getVerticalOps(posted.state),
    voucherDrafts: drafts.map((d) => (d.id === draftId ? updatedDraft : d)),
  };

  const finalState = commitVerticalOps(posted.state, nextStore, {
    entityRef: posted.journal.voucherNo,
    summary: `Approved draft ${target.draftNo} → posted GL ${posted.journal.voucherNo}`,
    payload: {
      draftNo: target.draftNo,
      sourceEntityType: target.sourceEntityType,
      sourceEntityRef: target.sourceEntityRef,
      voucherNo: posted.journal.voucherNo,
      totalAmount: target.totalAmount,
    },
    dateAd: target.dateAd,
    actor,
    timestampIso: nowIso,
  });

  return { state: finalState, voucherNo: posted.journal.voucherNo, draft: updatedDraft };
}

export function dismissVoucherDraft(
  state: KoshLedgerState,
  draftId: string,
  opts?: { reason?: string; actor?: string; timestampIso?: string }
): { state: KoshLedgerState; draft: VerticalVoucherDraft } {
  const store = getVerticalOps(state);
  const drafts = store.voucherDrafts ?? [];
  const target = drafts.find((d) => d.id === draftId);
  if (!target) {
    throw new Error('Draft voucher not found.');
  }
  if (target.status !== 'PENDING') {
    throw new Error(`Draft ${target.draftNo} is already ${target.status.toLowerCase()}.`);
  }

  const nowIso = opts?.timestampIso ?? new Date().toISOString();
  const actor = opts?.actor?.trim() || state.company.operatorName || 'Operator';
  const cleanReason = opts?.reason?.trim();

  const updatedDraft: VerticalVoucherDraft = {
    ...target,
    status: 'DISMISSED',
    reviewedBy: actor,
    reviewedAtIso: nowIso,
    ...(cleanReason ? { dismissReason: cleanReason } : {}),
  };

  const nextStore = {
    ...store,
    voucherDrafts: drafts.map((d) => (d.id === draftId ? updatedDraft : d)),
  };

  const nextState = commitVerticalOps(state, nextStore, {
    entityRef: target.draftNo,
    summary: `Dismissed draft ${target.draftNo} (${target.sourceEntityRef})`,
    payload: {
      draftNo: target.draftNo,
      sourceEntityRef: target.sourceEntityRef,
      ...(cleanReason ? { reason: cleanReason } : {}),
    },
    dateAd: target.dateAd,
    actor,
    timestampIso: nowIso,
  });

  return { state: nextState, draft: updatedDraft };
}
