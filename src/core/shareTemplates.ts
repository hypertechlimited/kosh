/**
 * Share & filing templates.
 *
 * Pure, offline-safe helpers for the customer-facing side of Kosh:
 *  - WhatsApp share links plus invoice / udharo reminder messages (EN + NE)
 *  - Printable party balance confirmations
 *  - IRD vendor e-TDS and Annex-13 (>= NPR 1 lakh transaction) CSV exports
 *  - Filing deadline trackers (VAT Maskebari, vendor e-TDS, payroll TDS)
 *  - Branding image validation for share/print branding
 *
 * No DOM, no network: safe to call from views, workers and tests alike.
 */

import { adToBs, diffBsDays, formatNpr, getNepalFiscalYearFromBs, getTdsDueDateBs } from './bikramSambat';
import { computePartyBalances, roundPaisa } from './doubleEntry';
import { escapeCsvCell, withUtf8Bom } from './excelExport';
import type { KoshLedgerState, Party, TaxInvoice } from './types';

export type ShareLanguage = 'en' | 'ne';

// ---------------------------------------------------------------------------
// Branding image validation
// ---------------------------------------------------------------------------

/** Maximum accepted decoded size for a branding image: 250 KB. */
export const MAX_BRANDING_IMAGE_BYTES = 250 * 1024;

const ALLOWED_BRANDING_MIME_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp'];

const DATA_URL_RE = /^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/;

export interface BrandingImageValidation {
  ok: boolean;
  error?: string;
}

/** Approximate decoded byte length of a base64 payload. */
function base64ByteLength(base64: string): number {
  const cleaned = base64.replace(/[\s=]/g, '');
  return Math.floor((cleaned.length * 3) / 4);
}

/**
 * Validates a branding image supplied as a base64 data URL.
 * Only raster formats (PNG/JPEG/WebP) under MAX_BRANDING_IMAGE_BYTES are
 * accepted; SVG and foreign schemes are rejected outright because they can
 * carry active content into printouts and share previews.
 */
