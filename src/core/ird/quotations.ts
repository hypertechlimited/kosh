import { adToBs, resolvePostingFiscalYear } from '../bikramSambat';
import { assertFiscalYearOpen } from '../doubleEntry';
import type { KoshLedgerState, ProformaQuotation, TaxInvoice } from '../types';
import { appendAuditLog, nextSeq } from './auditAndSeq';
import {
  calculateInvoiceLines,
  issueTaxInvoice,
  type CreateInvoiceLineInput,
} from './salesInvoicing';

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
