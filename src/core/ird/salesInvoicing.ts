import {
  adToBs,
  resolvePostingFiscalYear,
} from '../bikramSambat';
import {
  assertBalancedJournal,
  assertFiniteAmount,
  assertFiscalYearOpen,
  computeCreditNoteSplitReversalPaisa,
  computePartyBalances,
  roundPaisa,
} from '../doubleEntry';
import {
  allocatePaisaByWeights,
  fromPaisa,
  mulQtyPricePaisa,
  mulRatePaisa,
  toPaisa,
} from '../money';
import { applyStockCreditNoteRestoration, applyStockSaleDeduction } from '../inventoryEngine';
import { isDigitalWalletQrChannel } from '../payments/channelsAndQr';
import {
  CreditNote,
  CreditNoteLine,
  DeliveryInfo,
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


import { DEFAULT_NEPAL_ACCOUNTS } from '../ledger/constantsAndGuards';

export interface CreateInvoiceLineInput {
  itemId?: string;
  itemCode: string;
  hsCode?: string;
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  discountAmount?: number;
  isVatExempt?: boolean;
  exciseRatePercent?: number;
  isHstApplicable?: boolean;
  esfRatePercent?: number;
  isExportSale?: boolean;
}

function ensureSystemAccountsPresent(accounts: KoshLedgerState['accounts'], codes: string[]): KoshLedgerState['accounts'] {
  const existing = new Set(accounts.map((a) => a.code));
  const missing = DEFAULT_NEPAL_ACCOUNTS.filter((a) => codes.includes(a.code) && !existing.has(a.code));
  if (missing.length === 0) return accounts;
  return [...accounts, ...missing].sort((a, b) => a.code.localeCompare(b.code));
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
  excisableAmount: number;
  exciseAmount: number;
  hstTaxableAmount: number;
  hstAmount: number;
  esfBaseAmount: number;
  esfAmount: number;
  exportSalesAmount: number;
  totalAmount: number;
} {
  if (!inputs.length) {
    throw new Error('Tax invoice requires at least one line item.');
  }

  let grossCents = 0;
  let discountCents = 0;
  let taxableCents = 0;
  let nonTaxableCents = 0;
  let excisableCents = 0;
  let exciseCents = 0;
  let hstTaxableCents = 0;
  let hstCents = 0;
  let esfBaseCents = 0;
  let esfCents = 0;
  let exportSalesCents = 0;

  const lines: InvoiceLine[] = inputs.map((item, idx) => {
    assertFiniteAmount(item.quantity, `Quantity on line ${idx + 1}`);
    assertFiniteAmount(item.unitPrice, `Unit price on line ${idx + 1}`);
    assertFiniteAmount(item.discountAmount ?? 0, `Discount on line ${idx + 1}`);
    assertFiniteAmount(item.exciseRatePercent ?? 0, `Excise rate on line ${idx + 1}`);
    assertFiniteAmount(item.esfRatePercent ?? 0, `ESF rate on line ${idx + 1}`);

    if (item.quantity <= 0 || item.unitPrice < 0) {
      throw new Error(`Invalid quantity or price on line ${idx + 1}.`);
    }
    const lineGrossCents = mulQtyPricePaisa(item.quantity, item.unitPrice);
    const lineDiscountCents = toPaisa(item.discountAmount ?? 0, `Discount on line ${idx + 1}`);
    if (lineDiscountCents < 0 || lineDiscountCents > lineGrossCents) {
      throw new Error(`Invalid discount on line ${idx + 1}.`);
    }
    const netLineCents = lineGrossCents - lineDiscountCents;

    const isExport = Boolean(item.isExportSale);
    const isHst = !isExport && Boolean(item.isHstApplicable);
    const esfRate = !isExport && !isHst && (item.esfRatePercent ?? 0) > 0 ? item.esfRatePercent! : 0;
    const isEsf = esfRate > 0;
    const exciseRate = !isExport && !isHst && !isEsf && (item.exciseRatePercent ?? 0) > 0 ? item.exciseRatePercent! : 0;
    if (exciseRate < 0 || exciseRate > 300) {
      throw new Error(`Excise rate on line ${idx + 1} must be between 0% and 300%.`);
    }
    if (esfRate < 0 || esfRate > 50) {
      throw new Error(`ESF rate on line ${idx + 1} must be between 0% and 50%.`);
    }

    const lineExciseCents = exciseRate > 0 ? mulRatePaisa(netLineCents, exciseRate) : 0;
    const lineHstCents = isHst ? mulRatePaisa(netLineCents, 5) : 0;
    const lineEsfCents = isEsf ? mulRatePaisa(netLineCents, esfRate) : 0;

    // HST, ESF, and 0% Export Sales are VAT-exempt under Nepal VAT Act
    const isExempt = Boolean(options?.panOnly || item.isVatExempt || isExport || isHst || isEsf);
    const vatBaseCents = isExempt ? 0 : netLineCents + lineExciseCents;
    const lineVatCents = isExempt ? 0 : mulRatePaisa(vatBaseCents, 13);

    grossCents += lineGrossCents;
    discountCents += lineDiscountCents;
    if (isExport) {
      exportSalesCents += netLineCents;
    } else if (isHst) {
      hstTaxableCents += netLineCents;
      hstCents += lineHstCents;
    } else if (isEsf) {
      esfBaseCents += netLineCents;
      esfCents += lineEsfCents;
    } else if (isExempt) {
      nonTaxableCents += netLineCents;
    } else {
      if (lineExciseCents > 0) {
        excisableCents += netLineCents;
        exciseCents += lineExciseCents;
      }
      taxableCents += vatBaseCents;
    }

    const lineTotalCents = netLineCents + lineExciseCents + lineVatCents + lineHstCents + lineEsfCents;

    return {
      id: `LINE-${idx + 1}`,
      itemId: item.itemId,
      itemCode: item.itemCode.trim() || `ITEM-${idx + 1}`,
      ...(item.hsCode?.trim() ? { hsCode: item.hsCode.trim() } : {}),
      description: item.description.trim(),
      unit: item.unit.trim() || 'Pcs',
      quantity: item.quantity,
      unitPrice: roundPaisa(item.unitPrice),
      discountAmount: lineDiscountCents / 100,
      isVatExempt: isExempt,
      ...(exciseRate > 0 ? { exciseRatePercent: exciseRate, exciseAmount: lineExciseCents / 100 } : {}),
      ...(isHst ? { isHstApplicable: true, hstAmount: lineHstCents / 100 } : {}),
      ...(isEsf ? { esfRatePercent: esfRate, esfAmount: lineEsfCents / 100 } : {}),
      ...(isExport ? { isExportSale: true } : {}),
      taxableAmount: vatBaseCents / 100,
      vatAmount: lineVatCents / 100,
      lineTotal: lineTotalCents / 100,
    };
  });

  // IRD calculates 13% VAT on aggregated taxable amount (net + excise).
  // Allocate aggregate VAT across taxable lines via Hamilton largest-remainder so
  // sum(line.vatAmount) === vatAmount and sum(line.lineTotal) === totalAmount exactly in paisa.
  const totalVatCents = mulRatePaisa(taxableCents, 13);
  const taxableWeights = lines.map((l) => (l.isVatExempt ? 0 : toPaisa(l.taxableAmount)));
  const allocatedVatCents = allocatePaisaByWeights(totalVatCents, taxableWeights);
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].isVatExempt) continue;
    const oldVatCents = toPaisa(lines[i].vatAmount);
    const newVatCents = allocatedVatCents[i] ?? 0;
    if (newVatCents !== oldVatCents) {
      const oldTotalCents = toPaisa(lines[i].lineTotal);
      lines[i] = {
        ...lines[i],
        vatAmount: fromPaisa(newVatCents),
        lineTotal: fromPaisa(oldTotalCents - oldVatCents + newVatCents),
      };
    }
  }

  const grandTotalCents =
    taxableCents +
    totalVatCents +
    nonTaxableCents +
    hstTaxableCents +
    hstCents +
    esfBaseCents +
    esfCents +
    exportSalesCents;

  return {
    lines,
    grossAmount: fromPaisa(grossCents),
    discountAmount: fromPaisa(discountCents),
    taxableAmount: fromPaisa(taxableCents),
    nonTaxableAmount: fromPaisa(nonTaxableCents),
    vatAmount: fromPaisa(totalVatCents),
    excisableAmount: fromPaisa(excisableCents),
    exciseAmount: fromPaisa(exciseCents),
    hstTaxableAmount: fromPaisa(hstTaxableCents),
    hstAmount: fromPaisa(hstCents),
    esfBaseAmount: fromPaisa(esfBaseCents),
    esfAmount: fromPaisa(esfCents),
    exportSalesAmount: fromPaisa(exportSalesCents),
    totalAmount: fromPaisa(grandTotalCents),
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
    salesman?: string;
    area?: string;
    projectTag?: string;
    dispatchGodownId?: string;
    deliveryInfo?: DeliveryInfo;
    isAbbreviatedTaxInvoice?: boolean;
    customFields?: Record<string, string>;
    timestampIso?: string;
  }
): { state: KoshLedgerState; invoice: TaxInvoice } {
  const party = state.parties.find((p) => p.id === input.partyId);
  if (!party) {
    throw new Error('Selected customer party does not exist.');
  }

  const bsParts = adToBs(input.dateAd);
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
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
  const dispatchGodownId = input.dispatchGodownId?.trim() || undefined;
  const nextMovementSeq = (state.nextMovementSeq ?? state.stockMovements.length + 1);
  const stockResult = applyStockSaleDeduction(state.inventory, state.stockMovements, {
    lines: calc.lines,
    dateAd: input.dateAd,
    dateBs: bsParts.formatted,
    billNo,
    godownId: dispatchGodownId,
    movementSeq: nextMovementSeq,
  });
  const addedMovCount = stockResult.movements.length - state.stockMovements.length;

  const enrichedLines = stockResult.lines.map((l) => {
    const invItem = l.itemId ? state.inventory.find((it) => it.id === l.itemId) : undefined;
    const hsCode = l.hsCode || invItem?.hsCode;
    return hsCode ? { ...l, hsCode } : l;
  });

  const salesman = input.salesman?.trim() || party.salesman?.trim() || undefined;
  const area = input.area?.trim() || party.area?.trim() || undefined;
  const projectTag = input.projectTag?.trim() || undefined;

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
    ...(party.address?.trim() ? { customerAddress: party.address.trim() } : {}),
    paymentMode: input.paymentMode,
    ...(input.paymentChannel ? { paymentChannel: input.paymentChannel } : {}),
    ...(input.paymentReferenceId?.trim() ? { paymentReferenceId: input.paymentReferenceId.trim() } : {}),
    ...(input.paymentMode === 'BANK_QR' || (input.paymentMode === 'SPLIT' && (splitParts?.bankQr ?? 0) > 0)
      ? { paymentVerificationStatus: 'CAPTURED_LOCAL' as const }
      : {}),
    ...(state.company.useWalletClearingAccount &&
    isDigitalWalletQrChannel(input.paymentChannel) &&
    (input.paymentMode === 'BANK_QR' || (input.paymentMode === 'SPLIT' && (splitParts?.bankQr ?? 0) > 0))
      ? { qrClearingUsed: true }
      : {}),
    ...(isPanOnly ? { isPanOnlyBill: true } : {}),
    ...(input.isAbbreviatedTaxInvoice ? { isAbbreviatedTaxInvoice: true } : {}),
    ...(splitParts ? { splitBreakdown: splitParts } : {}),
    lines: enrichedLines,
    grossAmount: calc.grossAmount,
    discountAmount: calc.discountAmount,
    taxableAmount: calc.taxableAmount,
    nonTaxableAmount: calc.nonTaxableAmount,
    vatAmount: calc.vatAmount,
    ...(calc.excisableAmount > 0 ? { excisableAmount: calc.excisableAmount, exciseAmount: calc.exciseAmount } : {}),
    ...(calc.hstTaxableAmount > 0 ? { hstTaxableAmount: calc.hstTaxableAmount, hstAmount: calc.hstAmount } : {}),
    ...(calc.esfBaseAmount > 0 ? { esfBaseAmount: calc.esfBaseAmount, esfAmount: calc.esfAmount } : {}),
    ...(calc.exportSalesAmount > 0 ? { exportSalesAmount: calc.exportSalesAmount } : {}),
    totalAmount: calc.totalAmount,
    cogsAmount: stockResult.totalCogs,
    ...(salesman ? { salesman } : {}),
    ...(area ? { area } : {}),
    ...(projectTag ? { projectTag } : {}),
    ...(input.dispatchGodownId?.trim() ? { dispatchGodownId: input.dispatchGodownId.trim() } : {}),
    ...(input.deliveryInfo ? { deliveryInfo: input.deliveryInfo } : {}),
    ...(input.customFields && Object.keys(input.customFields).length > 0 ? { customFields: input.customFields } : {}),
    status: 'ISSUED',
    printCount: 0,
    cbmsStatus: 'PENDING_SYNC',
    enteredBy: state.company.operatorName,
    createdAtIso: nowIso,
  };

  const digitalDebitAccount = invoice.qrClearingUsed ? '1025' : '1020';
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
        accountCode: digitalDebitAccount,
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
          ? digitalDebitAccount
          : '1100';
    debitLines.push({
      accountCode: debitAccount,
      debit: calc.totalAmount,
      credit: 0,
      partyId: party.id,
      narration: `Bill ${billNo} (${input.paymentMode})`,
    });
  }

  const netSalesRevenue = roundPaisa(
    calc.totalAmount - calc.vatAmount - calc.exciseAmount - calc.hstAmount - calc.esfAmount
  );
  const hstEsfTotal = roundPaisa(calc.hstAmount + calc.esfAmount);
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
  if (calc.exciseAmount > 0) {
    jLines.push({
      accountCode: '2110',
      debit: 0,
      credit: calc.exciseAmount,
      narration: `Excise Duty Payable on ${billNo}`,
    });
  }
  if (hstEsfTotal > 0) {
    jLines.push({
      accountCode: '2120',
      debit: 0,
      credit: hstEsfTotal,
      narration: `HST / ESF Levy Payable on ${billNo}`,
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

  const accounts = ensureSystemAccountsPresent(state.accounts, [
    ...(invoice.qrClearingUsed ? ['1025'] : []),
    ...(calc.exciseAmount > 0 ? ['2110'] : []),
    ...(hstEsfTotal > 0 ? ['2120'] : []),
  ]);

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
      excise: calc.exciseAmount,
      hst: calc.hstAmount,
      esf: calc.esfAmount,
      exportSales: calc.exportSalesAmount,
      total: calc.totalAmount,
      cogs: stockResult.totalCogs,
    }),
  });

  return {
    invoice,
    state: {
      ...state,
      accounts,
      inventory: stockResult.inventory,
      stockMovements: stockResult.movements,
      invoices: [invoice, ...state.invoices],
      journalEntries: [journal, ...state.journalEntries],
      auditLogs,
      nextInvoiceSeqByFy: invSeqResult.updated,
      nextVoucherSeqByFy: vchSeqResult.updated,
      nextMovementSeq: nextMovementSeq + addedMovCount,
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
      ? assertFiniteAmount(roundPaisa(input.returnQuantities[origLine.id] ?? 0), `Return quantity for ${origLine.description}`)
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
    isPartial = true; // Multiple partial credit notes against one invoice
  }

  // Exact full invoice match if 1st CN and returning all lines
  const allLinesReturnedNow = original.lines.every(
    (l) => Math.abs((remainingByLine[l.id] ?? 0) - (cnLines.find((c) => c.originalLineId === l.id)?.quantity ?? 0)) < 0.0001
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
      if (cnLines[i].isVatExempt) continue;
      const prevVatCents = toPaisa(cnLines[i].vatAmount);
      const nextVatCents = allocCnVat[i] ?? 0;
      if (nextVatCents !== prevVatCents) {
        const prevTotCents = toPaisa(cnLines[i].lineTotal);
        cnLines[i] = {
          ...cnLines[i],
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

  // Unwind settlement accounts in exact lockstep with computePartyBalances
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
  const printLabel = getInvoicePrintLabel(nextCount, Boolean(existing.isPanOnlyBill));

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
  const fiscalYear = resolvePostingFiscalYear(state.company, bsParts.formatted);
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
    hsCode: l.hsCode,
    description: l.description,
    unit: l.unit,
    quantity: l.quantity,
    unitPrice: l.unitPrice,
    discountAmount: l.discountAmount,
    isVatExempt: l.isVatExempt,
    exciseRatePercent: l.exciseRatePercent,
    isHstApplicable: l.isHstApplicable,
    esfRatePercent: l.esfRatePercent,
    isExportSale: l.isExportSale,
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


