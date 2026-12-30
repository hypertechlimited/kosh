import { adToBs, resolvePostingFiscalYear } from './bikramSambat';
import {
  assertBalancedJournal,
  assertFiscalYearOpen,
  roundPaisa,
} from './doubleEntry';
import { appendAuditLog, nextSeq } from './ird/auditAndSeq';
import { getGodownList, getItemGodownStockMap } from './ird/inventoryOps';
import type {
  InventoryItem,
  JournalEntry,
  JournalLine,
  KoshLedgerState,
  StockMovement,
  StockTransferLine,
  StockTransferVoucher,
} from './types';

export const TRANSIT_GODOWN_ID = '__TRANSIT__';

export interface DispatchTransferLineInput {
  itemId: string;
  qty: number;
  batchNo?: string;
}

export interface DispatchTransferVoucherInput {
  dateAd: string;
  fromGodownId: string;
  toGodownId: string;
  lines: DispatchTransferLineInput[];
  instantReceive?: boolean;
  vehicleNo?: string;
  driverName?: string;
  driverPhone?: string;
  note?: string;
  timestampIso?: string;
}

export interface ReceiveTransferLineInput {
  lineId: string;
  receivedQty: number;
  damagedShortQty?: number;
}

export interface ReceiveTransferVoucherInput {
  voucherId: string;
  dateAd: string;
  lines: ReceiveTransferLineInput[];
  receiveNote?: string;
  timestampIso?: string;
}

export interface BranchStockRow {
  godownId: string;
  godownName: string;
  code?: string;
  kind?: string;
  skuCount: number;
  totalUnits: number;
  totalValueNpr: number;
  lowStockSkuCount: number;
  inTransitInboundUnits: number;
  inTransitOutboundUnits: number;
}

