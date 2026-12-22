import { adToBs, getNepalFiscalYearFromBs } from './bikramSambat';
import { assertFiscalYearOpen, roundPaisa } from './doubleEntry';
import { appendAuditLog, nextSeq } from './ird/auditAndSeq';
import { getGodownList } from './ird/inventoryOps';
import type {
  ChallanLine,
  ChallanPurpose,
  DeliveryChallan,
  DeliveryInfo,
  GatePass,
  KoshLedgerState,
  TaxInvoice,
} from './types';

export interface CreateChallanInput {
  dateAd: string;
  purpose: ChallanPurpose;
  linkedInvoiceId?: string;
  partyId?: string;
  partyName: string;
  partyPan?: string;
  partyAddress?: string;
  partyPhone?: string;
  fromGodownId?: string;
  toGodownId?: string;
  lines: Array<Omit<ChallanLine, 'id'>>;
  totalPackages?: number;
  deliveryInfo?: Partial<DeliveryInfo>;
  actor?: string;
  timestampIso?: string;
}

export function issueDeliveryChallan(
  state: KoshLedgerState,
  input: CreateChallanInput
): { state: KoshLedgerState; challan: DeliveryChallan } {
  if (!input.partyName.trim()) {
    throw new Error('Receiver / party name is required for a Delivery Challan.');
  }
  if (!input.lines.length) {
    throw new Error('Add at least one item line to the Delivery Challan.');
  }

  const bs = adToBs(input.dateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bs.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const godowns = getGodownList(state);
  const fromGodown = input.fromGodownId
    ? godowns.find((g) => g.id === input.fromGodownId)
    : godowns[0];
  const toGodown = input.toGodownId
    ? godowns.find((g) => g.id === input.toGodownId)
    : undefined;

  const linkedInvoice = input.linkedInvoiceId
    ? state.invoices.find((i) => i.id === input.linkedInvoiceId)
    : undefined;

  const chSeq = nextSeq(state.nextChallanSeqByFy, fiscalYear);
  const challanNo = `DC-${fiscalYear}-${String(chSeq.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const actor = input.actor?.trim() || state.company.operatorName;

  const lines: ChallanLine[] = input.lines.map((l, idx) => {
    const qty = roundPaisa(l.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`Challan line ${idx + 1}: quantity must be greater than 0.`);
    }
    return {
      ...l,
      id: `cl_${chSeq.seq}_${idx + 1}`,
      itemCode: l.itemCode.trim() || `ITEM-${idx + 1}`,
      description: l.description.trim() || 'Item',
      unit: l.unit.trim() || 'Pcs',
      quantity: qty,
      estimatedValue:
        typeof l.estimatedValue === 'number' && Number.isFinite(l.estimatedValue)
          ? roundPaisa(Math.max(0, l.estimatedValue))
          : undefined,
    };
  });

  const totalEstimatedValue = roundPaisa(
    lines.reduce((sum, l) => sum + (l.estimatedValue ?? 0), 0)
  );

  const deliveryInfo: DeliveryInfo = {
    ...input.deliveryInfo,
    dispatchDateAd: input.deliveryInfo?.dispatchDateAd || input.dateAd,
    dispatchDateBs: input.deliveryInfo?.dispatchDateBs || bs.formatted,
    dispatchGodownId: fromGodown?.id,
    dispatchGodownName: fromGodown?.name,
    destinationAddress:
      input.deliveryInfo?.destinationAddress?.trim() ||
      input.partyAddress?.trim() ||
      toGodown?.location ||
      toGodown?.name ||
      undefined,
    packageCount: input.totalPackages ?? input.deliveryInfo?.packageCount,
    status: 'DISPATCHED',
  };

  const challan: DeliveryChallan = {
    id: `dc_${fiscalYear.replace('/', '_')}_${chSeq.seq}`,
    challanNo,
    fiscalYear,
    dateAd: input.dateAd,
    dateBs: bs.formatted,
    purpose: input.purpose,
    ...(linkedInvoice ? { linkedInvoiceId: linkedInvoice.id, linkedBillNo: linkedInvoice.billNo } : {}),
    ...(input.partyId ? { partyId: input.partyId } : {}),
    partyName: input.partyName.trim(),
    ...(input.partyPan?.trim() ? { partyPan: input.partyPan.trim() } : {}),
    ...(input.partyAddress?.trim() ? { partyAddress: input.partyAddress.trim() } : {}),
    ...(input.partyPhone?.trim() ? { partyPhone: input.partyPhone.trim() } : {}),
    ...(fromGodown ? { fromGodownId: fromGodown.id, fromGodownName: fromGodown.name } : {}),
    ...(toGodown ? { toGodownId: toGodown.id, toGodownName: toGodown.name } : {}),
    lines,
    ...(input.totalPackages && input.totalPackages > 0 ? { totalPackages: input.totalPackages } : {}),
    totalEstimatedValue,
    deliveryInfo,
    status: 'DISPATCHED',
    issuedBy: actor,
    createdAtIso: nowIso,
  };

  // Back-link challan number onto the originating TaxInvoice when applicable
  const updatedInvoices = linkedInvoice
    ? state.invoices.map((inv) =>
        inv.id === linkedInvoice.id
          ? {
              ...inv,
              challanNo,
              deliveryInfo: { ...inv.deliveryInfo, ...deliveryInfo },
            }
          : inv
      )
    : state.invoices;

  const nextState: KoshLedgerState = {
    ...state,
    invoices: updatedInvoices,
    challans: [challan, ...(state.challans ?? [])],
    nextChallanSeqByFy: chSeq.updated,
    auditLogs: appendAuditLog(state.auditLogs, {
      timestampIso: nowIso,
      dateBs: bs.formatted,
      action: 'ISSUE_CHALLAN',
      entityType: 'CHALLAN',
      entityRef: challanNo,
      actor,
      summary: `Issued Delivery Challan ${challanNo} for ${challan.partyName}${linkedInvoice ? ` (ref ${linkedInvoice.billNo})` : ''}`,
      payloadSnapshot: JSON.stringify({
        challanNo,
        purpose: challan.purpose,
        linkedBillNo: linkedInvoice?.billNo,
        lineCount: lines.length,
        vehicleNo: deliveryInfo.vehicleNo,
      }),
    }),
  };

  return { state: nextState, challan };
}

export function issueChallanFromInvoice(
  state: KoshLedgerState,
  invoice: TaxInvoice,
  deliveryOverrides?: Partial<DeliveryInfo>,
  actor?: string
): { state: KoshLedgerState; challan: DeliveryChallan } {
  const party = state.parties.find((p) => p.id === invoice.partyId);
  return issueDeliveryChallan(state, {
    dateAd: deliveryOverrides?.dispatchDateAd || invoice.dateAd,
    purpose: 'SALES_DISPATCH',
    linkedInvoiceId: invoice.id,
    partyId: invoice.partyId,
    partyName: invoice.customerName,
    partyPan: invoice.customerPan,
    partyAddress: invoice.customerAddress || party?.address,
    partyPhone: party?.phone,
    fromGodownId: deliveryOverrides?.dispatchGodownId || invoice.dispatchGodownId,
    totalPackages: deliveryOverrides?.packageCount ?? invoice.deliveryInfo?.packageCount,
    deliveryInfo: {
      ...invoice.deliveryInfo,
      ...deliveryOverrides,
    },
    lines: invoice.lines.map((l) => ({
      itemId: l.itemId,
      itemCode: l.itemCode,
      hsCode: l.hsCode,
      description: l.description,
      unit: l.unit,
      quantity: l.quantity,
      batchNo: l.batchNo,
      estimatedValue: l.lineTotal,
    })),
    actor,
  });
}

export function updateChallanStatus(
  state: KoshLedgerState,
  input: {
    challanId: string;
    status: DeliveryChallan['status'];
    receivedByName?: string;
    receivedNote?: string;
    dateAd?: string;
    actor?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; challan: DeliveryChallan } {
  const list = state.challans ?? [];
  const existing = list.find((c) => c.id === input.challanId);
  if (!existing) throw new Error('Delivery Challan not found.');
  if (existing.status === 'CANCELLED') {
    throw new Error('Cancelled challans cannot be updated.');
  }

  const nowIso = input.timestampIso ?? new Date().toISOString();
  const refAd = input.dateAd || state.company.activeDateAd || nowIso.slice(0, 10);
  const dateBs = adToBs(refAd).formatted;
  const actor = input.actor?.trim() || state.company.operatorName;

  const updated: DeliveryChallan = {
    ...existing,
    status: input.status,
    ...(input.receivedByName?.trim() ? { receivedByName: input.receivedByName.trim() } : {}),
    ...(input.receivedNote?.trim() ? { receivedNote: input.receivedNote.trim() } : {}),
    ...(input.status === 'DELIVERED' ? { deliveredDateBs: dateBs } : {}),
    deliveryInfo: {
      ...existing.deliveryInfo,
      status: input.status,
      ...(input.status === 'DELIVERED' ? { deliveredAtIso: nowIso } : {}),
    },
  };

  const nextInvoices = existing.linkedInvoiceId
    ? state.invoices.map((inv) =>
        inv.id === existing.linkedInvoiceId
          ? {
              ...inv,
              deliveryInfo: {
                ...inv.deliveryInfo,
                status: input.status,
                ...(input.status === 'DELIVERED' ? { deliveredAtIso: nowIso } : {}),
              },
            }
          : inv
      )
    : state.invoices;

  const nextState: KoshLedgerState = {
    ...state,
    invoices: nextInvoices,
    challans: list.map((c) => (c.id === existing.id ? updated : c)),
    auditLogs: appendAuditLog(state.auditLogs, {
      timestampIso: nowIso,
      dateBs,
      action: 'UPDATE_CHALLAN_STATUS',
      entityType: 'CHALLAN',
      entityRef: existing.challanNo,
      actor,
      summary: `Updated ${existing.challanNo} status to ${input.status}${updated.receivedByName ? ` (received by ${updated.receivedByName})` : ''}`,
      payloadSnapshot: JSON.stringify({
        challanNo: existing.challanNo,
        status: input.status,
        receivedByName: updated.receivedByName,
      }),
    }),
  };

  return { state: nextState, challan: updated };
}

export interface CreateGatePassInput {
  dateAd: string;
  exitTime?: string;
  purpose: ChallanPurpose;
  returnable: boolean;
  expectedReturnDateBs?: string;
  linkedInvoiceId?: string;
  linkedChallanId?: string;
  partyName: string;
  fromGodownId?: string;
  destination: string;
  vehicleNo?: string;
  driverName?: string;
  driverPhone?: string;
  totalPackages?: number;
  lines: Array<Omit<ChallanLine, 'id'>>;
  securityRemark?: string;
  actor?: string;
  timestampIso?: string;
}

export function issueGatePass(
  state: KoshLedgerState,
  input: CreateGatePassInput
): { state: KoshLedgerState; gatePass: GatePass } {
  if (!input.partyName.trim()) throw new Error('Party / carrier name is required for a Gate Pass.');
  if (!input.destination.trim()) throw new Error('Destination is required for a Gate Pass.');
  if (!input.lines.length) throw new Error('Add at least one item line to the Gate Pass.');

  const bs = adToBs(input.dateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bs.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const godowns = getGodownList(state);
  const fromGodown = input.fromGodownId
    ? godowns.find((g) => g.id === input.fromGodownId)
    : godowns[0];

  const linkedChallan = input.linkedChallanId
    ? (state.challans ?? []).find((c) => c.id === input.linkedChallanId)
    : undefined;
  const linkedInvoice = input.linkedInvoiceId
    ? state.invoices.find((i) => i.id === input.linkedInvoiceId)
    : linkedChallan?.linkedInvoiceId
      ? state.invoices.find((i) => i.id === linkedChallan.linkedInvoiceId)
      : undefined;

  const gpSeq = nextSeq(state.nextGatePassSeqByFy, fiscalYear);
  const gatePassNo = `GP-${fiscalYear}-${String(gpSeq.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const actor = input.actor?.trim() || state.company.operatorName;

  const lines: ChallanLine[] = input.lines.map((l, idx) => ({
    ...l,
    id: `gpl_${gpSeq.seq}_${idx + 1}`,
    itemCode: l.itemCode.trim() || `ITEM-${idx + 1}`,
    description: l.description.trim() || 'Item',
    unit: l.unit.trim() || 'Pcs',
    quantity: roundPaisa(l.quantity),
  }));

  const gatePass: GatePass = {
    id: `gp_${fiscalYear.replace('/', '_')}_${gpSeq.seq}`,
    gatePassNo,
    fiscalYear,
    dateAd: input.dateAd,
    dateBs: bs.formatted,
    ...(input.exitTime?.trim() ? { exitTime: input.exitTime.trim() } : {}),
    purpose: input.purpose,
    returnable: Boolean(input.returnable),
    ...(input.expectedReturnDateBs?.trim() ? { expectedReturnDateBs: input.expectedReturnDateBs.trim() } : {}),
    ...(linkedInvoice ? { linkedInvoiceId: linkedInvoice.id, linkedBillNo: linkedInvoice.billNo } : {}),
    ...(linkedChallan ? { linkedChallanId: linkedChallan.id, linkedChallanNo: linkedChallan.challanNo } : {}),
    partyName: input.partyName.trim(),
    ...(fromGodown ? { fromGodownId: fromGodown.id, fromGodownName: fromGodown.name } : {}),
    destination: input.destination.trim(),
    ...(input.vehicleNo?.trim() ? { vehicleNo: input.vehicleNo.trim() } : {}),
    ...(input.driverName?.trim() ? { driverName: input.driverName.trim() } : {}),
    ...(input.driverPhone?.trim() ? { driverPhone: input.driverPhone.trim() } : {}),
    ...(input.totalPackages && input.totalPackages > 0 ? { totalPackages: input.totalPackages } : {}),
    lines,
    authorizedBy: actor,
    ...(input.securityRemark?.trim() ? { securityRemark: input.securityRemark.trim() } : {}),
    status: 'ISSUED',
    createdAtIso: nowIso,
  };

  const nextChallans = linkedChallan
    ? (state.challans ?? []).map((c) =>
        c.id === linkedChallan.id ? { ...c, gatePassId: gatePass.id, gatePassNo } : c
      )
    : state.challans;

  const nextInvoices = linkedInvoice
    ? state.invoices.map((inv) =>
        inv.id === linkedInvoice.id ? { ...inv, gatePassNo } : inv
      )
    : state.invoices;

  const nextState: KoshLedgerState = {
    ...state,
    invoices: nextInvoices,
    challans: nextChallans,
    gatePasses: [gatePass, ...(state.gatePasses ?? [])],
    nextGatePassSeqByFy: gpSeq.updated,
    auditLogs: appendAuditLog(state.auditLogs, {
      timestampIso: nowIso,
      dateBs: bs.formatted,
      action: 'ISSUE_GATEPASS',
      entityType: 'GATEPASS',
      entityRef: gatePassNo,
      actor,
      summary: `Issued Gate Pass ${gatePassNo} (${gatePass.returnable ? 'Returnable' : 'Non-returnable'}) to ${gatePass.destination}`,
      payloadSnapshot: JSON.stringify({
        gatePassNo,
        linkedBillNo: linkedInvoice?.billNo,
        linkedChallanNo: linkedChallan?.challanNo,
        vehicleNo: gatePass.vehicleNo,
      }),
    }),
  };

  return { state: nextState, gatePass };
}

export function updateGatePassStatus(
  state: KoshLedgerState,
  input: {
    gatePassId: string;
    status: GatePass['status'];
    securityRemark?: string;
    actor?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; gatePass: GatePass } {
  const list = state.gatePasses ?? [];
  const existing = list.find((g) => g.id === input.gatePassId);
  if (!existing) throw new Error('Gate Pass not found.');

  const nowIso = input.timestampIso ?? new Date().toISOString();
  const dateBs = adToBs(state.company.activeDateAd ?? nowIso.slice(0, 10)).formatted;
  const actor = input.actor?.trim() || state.company.operatorName;

  const updated: GatePass = {
    ...existing,
    status: input.status,
    ...(input.securityRemark?.trim() ? { securityRemark: input.securityRemark.trim() } : {}),
  };

  return {
    gatePass: updated,
    state: {
      ...state,
      gatePasses: list.map((g) => (g.id === existing.id ? updated : g)),
      auditLogs: appendAuditLog(state.auditLogs, {
        timestampIso: nowIso,
        dateBs,
        action: 'UPDATE_GATEPASS_STATUS',
        entityType: 'GATEPASS',
        entityRef: existing.gatePassNo,
        actor,
        summary: `Updated Gate Pass ${existing.gatePassNo} status to ${input.status}`,
        payloadSnapshot: JSON.stringify({ gatePassNo: existing.gatePassNo, status: input.status }),
      }),
    },
  };
}
