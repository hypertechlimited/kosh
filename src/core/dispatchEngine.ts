import { adToBs, getTodayAdIso, resolvePostingFiscalYear } from './bikramSambat';
import { assertFiscalYearOpen, roundPaisa } from './doubleEntry';
import { appendAuditLog, nextSeq } from './ird/auditAndSeq';
import { getGodownList } from './ird/inventoryOps';
import { issueTaxInvoice } from './ird/salesInvoicing';
import type {
  ChallanLine,
  ChallanPurpose,
  DeliveryChallan,
  DeliveryInfo,
  GatePass,
  KoshLedgerState,
  Party,
  TaxInvoice,
  VctsDocumentType,
  VctsMeta,
  VctsStatus,
  VehicleDirection,
  VehicleEntry,
} from './types';

export interface CreateChallanInput {
  dateAd: string;
  purpose: ChallanPurpose;
  linkedInvoiceId?: string;
  vehicleEntryId?: string;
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
  vcts?: Partial<VctsMeta>;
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
  const fiscalYear = resolvePostingFiscalYear(state.company, bs.formatted);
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
  const linkedVehicle = input.vehicleEntryId
    ? (state.vehicleEntries ?? []).find((v) => v.id === input.vehicleEntryId)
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

  const destinationAddress =
    input.deliveryInfo?.destinationAddress?.trim() ||
    input.partyAddress?.trim() ||
    toGodown?.location ||
    toGodown?.name ||
    undefined;

  const deliveryInfo: DeliveryInfo = {
    ...input.deliveryInfo,
    dispatchDateAd: input.deliveryInfo?.dispatchDateAd || input.dateAd,
    dispatchDateBs: input.deliveryInfo?.dispatchDateBs || bs.formatted,
    dispatchGodownId: fromGodown?.id,
    dispatchGodownName: fromGodown?.name,
    destinationAddress,
    vehicleNo: input.deliveryInfo?.vehicleNo?.trim() || linkedVehicle?.vehicleNo || undefined,
    driverName: input.deliveryInfo?.driverName?.trim() || linkedVehicle?.driverName || undefined,
    driverPhone: input.deliveryInfo?.driverPhone?.trim() || linkedVehicle?.driverPhone || undefined,
    transporterName:
      input.deliveryInfo?.transporterName?.trim() || linkedVehicle?.transporterName || undefined,
    packageCount: input.totalPackages ?? input.deliveryInfo?.packageCount ?? linkedVehicle?.packageCount,
    status: 'DISPATCHED',
  };

  const defaultVctsDocType: VctsDocumentType =
    input.purpose === 'STOCK_TRANSFER'
      ? 'STOCK_TRANSFER'
      : linkedInvoice
        ? 'TAX_INVOICE'
        : 'DELIVERY_CHALLAN';

  const vcts: VctsMeta = {
    docType: input.vcts?.docType ?? defaultVctsDocType,
    status: input.vcts?.status ?? 'DRAFT',
    originAddress:
      input.vcts?.originAddress?.trim() ||
      fromGodown?.location ||
      fromGodown?.name ||
      state.company.address,
    destinations:
      input.vcts?.destinations && input.vcts.destinations.length > 0
        ? input.vcts.destinations.map((d) => d.trim()).filter(Boolean)
        : destinationAddress
          ? [destinationAddress]
          : [],
    vehicleType: input.vcts?.vehicleType?.trim() || linkedVehicle?.vehicleType || undefined,
    driverLicenseNo:
      input.vcts?.driverLicenseNo?.trim() || linkedVehicle?.driverLicenseNo || undefined,
    transporterName:
      input.vcts?.transporterName?.trim() || deliveryInfo.transporterName || undefined,
    transporterPan:
      input.vcts?.transporterPan?.trim() || linkedVehicle?.transporterPan || undefined,
    ...(input.vcts?.trackingCode?.trim() ? { trackingCode: input.vcts.trackingCode.trim() } : {}),
    ...(input.vcts?.customsRefNo?.trim() ? { customsRefNo: input.vcts.customsRefNo.trim() } : {}),
  };

