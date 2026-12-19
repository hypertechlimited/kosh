)import {
  adToBs,
  formatBsForCbms,
  formatFyForCbms,
  getNepalFiscalYearFromBs,
  getTdsDueDateBs,
} from './bikramSambat';
import {
  assertBalancedJournal,
  assertFiniteAmount,
  assertFiscalYearOpen,
  calculateTdsBreakdown,
  roundPaisa,
} from './doubleEntry';
import { sha256Hex } from './hash';
import type { CbmsAck } from './cbmsQueue';
import { IMPORT_LIMITS, safeJsonParse } from './security';
import {
  applyStockAdjustment,
  applyStockCreditNoteRestoration,
  applyStockDebitNoteOut,
  applyStockPurchase,
  applyStockSaleDeduction,
} from './inventoryEngine';
import {
  Account,
  AuditAction,
  AuditLogEntry,
  CbmPayloadPreview,
  CompanyProfile,
  CreditNote,
  CreditNoteLine,
  InventoryItem,
  InvoiceLine,
  JournalEntry,
  JournalLine,
  KoshLedgerState,
  MaterializedViewRow,
  Party,
  ProformaQuotation,
  PurchaseBill,
  PurchaseDebitNote,
  SplitPaymentBreakdown,
  TaxInvoice,
  TdsCategoryCode,
  UdharoSettlement,
} from './types';
import {
  computeBalanceSheet,
  computePartyBalances,
  computeTrialBalance,
  DEFAULT_NEPAL_ACCOUNTS,
} from './doubleEntry';

const GENESIS_HASH = '0000000000000000000000000000000000000000000000000000000000000000';

export function computeAuditHash(params: {
  seq: number;
  timestampIso: string;
  action: AuditAction;
  entityRef: string;
  actor: string;
  payloadSnapshot: string;
  prevHash: string;
}): string {
  const canonical = [
    params.seq,
    params.timestampIso,
    params.action,
    params.entityRef,
    params.actor,
    params.payloadSnapshot,
    params.prevHash,
  ].join('|');
  return sha256Hex(canonical);
}

export function appendAuditLog(
  logs: AuditLogEntry[],
  params: {
    timestampIso: string;
    dateBs: string;
    action: AuditAction;
    entityType: AuditLogEntry['entityType'];
    entityRef: string;
    actor: string;
    summary: string;
    payloadSnapshot: string;
  }
): AuditLogEntry[] {
  const seq = logs.length + 1;
  const prevHash = logs.length > 0 ? logs[logs.length - 1].entryHash : GENESIS_HASH;
  const entryHash = computeAuditHash({
    seq,
    timestampIso: params.timestampIso,
    action: params.action,
    entityRef: params.entityRef,
    actor: params.actor,
    payloadSnapshot: params.payloadSnapshot,
    prevHash,
  });

  const entry: AuditLogEntry = {
    seq,
    id: `AUD-${String(seq).padStart(5, '0')}`,
    timestampIso: params.timestampIso,
    dateBs: params.dateBs,
    action: params.action,
    entityType: params.entityType,
    entityRef: params.entityRef,
    actor: params.actor,
    summary: params.summary,
    payloadSnapshot: params.payloadSnapshot,
    prevHash,
    entryHash,
  };

  return [...logs, entry];
}

export function verifyAuditChain(logs: AuditLogEntry[]): {
  valid: boolean;
  checkedCount: number;
  brokenAtSeq?: number;
} {
  let expectedPrev = GENESIS_HASH;
  for (let i = 0; i < logs.length; i++) {
    const entry = logs[i];
    if (entry.seq !== i + 1 || entry.prevHash !== expectedPrev) {
      return { valid: false, checkedCount: i, brokenAtSeq: entry.seq };
    }
    const recomputed = computeAuditHash({
      seq: entry.seq,
      timestampIso: entry.timestampIso,
      action: entry.action,
      entityRef: entry.entityRef,
      actor: entry.actor,
      payloadSnapshot: entry.payloadSnapshot,
      prevHash: entry.prevHash,
    });
    if (recomputed !== entry.entryHash) {
      return { valid: false, checkedCount: i, brokenAtSeq: entry.seq };
    }
    expectedPrev = entry.entryHash;
  }
  return { valid: true, checkedCount: logs.length };
}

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

