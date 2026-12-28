import {
  adToBs,
  getTdsDueDateBs,
  resolvePostingFiscalYear,
} from '../bikramSambat';
import {
  assertBalancedJournal,
  assertFiniteAmount,
  assertFiscalYearOpen,
  calculateTdsBreakdown,
  roundPaisa,
} from '../doubleEntry';
import { applyStockDebitNoteOut, applyStockPurchase } from '../inventoryEngine';
import { allocatePaisaByWeights, fromPaisa, mulRatePaisa, toPaisa } from '../money';
import {
  JournalEntry,
  JournalLine,
  KoshLedgerState,
  Party,
  PaymentChannel,
  PurchaseBill,
  PurchaseBillLine,
  PurchaseDebitNote,
  TdsCategoryCode,
  UdharoSettlement,
} from '../types';
import { appendAuditLog, nextSeq } from './auditAndSeq';


export interface PurchaseBillLineInput {
  itemId?: string;
  sku?: string;
  description?: string;
  unit?: string;
  qty?: number;
  baseAmount: number;
  expenseAccountCode?: string;
  batchNo?: string;
  expiryDateAd?: string;
  godownId?: string;
  isVatApplicable?: boolean;
}

export function recordPurchaseWithTds(
  state: KoshLedgerState,
  input: {
    dateAd: string;
    partyId: string;
    supplierInvoiceNo: string;
    expenseAccountCode: string;
    baseAmount: number;
    hasVatInvoice: boolean;
    tdsCategory: TdsCategoryCode | 'NONE';
    paymentStatus: 'PAID' | 'PAYABLE';
    paymentMethod?: 'CASH' | 'BANK' | 'PAYABLE';
    landedCostAccountCode?: '1010' | '1020';
    godownId?: string;
    lines?: PurchaseBillLineInput[];
    inventoryItemId?: string;
    inventoryQty?: number;
    purchaseUnit?: string;
    landedCostAmount?: number;
    batchNo?: string;
    expiryDateAd?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; purchase: PurchaseBill } {
  const party = state.parties.find((p) => p.id === input.partyId);
  if (!party) {
    throw new Error('Supplier party not found.');
  }
  if (!input.supplierInvoiceNo.trim()) {
    throw new Error('Supplier invoice reference number is required.');
  }
  const hasMultiLines = Boolean(input.lines && input.lines.length > 0);
  const rawBaseAmount = hasMultiLines
    ? fromPaisa(input.lines!.reduce((sum, l) => sum + toPaisa(assertFiniteAmount(l.baseAmount, 'Purchase line base amount')), 0))
    : assertFiniteAmount(input.baseAmount, 'Purchase base amount');
  if (rawBaseAmount <= 0) {
    throw new Error('Purchase base amount must be greater than 0.');
  }
  if (input.landedCostAmount !== undefined) {
    assertFiniteAmount(input.landedCostAmount, 'Purchase landed cost');
    if (input.landedCostAmount < 0) {
      throw new Error('Purchase landed cost cannot be negative.');
    }
  }
  if (input.inventoryQty !== undefined) {
    assertFiniteAmount(input.inventoryQty, 'Purchase inventory quantity');
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const cleanSupplierInv = input.supplierInvoiceNo.trim().toLowerCase();
  const duplicatePurchase = state.purchases.find(
    (p) =>
      p.partyId === party.id &&
      p.fiscalYear === fiscalYear &&
      p.supplierInvoiceNo.trim().toLowerCase() === cleanSupplierInv
  );
  if (duplicatePurchase) {
    throw new Error(
      `Duplicate supplier invoice "${input.supplierInvoiceNo.trim()}" already recorded for ${party.name} in FY ${fiscalYear} (${duplicatePurchase.billRefNo}).`
    );
  }
  const breakdown = calculateTdsBreakdown({
    baseAmount: rawBaseAmount,
    hasVatInvoice: input.hasVatInvoice,
    tdsCategory: input.tdsCategory,
  });

  const effectivePaymentMethod: 'CASH' | 'BANK' | 'PAYABLE' =
    input.paymentMethod ?? (input.paymentStatus === 'PAYABLE' ? 'PAYABLE' : 'BANK');
  const effectivePaymentStatus: 'PAID' | 'PAYABLE' =
    effectivePaymentMethod === 'PAYABLE' ? 'PAYABLE' : 'PAID';
  const landedCostAccount: '1010' | '1020' =
    input.landedCostAccountCode ?? (effectivePaymentMethod === 'CASH' ? '1010' : '1020');
  const billGodownId = input.godownId?.trim() || undefined;

  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const purSeqResult = nextSeq(
    state.nextPurchaseSeqByFy,
    fiscalYear,
    state.purchases.filter((p) => p.fiscalYear === fiscalYear).length + 1
  );
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const billRefNo = `PUR-${fiscalYear}-${String(purSeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const tdsDueDateBs = getTdsDueDateBs(bsParts.formatted);

  let nextInventory = state.inventory;
  let nextMovements = state.stockMovements;
  let nextMovementSeq = state.nextMovementSeq ?? state.stockMovements.length + 1;
  let nextBatchSeq = state.nextBatchSeq ?? 1;

  // Normalize lines (either multi-line input or legacy single-line input)
  const normalizedLines: PurchaseBillLine[] = [];
  let totalLandedCostPaisa = 0;
  const debitTotalsByAccountPaisa = new Map<string, number>();
  const addAccountDebit = (code: string, paisa: number) => {
    if (paisa <= 0) return;
    debitTotalsByAccountPaisa.set(code, (debitTotalsByAccountPaisa.get(code) ?? 0) + paisa);
  };

  if (hasMultiLines) {
    const inputLines = input.lines!;
    const hasAnyInventoryLine = inputLines.some((l) => Boolean(l.itemId && (l.qty ?? 0) > 0));
    totalLandedCostPaisa =
      hasAnyInventoryLine && input.landedCostAmount && input.landedCostAmount > 0
        ? toPaisa(input.landedCostAmount)
        : 0;
    const weights = inputLines.map((l) =>
      l.itemId && (l.qty ?? 0) > 0 ? toPaisa(l.baseAmount) : 0
    );
    const allocatedLanded = allocatePaisaByWeights(totalLandedCostPaisa, weights);

    for (let i = 0; i < inputLines.length; i++) {
      const l = inputLines[i];
      const lineBasePaisa = toPaisa(assertFiniteAmount(l.baseAmount, `Purchase line ${i + 1} base amount`));
      if (lineBasePaisa <= 0) {
        throw new Error(`Purchase line ${i + 1} base amount must be greater than 0.`);
      }
      const lineLandedPaisa = allocatedLanded[i] ?? 0;
      const lineGodown = l.godownId?.trim() || billGodownId;
      let baseQty = l.qty;

      if (l.itemId && l.qty && l.qty > 0) {
        const totalLineCostPaisa = lineBasePaisa + lineLandedPaisa;
        const stockRes = applyStockPurchase(nextInventory, nextMovements, {
          itemId: l.itemId,
          qty: l.qty,
          unit: l.unit,
          totalPurchaseCost: fromPaisa(totalLineCostPaisa),
          dateAd: input.dateAd,
          dateBs: bsParts.formatted,
          referenceNo: billRefNo,
          batchNo: l.batchNo ?? input.batchNo,
          expiryDateAd: l.expiryDateAd ?? input.expiryDateAd,
          godownId: lineGodown,
          movementSeq: nextMovementSeq,
          batchSeq: nextBatchSeq,
        });
        nextMovementSeq += stockRes.movements.length - nextMovements.length;
        nextBatchSeq += 1;
        nextInventory = stockRes.inventory;
        nextMovements = stockRes.movements;
        baseQty = stockRes.baseQty;
        addAccountDebit('1300', totalLineCostPaisa);
      } else {
        const acct = l.expenseAccountCode?.trim() || input.expenseAccountCode;
        addAccountDebit(acct, lineBasePaisa);
      }

      normalizedLines.push({
        itemId: l.itemId,
        sku: l.sku,
        description: l.description,
        unit: l.unit,
        qty: l.qty,
        baseQty,
        baseAmount: fromPaisa(lineBasePaisa),
        expenseAccountCode: l.itemId ? '1300' : (l.expenseAccountCode?.trim() || input.expenseAccountCode),
        ...(lineLandedPaisa > 0 ? { landedCostAmount: fromPaisa(lineLandedPaisa) } : {}),
        ...(l.batchNo ? { batchNo: l.batchNo } : {}),
        ...(l.expiryDateAd ? { expiryDateAd: l.expiryDateAd } : {}),
        ...(lineGodown ? { godownId: lineGodown } : {}),
        ...(l.isVatApplicable !== undefined ? { isVatApplicable: l.isVatApplicable } : {}),
      });
    }
  } else {
    totalLandedCostPaisa =
      input.inventoryItemId && input.landedCostAmount && input.landedCostAmount > 0
        ? toPaisa(input.landedCostAmount)
        : 0;
    const basePaisa = toPaisa(breakdown.baseAmount);
    const totalInventoryPaisa = basePaisa + totalLandedCostPaisa;
    let storedBaseQty = input.inventoryQty;

    if (input.inventoryItemId && input.inventoryQty && input.inventoryQty > 0) {
      const stockRes = applyStockPurchase(nextInventory, nextMovements, {
        itemId: input.inventoryItemId,
        qty: input.inventoryQty,
        unit: input.purchaseUnit,
        totalPurchaseCost: fromPaisa(totalInventoryPaisa),
        dateAd: input.dateAd,
        dateBs: bsParts.formatted,
        referenceNo: billRefNo,
        batchNo: input.batchNo,
        expiryDateAd: input.expiryDateAd,
        godownId: billGodownId,
        movementSeq: nextMovementSeq,
        batchSeq: nextBatchSeq,
      });
      nextMovementSeq += stockRes.movements.length - nextMovements.length;
      nextBatchSeq += 1;
      nextInventory = stockRes.inventory;
      nextMovements = stockRes.movements;
      storedBaseQty = stockRes.baseQty;
      addAccountDebit('1300', totalInventoryPaisa);
    } else {
      addAccountDebit(input.expenseAccountCode, basePaisa);
    }

    if (input.inventoryItemId || storedBaseQty !== undefined) {
      normalizedLines.push({
        itemId: input.inventoryItemId,
        qty: input.inventoryQty,
        baseQty: storedBaseQty,
        unit: input.purchaseUnit,
        baseAmount: breakdown.baseAmount,
        expenseAccountCode: input.inventoryItemId ? '1300' : input.expenseAccountCode,
        ...(totalLandedCostPaisa > 0 ? { landedCostAmount: fromPaisa(totalLandedCostPaisa) } : {}),
        ...(input.batchNo ? { batchNo: input.batchNo } : {}),
        ...(input.expiryDateAd ? { expiryDateAd: input.expiryDateAd } : {}),
        ...(billGodownId ? { godownId: billGodownId } : {}),
      });
    }
  }

  const landedCost = fromPaisa(totalLandedCostPaisa);
  const invLinesOnly = normalizedLines.filter((l) => Boolean(l.itemId && (l.baseQty ?? 0) > 0));
  const singleInvLine = invLinesOnly.length === 1 ? invLinesOnly[0] : undefined;
  const primaryExpenseAccount = singleInvLine
    ? '1300'
    : debitTotalsByAccountPaisa.has('1300') && debitTotalsByAccountPaisa.size === 1
      ? '1300'
      : input.expenseAccountCode;

  const purchase: PurchaseBill = {
    id: `pur_${fiscalYear.replace('/', '_')}_${purSeqResult.seq}`,
    billRefNo,
    supplierInvoiceNo: input.supplierInvoiceNo.trim(),
    fiscalYear,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    partyId: party.id,
    supplierName: party.name,
    supplierPan: party.panVatNo,
    expenseAccountCode: primaryExpenseAccount,
    inventoryItemId: singleInvLine?.itemId ?? input.inventoryItemId,
    inventoryQty: singleInvLine?.baseQty ?? (invLinesOnly.length === 0 ? input.inventoryQty : undefined),
    landedCostAmount: landedCost > 0 ? landedCost : undefined,
    landedCostAccountCode: landedCost > 0 ? landedCostAccount : undefined,
    godownId: billGodownId,
    ...(hasMultiLines ? { lines: normalizedLines } : {}),
    baseAmount: breakdown.baseAmount,
    vatAmount: breakdown.vatAmount,
    grossAmount: breakdown.grossAmount,
    tdsCategory: input.tdsCategory,
    tdsRatePercent: breakdown.tdsRatePercent,
    tdsAmount: breakdown.tdsAmount,
    netPayable: breakdown.netPayable,
    tdsDueDateBs,
    paymentStatus: effectivePaymentStatus,
    paymentMethod: effectivePaymentMethod,
    tdsDeposited: breakdown.tdsAmount === 0,
    enteredBy: state.company.operatorName,
    createdAtIso: nowIso,
  };

  const creditAcc =
    effectivePaymentMethod === 'CASH'
      ? '1010'
      : effectivePaymentMethod === 'BANK'
        ? '1020'
        : '2010';
  const jLines: JournalLine[] = [];
  for (const [acctCode, debitPaisa] of debitTotalsByAccountPaisa.entries()) {
    jLines.push({
      accountCode: acctCode,
      debit: fromPaisa(debitPaisa),
      credit: 0,
      narration:
        acctCode === '1300'
          ? landedCost > 0
            ? `Inventory Restock ${billRefNo} + Landed Cost`
            : `Inventory Restock ${billRefNo}`
          : `Expense / Purchase ${billRefNo}`,
    });
  }
  jLines.push({
    accountCode: creditAcc,
    debit: 0,
    credit: breakdown.netPayable,
    partyId: party.id,
    narration: `Net payable to ${party.name}`,
  });
  if (breakdown.vatAmount > 0) {
    jLines.push({
      accountCode: '1200',
      debit: breakdown.vatAmount,
      credit: 0,
      narration: `13% Input VAT on ${input.supplierInvoiceNo}`,
    });
  }
  if (breakdown.tdsAmount > 0) {
    jLines.push({
      accountCode: '2200',
      debit: 0,
      credit: breakdown.tdsAmount,
      narration: `TDS (${breakdown.tdsRatePercent}%) due ${tdsDueDateBs}`,
    });
  }
  if (landedCost > 0) {
    jLines.push({
      accountCode: landedCostAccount,
      debit: 0,
      credit: landedCost,
      narration: `Freight / Customs landed cost paid on ${billRefNo}`,
    });
  }
  assertBalancedJournal(jLines);

  const journal: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    sourceType: 'PURCHASE_TDS',
    sourceId: purchase.id,
    narration: `Purchase ${billRefNo} from ${party.name} (TDS NPR ${breakdown.tdsAmount.toFixed(2)})`,
    lines: jLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'RECORD_PURCHASE_TDS',
    entityType: 'PURCHASE_BILL',
    entityRef: billRefNo,
    actor: state.company.operatorName,
    summary: `Recorded ${billRefNo} from ${party.name}: Gross NPR ${breakdown.grossAmount.toFixed(2)}${landedCost > 0 ? ` (+ NPR ${landedCost.toFixed(2)} landed cost)` : ''}, TDS NPR ${breakdown.tdsAmount.toFixed(2)}`,
    payloadSnapshot: JSON.stringify({
      billRefNo,
      supplierPan: party.panVatNo,
      gross: breakdown.grossAmount,
      landedCost,
      tds: breakdown.tdsAmount,
      netPayable: breakdown.netPayable,
      paymentMethod: effectivePaymentMethod,
      lineCount: normalizedLines.length || 1,
    }),
  });

  return {
    purchase,
    state: {
      ...state,
      inventory: nextInventory,
      stockMovements: nextMovements,
      purchases: [purchase, ...state.purchases],
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextPurchaseSeqByFy: purSeqResult.updated,
      nextVoucherSeqByFy: vchSeqResult.updated,
      nextMovementSeq,
      nextBatchSeq,
    },
  };
}

export function issuePurchaseDebitNote(
  state: KoshLedgerState,
  input: {
    originalPurchaseId: string;
    dateAd: string;
    returnBaseAmount: number;
    inventoryItemId?: string;
    inventoryQtyReturned?: number;
    godownId?: string;
    reasonDetail: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; debitNote: PurchaseDebitNote } {
  const purchase = state.purchases.find((p) => p.id === input.originalPurchaseId);
  if (!purchase) throw new Error('Original purchase bill not found.');
  if (!input.reasonDetail.trim()) {
    throw new Error('Mandatory reason description is required for Purchase Debit Note.');
  }
  if (input.dateAd < purchase.dateAd) {
    throw new Error(
      `Debit Note date (${input.dateAd}) cannot be earlier than original purchase bill date (${purchase.dateAd}).`
    );
  }

  const returnBasePaisa = toPaisa(assertFiniteAmount(input.returnBaseAmount, 'Debit Note return amount'));
  const returnBase = fromPaisa(returnBasePaisa);
  if (returnBasePaisa <= 0) {
    throw new Error('Debit Note return amount must be greater than NPR 0.00.');
  }
  const alreadyReturnedPaisa = toPaisa(purchase.returnedAmount ?? 0);
  const maxRemainingBasePaisa = toPaisa(purchase.baseAmount) - alreadyReturnedPaisa;
  if (returnBasePaisa > maxRemainingBasePaisa + 1) {
    throw new Error(
      `Return base NPR ${returnBase.toFixed(2)} exceeds remaining returnable amount NPR ${fromPaisa(maxRemainingBasePaisa).toFixed(2)}.`
    );
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const dnSeqResult = nextSeq(state.nextDebitNoteSeqByFy ?? {}, fiscalYear);
  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const debitNoteNo = `DN-${fiscalYear}-${String(dnSeqResult.seq).padStart(4, '0')}`;
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();

  const returnVatPaisa = purchase.vatAmount > 0 ? mulRatePaisa(returnBasePaisa, 13) : 0;
  const returnVat = fromPaisa(returnVatPaisa);
  const totalAmountPaisa = returnBasePaisa + returnVatPaisa;
  const totalAmount = fromPaisa(totalAmountPaisa);

  const remainingTdsPaisa = Math.max(0, toPaisa(purchase.tdsAmount) - toPaisa(purchase.tdsReversedAmount ?? 0));
  const isReturningFullRemainingBase = Math.abs(returnBasePaisa - maxRemainingBasePaisa) <= 1;
  let reversedTdsPaisa = 0;
  let tdsCreditAdjustmentNote: string | undefined;

  if (!purchase.tdsDeposited && remainingTdsPaisa > 0 && purchase.tdsRatePercent > 0) {
    reversedTdsPaisa = isReturningFullRemainingBase
      ? remainingTdsPaisa
      : Math.min(remainingTdsPaisa, mulRatePaisa(returnBasePaisa, purchase.tdsRatePercent));
  } else if (purchase.tdsDeposited && purchase.tdsAmount > 0) {
    tdsCreditAdjustmentNote =
      'Original TDS already deposited to IRD; claim withheld tax credit adjustment in annual return.';
  }
  const reversedTdsAmount = fromPaisa(reversedTdsPaisa);
  const netPayableReversed = fromPaisa(totalAmountPaisa - reversedTdsPaisa);

  const targetItemId = input.inventoryItemId ?? purchase.inventoryItemId;
  const targetGodownId = input.godownId?.trim() || purchase.godownId;
  const refundAcct =
    purchase.paymentMethod === 'CASH'
      ? '1010'
      : purchase.paymentStatus === 'PAID'
        ? '1020'
        : '2010';

  let nextInventory = state.inventory;
  let nextMovements = state.stockMovements;
  let nextMovementSeq = state.nextMovementSeq ?? state.stockMovements.length + 1;
  const qtyReturned = input.inventoryQtyReturned ?? 0;

  const jLines: JournalLine[] = [
    {
      accountCode: refundAcct,
      debit: netPayableReversed,
      credit: 0,
      partyId: purchase.partyId,
      narration: `Debit Note ${debitNoteNo} to ${purchase.supplierName}`,
    },
  ];

  if (reversedTdsAmount > 0) {
    jLines.push({
      accountCode: '2200',
      debit: reversedTdsAmount,
      credit: 0,
      narration: `Proportional undeposited TDS reversal on ${debitNoteNo}`,
    });
  }

  if (returnVat > 0) {
    jLines.push({
      accountCode: '1200',
      debit: 0,
      credit: returnVat,
      narration: `Input VAT reversal on ${debitNoteNo}`,
    });
  }

  if (targetItemId && qtyReturned > 0) {
    assertFiniteAmount(qtyReturned, 'Return inventory quantity');
    // Cap return quantity against unreturned qty recorded on this purchase bill
    const priorQtyReturned =
      purchase.inventoryQtyReturned ??
      (state.debitNotes ?? [])
        .filter((d) => d.originalPurchaseId === purchase.id && d.inventoryItemId === targetItemId)
        .reduce((sum, d) => roundPaisa(sum + (d.inventoryQtyReturned ?? 0)), 0);
    const matchingLine = purchase.lines?.find((l) => l.itemId === targetItemId);
    const originalPurchasedQty = matchingLine?.baseQty ?? purchase.inventoryQty;
    if (originalPurchasedQty !== undefined) {
      const remainingQty = roundPaisa(Math.max(0, originalPurchasedQty - priorQtyReturned));
      if (qtyReturned > remainingQty + 0.0001) {
        throw new Error(
          `Return quantity (${qtyReturned}) exceeds remaining returnable quantity (${remainingQty}) on ${purchase.billRefNo}.`
        );
      }
    }

    const stockRes = applyStockDebitNoteOut(state.inventory, state.stockMovements, {
      itemId: targetItemId,
      qty: qtyReturned,
      dateAd: input.dateAd,
      dateBs: bsParts.formatted,
      debitNoteNo,
      godownId: matchingLine?.godownId ?? targetGodownId,
      movementSeq: nextMovementSeq,
    });
    nextMovementSeq += stockRes.movements.length - state.stockMovements.length;
    nextInventory = stockRes.inventory;
    nextMovements = stockRes.movements;

    jLines.push({
      accountCode: '1300',
      debit: 0,
      credit: stockRes.stockCostCredited,
      narration: `Inventory returned via ${debitNoteNo}`,
    });
    const variance = roundPaisa(returnBase - stockRes.stockCostCredited);
    if (variance > 0) {
      jLines.push({
        accountCode: '5010',
        debit: 0,
        credit: variance,
        narration: `Supplier return cost variance (${debitNoteNo})`,
      });
    } else if (variance < 0) {
      jLines.push({
        accountCode: '5010',
        debit: Math.abs(variance),
        credit: 0,
        narration: `Supplier return cost variance (${debitNoteNo})`,
      });
    }
  } else {
    jLines.push({
      accountCode: purchase.expenseAccountCode,
      debit: 0,
      credit: returnBase,
      narration: `Purchase/Expense reversal via ${debitNoteNo}`,
    });
  }

  assertBalancedJournal(jLines);

  const debitNote: PurchaseDebitNote = {
    id: `dn_${fiscalYear.replace('/', '_')}_${dnSeqResult.seq}`,
    debitNoteNo,
    fiscalYear,
    originalPurchaseId: purchase.id,
    originalBillRefNo: purchase.billRefNo,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    partyId: purchase.partyId,
    supplierName: purchase.supplierName,
    supplierPan: purchase.supplierPan,
    reasonDetail: input.reasonDetail.trim(),
    baseAmount: returnBase,
    vatAmount: returnVat,
    totalAmount,
    reversedTdsAmount: reversedTdsAmount > 0 ? reversedTdsAmount : undefined,
    tdsCreditAdjustmentNote,
    inventoryItemId: targetItemId,
    inventoryQtyReturned: qtyReturned > 0 ? qtyReturned : undefined,
    ...(targetGodownId ? { godownId: targetGodownId } : {}),
    enteredBy: state.company.operatorName,
    createdAtIso: nowIso,
  };

  const journal: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    sourceType: 'DEBIT_NOTE',
    sourceId: debitNote.id,
    narration: `Debit Note ${debitNoteNo} against ${purchase.billRefNo}: ${debitNote.reasonDetail}`,
    lines: jLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };

  const updatedPurchases = state.purchases.map((p) => {
    if (p.id !== purchase.id) return p;
    const nextReversedTds = fromPaisa(toPaisa(p.tdsReversedAmount ?? 0) + reversedTdsPaisa);
    const remainingPendingTds = fromPaisa(Math.max(0, toPaisa(p.tdsAmount) - toPaisa(nextReversedTds)));
    return {
      ...p,
      returnedAmount: fromPaisa(toPaisa(p.returnedAmount ?? 0) + returnBasePaisa),
      ...(qtyReturned > 0 && targetItemId === p.inventoryItemId
        ? { inventoryQtyReturned: roundPaisa((p.inventoryQtyReturned ?? 0) + qtyReturned) }
        : {}),
      tdsReversedAmount: nextReversedTds > 0 ? nextReversedTds : p.tdsReversedAmount,
      tdsDeposited: p.tdsDeposited || remainingPendingTds <= 0.005,
      debitNoteIds: [...(p.debitNoteIds ?? []), debitNote.id],
    };
  });

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'ISSUE_DEBIT_NOTE',
    entityType: 'DEBIT_NOTE',
    entityRef: debitNoteNo,
    actor: state.company.operatorName,
    summary: `Issued ${debitNoteNo} to ${purchase.supplierName} for NPR ${totalAmount.toFixed(2)}${reversedTdsAmount > 0 ? ` (reversed TDS NPR ${reversedTdsAmount.toFixed(2)})` : ''}`,
    payloadSnapshot: JSON.stringify({
      debitNoteNo,
      originalBillRefNo: purchase.billRefNo,
      baseAmount: returnBase,
      vatAmount: returnVat,
      totalAmount,
      reversedTdsAmount,
    }),
  });

  return {
    debitNote,
    state: {
      ...state,
      inventory: nextInventory,
      stockMovements: nextMovements,
      purchases: updatedPurchases,
      debitNotes: [debitNote, ...(state.debitNotes ?? [])],
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextDebitNoteSeqByFy: dnSeqResult.updated,
      nextVoucherSeqByFy: vchSeqResult.updated,
      nextMovementSeq,
    },
  };
}


export function markTdsDeposited(
  state: KoshLedgerState,
  purchaseId: string,
  dateAd: string,
  timestampIso?: string
): KoshLedgerState {
  const target = state.purchases.find((p) => p.id === purchaseId);
  const remainingTds = target
    ? roundPaisa(Math.max(0, target.tdsAmount - (target.tdsReversedAmount ?? 0)))
    : 0;
  if (!target || target.tdsDeposited || remainingTds <= 0) {
    throw new Error('No pending TDS found for this bill.');
  }
  const bsParts = adToBs(dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const nowIso = timestampIso ?? new Date().toISOString();

  const jLines: JournalLine[] = [
    { accountCode: '2200', debit: remainingTds, credit: 0, narration: `Deposit net TDS for ${target.billRefNo}` },
    { accountCode: '1020', debit: 0, credit: remainingTds, narration: `IRD e-TDS bank payment` },
  ];
  assertBalancedJournal(jLines);

  const journal: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    sourceType: 'PURCHASE_TDS',
    sourceId: target.id,
    narration: `TDS deposited to IRD for ${target.billRefNo} (${target.supplierName})`,
    lines: jLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'DEPOSIT_TDS',
    entityType: 'PURCHASE_BILL',
    entityRef: target.billRefNo,
    actor: state.company.operatorName,
    summary: `Deposited net TDS NPR ${remainingTds.toFixed(2)} to IRD for ${target.billRefNo}`,
    payloadSnapshot: JSON.stringify({
      billRefNo: target.billRefNo,
      originalTds: target.tdsAmount,
      reversedTds: target.tdsReversedAmount ?? 0,
      depositedTds: remainingTds,
    }),
  });

  return {
    ...state,
    purchases: state.purchases.map((p) => (p.id === purchaseId ? { ...p, tdsDeposited: true } : p)),
    journalEntries: [journal, ...state.journalEntries],
    auditLogs,
    nextVoucherSeqByFy: vchSeqResult.updated,
  };
}

export function settleUdharo(
  state: KoshLedgerState,
  input: {
    dateAd: string;
    partyId: string;
    direction: UdharoSettlement['direction'];
    amount: number;
    method: UdharoSettlement['method'];
    paymentChannel?: PaymentChannel;
    referenceId?: string;
    referenceNote: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; settlement: UdharoSettlement } {
  const party = state.parties.find((p) => p.id === input.partyId);
  if (!party) throw new Error('Party not found.');
  const amount = assertFiniteAmount(roundPaisa(input.amount), 'Settlement amount');
  if (amount <= 0) throw new Error('Settlement amount must be greater than 0.');

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const udhSeqResult = nextSeq(
    state.nextUdharoSeqByFy,
    fiscalYear,
    state.udharoSettlements.filter((s) => s.fiscalYear === fiscalYear).length + 1
  );
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const receiptNo = `UDH-${fiscalYear}-${String(udhSeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();

  const settlement: UdharoSettlement = {
    id: `udh_${fiscalYear.replace('/', '_')}_${udhSeqResult.seq}`,
    receiptNo,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    partyId: party.id,
    partyName: party.name,
    direction: input.direction,
    amount,
    method: input.method,
    ...(input.paymentChannel ? { paymentChannel: input.paymentChannel } : {}),
    ...(input.referenceId?.trim() ? { referenceId: input.referenceId.trim() } : {}),
    referenceNote: input.referenceNote.trim() || 'Udharo settlement',
    enteredBy: state.company.operatorName,
    createdAtIso: nowIso,
  };

  const cashOrBankAcc =
    input.method === 'CASH'
      ? '1010'
      : input.method === 'CHEQUE'
        ? input.direction === 'RECEIPT_FROM_CUSTOMER'
          ? '1150'
          : '2160'
        : '1020';
  const nextAccounts = (() => {
    if (input.method !== 'CHEQUE') return state.accounts;
    const neededCode = cashOrBankAcc;
    if (state.accounts.some((a) => a.code === neededCode)) return state.accounts;
    return [
      ...state.accounts,
      neededCode === '1150'
        ? {
            code: '1150',
            name: 'Cheques in Hand / PDC Receivable',
            nameNe: 'प्राप्त चेक / PDC',
            type: 'ASSET' as const,
            normalBalance: 'DEBIT' as const,
            isSystem: true,
          }
        : {
            code: '2160',
            name: 'PDC Cheques Payable',
            nameNe: 'जारी चेक / PDC भुक्तानी',
            type: 'LIABILITY' as const,
            normalBalance: 'CREDIT' as const,
            isSystem: true,
          },
    ];
  })();
  const jLines: JournalLine[] =
    input.direction === 'RECEIPT_FROM_CUSTOMER'
      ? [
          { accountCode: cashOrBankAcc, debit: amount, credit: 0, narration: `Udharo receipt ${receiptNo}` },
          { accountCode: '1100', debit: 0, credit: amount, partyId: party.id, narration: `From ${party.name}` },
        ]
      : [
          { accountCode: '2010', debit: amount, credit: 0, partyId: party.id, narration: `Payment to ${party.name}` },
          { accountCode: cashOrBankAcc, debit: 0, credit: amount, narration: `Udharo payment ${receiptNo}` },
        ];
  assertBalancedJournal(jLines);

  const journal: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    sourceType: 'UDHARO_SETTLEMENT',
    sourceId: settlement.id,
    narration: `${input.direction === 'RECEIPT_FROM_CUSTOMER' ? 'Received from' : 'Paid to'} ${party.name} (${receiptNo})`,
    lines: jLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'SETTLE_UDHARO',
    entityType: 'UDHARO',
    entityRef: receiptNo,
    actor: state.company.operatorName,
    summary: `Settled ${receiptNo} with ${party.name} for NPR ${amount.toFixed(2)} via ${input.method}`,
    payloadSnapshot: JSON.stringify({
      receiptNo,
      party: party.name,
      direction: input.direction,
      amount,
      method: input.method,
    }),
  });

  return {
    settlement,
    state: {
      ...state,
      accounts: nextAccounts,
      udharoSettlements: [settlement, ...state.udharoSettlements],
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextUdharoSeqByFy: udhSeqResult.updated,
      nextVoucherSeqByFy: vchSeqResult.updated,
    },
  };
}

export function addParty(
  state: KoshLedgerState,
  input: Omit<Party, 'id'>
): { state: KoshLedgerState; party: Party } {
  if (!input.name.trim()) {
    throw new Error('Party name is required.');
  }
  const cleanPan = input.panVatNo.trim();
  if (cleanPan && !/^\d{9}$/.test(cleanPan)) {
    throw new Error('Nepal PAN/VAT number must be exactly 9 digits.');
  }
  const partySeq = state.nextPartySeq ?? state.parties.length + 1;
  const party: Party = {
    ...input,
    id: `party_${partySeq}_${cleanPan || 'retail'}`,
    name: input.name.trim(),
    panVatNo: cleanPan,
    phone: input.phone.trim(),
    address: input.address.trim(),
    creditLimitNpr: Math.max(0, roundPaisa(input.creditLimitNpr ?? 0)),
  };
  return {
    party,
    state: {
      ...state,
      parties: [party, ...state.parties],
      nextPartySeq: partySeq + 1,
    },
  };
}

export function updateParty(
  state: KoshLedgerState,
  partyId: string,
  updates: Partial<Omit<Party, 'id'>>,
  timestampIso?: string
): { state: KoshLedgerState; party: Party } {
  const existing = state.parties.find((p) => p.id === partyId);
  if (!existing) {
    throw new Error('Party not found.');
  }
  const nextName = updates.name !== undefined ? updates.name.trim() : existing.name;
  if (!nextName) {
    throw new Error('Party name is required.');
  }
  const nextPan = updates.panVatNo !== undefined ? updates.panVatNo.trim() : existing.panVatNo;
  if (nextPan && !/^\d{9}$/.test(nextPan)) {
    throw new Error('Nepal PAN/VAT number must be exactly 9 digits.');
  }
  const updated: Party = {
    ...existing,
    ...updates,
    name: nextName,
    panVatNo: nextPan,
    phone: updates.phone !== undefined ? updates.phone.trim() : existing.phone,
    address: updates.address !== undefined ? updates.address.trim() : existing.address,
    creditLimitNpr:
      updates.creditLimitNpr !== undefined
        ? Math.max(0, roundPaisa(updates.creditLimitNpr))
        : existing.creditLimitNpr,
  };
  const nowIso = timestampIso ?? new Date().toISOString();
  const dateBs = adToBs(state.company.activeDateAd ?? nowIso.slice(0, 10)).formatted;
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs,
    action: 'UPDATE_PARTY',
    entityType: 'PARTY',
    entityRef: updated.id,
    actor: state.company.operatorName,
    summary: `Updated party master ${updated.name} (PAN: ${updated.panVatNo || 'N/A'}, Limit: NPR ${updated.creditLimitNpr.toFixed(0)})`,
    payloadSnapshot: JSON.stringify(updated),
  });
  return {
    party: updated,
    state: {
      ...state,
      parties: state.parties.map((p) => (p.id === partyId ? updated : p)),
      auditLogs,
    },
  };
}

