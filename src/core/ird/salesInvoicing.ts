import {
  adToBs,
  getNepalFiscalYearFromBs,
} from '../bikramSambat';
import {
  assertBalancedJournal,
  assertFiniteAmount,
  assertFiscalYearOpen,
  computePartyBalances,
  roundPaisa,
} from '../doubleEntry';
import { applyStockCreditNoteRestoration, applyStockSaleDeduction } from '../inventoryEngine';
import {
  CreditNote,
  CreditNoteLine,
  InvoiceLine,
  JournalEntry,
  JournalLine,
  KoshLedgerState,
  PaymentChannel,
  ProformaQuotation,
  SplitPaymentBreakdown,
  TaxInvoice,
} from '../types';
import { appendAuditLog, nextSeq } from './auditAndSeq';


export interface CreateInvoiceLineInput {
  itemId?: string;
  itemCode: string;
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  discountAmount?: number;
  isVatExempt?: boolean;
}

export function calculateInvoiceLines(
  inputs: CreateInvoiceLineInput[],
  options?: { panOnly?: boolean }
): {
  lines: InvoiceLine[];
  grossAmount: number;
  discountAmount: number;
  taxableAmount: number;
  nonTaxableAmount: number;
  vatAmount: number;
  totalAmount: number;
} {
  if (!inputs.length) {
    throw new Error('Tax invoice requires at least one line item.');
  }

  let grossCents = 0;
  let discountCents = 0;
  let taxableCents = 0;
  let nonTaxableCents = 0;

  const lines: InvoiceLine[] = inputs.map((item, idx) => {
    assertFiniteAmount(item.quantity, `Quantity on line ${idx + 1}`);
    assertFiniteAmount(item.unitPrice, `Unit price on line ${idx + 1}`);
    assertFiniteAmount(item.discountAmount ?? 0, `Discount on line ${idx + 1}`);
    if (item.quantity <= 0 || item.unitPrice < 0) {
      throw new Error(`Invalid quantity or price on line ${idx + 1}.`);
    }
    const lineGrossCents = Math.round(item.quantity * item.unitPrice * 100);
    const lineDiscountCents = Math.round((item.discountAmount ?? 0) * 100);
    if (lineDiscountCents < 0 || lineDiscountCents > lineGrossCents) {
      throw new Error(`Invalid discount on line ${idx + 1}.`);
    }
    const netLineCents = lineGrossCents - lineDiscountCents;
    const isExempt = Boolean(options?.panOnly || item.isVatExempt);
    const lineVatCents = isExempt ? 0 : Math.round(netLineCents * 0.13);

    grossCents += lineGrossCents;
    discountCents += lineDiscountCents;
    if (isExempt) {
      nonTaxableCents += netLineCents;
    } else {
      taxableCents += netLineCents;
    }

    return {
      id: `LINE-${idx + 1}`,
      itemId: item.itemId,
      itemCode: item.itemCode.trim() || `ITEM-${idx + 1}`,
      description: item.description.trim(),
      unit: item.unit.trim() || 'Pcs',
      quantity: item.quantity,
      unitPrice: roundPaisa(item.unitPrice),
      discountAmount: lineDiscountCents / 100,
      isVatExempt: isExempt,
      taxableAmount: isExempt ? 0 : netLineCents / 100,
      vatAmount: lineVatCents / 100,
      lineTotal: (netLineCents + lineVatCents) / 100,
    };
  });

  // IRD calculates 13% VAT on aggregated taxable amount
  const totalVatCents = Math.round(taxableCents * 0.13);
  const grandTotalCents = taxableCents + nonTaxableCents + totalVatCents;

  return {
    lines,
    grossAmount: grossCents / 100,
    discountAmount: discountCents / 100,
    taxableAmount: taxableCents / 100,
    nonTaxableAmount: nonTaxableCents / 100,
    vatAmount: totalVatCents / 100,
    totalAmount: grandTotalCents / 100,
  };
}


