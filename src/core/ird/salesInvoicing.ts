import {
  adToBs,
  resolvePostingFiscalYear,
} from '../bikramSambat';
import {
  assertBalancedJournal,
  assertFiniteAmount,
  assertFiscalYearOpen,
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
import { applyStockSaleDeduction } from '../inventoryEngine';
import { isDigitalWalletQrChannel } from '../payments/channelsAndQr';
import {
  DeliveryInfo,
  InvoiceLine,
  JournalEntry,
  JournalLine,
  KoshLedgerState,
  PaymentChannel,
  SplitPaymentBreakdown,
  TaxInvoice,
} from '../types';
import { appendAuditLog, ensureSystemAccountsPresent, nextSeq } from './auditAndSeq';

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

export {
  getInvoiceRemainingLineQuantities,
  issueCreditNote,
} from './creditNotes';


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


export {
  createQuotation,
  convertQuotationToInvoice,
  cancelQuotation,
} from './quotations';