  const challan: DeliveryChallan = {
    id: `dc_${fiscalYear.replace('/', '_')}_${chSeq.seq}`,
    challanNo,
    fiscalYear,
    dateAd: input.dateAd,
    dateBs: bs.formatted,
    purpose: input.purpose,
    ...(linkedInvoice ? { linkedInvoiceId: linkedInvoice.id, linkedBillNo: linkedInvoice.billNo } : {}),
    ...(linkedVehicle ? { vehicleEntryId: linkedVehicle.id, vehicleEntryNo: linkedVehicle.entryNo } : {}),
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
    vcts,
    status: 'DISPATCHED',
    issuedBy: actor,
    createdAtIso: nowIso,
  };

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

  const updatedVehicles = linkedVehicle
    ? (state.vehicleEntries ?? []).map((v) =>
        v.id === linkedVehicle.id
          ? { ...v, linkedChallanId: challan.id, linkedChallanNo: challanNo }
          : v
      )
    : state.vehicleEntries;

  const nextState: KoshLedgerState = {
    ...state,
    invoices: updatedInvoices,
    vehicleEntries: updatedVehicles,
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
        vehicleEntryNo: linkedVehicle?.entryNo,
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
  const refAd = input.dateAd || state.company.activeDateAd || getTodayAdIso();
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
    ...(existing.vcts
      ? {
          vcts: {
            ...existing.vcts,
            status:
              input.status === 'DELIVERED'
                ? 'DELIVERED'
                : input.status === 'IN_TRANSIT'
                  ? 'IN_TRANSIT'
                  : existing.vcts.status,
          },
        }
      : {}),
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
  vehicleEntryId?: string;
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
  const fiscalYear = resolvePostingFiscalYear(state.company, bs.formatted);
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
  const linkedVehicle = input.vehicleEntryId
    ? (state.vehicleEntries ?? []).find((v) => v.id === input.vehicleEntryId)
    : linkedChallan?.vehicleEntryId
      ? (state.vehicleEntries ?? []).find((v) => v.id === linkedChallan.vehicleEntryId)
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
    ...(linkedVehicle ? { vehicleEntryId: linkedVehicle.id, vehicleEntryNo: linkedVehicle.entryNo } : {}),
    partyName: input.partyName.trim(),
    ...(fromGodown ? { fromGodownId: fromGodown.id, fromGodownName: fromGodown.name } : {}),
    destination: input.destination.trim(),
    ...(input.vehicleNo?.trim() || linkedVehicle?.vehicleNo
      ? { vehicleNo: input.vehicleNo?.trim() || linkedVehicle?.vehicleNo }
      : {}),
    ...(input.driverName?.trim() || linkedVehicle?.driverName
      ? { driverName: input.driverName?.trim() || linkedVehicle?.driverName }
      : {}),
    ...(input.driverPhone?.trim() || linkedVehicle?.driverPhone
      ? { driverPhone: input.driverPhone?.trim() || linkedVehicle?.driverPhone }
      : {}),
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

  const nextVehicles = linkedVehicle
    ? (state.vehicleEntries ?? []).map((v) =>
        v.id === linkedVehicle.id
          ? { ...v, linkedGatePassId: gatePass.id, linkedGatePassNo: gatePassNo }
          : v
      )
    : state.vehicleEntries;

  const nextState: KoshLedgerState = {
    ...state,
    invoices: nextInvoices,
    challans: nextChallans,
    vehicleEntries: nextVehicles,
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
        vehicleEntryNo: linkedVehicle?.entryNo,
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
    receivedBackBy?: string;
    actor?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; gatePass: GatePass } {
  const list = state.gatePasses ?? [];
  const existing = list.find((g) => g.id === input.gatePassId);
  if (!existing) throw new Error('Gate Pass not found.');

  const nowIso = input.timestampIso ?? new Date().toISOString();
  const dateBs = adToBs(state.company.activeDateAd ?? getTodayAdIso()).formatted;
  const actor = input.actor?.trim() || state.company.operatorName;

  const updated: GatePass = {
    ...existing,
    status: input.status,
    ...(input.status === 'EXITED' ? { exitTimeIso: nowIso } : {}),
    ...(input.status === 'RETURNED'
      ? {
          returnedAtIso: nowIso,
          receivedBackBy: input.receivedBackBy?.trim() || actor,
        }
      : {}),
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
        payloadSnapshot: JSON.stringify({
          gatePassNo: existing.gatePassNo,
          status: input.status,
          receivedBackBy: updated.receivedBackBy,
        }),
      }),
    },
  };
}