export function calculateInvoiceLines(inputs: CreateInvoiceLineInput[]): {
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
    const isExempt = Boolean(item.isVatExempt);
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

export function nextSeq(
  map: Record<string, number> | undefined,
  fy: string,
  fallbackNext = 1
): { seq: number; updated: Record<string, number> } {
  const safeMap = map ?? {};
  const seq = safeMap[fy] ?? Math.max(1, fallbackNext);
  return {
    seq,
    updated: { ...safeMap, [fy]: seq + 1 },
  };
}

export function issueTaxInvoice(
  state: KoshLedgerState,
  input: {
    dateAd: string;
    partyId: string;
    paymentMode: TaxInvoice['paymentMode'];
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
  const calc = calculateInvoiceLines(input.lines);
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
        state.debitNotes ?? []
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

export function getInvoicePrintLabel(printCount: number): string {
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

export function applyCbmsAcks(
  state: KoshLedgerState,
  acks: CbmsAck[],
  timestampIso?: string
): { state: KoshLedgerState; appliedCount: number } {
  if (acks.length === 0) {
    return { state, appliedCount: 0 };
  }
  const nowIso = timestampIso ?? new Date().toISOString();
  const invoiceAcks = new Map(
    acks.filter((a) => a.docType === 'INVOICE').map((a) => [a.docNo, a])
  );
  const creditNoteAcks = new Map(
    acks.filter((a) => a.docType === 'CREDIT_NOTE').map((a) => [a.docNo, a])
  );
  let appliedCount = 0;

  const updatedInvoices = state.invoices.map((i) => {
    const ack = invoiceAcks.get(i.billNo);
    if (ack && i.cbmsStatus === 'PENDING_SYNC') {
      appliedCount += 1;
      return {
        ...i,
        cbmsStatus: 'SYNCED' as const,
        cbmsAckId: ack.ackId,
        cbmsSyncedAtIso: ack.syncedAtIso,
      };
    }
    return i;
  });

  const updatedCns = state.creditNotes.map((c) => {
    const ack = creditNoteAcks.get(c.creditNoteNo);
    if (ack && c.cbmsStatus === 'PENDING_SYNC') {
      appliedCount += 1;
      return {
        ...c,
        cbmsStatus: 'SYNCED' as const,
        cbmsAckId: ack.ackId,
        cbmsSyncedAtIso: ack.syncedAtIso,
      };
    }
    return c;
  });

  const dateBs = adToBs(nowIso.slice(0, 10)).formatted;
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs,
    action: 'SYNC_CBMS',
    entityType: 'CBMS',
    entityRef: `BATCH-${appliedCount}`,
    actor: state.company.operatorName,
    summary: `Recorded ${appliedCount} IRD CBMS acknowledgement(s)`,
    payloadSnapshot: JSON.stringify({
      acks: acks.map((a) => ({ docType: a.docType, docNo: a.docNo, ackId: a.ackId })),
    }),
  });

  return {
    appliedCount,
    state: {
      ...state,
      invoices: updatedInvoices,
      creditNotes: updatedCns,
      auditLogs,
    },
  };
}

export function buildCbmsPayload(
  state: KoshLedgerState,
  doc: { type: 'INVOICE'; invoice: TaxInvoice } | { type: 'CREDIT_NOTE'; creditNote: CreditNote }
): CbmPayloadPreview {
  if (doc.type === 'INVOICE') {
    const inv = doc.invoice;
    return {
      username: `cbms_${state.company.panVatNo}`,
      password: '********',
      seller_pan: state.company.panVatNo,
      buyer_pan: inv.customerPan || '',
      buyer_name: inv.customerName,
      fiscal_year: formatFyForCbms(inv.fiscalYear),
      invoice_number: inv.billNo,
      invoice_date: formatBsForCbms(inv.dateBs),
      total_sales: inv.totalAmount,
      taxable_sales_vat: inv.taxableAmount,
      vat: inv.vatAmount,
      excisable_amount: 0,
      excise: 0,
      taxable_sales_hst: 0,
      hst: 0,
      amount_for_esf: 0,
      esf: 0,
      export_sales: 0,
      tax_exempted_sales: inv.nonTaxableAmount,
      isrealtime: inv.cbmsStatus === 'SYNCED',
      datetimeClient: inv.createdAtIso,
    };
  }

  const cn = doc.creditNote;
  return {
    username: `cbms_${state.company.panVatNo}`,
    password: '********',
    seller_pan: state.company.panVatNo,
    buyer_pan: cn.customerPan || '',
    buyer_name: cn.customerName,
    fiscal_year: formatFyForCbms(cn.fiscalYear),
    invoice_number: cn.creditNoteNo,
    invoice_date: formatBsForCbms(cn.dateBs),
    total_sales: -cn.totalAmount,
    taxable_sales_vat: -cn.taxableAmount,
    vat: -cn.vatAmount,
    excisable_amount: 0,
    excise: 0,
    taxable_sales_hst: 0,
    hst: 0,
    amount_for_esf: 0,
    esf: 0,
    export_sales: 0,
    tax_exempted_sales: -cn.nonTaxableAmount,
    isrealtime: cn.cbmsStatus === 'SYNCED',
    datetimeClient: cn.createdAtIso,
  };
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
  assertFiniteAmount(input.baseAmount, 'Purchase base amount');
  if (input.baseAmount <= 0) {
    throw new Error('Purchase base amount must be greater than 0.');
  }
  if (input.landedCostAmount !== undefined) {
    assertFiniteAmount(input.landedCostAmount, 'Purchase landed cost');
  }
  if (input.inventoryQty !== undefined) {
    assertFiniteAmount(input.inventoryQty, 'Purchase inventory quantity');
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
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
    baseAmount: input.baseAmount,
    hasVatInvoice: input.hasVatInvoice,
    tdsCategory: input.tdsCategory,
  });

  const landedCost =
    input.inventoryItemId && input.landedCostAmount && input.landedCostAmount > 0
      ? roundPaisa(input.landedCostAmount)
      : 0;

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
  let storedBaseQty = input.inventoryQty;
  const debitAccountCode = input.inventoryItemId ? '1300' : input.expenseAccountCode;
  const totalInventoryCapitalized = roundPaisa(breakdown.baseAmount + landedCost);

  if (input.inventoryItemId && input.inventoryQty && input.inventoryQty > 0) {
    const stockRes = applyStockPurchase(state.inventory, state.stockMovements, {
      itemId: input.inventoryItemId,
      qty: input.inventoryQty,
      unit: input.purchaseUnit,
      totalPurchaseCost: totalInventoryCapitalized,
      dateAd: input.dateAd,
      dateBs: bsParts.formatted,
      referenceNo: billRefNo,
      batchNo: input.batchNo,
      expiryDateAd: input.expiryDateAd,
    });
    nextInventory = stockRes.inventory;
    nextMovements = stockRes.movements;
    storedBaseQty = stockRes.baseQty;
  }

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
    expenseAccountCode: debitAccountCode,
    inventoryItemId: input.inventoryItemId,
    inventoryQty: storedBaseQty,
    landedCostAmount: landedCost > 0 ? landedCost : undefined,
    baseAmount: breakdown.baseAmount,
    vatAmount: breakdown.vatAmount,
    grossAmount: breakdown.grossAmount,
    tdsCategory: input.tdsCategory,
    tdsRatePercent: breakdown.tdsRatePercent,
    tdsAmount: breakdown.tdsAmount,
    netPayable: breakdown.netPayable,
    tdsDueDateBs,
    paymentStatus: input.paymentStatus,
    tdsDeposited: breakdown.tdsAmount === 0,
    enteredBy: state.company.operatorName,
    createdAtIso: nowIso,
  };

  const creditAcc = input.paymentStatus === 'PAID' ? '1020' : '2010';
  const jLines: JournalLine[] = [
    {
      accountCode: debitAccountCode,
      debit: input.inventoryItemId ? totalInventoryCapitalized : breakdown.baseAmount,
      credit: 0,
      narration: input.inventoryItemId
        ? landedCost > 0
          ? `Inventory Restock ${billRefNo} + Landed Cost`
          : `Inventory Restock ${billRefNo}`
        : `Expense / Purchase ${billRefNo}`,
    },
    {
      accountCode: creditAcc,
      debit: 0,
      credit: breakdown.netPayable,
      partyId: party.id,
      narration: `Net payable to ${party.name}`,
    },
  ];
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
      accountCode: '1020',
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
    },
  };
}