export function validateBrandingImageDataUrl(value: string): BrandingImageValidation {
  if (typeof value !== 'string' || value.length === 0) {
    return { ok: false, error: 'Branding image is required.' };
  }
  const match = DATA_URL_RE.exec(value);
  if (!match) {
    return { ok: false, error: 'Branding image must be a base64 data URL.' };
  }
  const mime = match[1];
  if (!ALLOWED_BRANDING_MIME_TYPES.includes(mime)) {
    return { ok: false, error: `Unsupported image type: ${mime}. Use PNG, JPEG or WebP.` };
  }
  const bytes = base64ByteLength(match[2]);
  if (bytes <= 0) {
    return { ok: false, error: 'Image payload is empty.' };
  }
  if (bytes > MAX_BRANDING_IMAGE_BYTES) {
    return {
      ok: false,
      error: `Image is too large (${bytes} bytes); the limit is ${MAX_BRANDING_IMAGE_BYTES} bytes (250 KB).`,
    };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Phone normalisation + WhatsApp share links
// ---------------------------------------------------------------------------

/**
 * Normalises a Nepali phone number for wa.me links:
 * digits only, optional 0 landline prefix stripped, 977 country code ensured.
 * Returns '' for empty input so callers can skip the share affordance.
 */
export function normalizeNepalPhoneForShare(raw: string): string {
  const digits = (raw ?? '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('977')) return digits;
  return '977' + digits.replace(/^0+/, '');
}

export function buildWhatsAppHref(phone: string, message: string): string {
  return `https://wa.me/${normalizeNepalPhoneForShare(phone)}?text=${encodeURIComponent(message)}`;
}

// ---------------------------------------------------------------------------
// Share messages
// ---------------------------------------------------------------------------

import { interpolateShareTemplate } from './customization';

function companyDisplayName(state: KoshLedgerState): string {
  return state.company.tradeName || state.company.legalName;
}

function bankDetailsLine(state: KoshLedgerState, lang: ShareLanguage): string {
  const bank = state.company.bankDetailsText?.trim() ?? '';
  const label = lang === 'ne' ? 'बैंक' : 'Bank';
  return bank ? `${label}: ${bank}` : '';
}

export function buildInvoiceShareMessage(
  state: KoshLedgerState,
  invoice: TaxInvoice,
  lang: ShareLanguage = 'en'
): string {
  const customTemplate =
    lang === 'ne'
      ? state.company.shareTemplates?.invoiceNe?.trim()
      : state.company.shareTemplates?.invoiceEn?.trim();

  if (customTemplate) {
    return interpolateShareTemplate(customTemplate, {
      billNo: invoice.billNo,
      company: companyDisplayName(state),
      pan: state.company.panVatNo,
      dateBs: invoice.dateBs,
      party: invoice.customerName,
      amount: formatNpr(invoice.totalAmount),
      bankLine: bankDetailsLine(state, lang),
    });
  }

  if (lang === 'ne') {
    return [
      `कर बीजक: ${invoice.billNo}`,
      `${companyDisplayName(state)} (PAN ${state.company.panVatNo})`,
      `मिति: ${invoice.dateBs}`,
      invoice.customerName ? `ग्राहक: ${invoice.customerName}` : '',
      `कुल रकम: ${formatNpr(invoice.totalAmount)}`,
      bankDetailsLine(state, lang),
      'धन्यवाद।',
    ]
      .filter(Boolean)
      .join('\n');
  }
  return [
    `Tax Invoice ${invoice.billNo}`,
    `${companyDisplayName(state)} (PAN ${state.company.panVatNo})`,
    `Date: ${invoice.dateBs}`,
    invoice.customerName ? `Customer: ${invoice.customerName}` : '',
    `Total: ${formatNpr(invoice.totalAmount)}`,
    bankDetailsLine(state, lang),
    'Thank you for your business.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildUdharoReminderMessage(
  state: KoshLedgerState,
  party: Party,
  amountNpr: number,
  lang: ShareLanguage = 'en'
): string {
  const amount = formatNpr(amountNpr);
  const customTemplate =
    lang === 'ne'
      ? state.company.shareTemplates?.udharoNe?.trim()
      : state.company.shareTemplates?.udharoEn?.trim();

  if (customTemplate) {
    return interpolateShareTemplate(customTemplate, {
      company: companyDisplayName(state),
      pan: state.company.panVatNo,
      party: party.name,
      amount,
      dateBs: state.company.activeDateAd ? adToBs(state.company.activeDateAd).formatted : '',
      bankLine: bankDetailsLine(state, lang),
    });
  }

  if (lang === 'ne') {
    return [
      `उधारो स्मरण - ${companyDisplayName(state)}`,
      `पार्टी: ${party.name}`,
      `बाँकी रकम: ${amount}`,
      bankDetailsLine(state, lang),
      'कृपया सकेसम्म छिटो भुक्तानी गर्नुहोस्।',
    ]
      .filter(Boolean)
      .join('\n');
  }
  return [
    `Udharo reminder - ${companyDisplayName(state)}`,
    `Dear ${party.name},`,
    `Outstanding balance: ${amount}`,
    bankDetailsLine(state, lang),
    'Kindly arrange payment at your earliest convenience.',
  ]
    .filter(Boolean)
    .join('\n');
}

// ---------------------------------------------------------------------------
// Party balance confirmation (Print Party Confirmation)
// ---------------------------------------------------------------------------

export interface BalanceConfirmationSettlement {
  receiptNo: string;
  dateAd: string;
  dateBs: string;
  direction: string;
  method: string;
  amount: number;
  referenceNote: string;
}

export interface BalanceConfirmation {
  partyId: string;
  partyName: string;
  partyPan: string;
  company: { name: string; panVatNo: string; address: string; phone: string };
  generatedDateAd: string;
  generatedDateBs: string;
  /** Sum of RECEIPT_FROM_CUSTOMER settlements for this party. */
  totalReceipts: number;
  /** Sum of PAYMENT_TO_SUPPLIER settlements for this party. */
  totalPayments: number;
  receivableBalance: number;
  payableBalance: number;
  settlements: BalanceConfirmationSettlement[];
}

/**
 * Builds the data behind the printable party balance confirmation.
 * Receipt/Payment totals come straight from the udharo settlement register;
 * running balances come from the engine's own computePartyBalances so the
 * printout can never disagree with the ledger.
 */
export function buildBalanceConfirmation(state: KoshLedgerState, party: Party): BalanceConfirmation {
  const settlements: BalanceConfirmationSettlement[] = state.udharoSettlements
    .filter((s) => s.partyId === party.id)
    .map((s) => ({
      receiptNo: s.receiptNo,
      dateAd: s.dateAd,
      dateBs: s.dateBs,
      direction: s.direction,
      method: s.method,
      amount: s.amount,
      referenceNote: s.referenceNote,
    }))
    .sort((a, b) => (a.dateAd < b.dateAd ? -1 : a.dateAd > b.dateAd ? 1 : 0));

  const totalReceipts = roundPaisa(
    settlements
      .filter((s) => s.direction === 'RECEIPT_FROM_CUSTOMER')
      .reduce((sum, s) => sum + s.amount, 0)
  );
  const totalPayments = roundPaisa(
    settlements
      .filter((s) => s.direction === 'PAYMENT_TO_SUPPLIER')
      .reduce((sum, s) => sum + s.amount, 0)
  );

  const balance = computePartyBalances(
    state.parties,
    state.invoices,
    state.creditNotes,
    state.purchases,
    state.udharoSettlements,
    state.debitNotes,
    state.pdcCheques ?? [],
    state.advances ?? []
  ).find((b) => b.party.id === party.id);

  const generatedDateAd = state.company.activeDateAd ?? new Date().toISOString().slice(0, 10);

  return {
    partyId: party.id,
    partyName: party.name,
    partyPan: party.panVatNo,
    company: {
      name: companyDisplayName(state),
      panVatNo: state.company.panVatNo,
      address: state.company.address,
      phone: state.company.phone,
    },
    generatedDateAd,
    generatedDateBs: adToBs(generatedDateAd).formatted,
    totalReceipts,
    totalPayments,
    receivableBalance: roundPaisa(balance?.receivableBalance ?? 0),
    payableBalance: roundPaisa(balance?.payableBalance ?? 0),
    settlements,
  };
}

// ---------------------------------------------------------------------------
// IRD filing CSV exports
// ---------------------------------------------------------------------------

/** Annex 13 threshold: single transactions of NPR 1,00,000 and above. */
export const ANNEX13_THRESHOLD_NPR = 100_000;

/**
 * Vendor e-TDS filing CSV (IRD e-TDS submission shape).
 * Every cell passes through escapeCsvCell, which neutralises formula
 * injection (=, +, -, @ prefixes) before any spreadsheet opens the file.
 */
export function buildEtdsFilingCsv(state: KoshLedgerState): string {
  const header = [
    'IRD_Heading',
    'Vendor_Name',
    'Vendor_PAN',
    'Bill_Ref',
    'Date_BS',
    'Base_Amount_NPR',
    'TDS_Rate_Percent',
    'TDS_Withheld_NPR',
    'TDS_Due_Date_BS',
  ].join(',');

  const rows = state.purchases
    .filter((p) => p.tdsAmount > 0)
    .map((p) =>
      [
        'VENDOR_TDS',
        p.supplierName,
        p.supplierPan,
        p.billRefNo,
        p.dateBs,
        p.baseAmount,
        p.tdsRatePercent,
        p.tdsAmount,
        p.tdsDueDateBs,
      ]
        .map(escapeCsvCell)
        .join(',')
    );

  return withUtf8Bom([header, ...rows].join('\r\n'));
}

export interface Annex13PartyRow {
  fiscalYear: string;
  docType: 'SALES' | 'PURCHASE';
  docCount: number;
  partyKey: string;
  partyName: string;
  partyPan: string;
  netCumulativeAmount: number;
}

/**
 * Aggregates net fiscal-year transactions per party (invoices minus credit
 * notes for sales; purchases minus debit notes for purchases) and returns
 * only party-side totals meeting or exceeding the NPR 1,00,000 Annex 13
 * reporting threshold.
 */
export function buildAnnex13Summary(state: KoshLedgerState): Annex13PartyRow[] {
  const map = new Map<string, Annex13PartyRow>();

  const partyBucketKey = (
    fiscalYear: string,
    docType: 'SALES' | 'PURCHASE',
    pan: string,
    partyId: string,
    partyName: string
  ): { mapKey: string; partyKey: string; cleanPan: string } => {
    const cleanPan = (pan ?? '').replace(/\D+/g, '');
    const partyKey = cleanPan || partyId || partyName.trim().toLowerCase();
    return {
      mapKey: `${fiscalYear}::${docType}::${partyKey}`,
      partyKey,
      cleanPan,
    };
  };

  const addAmount = (
    fiscalYear: string,
    docType: 'SALES' | 'PURCHASE',
    pan: string,
    partyId: string,
    partyName: string,
    deltaAmount: number,
    incrementCount: number
  ) => {
    const { mapKey, partyKey, cleanPan } = partyBucketKey(fiscalYear, docType, pan, partyId, partyName);
    const existing = map.get(mapKey);
    if (existing) {
      existing.netCumulativeAmount = roundPaisa(existing.netCumulativeAmount + deltaAmount);
      existing.docCount += incrementCount;
      if (!existing.partyPan && cleanPan) existing.partyPan = cleanPan;
      if (!existing.partyName && partyName) existing.partyName = partyName;
      return;
    }
    map.set(mapKey, {
      fiscalYear,
      docType,
      docCount: Math.max(0, incrementCount),
      partyKey,
      partyName,
      partyPan: cleanPan,
      netCumulativeAmount: roundPaisa(deltaAmount),
    });
  };

  for (const inv of state.invoices) {
    addAmount(inv.fiscalYear, 'SALES', inv.customerPan, inv.partyId, inv.customerName, inv.totalAmount, 1);
  }
  for (const cn of state.creditNotes) {
    addAmount(cn.fiscalYear, 'SALES', cn.customerPan, cn.partyId, cn.customerName, -cn.totalAmount, 0);
  }
  for (const p of state.purchases) {
    addAmount(p.fiscalYear, 'PURCHASE', p.supplierPan, p.partyId, p.supplierName, p.grossAmount, 1);
  }
  for (const dn of state.debitNotes ?? []) {
    addAmount(dn.fiscalYear, 'PURCHASE', dn.supplierPan, dn.partyId, dn.supplierName, -dn.totalAmount, 0);
  }

  return Array.from(map.values())
    .filter((row) => row.netCumulativeAmount >= ANNEX13_THRESHOLD_NPR)
    .sort((a, b) =>
      a.fiscalYear !== b.fiscalYear
        ? a.fiscalYear.localeCompare(b.fiscalYear)
        : a.docType !== b.docType
          ? a.docType.localeCompare(b.docType)
          : b.netCumulativeAmount - a.netCumulativeAmount
    );
}

/**
 * Annex-13 filing CSV: fiscal-year cumulative sales and purchase totals per
 * party at or above the NPR 1 lakh threshold (net of credit/debit notes),
 * formula-neutralised and UTF-8 BOM-prefixed.
 */
export function buildAnnex13FilingCsv(state: KoshLedgerState): string {
  const header = [
    'Annex13_Threshold_1L',
    'Doc_Type',
    'Doc_Count',
    'Fiscal_Year',
    'Party_Name',
    'Party_PAN',
    'Total_Amount_NPR',
  ].join(',');

  const rows = buildAnnex13Summary(state).map((row) =>
    [
      row.docType,
      'FY_CUMULATIVE',
      row.docCount,
      row.fiscalYear,
      row.partyName,
      row.partyPan,
      row.netCumulativeAmount,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return withUtf8Bom([header, ...rows].join('\r\n'));
}

// ---------------------------------------------------------------------------
// Filing deadline trackers
// ---------------------------------------------------------------------------

export type FilingDeadlineStatus = 'OVERDUE' | 'DUE_SOON' | 'ON_TRACK' | 'CLEAR';

export interface MonthlyNetVatBreakdown {
  fiscalYear: string;
  monthPrefix: string;
  outputVat: number;
  creditNoteVat: number;
  inputVat: number;
  debitNoteVat: number;
  priorCreditApplied: number;
  netPayable: number;
  creditCarryForwardNpr: number;
}

/**
 * Computes net VAT payable for a BS month within its fiscal year:
 *   (output VAT - credit note VAT) - (input VAT - debit note VAT) - prior credit carry-forward
 * When the net position is negative, payable is 0 and the excess rolls forward
 * as VAT credit carry-forward into subsequent months.
 */
export function computeMonthlyNetVat(state: KoshLedgerState, targetDateBs: string): MonthlyNetVatBreakdown {
  const fiscalYear = getNepalFiscalYearFromBs(targetDateBs);
  const targetMonth = targetDateBs.slice(0, 7);

  const monthBuckets = new Map<
    string,
    { outputVat: number; creditNoteVat: number; inputVat: number; debitNoteVat: number }
  >();
  const ensureBucket = (month: string) => {
    let bucket = monthBuckets.get(month);
    if (!bucket) {
      bucket = { outputVat: 0, creditNoteVat: 0, inputVat: 0, debitNoteVat: 0 };
      monthBuckets.set(month, bucket);
    }
    return bucket;
  };
  ensureBucket(targetMonth);

  for (const inv of state.invoices) {
    if (inv.fiscalYear !== fiscalYear) continue;
    const m = inv.dateBs.slice(0, 7);
    if (m <= targetMonth) ensureBucket(m).outputVat += inv.vatAmount;
  }
  for (const cn of state.creditNotes) {
    if (cn.fiscalYear !== fiscalYear) continue;
    const m = cn.dateBs.slice(0, 7);
    if (m <= targetMonth) ensureBucket(m).creditNoteVat += cn.vatAmount;
  }
  for (const p of state.purchases) {
    if (p.fiscalYear !== fiscalYear) continue;
    const m = p.dateBs.slice(0, 7);
    if (m <= targetMonth) ensureBucket(m).inputVat += p.vatAmount;
  }
  for (const dn of state.debitNotes ?? []) {
    if (dn.fiscalYear !== fiscalYear) continue;
    const m = dn.dateBs.slice(0, 7);
    if (m <= targetMonth) ensureBucket(m).debitNoteVat += dn.vatAmount;
  }

  const orderedMonths = Array.from(monthBuckets.keys()).sort();
  let carryForward = 0;
  let lastResult: MonthlyNetVatBreakdown = {
    fiscalYear,
    monthPrefix: targetMonth,
    outputVat: 0,
    creditNoteVat: 0,
    inputVat: 0,
    debitNoteVat: 0,
    priorCreditApplied: 0,
    netPayable: 0,
    creditCarryForwardNpr: 0,
  };

  for (const m of orderedMonths) {
    const b = monthBuckets.get(m)!;
    const outputVat = roundPaisa(b.outputVat);
    const creditNoteVat = roundPaisa(b.creditNoteVat);
    const inputVat = roundPaisa(b.inputVat);
    const debitNoteVat = roundPaisa(b.debitNoteVat);
    const netBeforeCarry = roundPaisa(outputVat - creditNoteVat - (inputVat - debitNoteVat));
    const priorCreditApplied = carryForward;
    const afterCarry = roundPaisa(netBeforeCarry - priorCreditApplied);
    const netPayable = afterCarry > 0 ? afterCarry : 0;
    const nextCarry = afterCarry < 0 ? roundPaisa(Math.abs(afterCarry)) : 0;

    if (m === targetMonth) {
      lastResult = {
        fiscalYear,
        monthPrefix: m,
        outputVat,
        creditNoteVat,
        inputVat,
        debitNoteVat,
        priorCreditApplied,
        netPayable,
        creditCarryForwardNpr: nextCarry,
      };
    }
    carryForward = nextCarry;
  }

  return lastResult;
}

export interface FilingDeadline {
  id: 'vat' | 'vendor-tds' | 'payroll-tds';
  label: string;
  labelNe: string;
  dueDateBs: string;
  status: FilingDeadlineStatus;
  daysRemaining: number;
  amountDueNpr: number;
  creditCarryForwardNpr?: number;
}

function dueStatus(todayBs: string, dueDateBs: string, hasPending: boolean): { status: FilingDeadlineStatus; daysRemaining: number } {
  const daysRemaining = diffBsDays(todayBs, dueDateBs);
  if (!hasPending) return { status: 'CLEAR', daysRemaining };
  if (daysRemaining < 0) return { status: 'OVERDUE', daysRemaining };
  if (daysRemaining <= 7) return { status: 'DUE_SOON', daysRemaining };
  return { status: 'ON_TRACK', daysRemaining };
}

/**
 * The three statutory trackers every operator watches:
 *  - VAT Maskebari: net VAT (output - credit notes - input + debit notes - carry-forward) due by the 25th of the following month.
 *  - Vendor e-TDS: withheld TDS due by the 25th of the following month.
 *  - Payroll TDS: monthly salary TDS due by the 25th of the following month.
 */
export function getFilingDeadlines(state: KoshLedgerState, todayAd: string): FilingDeadline[] {
  const today = adToBs(todayAd);
  const todayBs = today.formatted;
  const nextMonth25 = getTdsDueDateBs(todayBs); // 25th of the following BS month

  const netVat = computeMonthlyNetVat(state, todayBs);
  const vat: FilingDeadline = {
    id: 'vat',
    label: 'VAT Maskebari (monthly return + payment)',
    labelNe: 'भ्याट मसकेबारी (मासिक दाखिला तथा भुक्तानी)',
    dueDateBs: nextMonth25,
    ...dueStatus(todayBs, nextMonth25, netVat.netPayable > 0),
    amountDueNpr: netVat.netPayable,
    creditCarryForwardNpr: netVat.creditCarryForwardNpr,
  };

  const pendingVendor = state.purchases
    .filter((p) => p.tdsAmount > 0 && !p.tdsDeposited)
    .map((p) => ({ due: p.tdsDueDateBs, amount: p.tdsAmount }))
    .sort((a, b) => a.due.localeCompare(b.due));
  const vendorDue = pendingVendor[0]?.due ?? nextMonth25;
  const vendorTds: FilingDeadline = {
    id: 'vendor-tds',
    label: 'Vendor e-TDS (withheld TDS deposit)',
    labelNe: 'विक्रेता ई-टीडीएस (काटिएको टीडीएस भुक्तानी)',
    dueDateBs: vendorDue,
    ...dueStatus(todayBs, vendorDue, pendingVendor.length > 0),
    amountDueNpr: roundPaisa(pendingVendor.reduce((sum, p) => sum + p.amount, 0)),
  };

  const pendingPayroll = state.payrollRecords
    .filter((r) => r.monthlySalaryTds > 0 && !r.tdsDeposited)
    .map((r) => ({ due: getTdsDueDateBs(r.dateBs), amount: r.monthlySalaryTds }))
    .sort((a, b) => a.due.localeCompare(b.due));
  const payrollDue = pendingPayroll[0]?.due ?? nextMonth25;
  const payrollTds: FilingDeadline = {
    id: 'payroll-tds',
    label: 'Payroll TDS (salary tax deposit)',
    labelNe: 'तलब टीडीएस (मासिक कर भुक्तानी)',
    dueDateBs: payrollDue,
    ...dueStatus(todayBs, payrollDue, pendingPayroll.length > 0),
    amountDueNpr: roundPaisa(pendingPayroll.reduce((sum, r) => sum + r.amount, 0)),
  };

  return [vat, vendorTds, payrollTds];
}