export function issueTaxInvoice(
  state: KoshLedgerState,
  input: {
    dateAd: string;
    partyId: string;
    paymentMode: TaxInvoice['paymentMode'];
    paymentChannel?: PaymentChannel;
    paymentReferenceId?: string;
    splitBreakdown?: SplitPaymentBreakdown;
    lines: CreateInvoiceLineInput[];
    isOnline?: boolean;
    terminalId?: string;
    allowCreditLimitOverride?: boolean;
    timestampIso?: string;
  }
): { state: KoshLedgerState; invoice: TaxInvoice } {
  const party = state.parties.find((p) => p.id === input.partyId);
  if (!party) {
    throw new Error('Selected customer party does not exist.');
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const isPanOnly = state.company.isVatRegistered === false;
  const calc = calculateInvoiceLines(input.lines, { panOnly: isPanOnly });
  if (calc.totalAmount <= 0) {
    throw new Error('Invoice total must be greater than NPR 0.00.');
  }

  let splitParts: SplitPaymentBreakdown | undefined;
  if (input.paymentMode === 'SPLIT') {
    const sb = input.splitBreakdown;
    if (!sb) {
      throw new Error('Split payment requires a split breakdown (cash, bankQr, udharo).');
    }
    const cash = assertFiniteAmount(sb.cash, 'Split cash portion');
    const bankQr = assertFiniteAmount(sb.bankQr, 'Split bank/QR portion');
    const udharo = assertFiniteAmount(sb.udharo, 'Split udharo portion');
    if (cash < 0 || bankQr < 0 || udharo < 0) {
      throw new Error('Split payment portions cannot be negative.');
    }
    const splitSum = roundPaisa(cash + bankQr + udharo);
    if (Math.abs(splitSum - calc.totalAmount) > 0.01) {
      throw new Error(
        'Split breakdown must add up to the invoice total: split NPR ' + splitSum.toFixed(2) + ' vs total NPR ' + calc.totalAmount.toFixed(2) + '.'
      );
    }
    splitParts = { cash: roundPaisa(cash), bankQr: roundPaisa(bankQr), udharo: roundPaisa(udharo) };
  }

  const creditIncrease =
    input.paymentMode === 'SPLIT' && splitParts
      ? splitParts.udharo
      : calc.totalAmount;
  if ((input.paymentMode === 'UDHARO_CREDIT' || input.paymentMode === 'SPLIT') && party.creditLimitNpr > 0) {
    const currentBalance =
      computePartyBalances(
        [party],
        state.invoices,
        state.creditNotes,
        state.purchases,
        state.udharoSettlements,
        state.debitNotes ?? [],
        state.pdcCheques ?? [],
        state.advances ?? []
      )[0]?.receivableBalance ?? 0;
    const projectedBalance = roundPaisa(currentBalance + creditIncrease);
    if (projectedBalance > party.creditLimitNpr + 0.01) {
      if (state.company.blockOverCreditLimit) {
        throw new Error(
          `Credit limit blocked for ${party.name}: projected balance NPR ${projectedBalance.toFixed(2)} exceeds limit NPR ${party.creditLimitNpr.toFixed(2)}.`
        );
      }
      if (!input.allowCreditLimitOverride) {
        throw new Error(
          `[CREDIT_LIMIT_EXCEEDED] ${party.name} projected receivable NPR ${projectedBalance.toFixed(2)} exceeds credit limit NPR ${party.creditLimitNpr.toFixed(2)}.`
        );
      }
    }
  }

  const invSeqResult = nextSeq(state.nextInvoiceSeqByFy, fiscalYear);
  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);

  const cleanTerminal = (input.terminalId ?? state.company.terminalId ?? '').trim().toUpperCase();
  const billNo = cleanTerminal
    ? `${cleanTerminal}-INV-${fiscalYear}-${String(invSeqResult.seq).padStart(4, '0')}`
    : `INV-${fiscalYear}-${String(invSeqResult.seq).padStart(4, '0')}`;
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const stockResult = applyStockSaleDeduction(state.inventory, state.stockMovements, {
    lines: calc.lines,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    billNo,
  });

  const invoice: TaxInvoice = {
    id: `inv_${fiscalYear.replace('/', '_')}_${invSeqResult.seq}_${cleanTerminal || 'MAIN'}`,
    billNo,
    terminalId: cleanTerminal || undefined,
    fiscalYear,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    partyId: party.id,
    customerName: party.name,
    customerPan: party.panVatNo,
    paymentMode: input.paymentMode,
    ...(input.paymentChannel ? { paymentChannel: input.paymentChannel } : {}),
    ...(input.paymentReferenceId?.trim() ? { paymentReferenceId: input.paymentReferenceId.trim() } : {}),
    ...(input.paymentMode === 'BANK_QR' || (input.paymentMode === 'SPLIT' && (splitParts?.bankQr ?? 0) > 0)
      ? { paymentVerificationStatus: 'CAPTURED_LOCAL' as const }
      : {}),
    ...(isPanOnly ? { isPanOnlyBill: true } : {}),
    ...(splitParts ? { splitBreakdown: splitParts } : {}),
    lines: stockResult.lines,
    grossAmount: calc.grossAmount,
    discountAmount: calc.discountAmount,
    taxableAmount: calc.taxableAmount,
    nonTaxableAmount: calc.nonTaxableAmount,
    vatAmount: calc.vatAmount,
    totalAmount: calc.totalAmount,
    cogsAmount: stockResult.totalCogs,
    status: 'ISSUED',
    printCount: 0,
    cbmsStatus: 'PENDING_SYNC',
    enteredBy: state.company.operatorName,
    createdAtIso: nowIso,
  };

  const debitLines: JournalLine[] = [];
  if (input.paymentMode === 'SPLIT' && splitParts) {
    if (splitParts.cash > 0) {
      debitLines.push({
        accountCode: '1010',
        debit: splitParts.cash,
        credit: 0,
        partyId: party.id,
        narration: 'Bill ' + billNo + ' (cash portion)',
      });
    }
    if (splitParts.bankQr > 0) {
      debitLines.push({
        accountCode: '1020',
        debit: splitParts.bankQr,
        credit: 0,
        partyId: party.id,
        narration: 'Bill ' + billNo + ' (bank/QR portion)',
      });
    }
    if (splitParts.udharo > 0) {
      debitLines.push({
        accountCode: '1100',
        debit: splitParts.udharo,
        credit: 0,
        partyId: party.id,
        narration: 'Bill ' + billNo + ' (udharo portion)',
      });
    }
  } else {
    const debitAccount =
      input.paymentMode === 'CASH'
        ? '1010'
        : input.paymentMode === 'BANK_QR'
          ? '1020'
          : '1100';
    debitLines.push({
      accountCode: debitAccount,
      debit: calc.totalAmount,
      credit: 0,
      partyId: party.id,
      narration: `Bill ${billNo} (${input.paymentMode})`,
    });
  }

  const netSalesRevenue = roundPaisa(calc.taxableAmount + calc.nonTaxableAmount);
  const jLines: JournalLine[] = [
    ...debitLines,
    {
      accountCode: '4010',
      debit: 0,
      credit: netSalesRevenue,
      narration: `Sales revenue ${billNo}`,
    },
  ];
  if (calc.vatAmount > 0) {
    jLines.push({
      accountCode: '2100',
      debit: 0,
      credit: calc.vatAmount,
      narration: `13% Output VAT on ${billNo}`,
    });
  }
  if (stockResult.totalCogs > 0) {
    jLines.push(
      {
        accountCode: '5010',
        debit: stockResult.totalCogs,
        credit: 0,
        narration: `COGS (Weighted Avg) for ${billNo}`,
      },
      {
        accountCode: '1300',
        debit: 0,
        credit: stockResult.totalCogs,
        narration: `Inventory deduction for ${billNo}`,
      }
    );
  }
  assertBalancedJournal(jLines);

  const journal: JournalEntry = {
    id: `je_${voucherNo}`,
    voucherNo,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    fiscalYear,
    sourceType: 'TAX_INVOICE',
    sourceId: invoice.id,
    referenceNo: billNo,
    narration: `Tax Invoice ${billNo} to ${party.name}`,
    lines: jLines,
    createdAtIso: nowIso,
    createdBy: state.company.operatorName,
  };

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'CREATE_INVOICE',
    entityType: 'TAX_INVOICE',
    entityRef: billNo,
    actor: state.company.operatorName,
    summary: `Issued ${billNo} to ${party.name} for NPR ${calc.totalAmount.toFixed(2)} (${invoice.cbmsStatus})`,
    payloadSnapshot: JSON.stringify({
      billNo,
      party: party.name,
      pan: party.panVatNo,
      taxable: calc.taxableAmount,
      vat: calc.vatAmount,
      total: calc.totalAmount,
      cogs: stockResult.totalCogs,
    }),
  });

  return {
    invoice,
    state: {
      ...state,
      inventory: stockResult.inventory,
      stockMovements: stockResult.movements,
      invoices: [invoice, ...state.invoices],
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextInvoiceSeqByFy: invSeqResult.updated,
      nextVoucherSeqByFy: vchSeqResult.updated,
    },
  };
}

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
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const priorCns = state.creditNotes.filter((cn) => cn.originalInvoiceId === original.id);
  const remainingByLine = getInvoiceRemainingLineQuantities(original, state.creditNotes);

  const cnLines: CreditNoteLine[] = [];
  let taxableCents = 0;
  let nonTaxableCents = 0;
  let cogsReversedCents = 0;
  let isPartial = false;

  for (const origLine of original.lines) {
    const remainingQty = remainingByLine[origLine.id] ?? 0;
    const requestedQty = input.returnQuantities
      ? assertFiniteAmount(roundPaisa(input.returnQuantities[origLine.id] ?? 0), `Return quantity for ${origLine.description}`)
      : remainingQty;

    if (requestedQty < 0 || requestedQty > remainingQty + 0.0001) {      throw new Error(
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

    let netLineCents: number;
    let discAmount: number;
    if (isReturningAllRemaining && priorCns.length === 0) {
      discAmount = origLine.discountAmount;
      netLineCents = Math.round(
        (origLine.isVatExempt ? origLine.lineTotal : origLine.taxableAmount) * 100
      );
    } else {
      discAmount = roundPaisa(origLine.discountAmount * ratio);
      const gross = roundPaisa(requestedQty * origLine.unitPrice);
      netLineCents = Math.round((gross - discAmount) * 100);
    }

    const vatAmount = origLine.isVatExempt ? 0 : roundPaisa((netLineCents / 100) * 0.13);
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

    if (origLine.isVatExempt) {
      nonTaxableCents += netLineCents;
    } else {
      taxableCents += netLineCents;
    }
    cogsReversedCents += Math.round(lineCogsRestored * 100);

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
      taxableAmount: origLine.isVatExempt ? 0 : netLineCents / 100,
      vatAmount,
      lineTotal: roundPaisa(netLineCents / 100 + vatAmount),
      cogsRestored: lineCogsRestored,
    });
  }

  if (cnLines.length === 0) {
    throw new Error('Select at least one item quantity greater than 0 to issue a Credit Note.');
  }

  if (priorCns.length > 0) {
    isPartial = true; // Multiple partial credit notes against one invoice
  }

  // Exact full invoice match if 1st CN and returning all lines
  const allLinesReturnedNow = original.lines.every(
    (l) => Math.abs((remainingByLine[l.id] ?? 0) - (cnLines.find((c) => c.originalLineId === l.id)?.quantity ?? 0)) < 0.0001
  );

  const taxableAmount =
    allLinesReturnedNow && priorCns.length === 0 ? original.taxableAmount : taxableCents / 100;
  const nonTaxableAmount =
    allLinesReturnedNow && priorCns.length === 0 ? original.nonTaxableAmount : nonTaxableCents / 100;
  const vatAmount =
    allLinesReturnedNow && priorCns.length === 0
      ? original.vatAmount
      : roundPaisa(taxableAmount * 0.13);
  const totalAmount =
    allLinesReturnedNow && priorCns.length === 0
      ? original.totalAmount
      : roundPaisa(taxableAmount + nonTaxableAmount + vatAmount);

  const cnSeqResult = nextSeq(state.nextCreditNoteSeqByFy, fiscalYear);
  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const creditNoteNo = `CN-${fiscalYear}-${String(cnSeqResult.seq).padStart(4, '0')}`;
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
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
  });

  const cogsToReverse =
    cogsReversedCents > 0 ? cogsReversedCents / 100 : restoreResult.reversedCogs;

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
    totalAmount,
    cogsReversed: cogsToReverse,
    cbmsStatus: 'PENDING_SYNC',
    enteredBy: state.company.operatorName,
    createdAtIso: nowIso,
  };

  const refundAccount =
    original.paymentMode === 'CASH'
      ? '1010'
      : original.paymentMode === 'BANK_QR'
        ? '1020'
        : '1100';

  const netReturnAmount = roundPaisa(taxableAmount + nonTaxableAmount);
  const jLines: JournalLine[] = [
    {
      accountCode: '4020',
      debit: netReturnAmount,
      credit: 0,
      narration: `Sales return reversing ${original.billNo}`,
    },
    {
      accountCode: refundAccount,
      debit: 0,
      credit: totalAmount,
      partyId: original.partyId,
      narration: `Credit Note ${creditNoteNo} settlement`,
    },
  ];
  if (vatAmount > 0) {
    jLines.push({
      accountCode: '2100',
      debit: vatAmount,
      credit: 0,
      narration: `Reversal of 13% Output VAT on ${original.billNo}`,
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
      inventory: restoreResult.inventory,
      stockMovements: restoreResult.movements,
      invoices: updatedInvoices,
      creditNotes: [creditNote, ...state.creditNotes],
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextCreditNoteSeqByFy: cnSeqResult.updated,
      nextVoucherSeqByFy: vchSeqResult.updated,
    },
  };
}

