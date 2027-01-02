import { adToBs, resolveActiveDateAd, resolvePostingFiscalYear } from './bikramSambat';
import { assertFiniteAmount, assertFiscalYearOpen, roundPaisa } from './doubleEntry';
import { appendAuditLog, nextSeq, recordPurchaseWithTds } from './irdEngine';
import { fromPaisa, mulQtyPricePaisa, mulRatePaisa } from './money';
import type {
  GrnLine,
  GrnRecord,
  KoshLedgerState,
  PurchaseBill,
  PurchaseOrder,
  PurchaseOrderLine,
  TdsCategoryCode,
} from './types';

export interface CreatePoLineInput {
  itemId?: string;
  sku: string;
  description: string;
  unit: string;
  orderedQty: number;
  unitCost: number;
  isVatApplicable: boolean;
}

export function createPurchaseOrder(
  state: KoshLedgerState,
  input: {
    dateAd: string;
    expectedDateAd?: string;
    partyId: string;
    lines: CreatePoLineInput[];
    note?: string;
    actor?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; po: PurchaseOrder } {
  const supplier = state.parties.find((p) => p.id === input.partyId);
  if (!supplier) throw new Error('Selected supplier does not exist.');
  if (!input.lines.length) throw new Error('Add at least one line item to the Purchase Order.');

  const bs = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bs.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const poSeq = nextSeq(state.nextPoSeqByFy, fiscalYear);
  const poNo = `PO-${fiscalYear}-${String(poSeq.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const actor = input.actor?.trim() || state.company.operatorName;

  let estimatedSubtotalPaisa = 0;
  let estimatedVatPaisa = 0;

  const lines: PurchaseOrderLine[] = input.lines.map((l, idx) => {
    const qty = roundPaisa(assertFiniteAmount(l.orderedQty, 'PO quantity'));
    const unitCost = roundPaisa(assertFiniteAmount(l.unitCost, 'PO unit cost'));
    if (qty <= 0) throw new Error(`PO line ${idx + 1}: quantity must be greater than zero.`);
    if (unitCost < 0) throw new Error(`PO line ${idx + 1}: unit cost cannot be negative.`);
    const lineSubPaisa = mulQtyPricePaisa(qty, unitCost);
    const lineVatPaisa = l.isVatApplicable ? mulRatePaisa(lineSubPaisa, 13) : 0;
    estimatedSubtotalPaisa += lineSubPaisa;
    estimatedVatPaisa += lineVatPaisa;
    return {
      id: `pol_${poSeq.seq}_${idx + 1}`,
      ...(l.itemId !== undefined ? { itemId: l.itemId } : {}),
      sku: l.sku.trim() || `ITEM-${idx + 1}`,
      description: l.description.trim() || 'Item',
      unit: l.unit.trim() || 'Pcs',
      orderedQty: qty,
      receivedQty: 0,
      unitCost,
      isVatApplicable: Boolean(l.isVatApplicable),
    };
  });
  const estimatedSubtotal = fromPaisa(estimatedSubtotalPaisa);
  const estimatedVat = fromPaisa(estimatedVatPaisa);

  const expectedDateAd = input.expectedDateAd?.trim();
  const noteText = input.note?.trim();
  const po: PurchaseOrder = {
    id: `po_${fiscalYear.replace('/', '_')}_${poSeq.seq}`,
    poNo,
    dateAd: input.dateAd,
    dateBs: bs.formatted,
    ...(expectedDateAd ? { expectedDateAd } : {}),
    fiscalYear,
    partyId: supplier.id,
    supplierName: supplier.name,
    supplierPan: supplier.panVatNo,
    status: 'OPEN',
    lines,
    estimatedSubtotal,
    estimatedVat,
    estimatedTotal: roundPaisa(estimatedSubtotal + estimatedVat),
    ...(noteText ? { note: noteText } : {}),
    createdBy: actor,
    createdAtIso: nowIso,
  };

  const nextState: KoshLedgerState = {
    ...state,
    purchaseOrders: [po, ...(state.purchaseOrders ?? [])],
    nextPoSeqByFy: poSeq.updated,
    auditLogs: appendAuditLog(state.auditLogs, {
      timestampIso: nowIso,
      dateBs: bs.formatted,
      action: 'CREATE_PO',
      entityType: 'PURCHASE_ORDER',
      entityRef: poNo,
      actor,
      summary: `Created PO ${poNo} for ${supplier.name} (est. NPR ${po.estimatedTotal.toFixed(2)})`,
      payloadSnapshot: JSON.stringify({ poNo, partyId: supplier.id, lineCount: lines.length }),
    }),
  };

  return { state: nextState, po };
}

export function receiveGrnForPo(
  state: KoshLedgerState,
  input: {
    poId: string;
    dateAd: string;
    quantitiesByLineId: Record<string, number>;
    note?: string;
    actor?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; grn: GrnRecord; po: PurchaseOrder } {
  const poList = state.purchaseOrders ?? [];
  const po = poList.find((p) => p.id === input.poId);
  if (!po) throw new Error('Purchase Order not found.');
  if (po.status === 'CANCELLED' || po.status === 'BILLED') {
    throw new Error(`Cannot receive GRN for PO in status ${po.status}.`);
  }

  const bs = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bs.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const grnLines: GrnLine[] = [];
  let totalValuePaisa = 0;

  const updatedPoLines = po.lines.map((line) => {
    const rawQty = input.quantitiesByLineId[line.id] ?? 0;
    const reqQty = roundPaisa(assertFiniteAmount(rawQty, `GRN quantity for ${line.description}`));
    if (reqQty < 0) {
      throw new Error(`GRN quantity for ${line.description} cannot be negative.`);
    }
    if (reqQty === 0) return line;
    const remaining = roundPaisa(line.orderedQty - line.receivedQty);
    if (reqQty > remaining + 0.001) {
      throw new Error(
        `Cannot receive ${reqQty} ${line.unit} for ${line.description}; only ${remaining} remaining.`
      );
    }
    const lineValuePaisa = mulQtyPricePaisa(reqQty, line.unitCost);
    totalValuePaisa += lineValuePaisa;
    grnLines.push({
      poLineId: line.id,
      ...(line.itemId !== undefined ? { itemId: line.itemId } : {}),
      sku: line.sku,
      description: line.description,
      unit: line.unit,
      receivedQty: reqQty,
      unitCost: line.unitCost,
      isVatApplicable: line.isVatApplicable,
    });
    return {
      ...line,
      receivedQty: roundPaisa(line.receivedQty + reqQty),
    };
  });
  const totalValue = fromPaisa(totalValuePaisa);

  if (grnLines.length === 0) {
    throw new Error('Enter a positive received quantity for at least one line.');
  }

  const allReceived = updatedPoLines.every((l) => l.receivedQty + 0.001 >= l.orderedQty);
  const updatedPo: PurchaseOrder = {
    ...po,
    lines: updatedPoLines,
    status: allReceived ? 'RECEIVED' : 'PARTIAL_GRN',
  };

  const grnSeq = nextSeq(state.nextGrnSeqByFy, fiscalYear);
  const grnNo = `GRN-${fiscalYear}-${String(grnSeq.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const actor = input.actor?.trim() || state.company.operatorName;

  const grnNote = input.note?.trim();
  const grn: GrnRecord = {
    id: `grn_${fiscalYear.replace('/', '_')}_${grnSeq.seq}`,
    grnNo,
    poId: po.id,
    poNo: po.poNo,
    dateAd: input.dateAd,
    dateBs: bs.formatted,
    fiscalYear,
    partyId: po.partyId,
    supplierName: po.supplierName,
    lines: grnLines,
    totalValue,
    ...(grnNote ? { note: grnNote } : {}),
    receivedBy: actor,
    createdAtIso: nowIso,
  };

  const nextState: KoshLedgerState = {
    ...state,
    purchaseOrders: poList.map((p) => (p.id === po.id ? updatedPo : p)),
    grnRecords: [grn, ...(state.grnRecords ?? [])],
    nextGrnSeqByFy: grnSeq.updated,
    auditLogs: appendAuditLog(state.auditLogs, {
      timestampIso: nowIso,
      dateBs: bs.formatted,
      action: 'RECEIVE_GRN',
      entityType: 'GRN',
      entityRef: grnNo,
      actor,
      summary: `Received ${grnNo} against ${po.poNo} (value NPR ${totalValue.toFixed(2)})`,
      payloadSnapshot: JSON.stringify({ grnNo, poNo: po.poNo, totalValue }),
    }),
  };

  return { state: nextState, grn, po: updatedPo };
}

export function convertGrnToPurchaseBill(
  state: KoshLedgerState,
  input: {
    grnId: string;
    dateAd: string;
    supplierInvoiceNo: string;
    hasVatInvoice: boolean;
    tdsCategory: TdsCategoryCode | 'NONE';
    paymentStatus: 'PAID_CASH' | 'PAID_BANK' | 'PAYABLE';
    godownId?: string;
    landedCostAmount?: number;
    actor?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; purchase: PurchaseBill; grn: GrnRecord } {
  const grns = state.grnRecords ?? [];
  const grn = grns.find((g) => g.id === input.grnId);
  if (!grn) throw new Error('GRN record not found.');
  if (grn.billedPurchaseId) throw new Error(`${grn.grnNo} has already been converted to a purchase bill.`);

  const billLines = grn.lines.map((l) => ({
    ...(l.itemId !== undefined ? { itemId: l.itemId } : {}),
    sku: l.sku,
    description: l.description,
    unit: l.unit,
    qty: l.receivedQty,
    baseAmount: fromPaisa(mulQtyPricePaisa(l.receivedQty, l.unitCost)),
    expenseAccountCode: l.itemId ? '1300' : '5010',
    isVatApplicable: l.isVatApplicable,
    ...(input.godownId !== undefined ? { godownId: input.godownId } : {}),
  }));
  const baseAmount = fromPaisa(
    grn.lines.reduce((sum, l) => sum + mulQtyPricePaisa(l.receivedQty, l.unitCost), 0)
  );
  const effectiveVat =
    input.hasVatInvoice && grn.lines.some((l) => l.isVatApplicable);
  const hasAnyInventoryLine = grn.lines.some((l) => Boolean(l.itemId));
  const paymentMethod: 'CASH' | 'BANK' | 'PAYABLE' =
    input.paymentStatus === 'PAID_CASH'
      ? 'CASH'
      : input.paymentStatus === 'PAID_BANK'
        ? 'BANK'
        : 'PAYABLE';

  const posted = recordPurchaseWithTds(state, {
    dateAd: input.dateAd,
    partyId: grn.partyId,
    supplierInvoiceNo: input.supplierInvoiceNo.trim() || grn.grnNo,
    expenseAccountCode: hasAnyInventoryLine ? '1300' : '5010',
    baseAmount,
    hasVatInvoice: effectiveVat,
    tdsCategory: input.tdsCategory,
    paymentStatus: paymentMethod === 'PAYABLE' ? 'PAYABLE' : 'PAID',
    paymentMethod,
    ...(input.godownId !== undefined ? { godownId: input.godownId } : {}),
    ...(input.landedCostAmount !== undefined ? { landedCostAmount: input.landedCostAmount } : {}),
    lines: billLines,
    ...(input.timestampIso !== undefined ? { timestampIso: input.timestampIso } : {}),
  });

  const nowIso = input.timestampIso ?? new Date().toISOString();
  const bs = adToBs(input.dateAd);
  const actor = input.actor?.trim() || state.company.operatorName;

  const updatedGrn: GrnRecord = {
    ...grn,
    billedPurchaseId: posted.purchase.id,
    billedRefNo: posted.purchase.billRefNo,
  };

  const updatedGrns = (posted.state.grnRecords ?? []).map((g) =>
    g.id === grn.id ? updatedGrn : g
  );
  const allGrnsBilled = updatedGrns
    .filter((g) => g.poId === grn.poId)
    .every((g) => Boolean(g.billedPurchaseId));

  const poList = posted.state.purchaseOrders ?? [];
  const updatedPos = poList.map((p) => {
    if (p.id !== grn.poId) return p;
    const allReceived = p.lines.every((l) => l.receivedQty + 0.001 >= l.orderedQty);
    return allReceived && allGrnsBilled ? { ...p, status: 'BILLED' as const } : p;
  });

  const finalState: KoshLedgerState = {
    ...posted.state,
    grnRecords: updatedGrns,
    purchaseOrders: updatedPos,
    auditLogs: appendAuditLog(posted.state.auditLogs, {
      timestampIso: nowIso,
      dateBs: bs.formatted,
      action: 'CONVERT_GRN',
      entityType: 'GRN',
      entityRef: grn.grnNo,
      actor,
      summary: `Converted ${grn.grnNo} to purchase bill ${posted.purchase.billRefNo}`,
      payloadSnapshot: JSON.stringify({ grnNo: grn.grnNo, billRefNo: posted.purchase.billRefNo }),
    }),
  };

  return { state: finalState, purchase: posted.purchase, grn: updatedGrn };
}

export function cancelPurchaseOrder(
  state: KoshLedgerState,
  poId: string,
  actor?: string
): KoshLedgerState {
  const poList = state.purchaseOrders ?? [];
  const po = poList.find((p) => p.id === poId);
  if (!po) throw new Error('Purchase Order not found.');
  if (po.status === 'BILLED' || po.status === 'RECEIVED' || po.status === 'PARTIAL_GRN') {
    throw new Error('Cannot cancel a PO that already has goods received or billed.');
  }
  const nowIso = new Date().toISOString();
  const bs = adToBs(resolveActiveDateAd(state.company.activeDateAd)).formatted;
  return {
    ...state,
    purchaseOrders: poList.map((p) => (p.id === poId ? { ...p, status: 'CANCELLED' as const } : p)),
    auditLogs: appendAuditLog(state.auditLogs, {
      timestampIso: nowIso,
      dateBs: bs,
      action: 'CANCEL_PO',
      entityType: 'PURCHASE_ORDER',
      entityRef: po.poNo,
      actor: actor?.trim() || state.company.operatorName,
      summary: `Cancelled PO ${po.poNo}`,
      payloadSnapshot: JSON.stringify({ poNo: po.poNo }),
    }),
  };
}