export function dispatchStockTransferVoucher(
  state: KoshLedgerState,
  input: DispatchTransferVoucherInput
): { state: KoshLedgerState; voucher: StockTransferVoucher } {
  if (input.fromGodownId === input.toGodownId) {
    throw new Error('Source and destination branches/godowns must be different.');
  }
  if (!input.lines.length) {
    throw new Error('Transfer voucher requires at least one item line.');
  }

  const godowns = getGodownList(state);
  const fromGodown = godowns.find((g) => g.id === input.fromGodownId);
  const toGodown = godowns.find((g) => g.id === input.toGodownId);
  if (!fromGodown || !toGodown) {
    throw new Error('Both source and destination branches/godowns must exist.');
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);

  const existingVouchers = state.stockTransferVouchers ?? [];
  const seqResult = nextSeq(
    state.nextStockTransferVoucherSeqByFy,
    fiscalYear,
    existingVouchers.length + 1
  );
  const transferNo = `STV-${fiscalYear}-${String(seqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();

  let workingInventory: InventoryItem[] = state.inventory.map((item) => ({
    ...item,
    ...(item.batches ? { batches: item.batches.map((b) => ({ ...b })) } : {}),
    ...(item.stockByGodown ? { stockByGodown: { ...item.stockByGodown } } : {}),
  }));
  const newMovements: StockMovement[] = [];
  let movSeq = state.nextMovementSeq ?? state.stockMovements.length + 1;
  let nextBatchSeq = state.nextBatchSeq ?? 1;

  const targetBucket = input.instantReceive ? toGodown.id : TRANSIT_GODOWN_ID;
  const voucherLines: StockTransferLine[] = [];
  let totalQty = 0;
  let totalEstimatedValue = 0;

  // Aggregate duplicates of the same itemId+batch in request check against source stock safely
  for (let idx = 0; idx < input.lines.length; idx += 1) {
    const reqLine = input.lines[idx];
    if (!reqLine) continue;
    if (!Number.isFinite(reqLine.qty) || reqLine.qty <= 0) {
      throw new Error(`Line ${idx + 1}: transfer quantity must be greater than 0.`);
    }
    const qty = roundPaisa(reqLine.qty);
    const itemIdx = workingInventory.findIndex((i) => i.id === reqLine.itemId);
    if (itemIdx === -1) {
      throw new Error(`Line ${idx + 1}: inventory item not found.`);
    }
    const item = workingInventory[itemIdx];
    if (!item) continue;

    const byGodown = getItemGodownStockMap(item, godowns);
    const available = roundPaisa(byGodown[fromGodown.id] ?? 0);
    if (qty > available + 0.0001) {
      throw new Error(
        `Insufficient stock for ${item.sku} (${item.name}) in ${fromGodown.name}: available ${available} ${item.unit}, requested ${qty}.`
      );
    }

    byGodown[fromGodown.id] = roundPaisa(Math.max(0, available - qty));
    byGodown[targetBucket] = roundPaisa((byGodown[targetBucket] ?? 0) + qty);

    let batchNo = reqLine.batchNo?.trim() || undefined;
    let batchExpiryAd: string | undefined;

    if (item.batches && item.batches.length > 0) {
      const candidateBatches = item.batches.filter((b) => {
        if (b.qty <= 0) return false;
        if (batchNo && b.batchNo !== batchNo) return false;
        return !b.godownId || b.godownId === fromGodown.id;
      });
      const fallbackBatches =
        candidateBatches.length > 0
          ? candidateBatches
          : item.batches.filter((b) => b.qty > 0 && (!batchNo || b.batchNo === batchNo));

      let rem = qty;
      for (const batch of fallbackBatches) {
        if (rem <= 0) break;
        const take = Math.min(batch.qty, rem);
        if (take <= 0) continue;
        if (!batchNo) batchNo = batch.batchNo;
        if (!batchExpiryAd && batch.expiryDateAd) batchExpiryAd = batch.expiryDateAd;
        batch.qty = roundPaisa(batch.qty - take);
        item.batches.push({
          id: `batch_stv_${item.id}_${nextBatchSeq++}`,
          batchNo: batch.batchNo,
          ...(batch.expiryDateAd ? { expiryDateAd: batch.expiryDateAd } : {}),
          qty: take,
          unitCost: batch.unitCost,
          godownId: targetBucket,
        });
        rem = roundPaisa(rem - take);
      }
      // Clean empty batches while keeping non-zero batches
      item.batches = item.batches.filter((b) => b.qty > 0.0001);
    }

    item.stockByGodown = byGodown;
    workingInventory[itemIdx] = item;

    const unitCost = item.weightedAvgCost;
    const lineValue = roundPaisa(qty * unitCost);
    totalQty = roundPaisa(totalQty + qty);
    totalEstimatedValue = roundPaisa(totalEstimatedValue + lineValue);

    voucherLines.push({
      id: `stvl_${transferNo}_${idx + 1}`,
      itemId: item.id,
      sku: item.sku,
      itemName: item.name,
      unit: item.unit,
      requestedQty: qty,
      dispatchedQty: qty,
      receivedQty: input.instantReceive ? qty : 0,
      damagedShortQty: 0,
      unitCost: roundPaisa(unitCost),
      ...(batchNo ? { batchNo } : {}),
      ...(batchExpiryAd ? { batchExpiryAd } : {}),
    });

    newMovements.push({
      id: `mov_stv_${movSeq++}_${transferNo}_${item.sku}`,
      dateAd: input.dateAd,
      dateBs: bsParts.formatted,
      itemId: item.id,
      sku: item.sku,
      itemName: item.name,
      movementType: 'GODOWN_TRANSFER',
      qtyDelta: 0, // total SKU stockQty and GL 1300 valuation stay unchanged on transfer
      unitCost: roundPaisa(unitCost),
      totalCost: lineValue,
      referenceNo: transferNo,
      ...(batchNo ? { batchNo } : {}),
      godownId: fromGodown.id,
      toGodownId: input.instantReceive ? toGodown.id : TRANSIT_GODOWN_ID,
    });
  }

  const voucher: StockTransferVoucher = {
    id: `stv_${transferNo}`,
    transferNo,
    fiscalYear,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    fromGodownId: fromGodown.id,
    fromGodownName: fromGodown.name,
    toGodownId: toGodown.id,
    toGodownName: toGodown.name,
    ...(input.vehicleNo?.trim() ? { vehicleNo: input.vehicleNo.trim() } : {}),
    ...(input.driverName?.trim() ? { driverName: input.driverName.trim() } : {}),
    ...(input.driverPhone?.trim() ? { driverPhone: input.driverPhone.trim() } : {}),
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    status: input.instantReceive ? 'RECEIVED' : 'IN_TRANSIT',
    lines: voucherLines,
    totalQty,
    totalEstimatedValue,
    dispatchedBy: state.company.operatorName,
    dispatchedAtIso: nowIso,
    ...(input.instantReceive
      ? {
          receivedBy: state.company.operatorName,
          receivedAtIso: nowIso,
          receiveNote: 'Instant branch handover',
        }
      : {}),
  };

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: input.instantReceive ? 'RECEIVE_TRANSFER_VOUCHER' : 'DISPATCH_TRANSFER_VOUCHER',
    entityType: 'TRANSFER_VOUCHER',
    entityRef: transferNo,
    actor: state.company.operatorName,
    summary: `${input.instantReceive ? 'Transferred' : 'Dispatched in transit'} ${voucherLines.length} line(s) (${totalQty} units, est. NPR ${totalEstimatedValue.toFixed(2)}) from ${fromGodown.name} to ${toGodown.name}`,
    payloadSnapshot: JSON.stringify({
      transferNo,
      fromGodownId: fromGodown.id,
      toGodownId: toGodown.id,
      totalQty,
      status: voucher.status,
    }),
  });

  return {
    voucher,
    state: {
      ...state,
      godowns,
      inventory: workingInventory,
      stockMovements: [...newMovements, ...state.stockMovements],
      stockTransferVouchers: [voucher, ...existingVouchers],
      auditLogs,
      nextStockTransferVoucherSeqByFy: seqResult.updated,
      nextMovementSeq: movSeq,
      nextBatchSeq,
    },
  };
}

export function receiveStockTransferVoucher(
  state: KoshLedgerState,
  input: ReceiveTransferVoucherInput
): { state: KoshLedgerState; voucher: StockTransferVoucher; shrinkageValue: number } {
  const existingVouchers = state.stockTransferVouchers ?? [];
  const voucherIdx = existingVouchers.findIndex((v) => v.id === input.voucherId);
  if (voucherIdx === -1) {
    throw new Error('Stock transfer voucher not found.');
  }
  const voucher = existingVouchers[voucherIdx];
  if (!voucher) {
    throw new Error('Stock transfer voucher not found.');
  }
  if (voucher.status !== 'IN_TRANSIT' && voucher.status !== 'DISPATCHED') {
    throw new Error(`Voucher ${voucher.transferNo} is already ${voucher.status} and cannot be received again.`);
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const godowns = getGodownList(state);
  const nowIso = input.timestampIso ?? new Date().toISOString();

  const receiveByLineId = new Map(input.lines.map((l) => [l.lineId, l]));
  const workingInventory: InventoryItem[] = state.inventory.map((item) => ({
    ...item,
    ...(item.batches ? { batches: item.batches.map((b) => ({ ...b })) } : {}),
    ...(item.stockByGodown ? { stockByGodown: { ...item.stockByGodown } } : {}),
  }));

  let movSeq = state.nextMovementSeq ?? state.stockMovements.length + 1;
  const newMovements: StockMovement[] = [];
  let totalShrinkageValue = 0;
  let hasShortage = false;

  const updatedLines: StockTransferLine[] = voucher.lines.map((vLine) => {
    const recInput = receiveByLineId.get(vLine.id);
    const receivedQty = roundPaisa(
      recInput ? recInput.receivedQty : vLine.dispatchedQty
    );
    const explicitShort = recInput?.damagedShortQty;
    const shortQty =
      explicitShort !== undefined
        ? roundPaisa(Math.max(0, explicitShort))
        : roundPaisa(Math.max(0, vLine.dispatchedQty - receivedQty));

    if (receivedQty < 0 || shortQty < 0) {
      throw new Error(`Invalid receipt quantity for ${vLine.sku}.`);
    }
    if (Math.abs(receivedQty + shortQty - vLine.dispatchedQty) > 0.005) {
      throw new Error(
        `${vLine.sku}: received (${receivedQty}) + short/damaged (${shortQty}) must equal dispatched (${vLine.dispatchedQty}).`
      );
    }

    const itemIdx = workingInventory.findIndex((i) => i.id === vLine.itemId);
    if (itemIdx === -1) {
      throw new Error(`Inventory item ${vLine.sku} missing during receipt.`);
    }
    const item = workingInventory[itemIdx];
    if (!item) return vLine;

    const byGodown = getItemGodownStockMap(item, godowns);
    const inTransitAvail = roundPaisa(byGodown[TRANSIT_GODOWN_ID] ?? 0);
    const releaseQty = Math.min(inTransitAvail, vLine.dispatchedQty);
    byGodown[TRANSIT_GODOWN_ID] = roundPaisa(Math.max(0, inTransitAvail - releaseQty));
    if (byGodown[TRANSIT_GODOWN_ID] === 0) {
      delete byGodown[TRANSIT_GODOWN_ID];
    }
    byGodown[voucher.toGodownId] = roundPaisa((byGodown[voucher.toGodownId] ?? 0) + receivedQty);

    if (item.batches && item.batches.length > 0) {
      let remMove = receivedQty;
      let remShort = shortQty;
      for (const batch of item.batches) {
        if (batch.godownId !== TRANSIT_GODOWN_ID) continue;
        if (vLine.batchNo && batch.batchNo !== vLine.batchNo) continue;
        if (remMove > 0 && batch.qty > 0) {
          const mv = Math.min(batch.qty, remMove);
          if (Math.abs(mv - batch.qty) < 0.0001) {
            batch.godownId = voucher.toGodownId;
          } else {
            batch.qty = roundPaisa(batch.qty - mv);
            item.batches.push({
              id: `batch_rcv_${item.id}_${movSeq}`,
              batchNo: batch.batchNo,
              ...(batch.expiryDateAd ? { expiryDateAd: batch.expiryDateAd } : {}),
              qty: mv,
              unitCost: batch.unitCost,
              godownId: voucher.toGodownId,
            });
          }
          remMove = roundPaisa(remMove - mv);
        }
        if (remShort > 0 && batch.qty > 0) {
          const sh = Math.min(batch.qty, remShort);
          batch.qty = roundPaisa(batch.qty - sh);
          remShort = roundPaisa(remShort - sh);
        }
      }
      item.batches = item.batches.filter((b) => b.qty > 0.0001);
    }

    if (shortQty > 0) {
      hasShortage = true;
      const oldTotalValue = roundPaisa(item.stockQty * item.weightedAvgCost);
      const newQty = roundPaisa(Math.max(0, item.stockQty - shortQty));
      const lineLoss =
        newQty <= 0.0001 ? oldTotalValue : roundPaisa(shortQty * item.weightedAvgCost);
      const newTotalValue = roundPaisa(Math.max(0, oldTotalValue - lineLoss));
      item.stockQty = newQty;
      item.weightedAvgCost = newQty > 0 ? newTotalValue / newQty : 0;
      totalShrinkageValue = roundPaisa(totalShrinkageValue + lineLoss);

      newMovements.push({
        id: `mov_stv_short_${movSeq++}_${voucher.transferNo}_${item.sku}`,
        dateAd: input.dateAd,
        dateBs: bsParts.formatted,
        itemId: item.id,
        sku: item.sku,
        itemName: item.name,
        movementType: 'ADJUSTMENT_OUT',
        qtyDelta: -shortQty,
        unitCost: shortQty > 0 ? roundPaisa(lineLoss / shortQty) : 0,
        totalCost: lineLoss,
        referenceNo: `${voucher.transferNo}-SHORT`,
        ...(vLine.batchNo ? { batchNo: vLine.batchNo } : {}),
        godownId: voucher.toGodownId,
      });
    }

    newMovements.push({
      id: `mov_stv_rcv_${movSeq++}_${voucher.transferNo}_${item.sku}`,
      dateAd: input.dateAd,
      dateBs: bsParts.formatted,
      itemId: item.id,
      sku: item.sku,
      itemName: item.name,
      movementType: 'GODOWN_TRANSFER',
      qtyDelta: 0,
      unitCost: vLine.unitCost,
      totalCost: roundPaisa(receivedQty * vLine.unitCost),
      referenceNo: voucher.transferNo,
      ...(vLine.batchNo ? { batchNo: vLine.batchNo } : {}),
      godownId: TRANSIT_GODOWN_ID,
      toGodownId: voucher.toGodownId,
    });

    item.stockByGodown = byGodown;
    workingInventory[itemIdx] = item;

    return {
      ...vLine,
      receivedQty,
      damagedShortQty: shortQty,
    };
  });

  let nextJournalEntries = state.journalEntries;
  let nextVoucherMap = state.nextVoucherSeqByFy;
  let varianceVoucherNo: string | undefined;

  if (totalShrinkageValue > 0) {
    const vchSeq = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
    varianceVoucherNo = `JV-${fiscalYear}-${String(vchSeq.seq).padStart(4, '0')}`;
    nextVoucherMap = vchSeq.updated;
    const jLines: JournalLine[] = [
      {
        accountCode: '5060',
        debit: totalShrinkageValue,
        credit: 0,
        narration: `Transit damage/shortage on ${voucher.transferNo}`,
      },
      {
        accountCode: '1300',
        debit: 0,
        credit: totalShrinkageValue,
        narration: `Inventory written off for ${voucher.transferNo}`,
      },
    ];
    assertBalancedJournal(jLines);
    const entry: JournalEntry = {
      id: `je_${varianceVoucherNo}`,
      voucherNo: varianceVoucherNo,
      dateAd: input.dateAd,
      dateBs: bsParts.formatted,
      fiscalYear,
      sourceType: 'STOCK_ADJUSTMENT',
      sourceId: voucher.transferNo,
      narration: `Branch Transfer Transit Shrinkage (${voucher.transferNo}: ${voucher.fromGodownName} -> ${voucher.toGodownName})`,
      lines: jLines,
      createdAtIso: nowIso,
      createdBy: state.company.operatorName,
    };
    nextJournalEntries = [entry, ...nextJournalEntries];
  }

  const updatedVoucher: StockTransferVoucher = {
    ...voucher,
    status: hasShortage ? 'PARTIAL_RECEIVED' : 'RECEIVED',
    lines: updatedLines,
    receivedBy: state.company.operatorName,
    receivedAtIso: nowIso,
    ...(input.receiveNote?.trim() ? { receiveNote: input.receiveNote.trim() } : {}),
    ...(varianceVoucherNo ? { varianceVoucherNo } : {}),
  };

  const nextVouchers = [...existingVouchers];
  nextVouchers[voucherIdx] = updatedVoucher;

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'RECEIVE_TRANSFER_VOUCHER',
    entityType: 'TRANSFER_VOUCHER',
    entityRef: voucher.transferNo,
    actor: state.company.operatorName,
    summary: `Received ${voucher.transferNo} at ${voucher.toGodownName} (${updatedVoucher.status}${totalShrinkageValue > 0 ? `, shrinkage NPR ${totalShrinkageValue.toFixed(2)}` : ''})`,
    payloadSnapshot: JSON.stringify({
      transferNo: voucher.transferNo,
      status: updatedVoucher.status,
      shrinkageValue: totalShrinkageValue,
      varianceVoucherNo,
    }),
  });

  return {
    voucher: updatedVoucher,
    shrinkageValue: totalShrinkageValue,
    state: {
      ...state,
      inventory: workingInventory,
      stockMovements: [...newMovements, ...state.stockMovements],
      stockTransferVouchers: nextVouchers,
      journalEntries: nextJournalEntries,
      auditLogs,
      nextVoucherSeqByFy: nextVoucherMap,
      nextMovementSeq: movSeq,
    },
  };
}

export function cancelStockTransferVoucher(
  state: KoshLedgerState,
  input: { voucherId: string; dateAd: string; reason?: string; timestampIso?: string }
): { state: KoshLedgerState; voucher: StockTransferVoucher } {
  const existingVouchers = state.stockTransferVouchers ?? [];
  const voucherIdx = existingVouchers.findIndex((v) => v.id === input.voucherId);
  if (voucherIdx === -1) {
    throw new Error('Stock transfer voucher not found.');
  }
  const voucher = existingVouchers[voucherIdx];
  if (!voucher) {
    throw new Error('Stock transfer voucher not found.');
  }
  if (voucher.status !== 'IN_TRANSIT' && voucher.status !== 'DISPATCHED') {
    throw new Error(`Only in-transit transfer vouchers can be cancelled (current status: ${voucher.status}).`);
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const godowns = getGodownList(state);
  const nowIso = input.timestampIso ?? new Date().toISOString();

  const workingInventory: InventoryItem[] = state.inventory.map((item) => ({
    ...item,
    ...(item.batches ? { batches: item.batches.map((b) => ({ ...b })) } : {}),
    ...(item.stockByGodown ? { stockByGodown: { ...item.stockByGodown } } : {}),
  }));

  let movSeq = state.nextMovementSeq ?? state.stockMovements.length + 1;
  const newMovements: StockMovement[] = [];

  for (const vLine of voucher.lines) {
    const itemIdx = workingInventory.findIndex((i) => i.id === vLine.itemId);
    if (itemIdx === -1) continue;
    const item = workingInventory[itemIdx];
    if (!item) continue;

    const byGodown = getItemGodownStockMap(item, godowns);
    const inTransit = roundPaisa(byGodown[TRANSIT_GODOWN_ID] ?? 0);
    const restore = Math.min(inTransit, vLine.dispatchedQty);
    byGodown[TRANSIT_GODOWN_ID] = roundPaisa(Math.max(0, inTransit - restore));
    if (byGodown[TRANSIT_GODOWN_ID] === 0) {
      delete byGodown[TRANSIT_GODOWN_ID];
    }
    byGodown[voucher.fromGodownId] = roundPaisa((byGodown[voucher.fromGodownId] ?? 0) + restore);

    if (item.batches) {
      let rem = restore;
      for (const batch of item.batches) {
        if (batch.godownId !== TRANSIT_GODOWN_ID || rem <= 0) continue;
        if (vLine.batchNo && batch.batchNo !== vLine.batchNo) continue;
        const take = Math.min(batch.qty, rem);
        if (Math.abs(take - batch.qty) < 0.0001) {
          batch.godownId = voucher.fromGodownId;
        } else {
          batch.qty = roundPaisa(batch.qty - take);
          item.batches.push({
            id: `batch_rev_${item.id}_${movSeq}`,
            batchNo: batch.batchNo,
            ...(batch.expiryDateAd ? { expiryDateAd: batch.expiryDateAd } : {}),
            qty: take,
            unitCost: batch.unitCost,
            godownId: voucher.fromGodownId,
          });
        }
        rem = roundPaisa(rem - take);
      }
    }

    item.stockByGodown = byGodown;
    workingInventory[itemIdx] = item;

    newMovements.push({
      id: `mov_stv_can_${movSeq++}_${voucher.transferNo}_${item.sku}`,
      dateAd: input.dateAd,
      dateBs: bsParts.formatted,
      itemId: item.id,
      sku: item.sku,
      itemName: item.name,
      movementType: 'GODOWN_TRANSFER',
      qtyDelta: 0,
      unitCost: vLine.unitCost,
      totalCost: roundPaisa(restore * vLine.unitCost),
      referenceNo: `${voucher.transferNo}-CANCEL`,
      ...(vLine.batchNo ? { batchNo: vLine.batchNo } : {}),
      godownId: TRANSIT_GODOWN_ID,
      toGodownId: voucher.fromGodownId,
    });
  }

  const cancelledVoucher: StockTransferVoucher = {
    ...voucher,
    status: 'CANCELLED',
    cancelledBy: state.company.operatorName,
    cancelledAtIso: nowIso,
    ...(input.reason?.trim() ? { receiveNote: input.reason.trim() } : {}),
  };

  const nextVouchers = [...existingVouchers];
  nextVouchers[voucherIdx] = cancelledVoucher;

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'CANCEL_TRANSFER_VOUCHER',
    entityType: 'TRANSFER_VOUCHER',
    entityRef: voucher.transferNo,
    actor: state.company.operatorName,
    summary: `Cancelled transfer ${voucher.transferNo}; returned stock to ${voucher.fromGodownName}`,
    payloadSnapshot: JSON.stringify({ transferNo: voucher.transferNo, reason: input.reason }),
  });

  return {
    voucher: cancelledVoucher,
    state: {
      ...state,
      inventory: workingInventory,
      stockMovements: [...newMovements, ...state.stockMovements],
      stockTransferVouchers: nextVouchers,
      auditLogs,
      nextMovementSeq: movSeq,
    },
  };
}

export function computeBranchStockSummary(
  state: Pick<KoshLedgerState, 'godowns' | 'inventory' | 'stockTransferVouchers'>
): BranchStockRow[] {
  const godowns = getGodownList(state);
  const activeTransfers = (state.stockTransferVouchers ?? []).filter(
    (v) => v.status === 'IN_TRANSIT' || v.status === 'DISPATCHED'
  );

  return godowns.map((g) => {
    let skuCount = 0;
    let totalUnits = 0;
    let totalValueNpr = 0;
    let lowStockSkuCount = 0;

    for (const item of state.inventory) {
      const map = getItemGodownStockMap(item, godowns);
      const qty = roundPaisa(map[g.id] ?? 0);
      if (qty > 0) {
        skuCount += 1;
        totalUnits = roundPaisa(totalUnits + qty);
        totalValueNpr = roundPaisa(totalValueNpr + qty * item.weightedAvgCost);
      }
      if (item.reorderLevel > 0 && qty <= item.reorderLevel) {
        lowStockSkuCount += 1;
      }
    }

    const inTransitInboundUnits = roundPaisa(
      activeTransfers
        .filter((v) => v.toGodownId === g.id)
        .reduce((s, v) => s + v.totalQty, 0)
    );
    const inTransitOutboundUnits = roundPaisa(
      activeTransfers
        .filter((v) => v.fromGodownId === g.id)
        .reduce((s, v) => s + v.totalQty, 0)
    );

    return {
      godownId: g.id,
      godownName: g.name,
      ...(g.code ? { code: g.code } : {}),
      ...(g.kind ? { kind: g.kind } : {}),
      skuCount,
      totalUnits,
      totalValueNpr,
      lowStockSkuCount,
      inTransitInboundUnits,
      inTransitOutboundUnits,
    };
  });
}