export function getInvoicePrintLabel(printCount: number, isPanOnly = false): string {
  if (isPanOnly) {
    if (printCount <= 1) return 'ORIGINAL PAN INVOICE';
    return `COPY OF ORIGINAL PAN INVOICE - ${printCount - 1}`;
  }
  if (printCount <= 1) return 'ORIGINAL TAX INVOICE';
  return `COPY OF ORIGINAL - ${printCount - 1}`;
}

export function recordInvoicePrint(
  state: KoshLedgerState,
  invoiceId: string,
  timestampIso?: string
): { state: KoshLedgerState; invoice: TaxInvoice; printLabel: string } {
  const existing = state.invoices.find((i) => i.id === invoiceId);
  if (!existing) {
    throw new Error('Invoice not found.');
  }
  const nowIso = timestampIso ?? new Date().toISOString();
  const nextCount = existing.printCount + 1;
  const printLabel = getInvoicePrintLabel(nextCount);

  const updatedInvoice: TaxInvoice = {
    ...existing,
    printCount: nextCount,
    lastPrintedIso: nowIso,
  };

  const todayBs = adToBs(nowIso.slice(0, 10)).formatted;
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: todayBs,
    action: 'REPRINT_INVOICE',
    entityType: 'TAX_INVOICE',
    entityRef: existing.billNo,
    actor: state.company.operatorName,
    summary: `Printed ${existing.billNo} (${printLabel})`,
    payloadSnapshot: JSON.stringify({ billNo: existing.billNo, printCount: nextCount, printLabel }),
  });

  return {
    invoice: updatedInvoice,
    printLabel,
    state: {
      ...state,
      invoices: state.invoices.map((i) => (i.id === invoiceId ? updatedInvoice : i)),
      auditLogs,
    },
  };
}