export function issuePurchaseDebitNote(
  state: KoshLedgerState,
  input: {
    originalPurchaseId: string;
    dateAd: string;
    returnBaseAmount: number;
    inventoryQtyReturned?: number;
    reasonDetail: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; debitNote: PurchaseDebitNote } {
  const purchase = state.purchases.find((p) => p.id === input.originalPurchaseId);
  if (!purchase) throw new Error('Original purchase bill not found.');
  if (!input.reasonDetail.trim()) {
    throw new Error('Mandatory reason description is required for Purchase Debit Note.');
  }

  const returnBase = roundPaisa(input.returnBaseAmount);
  if (returnBase <= 0) {
    throw new Error('Debit Note return amount must be greater than NPR 0.00.');
  }
  const alreadyReturned = purchase.returnedAmount ?? 0;
  const maxRemainingBase = roundPaisa(purchase.baseAmount - alreadyReturned);
  if (returnBase > maxRemainingBase + 0.01) {
    throw new Error(
      `Return base NPR ${returnBase.toFixed(2)} exceeds remaining returnable amount NPR ${maxRemainingBase.toFixed(2)}.`
    );
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const dnSeqResult = nextSeq(state.nextDebitNoteSeqByFy ?? {}, fiscalYear);
  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const debitNoteNo = `DN-${fiscalYear}-${String(dnSeqResult.seq).padStart(4, '0')}`;
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();

  const returnVat = purchase.vatAmount > 0 ? roundPaisa(returnBase * 0.13) : 0;
  const totalAmount = roundPaisa(returnBase + returnVat);

  const remainingTdsOnBill = roundPaisa(Math.max(0, purchase.tdsAmount - (purchase.tdsReversedAmount ?? 0)));
  const isReturningFullRemainingBase = Math.abs(returnBase - maxRemainingBase) < 0.01;
  let reversedTdsAmount = 0;
  let tdsCreditAdjustmentNote: string | undefined;

  if (!purchase.tdsDeposited && remainingTdsOnBill > 0 && purchase.tdsRatePercent > 0) {
    reversedTdsAmount = isReturningFullRemainingBase
      ? remainingTdsOnBill
      : Math.min(remainingTdsOnBill, roundPaisa(returnBase * (purchase.tdsRatePercent / 100)));
  } else if (purchase.tdsDeposited && purchase.tdsAmount > 0) {
    tdsCreditAdjustmentNote =
      'Original TDS already deposited to IRD; claim withheld tax credit adjustment in annual return.';
  }

  const netPayableReversed = roundPaisa(totalAmount - reversedTdsAmount);

  let nextInventory = state.inventory;
  let nextMovements = state.stockMovements;
  const jLines: JournalLine[] = [
    {
      accountCode: purchase.paymentStatus === 'PAID' ? '1020' : '2010',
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

  if (purchase.inventoryItemId && input.inventoryQtyReturned && input.inventoryQtyReturned > 0) {
    const stockRes = applyStockDebitNoteOut(state.inventory, state.stockMovements, {
      itemId: purchase.inventoryItemId,
      qty: input.inventoryQtyReturned,
      dateAd: input.dateAd,
      dateBs: bsParts.formatted,
      debitNoteNo,
    });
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
    inventoryItemId: purchase.inventoryItemId,
    inventoryQtyReturned: input.inventoryQtyReturned,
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
    const nextReversedTds = roundPaisa((p.tdsReversedAmount ?? 0) + reversedTdsAmount);
    const remainingPendingTds = roundPaisa(p.tdsAmount - nextReversedTds);
    return {
      ...p,
      returnedAmount: roundPaisa((p.returnedAmount ?? 0) + returnBase),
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
    },
  };
}

export function postStockAdjustment(
  state: KoshLedgerState,
  input: {
    itemId: string;
    direction: 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT';
    qty: number;
    dateAd: string;
    reasonDetail: string;
    batchNo?: string;
    unitCostOverride?: number;
    timestampIso?: string;
  }
): { state: KoshLedgerState; adjustmentValue: number } {
  if (!input.reasonDetail.trim()) {
    throw new Error('Mandatory reason is required for stock adjustments.');
  }
  const bsParts = adToBs(input.dateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
  assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
  const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
  const adjSeqResult = nextSeq(state.nextStockAdjSeqByFy, fiscalYear);
  const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
  const adjRef = `ADJ-${fiscalYear}-${String(adjSeqResult.seq).padStart(4, '0')}`;
  const nowIso = input.timestampIso ?? new Date().toISOString();

  const adjResult = applyStockAdjustment(state.inventory, state.stockMovements, {
    itemId: input.itemId,
    direction: input.direction,
    qty: input.qty,
    unitCostOverride: input.unitCostOverride,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    referenceNo: adjRef,
    batchNo: input.batchNo,
  });

  const item = state.inventory.find((i) => i.id === input.itemId);
  const jLines: JournalLine[] =
    input.direction === 'ADJUSTMENT_OUT'
      ? [
          {
            accountCode: '5060',
            debit: adjResult.adjustmentValue,
            credit: 0,
            narration: `Shrinkage/Write-off ${item?.sku ?? ''}: ${input.reasonDetail}`,
          },
          {
            accountCode: '1300',
            debit: 0,
            credit: adjResult.adjustmentValue,
            narration: `Inventory reduced (${adjRef})`,
          },
        ]
      : [
          {
            accountCode: '1300',
            debit: adjResult.adjustmentValue,
            credit: 0,
            narration: `Physical count surplus ${item?.sku ?? ''} (${adjRef})`,
          },
          {
            accountCode: '5060',
            debit: 0,
            credit: adjResult.adjustmentValue,
            narration: `Shrinkage/Count recovery: ${input.reasonDetail}`,
          },
        ];

  if (adjResult.adjustmentValue > 0) {
    assertBalancedJournal(jLines);
  }

  const journalEntries =
    adjResult.adjustmentValue > 0
      ? [
          {
            id: `je_${voucherNo}`,
            voucherNo,
            dateAd: input.dateAd,
            dateBs: bsParts.formatted,
            fiscalYear,
            sourceType: 'STOCK_ADJUSTMENT' as const,
            sourceId: adjRef,
            narration: `Stock ${input.direction === 'ADJUSTMENT_OUT' ? 'Shrinkage/Write-off' : 'Surplus'} ${item?.name ?? ''}: ${input.reasonDetail}`,
            lines: jLines,
            createdAtIso: nowIso,
            createdBy: state.company.operatorName,
          },
          ...state.journalEntries,
        ]
      : state.journalEntries;

  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'STOCK_ADJUSTMENT',
    entityType: 'INVENTORY',
    entityRef: adjRef,
    actor: state.company.operatorName,
    summary: `${input.direction === 'ADJUSTMENT_OUT' ? 'Wrote off' : 'Added surplus'} ${input.qty} ${item?.unit ?? 'units'} of ${item?.sku ?? 'SKU'} (NPR ${adjResult.adjustmentValue.toFixed(2)})`,
    payloadSnapshot: JSON.stringify({
      adjRef,
      sku: item?.sku,
      direction: input.direction,
      qty: input.qty,
      value: adjResult.adjustmentValue,
      reason: input.reasonDetail,
    }),
  });

  return {
    adjustmentValue: adjResult.adjustmentValue,
    state: {
      ...state,
      inventory: adjResult.inventory,
      stockMovements: adjResult.movements,
      journalEntries,
      auditLogs,
      nextStockAdjSeqByFy: adjSeqResult.updated,
      nextVoucherSeqByFy: vchSeqResult.updated,
    },
  };
}

export function addInventorySku(
  state: KoshLedgerState,
  input: {
    sku: string;
    barcode?: string;
    name: string;
    unit: string;
    altUnit?: string;
    conversionFactor?: number;
    reorderLevel: number;
    sellingPrice: number;
    isVatExempt: boolean;
    initialCost?: number;
    initialQty?: number;
    timestampIso?: string;
  }
): { state: KoshLedgerState; item: InventoryItem } {
  const cleanSku = input.sku.trim().toUpperCase();
  const cleanBarcode = input.barcode?.trim();
  const cleanName = input.name.trim();
  if (!cleanSku || !cleanName) {
    throw new Error('SKU code and product name are required.');
  }
  if (state.inventory.some((i) => i.sku.toUpperCase() === cleanSku)) {
    throw new Error(`SKU ${cleanSku} already exists.`);
  }
  if (
    cleanBarcode &&
    state.inventory.some((i) => i.barcode && i.barcode.trim().toLowerCase() === cleanBarcode.toLowerCase())
  ) {
    throw new Error(`Barcode ${cleanBarcode} is already assigned to another item.`);
  }
  if (input.sellingPrice <= 0) {
    throw new Error('Selling price must be greater than NPR 0.');
  }

  const nowIso = input.timestampIso ?? new Date().toISOString();
  const activeDateAd = state.company.activeDateAd ?? nowIso.slice(0, 10);
  const activeBsParts = adToBs(activeDateAd);
  const fiscalYear = getNepalFiscalYearFromBs(activeBsParts.formatted);
  const cleanAltUnit = input.altUnit?.trim();
  const factor = input.conversionFactor && input.conversionFactor > 1 ? input.conversionFactor : undefined;

  const openingQty = input.initialQty && input.initialQty > 0 ? roundPaisa(input.initialQty) : 0;
  const openingCost = input.initialCost && input.initialCost > 0 ? roundPaisa(input.initialCost) : 0;
  if (openingQty > 0 && openingCost <= 0) {
    throw new Error('Opening stock quantity requires a positive opening unit cost for GL 1300 valuation.');
  }

  const openingValue = roundPaisa(openingQty * openingCost);
  const itemId = `sku_${cleanSku.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const item: InventoryItem = {
    id: itemId,
    sku: cleanSku,
    ...(cleanBarcode ? { barcode: cleanBarcode } : {}),
    name: cleanName,
    unit: input.unit.trim() || 'Pcs',
    ...(cleanAltUnit && factor ? { altUnit: cleanAltUnit, conversionFactor: factor } : {}),
    stockQty: openingQty,
    reorderLevel: Math.max(0, input.reorderLevel),
    weightedAvgCost: openingCost,
    sellingPrice: roundPaisa(input.sellingPrice),
    isVatExempt: input.isVatExempt,
    ...(openingQty > 0
      ? {
          batches: [
            {
              id: `batch_open_${itemId}`,
              batchNo: 'OPENING',
              qty: openingQty,
              unitCost: openingCost,
            },
          ],
        }
      : {}),
  };

  let nextMovements = state.stockMovements;
  let nextJournals = state.journalEntries;
  let nextVoucherMap = state.nextVoucherSeqByFy;

  if (openingQty > 0 && openingValue > 0) {
    assertFiscalYearOpen(state.closedFiscalYears, fiscalYear);
    const vchSeqResult = nextSeq(state.nextVoucherSeqByFy, fiscalYear);
    const voucherNo = `JV-${fiscalYear}-${String(vchSeqResult.seq).padStart(4, '0')}`;
    nextVoucherMap = vchSeqResult.updated;

    nextMovements = [
      {
        id: `mov_open_${itemId}`,
        dateAd: activeDateAd,
        dateBs: activeBsParts.formatted,
        itemId,
        sku: cleanSku,
        itemName: cleanName,
        movementType: 'OPENING',
        qtyDelta: openingQty,
        unitCost: openingCost,
        totalCost: openingValue,
        referenceNo: voucherNo,
        batchNo: 'OPENING',
      },
      ...state.stockMovements,
    ];

    const openLines: JournalLine[] = [
      {
        accountCode: '1300',
        debit: openingValue,
        credit: 0,
        narration: `Opening inventory ${cleanSku} (${openingQty} ${item.unit})`,
      },
      {
        accountCode: '3010',
        debit: 0,
        credit: openingValue,
        narration: `Owner capital for opening stock ${cleanSku}`,
      },
    ];
    assertBalancedJournal(openLines);

    nextJournals = [
      {
        id: `je_${voucherNo}`,
        voucherNo,
        dateAd: activeDateAd,
        dateBs: activeBsParts.formatted,
        fiscalYear,
        sourceType: 'OPENING',
        sourceId: itemId,
        narration: `Opening Inventory SKU ${cleanSku} (${cleanName})`,
        lines: openLines,
        createdAtIso: nowIso,
        createdBy: state.company.operatorName,
      },
      ...state.journalEntries,
    ];
  }

  const todayBs = activeBsParts.formatted;
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: todayBs,
    action: 'ADD_INVENTORY_SKU',
    entityType: 'INVENTORY',
    entityRef: cleanSku,
    actor: state.company.operatorName,
    summary: `Added SKU ${cleanSku} (${cleanName}) at selling rate NPR ${item.sellingPrice.toFixed(2)}${openingQty > 0 ? ` with opening stock ${openingQty} (NPR ${openingValue.toFixed(2)})` : ''}`,
    payloadSnapshot: JSON.stringify({
      sku: cleanSku,
      name: cleanName,
      sellingPrice: item.sellingPrice,
      openingQty,
      openingValue,
    }),
  });

  return {
    item,
    state: {
      ...state,
      inventory: [item, ...state.inventory],
      stockMovements: nextMovements,
      journalEntries: nextJournals,
      auditLogs,
      nextVoucherSeqByFy: nextVoucherMap,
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
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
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
    referenceNote: string;
    timestampIso?: string;
  }
): { state: KoshLedgerState; settlement: UdharoSettlement } {
  const party = state.parties.find((p) => p.id === input.partyId);
  if (!party) throw new Error('Party not found.');
  const amount = assertFiniteAmount(roundPaisa(input.amount), 'Settlement amount');
  if (amount <= 0) throw new Error('Settlement amount must be greater than 0.');

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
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
    referenceNote: input.referenceNote.trim() || 'Udharo settlement',
    enteredBy: state.company.operatorName,
    createdAtIso: nowIso,
  };

  const cashOrBankAcc = input.method === 'CASH' ? '1010' : '1020';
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
  const party: Party = {
    ...input,
    id: `party_${state.parties.length + 1}_${cleanPan || 'retail'}`,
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

export function updateCompanyProfile(
  state: KoshLedgerState,
  updates: Partial<CompanyProfile>,
  timestampIso?: string
): KoshLedgerState {
  const cleanPan = updates.panVatNo !== undefined ? updates.panVatNo.trim() : state.company.panVatNo;
  if (cleanPan && !/^\d{9}$/.test(cleanPan)) {
    throw new Error('Company PAN/VAT number must be exactly 9 digits.');
  }
  const nextCompany: CompanyProfile = {
    ...state.company,
    ...updates,
    legalName: updates.legalName !== undefined ? updates.legalName.trim() || state.company.legalName : state.company.legalName,
    tradeName: updates.tradeName !== undefined ? updates.tradeName.trim() || state.company.tradeName : state.company.tradeName,
    panVatNo: cleanPan,
    address: updates.address !== undefined ? updates.address.trim() : state.company.address,
    phone: updates.phone !== undefined ? updates.phone.trim() : state.company.phone,
    operatorName: updates.operatorName !== undefined ? updates.operatorName.trim() || state.company.operatorName : state.company.operatorName,
  };
  if (updates.activeDateAd) {
    const bs = adToBs(updates.activeDateAd);
    nextCompany.fiscalYear = getNepalFiscalYearFromBs(bs.formatted);
  }
  const nowIso = timestampIso ?? new Date().toISOString();
  const refBs = adToBs(nextCompany.activeDateAd ?? '2026-12-17').formatted;
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs: refBs,
    action: 'UPDATE_COMPANY',
    entityType: 'COMPANY',
    entityRef: nextCompany.panVatNo,
    actor: nextCompany.operatorName,
    summary: `Updated company profile for ${nextCompany.legalName} (FY ${nextCompany.fiscalYear})`,
    payloadSnapshot: JSON.stringify(nextCompany),
  });
  return {
    ...state,
    company: nextCompany,
    auditLogs,
  };
}

export function createCustomAccount(
  state: KoshLedgerState,
  input: {
    code: string;
    name: string;
    nameNe?: string;
    type: Account['type'];
    timestampIso?: string;
  }
): { state: KoshLedgerState; account: Account } {
  const code = input.code.trim();
  const name = input.name.trim();
  if (!/^\d{4}$/.test(code)) {
    throw new Error('GL Account code must be a 4-digit number (e.g. 5120).');
  }
  if (!name) {
    throw new Error('Account name is required.');
  }
  if (state.accounts.some((a) => a.code === code)) {
    throw new Error(`Account code ${code} already exists.`);
  }
  const normalBalance: Account['normalBalance'] =
    input.type === 'ASSET' || input.type === 'EXPENSE' ? 'DEBIT' : 'CREDIT';
  const account: Account = {
    code,
    name,
    nameNe: input.nameNe?.trim() || name,
    type: input.type,
    normalBalance,
    isSystem: false,
  };
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const dateBs = adToBs(state.company.activeDateAd ?? '2026-12-17').formatted;
  const auditLogs = appendAuditLog(state.auditLogs, {
    timestampIso: nowIso,
    dateBs,
    action: 'CREATE_ACCOUNT',
    entityType: 'ACCOUNT',
    entityRef: code,
    actor: state.company.operatorName,
    summary: `Created custom GL account ${code} (${name}) [${input.type}]`,
    payloadSnapshot: JSON.stringify(account),
  });
  return {
    account,
    state: {
      ...state,
      accounts: [...state.accounts, account].sort((a, b) => a.code.localeCompare(b.code)),
      auditLogs,
    },
  };
}

export function createFreshBusinessLedger(input: {
  legalName: string;
  tradeName?: string;
  panVatNo: string;
  address: string;
  phone: string;
  operatorName: string;
  activeDateAd: string;
  openingCash?: number;
  openingBank?: number;
  taxSlabScheme?: CompanyProfile['taxSlabScheme'];
  timestampIso?: string;
}): KoshLedgerState {
  const cleanName = input.legalName.trim();
  const cleanPan = input.panVatNo.trim();
  if (!cleanName) throw new Error('Business legal name is required.');
  if (!/^\d{9}$/.test(cleanPan)) throw new Error('Nepal PAN/VAT must be exactly 9 digits.');

  const bsParts = adToBs(input.activeDateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bsParts.formatted);
  const nowIso = input.timestampIso ?? new Date().toISOString();
  const cash = roundPaisa(Math.max(0, input.openingCash ?? 0));
  const bank = roundPaisa(Math.max(0, input.openingBank ?? 0));
  const totalCap = roundPaisa(cash + bank);

  const journalEntries: JournalEntry[] = [];
  if (totalCap > 0) {
    const lines: JournalLine[] = [];
    if (cash > 0) lines.push({ accountCode: '1010', debit: cash, credit: 0, narration: 'Opening Cash in Hand' });
    if (bank > 0) lines.push({ accountCode: '1020', debit: bank, credit: 0, narration: 'Opening Bank Balance' });
    lines.push({ accountCode: '3010', debit: 0, credit: totalCap, narration: 'Opening Owner Capital' });
    assertBalancedJournal(lines);
    journalEntries.push({
      id: `je_opening_${fiscalYear.replace('/', '_')}`,
      voucherNo: `OP-${fiscalYear}-0001`,
      dateAd: input.activeDateAd,
      dateBs: bsParts.formatted,
      fiscalYear,
      sourceType: 'OPENING',
      sourceId: 'opening',
      narration: `Opening Capital & Cash/Bank Balances (${bsParts.display})`,
      lines,
      createdAtIso: nowIso,
      createdBy: input.operatorName.trim() || 'Administrator',
    });
  }

  const auditLogs = appendAuditLog([], {
    timestampIso: nowIso,
    dateBs: bsParts.formatted,
    action: 'START_FRESH_LEDGER',
    entityType: 'SYSTEM',
    entityRef: cleanPan,
    actor: input.operatorName.trim() || 'Administrator',
    summary: `Initialized clean business ledger for ${cleanName} (FY ${fiscalYear})`,
    payloadSnapshot: JSON.stringify({ legalName: cleanName, panVatNo: cleanPan, fiscalYear, openingCapital: totalCap }),
  });

  return {
    version: 3,
    company: {
      legalName: cleanName,
      tradeName: input.tradeName?.trim() || cleanName,
      panVatNo: cleanPan,
      address: input.address.trim() || 'Kathmandu, Nepal',
      phone: input.phone.trim() || '-',
      fiscalYear,
      activeDateAd: input.activeDateAd,
      irdAuthorizationRef: 'IRD-CBMS-LOCAL',
      operatorName: input.operatorName.trim() || 'Administrator',
      terminalId: '',
      taxSlabScheme: input.taxSlabScheme ?? 'FY_2083_84_UNIFIED',
      blockOverCreditLimit: false,
    },
    accounts: DEFAULT_NEPAL_ACCOUNTS.map((a) => ({ ...a })),
    parties: [
      {
        id: 'p_walkin',
        name: 'Retail Walk-in Customer',
        panVatNo: '',
        isVatRegistered: false,
        role: 'CUSTOMER',
        phone: '-',
        address: 'Counter Sales',
        creditLimitNpr: 0,
      },
    ],
    inventory: [],
    stockMovements: [],
    invoices: [],
    quotations: [],
    creditNotes: [],
    purchases: [],
    debitNotes: [],
    udharoSettlements: [],
    fixedAssets: [],
    payrollRecords: [],
    bankReconEntries: [],
    journalEntries,
    closedFiscalYears: [],
    auditLogs,
    nextInvoiceSeqByFy: { [fiscalYear]: 1 },
    nextQuotationSeqByFy: { [fiscalYear]: 1 },
    nextCreditNoteSeqByFy: { [fiscalYear]: 1 },
    nextDebitNoteSeqByFy: { [fiscalYear]: 1 },
    nextVoucherSeqByFy: { [fiscalYear]: 1 },
    nextPurchaseSeqByFy: { [fiscalYear]: 1 },
    nextUdharoSeqByFy: { [fiscalYear]: 1 },
    nextPayrollSeqByFy: { [fiscalYear]: 1 },
    nextStockAdjSeqByFy: { [fiscalYear]: 1 },
    nextAssetSeq: 1,
  };
}

export function verifyAndPrepareRestore(
  rawJson: string,
  timestampIso?: string
): {
  valid: boolean;
  error?: string;
  state?: KoshLedgerState;
  summary?: {
    companyName: string;
    panVatNo: string;
    fiscalYear: string;
    invoiceCount: number;
    voucherCount: number;
    auditEntries: number;
  };
} {
  try {
    const parsed = safeJsonParse<KoshLedgerState>(rawJson, IMPORT_LIMITS.MAX_BACKUP_BYTES);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.company ||
      !Array.isArray(parsed.accounts) ||
      !Array.isArray(parsed.journalEntries) ||
      !Array.isArray(parsed.auditLogs)
    ) {
      return { valid: false, error: 'Invalid Kosh backup structure: missing company, accounts, journals, or audit logs.' };
    }

    const chainCheck = verifyAuditChain(parsed.auditLogs);
    if (!chainCheck.valid) {
      return {
        valid: false,
        error: `Backup rejected: SHA-256 audit chain integrity failed at sequence #${chainCheck.brokenAtSeq}.`,
      };
    }

    const tb = computeTrialBalance(parsed.accounts, parsed.journalEntries);
    if (!tb.isBalanced) {
      return {
        valid: false,
        error: `Backup rejected: Trial Balance is unbalanced (Dr ${tb.totalDebit.toFixed(2)} vs Cr ${tb.totalCredit.toFixed(2)}).`,
      };
    }

    const bs = computeBalanceSheet(parsed.accounts, parsed.journalEntries, parsed.purchases ?? []);
    if (!bs.isBalanced) {
      return {
        valid: false,
        error: `Backup rejected: Balance Sheet equation Assets = L+E failed.`,
      };
    }

    const nowIso = timestampIso ?? new Date().toISOString();
    const dateBs = adToBs(parsed.company.activeDateAd ?? '2026-12-17').formatted;
    const restoredAuditLogs = appendAuditLog(parsed.auditLogs, {
      timestampIso: nowIso,
      dateBs,
      action: 'RESTORE_BACKUP',
      entityType: 'SYSTEM',
      entityRef: parsed.company.panVatNo,
      actor: parsed.company.operatorName,
      summary: `Verified & restored offline JSON backup (${parsed.invoices?.length ?? 0} invoices, ${parsed.journalEntries.length} vouchers)`,
      payloadSnapshot: JSON.stringify({
        pan: parsed.company.panVatNo,
        fy: parsed.company.fiscalYear,
        auditCount: parsed.auditLogs.length,
      }),
    });

    const fy = parsed.company.fiscalYear;
    const restoredState: KoshLedgerState = {
      ...parsed,
      company: {
        ...parsed.company,
        taxSlabScheme: parsed.company.taxSlabScheme ?? 'FY_2083_84_UNIFIED',
      },
      parties: Array.isArray(parsed.parties) ? parsed.parties : [],
      inventory: Array.isArray(parsed.inventory) ? parsed.inventory : [],
      stockMovements: Array.isArray(parsed.stockMovements) ? parsed.stockMovements : [],
      invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
      quotations: Array.isArray(parsed.quotations) ? parsed.quotations : [],
      creditNotes: Array.isArray(parsed.creditNotes) ? parsed.creditNotes : [],
      purchases: Array.isArray(parsed.purchases) ? parsed.purchases : [],
      debitNotes: Array.isArray(parsed.debitNotes) ? parsed.debitNotes : [],
      udharoSettlements: Array.isArray(parsed.udharoSettlements) ? parsed.udharoSettlements : [],
      fixedAssets: Array.isArray(parsed.fixedAssets) ? parsed.fixedAssets : [],
      payrollRecords: Array.isArray(parsed.payrollRecords) ? parsed.payrollRecords : [],
      bankReconEntries: Array.isArray(parsed.bankReconEntries) ? parsed.bankReconEntries : [],
      closedFiscalYears: Array.isArray(parsed.closedFiscalYears) ? parsed.closedFiscalYears : [],
      nextInvoiceSeqByFy: parsed.nextInvoiceSeqByFy ?? { [fy]: 1 },
      nextQuotationSeqByFy: parsed.nextQuotationSeqByFy ?? { [fy]: 1 },
      nextCreditNoteSeqByFy: parsed.nextCreditNoteSeqByFy ?? { [fy]: 1 },
      nextDebitNoteSeqByFy: parsed.nextDebitNoteSeqByFy ?? { [fy]: 1 },
      nextVoucherSeqByFy: parsed.nextVoucherSeqByFy ?? { [fy]: 1 },
      nextPurchaseSeqByFy: parsed.nextPurchaseSeqByFy ?? { [fy]: 1 },
      nextUdharoSeqByFy: parsed.nextUdharoSeqByFy ?? { [fy]: 1 },
      nextPayrollSeqByFy: parsed.nextPayrollSeqByFy ?? { [fy]: 1 },
      nextStockAdjSeqByFy: parsed.nextStockAdjSeqByFy ?? { [fy]: 1 },
      auditLogs: restoredAuditLogs,
    };

    return {
      valid: true,
      state: restoredState,
      summary: {
        companyName: parsed.company.legalName,
        panVatNo: parsed.company.panVatNo,
        fiscalYear: parsed.company.fiscalYear,
        invoiceCount: parsed.invoices?.length ?? 0,
        voucherCount: parsed.journalEntries.length,
        auditEntries: restoredAuditLogs.length,
      },
    };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? `Backup parse error: ${err.message}` : 'Failed to parse JSON backup.',
    };
  }
}

