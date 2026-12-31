import { adToBs, resolvePostingFiscalYear } from '../bikramSambat';
import {
  assertBalancedJournal,
  assertFiniteAmount,
  assertFiscalYearOpen,
  computeCreditNoteSplitReversalPaisa,
  roundPaisa,
} from '../doubleEntry';
import { allocatePaisaByWeights, fromPaisa, mulQtyPricePaisa, mulRatePaisa, toPaisa } from '../money';
import { applyStockCreditNoteRestoration } from '../inventoryEngine';
import {
  CreditNote,
  CreditNoteLine,
  JournalEntry,
  JournalLine,
  KoshLedgerState,
  TaxInvoice,
} from '../types';
import { appendAuditLog, ensureSystemAccountsPresent, nextSeq } from './auditAndSeq';

export function getInvoiceRemainingLineQuantities(
  invoice: TaxInvoice,
  creditNotes: CreditNote[]
): Record<string, number> {
  const priorCns = creditNotes.filter((cn) => cn.originalInvoiceId === invoice.id);
  const remaining: Record<string, number> = {};

  for (const line of invoice.lines) {
    let returned = 0;
    for (const cn of priorCns) {
      if (cn.lines && cn.lines.length > 0) {
        const match = cn.lines.find((cl) => cl.originalLineId === line.id);
        if (match) returned += match.quantity;
      } else {
        // Legacy full CN without line breakdown
        returned = line.quantity;
      }
    }
    remaining[line.id] = Math.max(0, roundPaisa(line.quantity - returned));
  }

  return remaining;
}