export interface LogVehicleEntryInput {
  dateAd: string;
  direction: VehicleDirection;
  vehicleNo: string;
  vehicleType?: string;
  driverName?: string;
  driverPhone?: string;
  driverLicenseNo?: string;
  transporterName?: string;
  transporterPan?: string;
  partyId?: string;
  partyName: string;
  purpose: string;
  grossWeightKg?: number;
  tareWeightKg?: number;
  packageCount?: number;
  linkedPoNo?: string;
  linkedGrnNo?: string;
  linkedChallanNo?: string;
  linkedGatePassNo?: string;
  linkedBillNo?: string;
  remarks?: string;
  actor?: string;
  timestampIso?: string;
}

export function logVehicleEntry(
  state: KoshLedgerState,
  input: LogVehicleEntryInput
): { state: KoshLedgerState; entry: VehicleEntry } {
  const vehicleNo = input.vehicleNo.trim().toUpperCase();
  if (!vehicleNo) throw new Error('Vehicle registration number is required.');
  if (!input.partyName.trim()) throw new Error('Party / transporter name is required.');
  if (!input.purpose.trim()) throw new Error('Purpose of vehicle movement is required.');

  const bs = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bs.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const veSeq = nextSeq(state.nextVehicleEntrySeqByFy ?? {}, fiscalYear);
  const entryNo = `VE-${fiscalYear}-${String(veSeq.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const actor = input.actor?.trim() || state.company.operatorName;

  const gross =
    typeof input.grossWeightKg === 'number' && Number.isFinite(input.grossWeightKg) && input.grossWeightKg >= 0
      ? roundPaisa(input.grossWeightKg)
      : undefined;
  const tare =
    typeof input.tareWeightKg === 'number' && Number.isFinite(input.tareWeightKg) && input.tareWeightKg >= 0
      ? roundPaisa(input.tareWeightKg)
      : undefined;
  const net =
    gross !== undefined && tare !== undefined
      ? roundPaisa(Math.max(0, gross - tare))
      : undefined;

  const entry: VehicleEntry = {
    id: `ve_${fiscalYear.replace('/', '_')}_${veSeq.seq}`,
    entryNo,
    fiscalYear,
    dateAd: input.dateAd,
    dateBs: bs.formatted,
    direction: input.direction,
    status: 'INSIDE',
    vehicleNo,
    ...(input.vehicleType?.trim() ? { vehicleType: input.vehicleType.trim() } : {}),
    ...(input.driverName?.trim() ? { driverName: input.driverName.trim() } : {}),
    ...(input.driverPhone?.trim() ? { driverPhone: input.driverPhone.trim() } : {}),
    ...(input.driverLicenseNo?.trim() ? { driverLicenseNo: input.driverLicenseNo.trim() } : {}),
    ...(input.transporterName?.trim() ? { transporterName: input.transporterName.trim() } : {}),
    ...(input.transporterPan?.trim() ? { transporterPan: input.transporterPan.trim() } : {}),
    ...(input.partyId ? { partyId: input.partyId } : {}),
    partyName: input.partyName.trim(),
    purpose: input.purpose.trim(),
    ...(gross !== undefined ? { grossWeightKg: gross } : {}),
    ...(tare !== undefined ? { tareWeightKg: tare } : {}),
    ...(net !== undefined ? { netWeightKg: net } : {}),
    ...(input.packageCount && input.packageCount > 0 ? { packageCount: input.packageCount } : {}),
    entryTimeIso: nowIso,
    ...(input.linkedPoNo?.trim() ? { linkedPoNo: input.linkedPoNo.trim() } : {}),
    ...(input.linkedGrnNo?.trim() ? { linkedGrnNo: input.linkedGrnNo.trim() } : {}),
    ...(input.linkedChallanNo?.trim() ? { linkedChallanNo: input.linkedChallanNo.trim() } : {}),
    ...(input.linkedGatePassNo?.trim() ? { linkedGatePassNo: input.linkedGatePassNo.trim() } : {}),
    ...(input.linkedBillNo?.trim() ? { linkedBillNo: input.linkedBillNo.trim() } : {}),
    ...(input.remarks?.trim() ? { remarks: input.remarks.trim() } : {}),
    recordedBy: actor,
    createdAtIso: nowIso,
  };

  return {
    entry,
    state: {
      ...state,
      vehicleEntries: [entry, ...(state.vehicleEntries ?? [])],
      nextVehicleEntrySeqByFy: veSeq.updated,
      auditLogs: appendAuditLog(state.auditLogs, {
        timestampIso: nowIso,
        dateBs: bs.formatted,
        action: 'LOG_VEHICLE_ENTRY',
        entityType: 'VEHICLE_ENTRY',
        entityRef: entryNo,
        actor,
        summary: `Logged ${entry.direction} vehicle ${entry.vehicleNo} (${entry.partyName})`,
        payloadSnapshot: JSON.stringify({
          entryNo,
          direction: entry.direction,
          vehicleNo: entry.vehicleNo,
          netWeightKg: entry.netWeightKg,
        }),
      }),
    },
  };
}

export function markVehicleExit(
  state: KoshLedgerState,
  input: {
    vehicleEntryId: string;
    grossWeightKg?: number;
    tareWeightKg?: number;
    remarks?: string;
    actor?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; entry: VehicleEntry } {
  const list = state.vehicleEntries ?? [];
  const existing = list.find((v) => v.id === input.vehicleEntryId);
  if (!existing) throw new Error('Vehicle entry not found.');
  if (existing.status !== 'INSIDE') {
    throw new Error('Only vehicles currently inside can be marked as exited.');
  }

  const nowIso = input.timestampIso ?? new Date().toISOString();
  const dateBs = adToBs(state.company.activeDateAd ?? getTodayAdIso()).formatted;
  const actor = input.actor?.trim() || state.company.operatorName;

  const gross =
    typeof input.grossWeightKg === 'number' && Number.isFinite(input.grossWeightKg) && input.grossWeightKg >= 0
      ? roundPaisa(input.grossWeightKg)
      : existing.grossWeightKg;
  const tare =
    typeof input.tareWeightKg === 'number' && Number.isFinite(input.tareWeightKg) && input.tareWeightKg >= 0
      ? roundPaisa(input.tareWeightKg)
      : existing.tareWeightKg;
  const net =
    gross !== undefined && tare !== undefined
      ? roundPaisa(Math.max(0, gross - tare))
      : existing.netWeightKg;

  const updated: VehicleEntry = {
    ...existing,
    status: 'EXITED',
    exitTimeIso: nowIso,
    ...(gross !== undefined ? { grossWeightKg: gross } : {}),
    ...(tare !== undefined ? { tareWeightKg: tare } : {}),
    ...(net !== undefined ? { netWeightKg: net } : {}),
    ...(input.remarks?.trim() ? { remarks: input.remarks.trim() } : {}),
  };

  return {
    entry: updated,
    state: {
      ...state,
      vehicleEntries: list.map((v) => (v.id === existing.id ? updated : v)),
      auditLogs: appendAuditLog(state.auditLogs, {
        timestampIso: nowIso,
        dateBs,
        action: 'LOG_VEHICLE_EXIT',
        entityType: 'VEHICLE_ENTRY',
        entityRef: existing.entryNo,
        actor,
        summary: `Marked ${existing.vehicleNo} (${existing.entryNo}) exited at gate`,
        payloadSnapshot: JSON.stringify({
          entryNo: existing.entryNo,
          vehicleNo: existing.vehicleNo,
          netWeightKg: updated.netWeightKg,
        }),
      }),
    },
  };
}

export function validateVctsReadiness(
  challan: DeliveryChallan,
  sellerPan: string
): { ready: boolean; missing: string[]; warnings: string[] } {
  const missing: string[] = [];
  const warnings: string[] = [];
  const vcts = challan.vcts;

  if (!sellerPan || !/^\d{9}$/.test(sellerPan.trim())) {
    missing.push('Seller 9-digit PAN');
  }
  if (!challan.partyPan || !/^\d{9}$/.test(challan.partyPan.trim())) {
    missing.push('Buyer/Receiver 9-digit PAN');
  }
  if (!vcts?.originAddress?.trim() && !challan.fromGodownName?.trim()) {
    missing.push('Origin godown / address');
  }
  if (!vcts?.destinations || vcts.destinations.filter((d) => d.trim()).length === 0) {
    missing.push('Destination(s) — final stop first');
  }
  if (!challan.deliveryInfo.vehicleNo?.trim()) {
    missing.push('Vehicle registration plate');
  }
  if (!vcts?.vehicleType?.trim()) {
    missing.push('Vehicle type');
  }
  if (!challan.deliveryInfo.driverName?.trim()) {
    missing.push('Driver name');
  }
  if (!challan.deliveryInfo.driverPhone?.trim()) {
    missing.push('Driver mobile number');
  }
  if (!vcts?.driverLicenseNo?.trim()) {
    missing.push('Driver license number');
  }
  if (!challan.lines.length) {
    missing.push('At least one goods line');
  }

  if (vcts?.transporterPan?.trim() && !/^\d{9}$/.test(vcts.transporterPan.trim())) {
    warnings.push('Transporter PAN should be 9 digits.');
  }
  if (!vcts?.transporterName?.trim() && !challan.deliveryInfo.transporterName?.trim()) {
    warnings.push('Transporter enterprise name recommended for third-party carriers.');
  }
  if (challan.lines.some((l) => !l.hsCode?.trim())) {
    warnings.push('Some items are missing HS codes.');
  }
  if (vcts?.destinations && vcts.destinations.length > 1) {
    warnings.push('Multi-drop check: confirm FINAL destination is listed FIRST per DRI rule.');
  }

  return {
    ready: missing.length === 0,
    missing,
    warnings,
  };
}

export function updateChallanVcts(
  state: KoshLedgerState,
  input: {
    challanId: string;
    vcts: Partial<VctsMeta>;
    vehicleNo?: string;
    driverName?: string;
    driverPhone?: string;
    transporterName?: string;
    actor?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; challan: DeliveryChallan } {
  const list = state.challans ?? [];
  const existing = list.find((c) => c.id === input.challanId);
  if (!existing) throw new Error('Delivery Challan not found.');

  const nowIso = input.timestampIso ?? new Date().toISOString();
  const dateBs = adToBs(state.company.activeDateAd ?? getTodayAdIso()).formatted;
  const actor = input.actor?.trim() || state.company.operatorName;

  const prevVcts: VctsMeta = existing.vcts ?? {
    docType: existing.purpose === 'STOCK_TRANSFER' ? 'STOCK_TRANSFER' : 'DELIVERY_CHALLAN',
    status: 'DRAFT',
    destinations: existing.deliveryInfo.destinationAddress
      ? [existing.deliveryInfo.destinationAddress]
      : [],
  };

  const nextStatus: VctsStatus = input.vcts.status ?? prevVcts.status;
  const nextDestinations = (input.vcts.destinations ?? prevVcts.destinations)
    .map((d) => d.trim())
    .filter(Boolean);

  const updatedVcts: VctsMeta = {
    ...prevVcts,
    ...input.vcts,
    status: nextStatus,
    destinations: nextDestinations,
    ...(nextStatus === 'VCTS_READY' && !prevVcts.submittedAtIso ? { submittedAtIso: nowIso } : {}),
    ...(nextStatus === 'CLOSED' ? { closedAtIso: nowIso } : {}),
  };

  const updated: DeliveryChallan = {
    ...existing,
    vcts: updatedVcts,
    deliveryInfo: {
      ...existing.deliveryInfo,
      ...(input.vehicleNo !== undefined ? { vehicleNo: input.vehicleNo.trim() || undefined } : {}),
      ...(input.driverName !== undefined ? { driverName: input.driverName.trim() || undefined } : {}),
      ...(input.driverPhone !== undefined ? { driverPhone: input.driverPhone.trim() || undefined } : {}),
      ...(input.transporterName !== undefined
        ? { transporterName: input.transporterName.trim() || undefined }
        : input.vcts.transporterName !== undefined
          ? { transporterName: input.vcts.transporterName.trim() || undefined }
          : {}),
      ...(nextDestinations[0] ? { destinationAddress: nextDestinations[0] } : {}),
    },
  };

  return {
    challan: updated,
    state: {
      ...state,
      challans: list.map((c) => (c.id === existing.id ? updated : c)),
      auditLogs: appendAuditLog(state.auditLogs, {
        timestampIso: nowIso,
        dateBs,
        action: 'UPDATE_VCTS_STATUS',
        entityType: 'CHALLAN',
        entityRef: existing.challanNo,
        actor,
        summary: `Updated VCTS metadata for ${existing.challanNo} (${updatedVcts.status})`,
        payloadSnapshot: JSON.stringify({
          challanNo: existing.challanNo,
          docType: updatedVcts.docType,
          vctsStatus: updatedVcts.status,
          trackingCode: updatedVcts.trackingCode,
        }),
      }),
    },
  };
}

export function formatVctsCopyPayload(
  state: KoshLedgerState,
  challan: DeliveryChallan
): string {
  const vcts = challan.vcts;
  const destinations = vcts?.destinations?.length
    ? vcts.destinations
    : challan.deliveryInfo.destinationAddress
      ? [challan.deliveryInfo.destinationAddress]
      : [];
  const lines = [
    `=== DRI VCTS ENTRY SUMMARY ===`,
    `Document Type: ${vcts?.docType ?? 'DELIVERY_CHALLAN'}`,
    `Document No: ${challan.linkedBillNo ?? challan.challanNo} (${challan.dateBs} BS / ${challan.dateAd} AD)`,
    `Tracking Code: ${vcts?.trackingCode ?? 'PENDING'}`,
    `Status: ${vcts?.status ?? 'DRAFT'}`,
    `Seller: ${state.company.legalName} | PAN: ${state.company.panVatNo}`,
    `Buyer: ${challan.partyName} | PAN: ${challan.partyPan ?? 'N/A'}`,
    `Origin: ${vcts?.originAddress ?? challan.fromGodownName ?? state.company.address}`,
    `Destinations (Final FIRST): ${destinations.join(' -> ') || 'N/A'}`,
    `Vehicle: ${challan.deliveryInfo.vehicleNo ?? 'N/A'} (${vcts?.vehicleType ?? 'N/A'})`,
    `Driver: ${challan.deliveryInfo.driverName ?? 'N/A'} | Phone: ${challan.deliveryInfo.driverPhone ?? 'N/A'} | License: ${vcts?.driverLicenseNo ?? 'N/A'}`,
    `Transporter: ${vcts?.transporterName ?? challan.deliveryInfo.transporterName ?? 'Self'} | PAN: ${vcts?.transporterPan ?? 'N/A'}`,
    `Total Est. Value: NPR ${challan.totalEstimatedValue.toFixed(2)}`,
    `Items:`,
    ...challan.lines.map(
      (l, i) =>
        `  ${i + 1}. ${l.description} | HS: ${l.hsCode ?? '-'} | Qty: ${l.quantity} ${l.unit}`
    ),
  ];
  return lines.join('\n');
}

export function convertChallanToInvoice(
  state: KoshLedgerState,
  input: {
    challanId: string;
    paymentMode?: TaxInvoice['paymentMode'];
    isOnline?: boolean;
    actor?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; invoice: TaxInvoice; challan: DeliveryChallan } {
  const challan = (state.challans ?? []).find((c) => c.id === input.challanId);
  if (!challan) throw new Error('Delivery Challan not found.');
  if (challan.linkedInvoiceId) {
    throw new Error(`Challan ${challan.challanNo} is already linked to ${challan.linkedBillNo}.`);
  }
  if (challan.status === 'CANCELLED') {
    throw new Error('Cancelled challans cannot be converted to a Tax Invoice.');
  }

  let workingState = state;
  let partyId = challan.partyId;
  let party: Party | undefined = partyId
    ? workingState.parties.find((p) => p.id === partyId)
    : workingState.parties.find(
        (p) => p.name.toLowerCase() === challan.partyName.trim().toLowerCase()
      );

  if (!party) {
    partyId = `party_dc_${Date.now()}`;
    party = {
      id: partyId,
      name: challan.partyName,
      panVatNo: challan.partyPan ?? '',
      isVatRegistered: Boolean(challan.partyPan && challan.partyPan.length === 9),
      role: 'CUSTOMER',
      phone: challan.partyPhone ?? '',
      address: challan.partyAddress ?? challan.deliveryInfo.destinationAddress ?? '',
      creditLimitNpr: 500_000,
    };
    workingState = {
      ...workingState,
      parties: [party, ...workingState.parties],
    };
  }

  const invoiceLines = challan.lines.map((l) => {
    const sku = l.itemId
      ? workingState.inventory.find((item) => item.id === l.itemId)
      : workingState.inventory.find(
          (item) => item.sku.toLowerCase() === l.itemCode.toLowerCase()
        );
    const derivedUnitPrice =
      sku?.sellingPrice ??
      (l.estimatedValue && l.quantity > 0 ? roundPaisa(l.estimatedValue / l.quantity) : 0);
    return {
      itemCode: sku?.sku ?? l.itemCode,
      description: l.description,
      unit: l.unit,
      quantity: l.quantity,
      unitPrice: derivedUnitPrice,
      discountAmount: 0,
      isVatExempt: sku ? sku.isVatExempt : !workingState.company.isVatRegistered,
      batchNo: l.batchNo,
    };
  });

  const nowIso = input.timestampIso ?? new Date().toISOString();
  const invRes = issueTaxInvoice(workingState, {
    dateAd: workingState.company.activeDateAd || challan.dateAd,
    partyId: party.id,
    paymentMode: input.paymentMode ?? 'UDHARO_CREDIT',
    lines: invoiceLines,
    isOnline: input.isOnline ?? false,
    allowCreditLimitOverride: true,
    dispatchGodownId: challan.fromGodownId,
    deliveryInfo: challan.deliveryInfo,
  });

  const actor = input.actor?.trim() || state.company.operatorName;
  const linkedInvoice = invRes.invoice;

  const updatedChallan: DeliveryChallan = {
    ...challan,
    linkedInvoiceId: linkedInvoice.id,
    linkedBillNo: linkedInvoice.billNo,
  };

  const nextInvoices = invRes.state.invoices.map((inv) =>
    inv.id === linkedInvoice.id ? { ...inv, challanNo: challan.challanNo } : inv
  );
  const nextChallans = (invRes.state.challans ?? []).map((c) =>
    c.id === challan.id ? updatedChallan : c
  );
  const nextGatePasses = (invRes.state.gatePasses ?? []).map((gp) =>
    gp.linkedChallanId === challan.id
      ? { ...gp, linkedInvoiceId: linkedInvoice.id, linkedBillNo: linkedInvoice.billNo }
      : gp
  );
  const nextVehicles = (invRes.state.vehicleEntries ?? []).map((v) =>
    v.id === challan.vehicleEntryId || v.linkedChallanId === challan.id
      ? { ...v, linkedInvoiceId: linkedInvoice.id, linkedBillNo: linkedInvoice.billNo }
      : v
  );

  return {
    invoice: { ...linkedInvoice, challanNo: challan.challanNo },
    challan: updatedChallan,
    state: {
      ...invRes.state,
      invoices: nextInvoices,
      challans: nextChallans,
      gatePasses: nextGatePasses,
      vehicleEntries: nextVehicles,
      auditLogs: appendAuditLog(invRes.state.auditLogs, {
        timestampIso: nowIso,
        dateBs: linkedInvoice.dateBs,
        action: 'CONVERT_CHALLAN_TO_INVOICE',
        entityType: 'CHALLAN',
        entityRef: challan.challanNo,
        actor,
        summary: `Converted Delivery Challan ${challan.challanNo} into Tax Invoice ${linkedInvoice.billNo}`,
        payloadSnapshot: JSON.stringify({
          challanNo: challan.challanNo,
          billNo: linkedInvoice.billNo,
          totalAmount: linkedInvoice.totalAmount,
        }),
      }),
    },
  };
}