export function buildMaterializedView(
  invoices: TaxInvoice[],
  creditNotes: CreditNote[]
): MaterializedViewRow[] {
  const invoiceRows: MaterializedViewRow[] = invoices.map((inv) => ({
    fiscalYear: inv.fiscalYear,
    billNo: inv.billNo,
    documentType: 'TAX_INVOICE',
    customerName: inv.customerName,
    customerPan: inv.customerPan || 'N/A',
    billDateAd: inv.dateAd,
    billDateBs: inv.dateBs,
    amount: inv.grossAmount,
    discount: inv.discountAmount,
    taxableAmount: inv.taxableAmount,
    taxAmount: inv.vatAmount,
    totalAmount: inv.totalAmount,
    syncedWithIrd: inv.cbmsStatus === 'SYNCED',
    isPrinted: inv.printCount > 0,
    isActive: inv.status !== 'REVERSED',
    printedTime: inv.lastPrintedIso ?? '-',
    enteredBy: inv.enteredBy,
  }));

  const cnRows: MaterializedViewRow[] = creditNotes.map((cn) => ({
    fiscalYear: cn.fiscalYear,
    billNo: cn.creditNoteNo,
    documentType: 'CREDIT_NOTE',
    customerName: cn.customerName,
    customerPan: cn.customerPan || 'N/A',
    billDateAd: cn.dateAd,
    billDateBs: cn.dateBs,
    amount: -roundPaisa(cn.taxableAmount + cn.nonTaxableAmount),
    discount: 0,
    taxableAmount: -cn.taxableAmount,
    taxAmount: -cn.vatAmount,
    totalAmount: -cn.totalAmount,
    syncedWithIrd: cn.cbmsStatus === 'SYNCED',
    isPrinted: true,
    isActive: true,
    printedTime: cn.createdAtIso,
    enteredBy: cn.enteredBy,
  }));

  return [...invoiceRows, ...cnRows].sort(
    (a, b) => b.billDateAd.localeCompare(a.billDateAd) || b.billNo.localeCompare(a.billNo)
  );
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