export function issueCreditNote(
  state: KoshLedgerState,
  input: {
    originalInvoiceId: string;
    dateAd: string;
    reasonCode: CreditNote['reasonCode'];
    reasonDetail: string;
    returnQuantities?: Record<string, number>;
    isOnline?: boolean;
    timestampIso?: string;
  }
): { state: KoshLedgerState; creditNote: CreditNote } {
  const original = state.invoices.find((i) => i.id === input.originalInvoiceId);
  if (!original) {
    throw new Error('Original invoice not found.');
  }
  if (original.status === 'REVERSED') {
    throw new Error(`Invoice ${original.billNo} is already fully reversed via Credit Note.`);
  }
  if (!input.reasonDetail.trim()) {
    throw new Error('IRD rules require a mandatory reason description for every Credit Note.');
  }
  if (input.dateAd < original.dateAd) {
    throw new Error(
      `Credit Note date (${input.dateAd}) cannot be earlier than original invoice date (${original.dateAd}).`
    );
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const priorCns = state.creditNotes.filter((cn) => cn.originalInvoiceId === original.id);
  const remainingByLine = getInvoiceRemainingLineQuantities(original, state.creditNotes);

  const cnLines: CreditNoteLine[] = [];
  let taxableCents = 0;
  let nonTaxableCents = 0;
  let excisableCents = 0;
  let exciseCents = 0;
  let hstTaxableCents = 0;
  let hstCents = 0;
  let esfBaseCents = 0;
  let esfCents = 0;
  let exportSalesCents = 0;
  let cogsReversedCents = 0;
  let isPartial = false;

  for (const origLine of original.lines) {
    const remainingQty = remainingByLine[origLine.id] ?? 0;
    const requestedQty = input.returnQuantities
      ? assertFiniteAmount(
          roundPaisa(input.returnQuantities[origLine.id] ?? 0),
          `Return quantity for ${origLine.description}`
        )
      : remainingQty;

    if (requestedQty < 0 || requestedQty > remainingQty + 0.0001) {
      throw new Error(
        `Return quantity (${requestedQty}) exceeds remaining billable quantity (${remainingQty}) for ${origLine.description}.`
      );
    }
    if (requestedQty < remainingQty - 0.0001) {
      isPartial = true;
    }
    if (requestedQty <= 0) continue;

    const priorCogsForLine = priorCns.reduce((sum, cn) => {
      const m = cn.lines?.find((cl) => cl.originalLineId === origLine.id);
      return roundPaisa(sum + (m?.cogsRestored ?? 0));
    }, 0);

    const isReturningAllRemaining = Math.abs(requestedQty - remainingQty) < 0.0001;
    const ratio = origLine.quantity > 0 ? requestedQty / origLine.quantity : 0;

    let discAmount: number;
    let netSalesCents: number;
    let lineExciseCents = 0;
    let lineHstCents = 0;
    let lineEsfCents = 0;

    if (isReturningAllRemaining && priorCns.length === 0) {
      discAmount = origLine.discountAmount;
      lineExciseCents = toPaisa(origLine.exciseAmount ?? 0);
      lineHstCents = toPaisa(origLine.hstAmount ?? 0);
      lineEsfCents = toPaisa(origLine.esfAmount ?? 0);
      netSalesCents = mulQtyPricePaisa(origLine.quantity, origLine.unitPrice) - toPaisa(discAmount);
    } else {
      discAmount = roundPaisa(origLine.discountAmount * ratio);
      const grossCents = mulQtyPricePaisa(requestedQty, origLine.unitPrice);
      netSalesCents = grossCents - toPaisa(discAmount);
      lineExciseCents = toPaisa((origLine.exciseAmount ?? 0) * ratio);
      lineHstCents = toPaisa((origLine.hstAmount ?? 0) * ratio);
      lineEsfCents = toPaisa((origLine.esfAmount ?? 0) * ratio);
    }

    const vatBaseCents = origLine.isVatExempt ? 0 : netSalesCents + lineExciseCents;
    const lineVatCents = origLine.isVatExempt
      ? 0
      : isReturningAllRemaining && priorCns.length === 0
        ? toPaisa(origLine.vatAmount)
        : mulRatePaisa(vatBaseCents, 13);
    const baseQty =
      origLine.baseQuantity !== undefined
        ? roundPaisa(origLine.baseQuantity * ratio)
        : requestedQty;

    let lineCogsRestored = 0;
    if (origLine.cogsTotal && origLine.cogsTotal > 0) {
      lineCogsRestored = isReturningAllRemaining
        ? roundPaisa(Math.max(0, origLine.cogsTotal - priorCogsForLine))
        : roundPaisa(origLine.cogsTotal * ratio);
    }

    if (origLine.isExportSale) {
      exportSalesCents += netSalesCents;
    } else if (origLine.isHstApplicable) {
      hstTaxableCents += netSalesCents;
      hstCents += lineHstCents;
    } else if ((origLine.esfRatePercent ?? 0) > 0 || (origLine.esfAmount ?? 0) > 0) {
      esfBaseCents += netSalesCents;
      esfCents += lineEsfCents;
    } else if (origLine.isVatExempt) {
      nonTaxableCents += netSalesCents;
    } else {
      if (lineExciseCents > 0) {
        excisableCents += netSalesCents;
        exciseCents += lineExciseCents;
      }
      taxableCents += vatBaseCents;
    }
    cogsReversedCents += toPaisa(lineCogsRestored);

    cnLines.push({
      originalLineId: origLine.id,
      itemId: origLine.itemId,
      itemCode: origLine.itemCode,
      description: origLine.description,
      unit: origLine.unit,
      quantity: requestedQty,
      baseQuantity: baseQty,
      unitPrice: origLine.unitPrice,
      discountAmount: discAmount,
      isVatExempt: origLine.isVatExempt,
      ...(lineExciseCents > 0 ? { exciseAmount: fromPaisa(lineExciseCents) } : {}),
      ...(origLine.isHstApplicable
        ? { hstTaxableAmount: fromPaisa(netSalesCents), hstAmount: fromPaisa(lineHstCents) }
        : {}),
      ...((origLine.esfRatePercent ?? 0) > 0 || lineEsfCents > 0
        ? { esfBaseAmount: fromPaisa(netSalesCents), esfAmount: fromPaisa(lineEsfCents) }
        : {}),
      ...(origLine.isExportSale ? { isExportSale: true } : {}),
      taxableAmount: fromPaisa(vatBaseCents),
      vatAmount: fromPaisa(lineVatCents),
      lineTotal: fromPaisa(netSalesCents + lineExciseCents + lineHstCents + lineEsfCents + lineVatCents),
      cogsRestored: lineCogsRestored,
    });
  }

  if (cnLines.length === 0) {
    throw new Error('Select at least one item quantity greater than 0 to issue a Credit Note.');
  }

  if (priorCns.length > 0) {
    isPartial = true;
  }

  const allLinesReturnedNow = original.lines.every(
    (l) =>
      Math.abs(
        (remainingByLine[l.id] ?? 0) -
          (cnLines.find((c) => c.originalLineId === l.id)?.quantity ?? 0)
      ) < 0.0001
  );

  const exactFull = allLinesReturnedNow && priorCns.length === 0;
  const taxableAmount = exactFull ? original.taxableAmount : fromPaisa(taxableCents);
  const nonTaxableAmount = exactFull ? original.nonTaxableAmount : fromPaisa(nonTaxableCents);
  const excisableAmount = exactFull ? (original.excisableAmount ?? 0) : fromPaisa(excisableCents);
  const exciseAmount = exactFull ? (original.exciseAmount ?? 0) : fromPaisa(exciseCents);
  const hstTaxableAmount = exactFull ? (original.hstTaxableAmount ?? 0) : fromPaisa(hstTaxableCents);
  const hstAmount = exactFull ? (original.hstAmount ?? 0) : fromPaisa(hstCents);
  const esfBaseAmount = exactFull ? (original.esfBaseAmount ?? 0) : fromPaisa(esfBaseCents);
  const esfAmount = exactFull ? (original.esfAmount ?? 0) : fromPaisa(esfCents);
  const exportSalesAmount = exactFull ? (original.exportSalesAmount ?? 0) : fromPaisa(exportSalesCents);
  const vatAmount = exactFull ? original.vatAmount : fromPaisa(mulRatePaisa(taxableCents, 13));

  if (!exactFull) {
    const targetVatCents = toPaisa(vatAmount);
    const cnWeights = cnLines.map((l) => (l.isVatExempt ? 0 : toPaisa(l.taxableAmount)));
    const allocCnVat = allocatePaisaByWeights(targetVatCents, cnWeights);
    for (let i = 0; i < cnLines.length; i++) {
      const cnLine = cnLines[i];
      if (!cnLine || cnLine.isVatExempt) continue;
      const prevVatCents = toPaisa(cnLine.vatAmount);
      const nextVatCents = allocCnVat[i] ?? 0;
      if (nextVatCents !== prevVatCents) {
        const prevTotCents = toPaisa(cnLine.lineTotal);
        cnLines[i] = {
          ...cnLine,
          vatAmount: fromPaisa(nextVatCents),
          lineTotal: fromPaisa(prevTotCents - prevVatCents + nextVatCents),
        };
      }
    }
  }

  const totalAmount = exactFull
    ? original.totalAmount
    : fromPaisa(
        taxableCents +
          toPaisa(vatAmount) +
          nonTaxableCents +
          hstTaxableCents +
          hstCents +
          esfBaseCents +
          esfCents +
          exportSalesCents
      );

  const cnSeqResult = nextSeq(state.nextCreditNoteSeqByFy, fiscalYear);
  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const creditNoteNo = `CN-${fiscalYear}-${String(cnSeqResult.seq).padStart(4, '0')}`;
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const nextMovementSeq = state.nextMovementSeq ?? state.stockMovements.length + 1;
  const nextBatchSeq = state.nextBatchSeq ?? 1;
  const restoreResult = applyStockCreditNoteRestoration(state.inventory, state.stockMovements, {
    lines: cnLines.map((l) => {
      const origLine = original.lines.find((ol) => ol.id === l.originalLineId);
      return {
        itemId: l.itemId,
        itemCode: l.itemCode,
        unit: l.unit,
        quantity: l.quantity,
        baseQuantity: l.baseQuantity,
        cogsRestored: l.cogsRestored,
        batchNo: origLine?.batchNo,
      };
    }),
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    creditNoteNo,
    godownId: original.dispatchGodownId,
    movementSeq: nextMovementSeq,
    batchSeq: nextBatchSeq,
  });
  const addedRestoreMovCount = restoreResult.movements.length - state.stockMovements.length;

  const cogsToReverse =
    cogsReversedCents > 0 ? fromPaisa(cogsReversedCents) : restoreResult.reversedCogs;

  const creditNote: CreditNote = {
    id: `cn_${fiscalYear.replace('/', '_')}_${cnSeqResult.seq}`,
    creditNoteNo,
    fiscalYear,
    originalInvoiceId: original.id,
    originalBillNo: original.billNo,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    partyId: original.partyId,
    customerName: original.customerName,
    customerPan: original.customerPan,
    reasonCode: input.reasonCode,
    reasonDetail: input.reasonDetail.trim(),
    isPartial,
    lines: cnLines,
    taxableAmount,
    nonTaxableAmount,
    vatAmount,
    ...(excisableAmount > 0 ? { excisableAmount, exciseAmount } : {}),
    ...(hstTaxableAmount > 0 ? { hstTaxableAmount, hstAmount } : {}),
    ...(esfBaseAmount > 0 ? { esfBaseAmount, esfAmount } : {}),
    ...(exportSalesAmount > 0 ? { exportSalesAmount } : {}),
    totalAmount,
    cogsReversed: cogsToReverse,
    cbmsStatus: 'PENDING_SYNC',
    enteredBy: state.company.operatorName,
    createdAtIso: nowIso,
  };

  const splitReversal = computeCreditNoteSplitReversalPaisa(original, totalAmount, priorCns);
  const digitalCreditAccount = original.qrClearingUsed ? '1025' : '1020';
  const refundCreditLines: JournalLine[] = [];
  if (splitReversal.arPaisa > 0) {
    refundCreditLines.push({
      accountCode: '1100',
      debit: 0,
      credit: fromPaisa(splitReversal.arPaisa),
      partyId: original.partyId,
      narration: `Credit Note ${creditNoteNo} AR reversal`,
    });
  }
  if (splitReversal.cashPaisa > 0) {
    refundCreditLines.push({
      accountCode: '1010',
      debit: 0,
      credit: fromPaisa(splitReversal.cashPaisa),
      partyId: original.partyId,
      narration: `Credit Note ${creditNoteNo} cash refund`,
    });
  }
  if (splitReversal.bankQrPaisa > 0) {
    refundCreditLines.push({
      accountCode: digitalCreditAccount,
      debit: 0,
      credit: fromPaisa(splitReversal.bankQrPaisa),
      partyId: original.partyId,
      narration: `Credit Note ${creditNoteNo} bank/QR refund`,
    });
  }

  const netReturnAmount = roundPaisa(totalAmount - vatAmount - exciseAmount - hstAmount - esfAmount);
  const hstEsfReversal = roundPaisa(hstAmount + esfAmount);
  const jLines: JournalLine[] = [
    {
      accountCode: '4020',
      debit: netReturnAmount,
      credit: 0,
      narration: `Sales return reversing ${original.billNo}`,
    },
    ...refundCreditLines,
  ];
  if (vatAmount > 0) {
    jLines.push({
      accountCode: '2100',
      debit: vatAmount,
      credit: 0,
      narration: `Reversal of 13% Output VAT on ${original.billNo}`,
    });
  }
  if (exciseAmount > 0) {
    jLines.push({
      accountCode: '2110',
      debit: exciseAmount,
      credit: 0,
      narration: `Reversal of Excise Duty on ${original.billNo}`,
    });
  }
  if (hstEsfReversal > 0) {
    jLines.push({
      accountCode: '2120',
      debit: hstEsfReversal,
      credit: 0,
      narration: `Reversal of HST/ESF Levy on ${original.billNo}`,
    });
  }
  if (cogsToReverse > 0) {
    jLines.push(
      {
        accountCode: '1300',
        debit: cogsToReverse,
        credit: 0,
        narration: `Inventory restored via ${creditNoteNo}`,
      },
      {
        accountCode: '5010',
        debit: 0,
        credit: cogsToReverse,
        narration: `COGS reversed via ${creditNoteNo}`,
      }
    );
  }
  assertBalancedJournal(jLines);

  const accounts = ensureSystemAccountsPresent(state.accounts, [
    ...(original.qrClearingUsed && splitReversal.bankQrPaisa > 0 ? ['1025'] : []),
    ...(exciseAmount > 0 ? ['2110'] : []),
    ...(hstEsfReversal > 0 ? ['2120'] : []),
  ]);

  const journal: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    sourceType: 'CREDIT_NOTE',
    sourceId: creditNote.id,
    narration: `${isPartial ? 'Partial ' : ''}Credit Note ${creditNoteNo} against ${original.billNo}: ${creditNote.reasonDetail}`,
    lines: jLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };

  const nextStatus: TaxInvoice['status'] = allLinesReturnedNow ? 'REVERSED' : 'PARTIALLY_REVERSED';
  const updatedInvoices = state.invoices.map((inv) =>
    inv.id === original.id
      ? {
          ...inv,
          status: nextStatus,
          reversedByCreditNoteId: creditNote.id,
          creditNoteIds: [...(inv.creditNoteIds ?? []), creditNote.id],
        }
      : inv
  );

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'ISSUE_CREDIT_NOTE',
    entityType: 'CREDIT_NOTE',
    entityRef: creditNoteNo,
    actor: state.company.operatorName,
    summary: `Issued ${isPartial ? 'partial ' : ''}${creditNoteNo} against ${original.billNo} (${input.reasonCode}: ${creditNote.reasonDetail})`,
    payloadSnapshot: JSON.stringify({
      creditNoteNo,
      originalBillNo: original.billNo,
      isPartial,
      reasonCode: input.reasonCode,
      total: creditNote.totalAmount,
      cogsReversed: cogsToReverse,
    }),
  });

  return {
    creditNote,
    state: {
      ...state,
      accounts,
      inventory: restoreResult.inventory,
      stockMovements: restoreResult.movements,
      invoices: updatedInvoices,
      creditNotes: [creditNote, ...state.creditNotes],
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextCreditNoteSeqByFy: cnSeqResult.updated,
      nextVoucherSeqByFy: vchSeqResult.updated,
      nextMovementSeq: nextMovementSeq + addedRestoreMovCount,
      nextBatchSeq: nextBatchSeq + 1,
    },
  };
}
