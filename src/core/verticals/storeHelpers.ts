import { adToBs, resolveActiveDateAd } from '../bikramSambat';
import { appendAuditLog } from '../ird/auditAndSeq';
import type { KoshLedgerState, VerticalOpsStore } from '../types';

export function createEmptyVerticalOpsStore(): VerticalOpsStore {
  return {
    fuelShifts: [],
    fleetFuelLogs: [],
    projects: [],
    projectCosts: [],
    projectMusters: [],
    restaurantOrders: [],
    batchTraces: [],
    dailyRecords: [],
    voucherDrafts: [],
    nextSeq: {},
  };
}

export function getVerticalOps(state: Readonly<KoshLedgerState>): VerticalOpsStore {
  if (state.verticalOps) {
    return {
      fuelShifts: state.verticalOps.fuelShifts ?? [],
      fleetFuelLogs: state.verticalOps.fleetFuelLogs ?? [],
      projects: state.verticalOps.projects ?? [],
      projectCosts: state.verticalOps.projectCosts ?? [],
      projectMusters: state.verticalOps.projectMusters ?? [],
      restaurantOrders: state.verticalOps.restaurantOrders ?? [],
      batchTraces: state.verticalOps.batchTraces ?? [],
      dailyRecords: state.verticalOps.dailyRecords ?? [],
      voucherDrafts: state.verticalOps.voucherDrafts ?? [],
      nextSeq: state.verticalOps.nextSeq ?? {},
    };
  }
  return createEmptyVerticalOpsStore();
}

export function nextVerticalSeq(
  seqMap: Record<string, number>,
  bucket: string
): { seq: number; updated: Record<string, number> } {
  const current = seqMap[bucket] ?? 1;
  const seq = Number.isInteger(current) && current > 0 ? current : 1;
  return {
    seq,
    updated: {
      ...seqMap,
      [bucket]: seq + 1,
    },
  };
}

export function commitVerticalOps(
  state: KoshLedgerState,
  nextStore: VerticalOpsStore,
  audit: {
    entityRef: string;
    summary: string;
    payload: Record<string, unknown>;
    dateAd?: string;
    actor?: string;
    timestampIso?: string;
  }
): KoshLedgerState {
  const dateAd = resolveActiveDateAd(audit.dateAd ?? state.company.activeDateAd);
  const dateBs = adToBs(dateAd).formatted;
  const actor = audit.actor?.trim() || state.company.operatorName || 'Operator';
  return {
    ...state,
    verticalOps: nextStore,
    auditLogs: appendAuditLog(state.auditLogs, {
      timestampIso: audit.timestampIso ?? new Date().toISOString(),
      dateBs,
      action: 'VERTICAL_OPS_RECORD',
      entityType: 'VERTICAL_OPS',
      entityRef: audit.entityRef,
      actor,
      summary: audit.summary,
      payloadSnapshot: JSON.stringify(audit.payload),
    }),
  };
}
