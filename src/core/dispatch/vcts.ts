import { adToBs, getTodayAdIso } from '../bikramSambat';
import { roundPaisa } from '../doubleEntry';
import { appendAuditLog } from '../ird/auditAndSeq';
import { issueTaxInvoice } from '../ird/salesInvoicing';
import type {
  DeliveryChallan,
  KoshLedgerState,
  Party,
  TaxInvoice,
  VctsMeta,
  VctsStatus,
} from '../types';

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