export function createQuotation(
  state: KoshLedgerState,
  input: {
    dateAd: string;
    validUntilAd?: string;
    partyId: string;
    lines: CreateInvoiceLineInput[];
    note?: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; quotation: ProformaQuotation } {
  const party = state.parties.find((p) => p.id === input.partyId);
  if (!party) {
    throw new Error('Selected customer party does not exist.');
  }
  const bsParts = adToBs(input.dateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const calc = calculateInvoiceLines(input.lines);
  if (calc.totalAmount <= 0) {
    throw new Error('Quotation total must be greater than NPR 0.00.');
  }

  const qtSeqResult = nextSeq(state.nextQuotationSeqByFy ?? {}, fiscalYear);
  const quotationNo = `QT-${fiscalYear}-${String(qtSeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const validUntilBs = input.validUntilAd ? adToBs(input.validUntilAd).formatted : undefined;

  const quotation: ProformaQuotation = {
    id: `qt_${fiscalYear.replace('/', '_')}_${qtSeqResult.seq}`,
    quotationNo,
    fiscalYear,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    ...(input.validUntilAd ? { validUntilAd: input.validUntilAd, validUntilBs } : {}),
    partyId: party.id,
    customerName: party.name,
    customerPan: party.panVatNo,
    lines: calc.lines,
    grossAmount: calc.grossAmount,
    discountAmount: calc.discountAmount,
    taxableAmount: calc.taxableAmount,
    nonTaxableAmount: calc.nonTaxableAmount,
    vatAmount: calc.vatAmount,
    totalAmount: calc.totalAmount,
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    status: 'OPEN',
    enteredBy: state.company.operatorName,
    createdAtIso: nowIso,
  };

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'CREATE_QUOTATION',
    entityType: 'QUOTATION',
    entityRef: quotationNo,
    actor: state.company.operatorName,
    summary: `Created Proforma Quotation ${quotationNo} for ${party.name} (NPR ${calc.totalAmount.toFixed(2)}, non-posting estimate)`,
    payloadSnapshot: JSON.stringify({
      quotationNo,
      partyId: party.id,
      totalAmount: calc.totalAmount,
      lineCount: calc.lines.length,
    }),
  });

  return {
    quotation,
    state: {
      ...state,
      quotations: [quotation, ...(state.quotations ?? [])],
      nextQuotationSeqByFy: qtSeqResult.updated,
      auditLogs,
    },
  };
}

export function convertQuotationToInvoice(
  state: KoshLedgerState,
  input: {
    quotationId: string;
    dateAd?: string;
    paymentMode: TaxInvoice['paymentMode'];
    isOnline?: boolean;
    terminalId?: string;
    allowCreditLimitOverride?: boolean;
    timestampIso?: string;
  }
): { state: KoshLedgerState; invoice: TaxInvoice; quotation: ProformaQuotation } {
  const existingQt = (state.quotations ?? []).find((q) => q.id === input.quotationId);
  if (!existingQt) {
    throw new Error('Quotation not found.');
  }
  if (existingQt.status !== 'OPEN') {
    throw new Error(
      `Quotation ${existingQt.quotationNo} is already ${existingQt.status.toLowerCase()} and cannot be converted again.`
    );
  }

  const nowIso = input.timestampIso ?? new Date().toISOString();
  const issueDateAd = input.dateAd || state.company.activeDateAd || existingQt.dateAd;
  const lineInputs: CreateInvoiceLineInput[] = existingQt.lines.map((l) => ({
    itemId: l.itemId,
    itemCode: l.itemCode,
    description: l.description,
    unit: l.unit,
    quantity: l.quantity,
    unitPrice: l.unitPrice,
    discountAmount: l.discountAmount,
    isVatExempt: l.isVatExempt,
  }));

  const invRes = issueTaxInvoice(state, {
    dateAd: issueDateAd,
    partyId: existingQt.partyId,
    paymentMode: input.paymentMode,
    lines: lineInputs,
    isOnline: input.isOnline,
    terminalId: input.terminalId,
    allowCreditLimitOverride: input.allowCreditLimitOverride,
    timestampIso: nowIso,
  });

  const updatedQuote: ProformaQuotation = {
    ...existingQt,
    status: 'CONVERTED',
    convertedInvoiceId: invRes.invoice.id,
    convertedBillNo: invRes.invoice.billNo,
    convertedAtIso: nowIso,
  };

  const auditLogs = appendAuditLog(invRes.state.auditLogs, {
    timestampIso: nowIso,
    dateBs: invRes.invoice.dateBs,
    action: 'CONVERT_QUOTATION',
    entityType: 'QUOTATION',
    entityRef: existingQt.quotationNo,
    actor: state.company.operatorName,
    summary: `Converted Quotation ${existingQt.quotationNo} into Tax Invoice ${invRes.invoice.billNo} (${input.paymentMode})`,
    payloadSnapshot: JSON.stringify({
      quotationNo: existingQt.quotationNo,
      billNo: invRes.invoice.billNo,
      paymentMode: input.paymentMode,
      totalAmount: invRes.invoice.totalAmount,
    }),
  });

  return {
    invoice: invRes.invoice,
    quotation: updatedQuote,
    state: {
      ...invRes.state,
      quotations: (invRes.state.quotations ?? []).map((q) => (q.id === existingQt.id ? updatedQuote : q)),
      auditLogs,
    },
  };
}

export function cancelQuotation(
  state: KoshLedgerState,
  quotationId: string,
  timestampIso?: string
): { state: KoshLedgerState; quotation: ProformaQuotation } {
  const existingQt = (state.quotations ?? []).find((q) => q.id === quotationId);
  if (!existingQt) {
    throw new Error('Quotation not found.');
  }
  if (existingQt.status !== 'OPEN') {
    throw new Error(`Only OPEN quotations can be cancelled.`);
  }
  const nowIso = timestampIso ?? new Date().toISOString();
  const dateBs = adToBs(state.company.activeDateAd ?? nowIso.slice(0, 10)).formatted;
  const updatedQuote: ProformaQuotation = {
    ...existingQt,
    status: 'CANCELLED',
  };
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs,
    action: 'CANCEL_QUOTATION',
    entityType: 'QUOTATION',
    entityRef: existingQt.quotationNo,
    actor: state.company.operatorName,
    summary: `Cancelled open quotation ${existingQt.quotationNo} (${existingQt.customerName})`,
    payloadSnapshot: JSON.stringify({ quotationNo: existingQt.quotationNo }),
  });

  return {
    quotation: updatedQuote,
    state: {
      ...state,
      quotations: (state.quotations ?? []).map((q) => (q.id === quotationId ? updatedQuote : q)),
      auditLogs,
    },
  };
}


