/**
 * Pure-TypeScript, offline A4 PDF 1.4 binary writer for Kosh Nepal Accounting.
 *
 * Produces standards-compliant downloadable `.pdf` files directly in the browser
 * (and in Node.js unit tests) with zero external PDF dependencies:
 *  - Exact A4 geometry (595.28 x 841.89 pt), repeating headers & table columns
 *  - Helvetica, Helvetica-Bold, Courier, Courier-Bold Type1 fonts (WinAnsiEncoding)
 *  - Summary metric cards, right-aligned monospace numbers, zebra striping
 *  - "Page X of Y" footers and optional statutory audit sign-off strip
 */

import { adToBs, formatBsDisplay, formatNpr, resolveActiveDateAd } from './bikramSambat';
import { computeAccountLedger, type TrialBalanceRow } from './doubleEntry';
import type { PrintableAccountLedgerRow } from './ledgerPdfExport';
import type { Account, CompanyProfile, JournalEntry, Language, StockTransferVoucher } from './types';
import { downloadBinaryFile } from './xlsxWriter';

export interface PdfFormatOptions {
  languageMode?: 'en' | 'ne' | 'bilingual';
  includeZeroBalance?: boolean;
  compactRows?: boolean;
  showAuditFooter?: boolean;
}

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN_X = 36;
const MARGIN_TOP = 38;
const MARGIN_BOTTOM = 44;
const CONTENT_WIDTH = A4_WIDTH - MARGIN_X * 2;

const NEPALI_DIGIT_MAP: Readonly<Record<string, string>> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

/**
 * Normalizes strings for standard PDF Type1 WinAnsiEncoding so numerals,
 * punctuation, and English/romanized text never produce broken PDF streams.
 */
export function normalizePdfAscii(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i] ?? '';
    const nep = NEPALI_DIGIT_MAP[ch];
    if (nep !== undefined) {
      out += nep;
      continue;
    }
    const code = raw.charCodeAt(i);
    if (code === 0x2013 || code === 0x2014) {
      out += '-';
    } else if (code === 0x00b7 || code === 0x2022) {
      out += ' | ';
    } else if (code === 0x2018 || code === 0x2019) {
      out += "'";
    } else if (code === 0x201c || code === 0x201d) {
      out += '"';
    } else if (code >= 32 && code <= 126) {
      out += ch;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function pdfEscape(raw: string): string {
  const safe = normalizePdfAscii(raw);
  return safe.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function truncateText(raw: string, maxChars: number): string {
  const clean = normalizePdfAscii(raw);
  if (clean.length <= maxChars) return clean;
  if (maxChars <= 2) return clean.slice(0, maxChars);
  return `${clean.slice(0, maxChars - 1)}~`;
}

function formatAmountPdf(amount: number, withPrefix = false): string {
  return normalizePdfAscii(formatNpr(amount, withPrefix, 'en'));
}

type PdfFontKey = 'F1' | 'F2' | 'F3' | 'F4';

interface PdfTextStyle {
  font?: PdfFontKey;
  size?: number;
  gray?: number;
  align?: 'left' | 'right' | 'center';
}

class PdfPageBuilder {
  private readonly pages: string[][] = [];
  private currentOps: string[] = [];
  private cursorY = A4_HEIGHT - MARGIN_TOP;
  private readonly onNewPageHeader?: ((builder: PdfPageBuilder, pageIndex: number) => void) | undefined;

  constructor(onNewPageHeader?: (builder: PdfPageBuilder, pageIndex: number) => void) {
    this.onNewPageHeader = onNewPageHeader;
    this.pages.push(this.currentOps);
  }

  get y(): number {
    return this.cursorY;
  }

  set y(val: number) {
    this.cursorY = val;
  }

  get pageCount(): number {
    return this.pages.length;
  }

  newPage(invokeHeader = true): void {
    this.currentOps = [];
    this.pages.push(this.currentOps);
    this.cursorY = A4_HEIGHT - MARGIN_TOP;
    if (invokeHeader && this.onNewPageHeader) {
      this.onNewPageHeader(this, this.pages.length);
    }
  }

  ensureSpace(heightNeeded: number): boolean {
    if (this.cursorY - heightNeeded < MARGIN_BOTTOM) {
      this.newPage(true);
      return true;
    }
    return false;
  }

  rectFill(x: number, y: number, w: number, h: number, gray: number): void {
    const g = Math.max(0, Math.min(1, gray)).toFixed(3);
    this.currentOps.push(`${g} g ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f 0 g`);
  }

  rectStroke(x: number, y: number, w: number, h: number, gray = 0.78, lineWidth = 0.6): void {
    const g = Math.max(0, Math.min(1, gray)).toFixed(3);
    this.currentOps.push(
      `${lineWidth.toFixed(2)} w ${g} G ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S 0 G`
    );
  }

  line(x1: number, y1: number, x2: number, y2: number, gray = 0.75, lineWidth = 0.6): void {
    const g = Math.max(0, Math.min(1, gray)).toFixed(3);
    this.currentOps.push(
      `${lineWidth.toFixed(2)} w ${g} G ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S 0 G`
    );
  }

  text(x: number, y: number, value: string, style?: PdfTextStyle): void {
    const font = style?.font ?? 'F1';
    const size = style?.size ?? 9;
    const gray = Math.max(0, Math.min(1, style?.gray ?? 0.08));
    const escaped = pdfEscape(value);
    if (!escaped) return;
    const approxCharWidth = font === 'F3' || font === 'F4' ? size * 0.6 : size * 0.51;
    const approxWidth = normalizePdfAscii(value).length * approxCharWidth;
    let drawX = x;
    if (style?.align === 'right') {
      drawX = x - approxWidth;
    } else if (style?.align === 'center') {
      drawX = x - approxWidth / 2;
    }
    this.currentOps.push(
      `BT /${font} ${size.toFixed(1)} Tf ${gray.toFixed(3)} g 1 0 0 1 ${drawX.toFixed(2)} ${y.toFixed(2)} Tm (${escaped}) Tj ET`
    );
  }

  finalize(footerLeft: string): Uint8Array {
    const total = this.pages.length;
    for (let i = 0; i < total; i += 1) {
      const ops = this.pages[i];
      if (!ops) continue;
      const lineY = MARGIN_BOTTOM - 12;
      ops.push(`0.50 w 0.800 G ${MARGIN_X.toFixed(2)} ${lineY.toFixed(2)} m ${(A4_WIDTH - MARGIN_X).toFixed(2)} ${lineY.toFixed(2)} l S 0 G`);
      const leftEsc = pdfEscape(truncateText(footerLeft, 76));
      ops.push(`BT /F1 7.5 Tf 0.420 g 1 0 0 1 ${MARGIN_X.toFixed(2)} ${(lineY - 12).toFixed(2)} Tm (${leftEsc}) Tj ET`);
      const rightText = `Page ${i + 1} of ${total}`;
      const rightWidth = rightText.length * (7.5 * 0.51);
      ops.push(
        `BT /F2 7.5 Tf 0.250 g 1 0 0 1 ${(A4_WIDTH - MARGIN_X - rightWidth).toFixed(2)} ${(lineY - 12).toFixed(2)} Tm (${rightText}) Tj ET`
      );
    }
    return assemblePdfBinary(this.pages.map((ops) => ops.join('\n')));
  }
}

function assemblePdfBinary(pageStreams: string[]): Uint8Array {
  const objects: string[] = [];
  const addObject = (body: string): number => {
    objects.push(body);
    return objects.length;
  };

  // 1: Catalog, 2: Pages placeholder, 3..6: Fonts
  addObject('<< /Type /Catalog /Pages 2 0 R >>');
  addObject(''); // placeholder for /Pages
  const f1 = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const f3 = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');
  const f4 = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>');

  const pageObjNums: number[] = [];
  for (const stream of pageStreams) {
    const contentId = addObject(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = addObject(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_WIDTH.toFixed(2)} ${A4_HEIGHT.toFixed(2)}] /Resources << /Font << /F${1} ${f1} 0 R /F${2} ${f2} 0 R /F${3} ${f3} 0 R /F${4} ${f4} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageObjNums.push(pageId);
  }

  objects[1] = `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>`;

  const chunks: string[] = ['%PDF-1.4\n%\xFF\xFF\xFF\xFF\n'];
  const offsets: number[] = [0];
  let byteCursor = chunks[0]?.length ?? 0;

  // Compute exact byte offset using ASCII/Latin-1 byte representation (each char code <= 255)
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(byteCursor);
    const entry = `${i + 1} 0 obj\n${objects[i] ?? ''}\nendobj\n`;
    chunks.push(entry);
    byteCursor += entry.length;
  }

  const xrefOffset = byteCursor;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i < offsets.length; i += 1) {
    xrefLines.push(`${String(offsets[i] ?? 0).padStart(10, '0')} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(xrefLines.join(''));
  chunks.push(trailer);

  const joined = chunks.join('');
  const out = new Uint8Array(joined.length);
  for (let i = 0; i < joined.length; i += 1) {
    out[i] = joined.charCodeAt(i) & 0xff;
  }
  return out;
}

export function downloadPdfFile(filename: string, bytes: Uint8Array): void {
  const safeName = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  downloadBinaryFile(safeName, bytes, 'application/pdf');
}

function drawCompanyHeader(
  pdf: PdfPageBuilder,
  params: {
    company?: CompanyProfile | undefined;
    title: string;
    subtitle: string;
    dateAd?: string | undefined;
  }
): void {
  const effectiveAd = resolveActiveDateAd(params.dateAd ?? params.company?.activeDateAd);
  const bsFormatted = adToBs(effectiveAd).formatted;
  const legal = params.company?.legalName || 'Kosh Accounting Entity';
  const pan = params.company?.panVatNo || '-';
  const fy = params.company?.fiscalYear || '-';
  const metaParts = [`PAN/VAT: ${pan}`, `FY: ${fy}`];
  if (params.company?.address) metaParts.push(params.company.address);
  if (params.company?.phone) metaParts.push(params.company.phone);

  pdf.text(MARGIN_X, pdf.y, truncateText(legal, 46), { font: 'F2', size: 13.5, gray: 0.06 });
  pdf.text(A4_WIDTH - MARGIN_X, pdf.y, truncateText(params.title, 40), {
    font: 'F2',
    size: 11.5,
    gray: 0.06,
    align: 'right',
  });
  pdf.y -= 13;

  pdf.text(MARGIN_X, pdf.y, truncateText(metaParts.join(' | '), 68), {
    font: 'F3',
    size: 7.8,
    gray: 0.35,
  });
  pdf.text(A4_WIDTH - MARGIN_X, pdf.y, truncateText(`${params.subtitle} | ${formatBsDisplay(bsFormatted, 'en')} BS (${effectiveAd} AD)`, 54), {
    font: 'F3',
    size: 7.8,
    gray: 0.35,
    align: 'right',
  });
  pdf.y -= 8;
  pdf.line(MARGIN_X, pdf.y, A4_WIDTH - MARGIN_X, pdf.y, 0.12, 1.4);
  pdf.y -= 14;
}

function drawSummaryStrip(
  pdf: PdfPageBuilder,
  cards: Array<{ label: string; value: string; bold?: boolean }>
): void {
  const boxHeight = 32;
  pdf.ensureSpace(boxHeight + 10);
  const boxBottom = pdf.y - boxHeight;
  pdf.rectStroke(MARGIN_X, boxBottom, CONTENT_WIDTH, boxHeight, 0.72, 0.7);
  const colW = CONTENT_WIDTH / Math.max(1, cards.length);
  cards.forEach((card, idx) => {
    const x = MARGIN_X + idx * colW;
    if (idx > 0) {
      pdf.line(x, boxBottom, x, pdf.y, 0.78, 0.6);
    }
    pdf.text(x + 8, pdf.y - 11, truncateText(card.label, 24), { font: 'F1', size: 7.2, gray: 0.4 });
    pdf.text(x + 8, pdf.y - 24, truncateText(card.value, 24), { font: 'F4', size: 9.2, gray: 0.08 });
  });
  pdf.y = boxBottom - 12;
}

function drawAuditFooterSection(
  pdf: PdfPageBuilder,
  company: CompanyProfile | undefined,
  note: string
): void {
  pdf.ensureSpace(56);
  pdf.y -= 8;
  pdf.line(MARGIN_X, pdf.y, A4_WIDTH - MARGIN_X, pdf.y, 0.75, 0.6);
  pdf.y -= 12;
  pdf.text(MARGIN_X, pdf.y, 'Statutory Audit Verification', { font: 'F2', size: 8.2, gray: 0.1 });
  pdf.text(MARGIN_X, pdf.y - 11, truncateText(note, 78), { font: 'F1', size: 7.5, gray: 0.35 });

  const op = company?.operatorName || 'Prepared By';
  const sig1X = A4_WIDTH - MARGIN_X - 180;
  const sig2X = A4_WIDTH - MARGIN_X - 80;
  pdf.line(sig1X, pdf.y - 22, sig1X + 82, pdf.y - 22, 0.45, 0.6);
  pdf.text(sig1X + 41, pdf.y - 31, truncateText(op, 18), { font: 'F2', size: 7.5, gray: 0.15, align: 'center' });
  pdf.line(sig2X, pdf.y - 22, sig2X + 80, pdf.y - 22, 0.45, 0.6);
  pdf.text(sig2X + 40, pdf.y - 31, 'Authorized Sign', { font: 'F2', size: 7.5, gray: 0.15, align: 'center' });
  pdf.y -= 40;
}

function resolveAccountLabel(acc: { accountName?: string; accountNameNe?: string; name?: string; nameNe?: string }, mode: PdfFormatOptions['languageMode']): string {
  const en = acc.accountName ?? acc.name ?? '';
  const ne = acc.accountNameNe ?? acc.nameNe ?? '';
  if (mode === 'bilingual' && ne) {
    const cleanNe = normalizePdfAscii(ne);
    return cleanNe && cleanNe !== en ? `${en} (${cleanNe})` : en;
  }
  return en || ne;
}

export function buildTrialBalanceBinaryPdf(params: {
  company?: CompanyProfile | undefined;
  language: Language;
  scopeLabel: string;
  voucherCount: number;
  rows: TrialBalanceRow[];
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
  dateAd?: string | undefined;
  options?: PdfFormatOptions | undefined;
}): Uint8Array {
  const opts = params.options ?? {};
  const includeZero = opts.includeZeroBalance ?? false;
  const rowH = opts.compactRows ? 14 : 18;
  const showFooter = opts.showAuditFooter ?? true;
  const filteredRows = includeZero
    ? params.rows
    : params.rows.filter((r) => r.netDebit > 0 || r.netCredit > 0);
  const variance = Math.abs(params.totalDebit - params.totalCredit);

  const drawTableHeader = (b: PdfPageBuilder) => {
    const headerH = 20;
    b.rectFill(MARGIN_X, b.y - headerH, CONTENT_WIDTH, headerH, 0.93);
    b.rectStroke(MARGIN_X, b.y - headerH, CONTENT_WIDTH, headerH, 0.55, 0.8);
    const ty = b.y - 13;
    b.text(MARGIN_X + 6, ty, 'Code', { font: 'F2', size: 8.2 });
    b.text(MARGIN_X + 58, ty, 'Account Head', { font: 'F2', size: 8.2 });
    b.text(MARGIN_X + 275, ty, 'Class', { font: 'F2', size: 8.2 });
    b.text(MARGIN_X + 418, ty, 'Net Debit (NPR)', { font: 'F2', size: 8.2, align: 'right' });
    b.text(A4_WIDTH - MARGIN_X - 6, ty, 'Net Credit (NPR)', { font: 'F2', size: 8.2, align: 'right' });
    b.y -= headerH;
  };

  const pdf = new PdfPageBuilder((b) => {
    drawCompanyHeader(b, {
      company: params.company,
      title: 'Trial Balance Statement',
      subtitle: `${params.scopeLabel} (Cont.)`,
      dateAd: params.dateAd,
    });
    drawTableHeader(b);
  });

  drawCompanyHeader(pdf, {
    company: params.company,
    title: 'Trial Balance Statement',
    subtitle: params.scopeLabel,
    dateAd: params.dateAd,
  });

  drawSummaryStrip(pdf, [
    { label: 'Total Debit', value: formatAmountPdf(params.totalDebit, true) },
    { label: 'Total Credit', value: formatAmountPdf(params.totalCredit, true) },
    { label: 'Posted Vouchers', value: String(params.voucherCount) },
    {
      label: 'Balance Check',
      value: params.isBalanced ? 'Balanced (Dr = Cr)' : `Var ${formatAmountPdf(variance, true)}`,
    },
  ]);

  drawTableHeader(pdf);

  if (filteredRows.length === 0) {
    pdf.rectStroke(MARGIN_X, pdf.y - 26, CONTENT_WIDTH, 26, 0.8, 0.5);
    pdf.text(MARGIN_X + CONTENT_WIDTH / 2, pdf.y - 16, 'No trial balance rows in scope.', {
      font: 'F1',
      size: 8.5,
      gray: 0.45,
      align: 'center',
    });
    pdf.y -= 26;
  } else {
    filteredRows.forEach((r, idx) => {
      pdf.ensureSpace(rowH + 6);
      const top = pdf.y;
      const bottom = top - rowH;
      if (idx % 2 === 1) {
        pdf.rectFill(MARGIN_X, bottom, CONTENT_WIDTH, rowH, 0.975);
      }
      pdf.line(MARGIN_X, bottom, A4_WIDTH - MARGIN_X, bottom, 0.87, 0.45);
      const ty = top - (opts.compactRows ? 10 : 12.5);
      pdf.text(MARGIN_X + 6, ty, r.accountCode, { font: 'F3', size: 8 });
      pdf.text(
        MARGIN_X + 58,
        ty,
        truncateText(resolveAccountLabel(r, opts.languageMode), 42),
        { font: 'F1', size: 8.2 }
      );
      pdf.text(MARGIN_X + 275, ty, r.accountType, { font: 'F1', size: 7.5, gray: 0.35 });
      pdf.text(MARGIN_X + 418, ty, r.netDebit > 0 ? formatAmountPdf(r.netDebit) : '-', {
        font: 'F3',
        size: 8,
        align: 'right',
      });
      pdf.text(A4_WIDTH - MARGIN_X - 6, ty, r.netCredit > 0 ? formatAmountPdf(r.netCredit) : '-', {
        font: 'F3',
        size: 8,
        align: 'right',
      });
      pdf.y = bottom;
    });
  }

  pdf.ensureSpace(24);
  pdf.rectFill(MARGIN_X, pdf.y - 20, CONTENT_WIDTH, 20, 0.94);
  pdf.rectStroke(MARGIN_X, pdf.y - 20, CONTENT_WIDTH, 20, 0.2, 0.9);
  const totY = pdf.y - 13;
  pdf.text(MARGIN_X + 6, totY, 'TOTAL', { font: 'F2', size: 8.5 });
  pdf.text(MARGIN_X + 418, totY, formatAmountPdf(params.totalDebit, true), { font: 'F4', size: 8.2, align: 'right' });
  pdf.text(A4_WIDTH - MARGIN_X - 6, totY, formatAmountPdf(params.totalCredit, true), { font: 'F4', size: 8.2, align: 'right' });
  pdf.y -= 26;

  if (showFooter) {
    drawAuditFooterSection(
      pdf,
      params.company,
      `Generated offline from ${params.voucherCount} posted double-entry vouchers under ${params.scopeLabel}.`
    );
  }

  return pdf.finalize(`Kosh IRD Accounting | Trial Balance | ${params.scopeLabel}`);
}

export function buildAccountLedgerBinaryPdf(params: {
  company?: CompanyProfile | undefined;
  language: Language;
  account: Account;
  scopeLabel: string;
  openingBalance?: number | undefined;
  rows: PrintableAccountLedgerRow[];
  totalDebit: number;
  totalCredit: number;
  dateAd?: string | undefined;
  options?: PdfFormatOptions | undefined;
}): Uint8Array {
  const opts = params.options ?? {};
  const rowH = opts.compactRows ? 14 : 17;
  const showFooter = opts.showAuditFooter ?? true;
  const opening = params.openingBalance ?? 0;
  const closing = params.rows.length > 0 ? (params.rows[params.rows.length - 1]?.runningBalance ?? opening) : opening;

  const drawTableHeader = (b: PdfPageBuilder) => {
    const headerH = 20;
    b.rectFill(MARGIN_X, b.y - headerH, CONTENT_WIDTH, headerH, 0.93);
    b.rectStroke(MARGIN_X, b.y - headerH, CONTENT_WIDTH, headerH, 0.55, 0.8);
    const ty = b.y - 13;
    b.text(MARGIN_X + 5, ty, 'Date (BS)', { font: 'F2', size: 7.8 });
    b.text(MARGIN_X + 66, ty, 'Voucher', { font: 'F2', size: 7.8 });
    b.text(MARGIN_X + 148, ty, 'Narration', { font: 'F2', size: 7.8 });
    b.text(MARGIN_X + 365, ty, 'Debit', { font: 'F2', size: 7.8, align: 'right' });
    b.text(MARGIN_X + 436, ty, 'Credit', { font: 'F2', size: 7.8, align: 'right' });
    b.text(A4_WIDTH - MARGIN_X - 5, ty, 'Balance', { font: 'F2', size: 7.8, align: 'right' });
    b.y -= headerH;
  };

  const accTitle = `${params.account.code} ${params.account.name}`;
  const pdf = new PdfPageBuilder((b) => {
    drawCompanyHeader(b, {
      company: params.company,
      title: `Ledger: ${accTitle}`,
      subtitle: `${params.account.type} | ${params.scopeLabel} (Cont.)`,
      dateAd: params.dateAd,
    });
    drawTableHeader(b);
  });

  drawCompanyHeader(pdf, {
    company: params.company,
    title: `Ledger: ${accTitle}`,
    subtitle: `${params.account.type} | ${params.scopeLabel}`,
    dateAd: params.dateAd,
  });

  drawSummaryStrip(pdf, [
    { label: 'Opening Balance', value: `${formatAmountPdf(Math.abs(opening), true)} ${opening >= 0 ? 'Dr' : 'Cr'}` },
    { label: 'Total Debit', value: formatAmountPdf(params.totalDebit, true) },
    { label: 'Total Credit', value: formatAmountPdf(params.totalCredit, true) },
    { label: 'Closing Balance', value: `${formatAmountPdf(Math.abs(closing), true)} ${closing >= 0 ? 'Dr' : 'Cr'}` },
  ]);

  drawTableHeader(pdf);

  if (params.rows.length === 0) {
    pdf.rectStroke(MARGIN_X, pdf.y - 26, CONTENT_WIDTH, 26, 0.8, 0.5);
    pdf.text(MARGIN_X + CONTENT_WIDTH / 2, pdf.y - 16, 'No ledger transactions recorded in this scope.', {
      font: 'F1',
      size: 8.5,
      gray: 0.45,
      align: 'center',
    });
    pdf.y -= 26;
  } else {
    params.rows.forEach((r, idx) => {
      pdf.ensureSpace(rowH + 6);
      const top = pdf.y;
      const bottom = top - rowH;
      if (idx % 2 === 1) {
        pdf.rectFill(MARGIN_X, bottom, CONTENT_WIDTH, rowH, 0.975);
      }
      pdf.line(MARGIN_X, bottom, A4_WIDTH - MARGIN_X, bottom, 0.87, 0.45);
      const ty = top - (opts.compactRows ? 10 : 12);
      pdf.text(MARGIN_X + 5, ty, r.dateBs, { font: 'F3', size: 7.5 });
      pdf.text(MARGIN_X + 66, ty, truncateText(r.voucherNo, 14), { font: 'F3', size: 7.5 });
      pdf.text(MARGIN_X + 148, ty, truncateText(r.narration, 32), { font: 'F1', size: 7.8 });
      pdf.text(MARGIN_X + 365, ty, r.debit > 0 ? formatAmountPdf(r.debit) : '-', {
        font: 'F3',
        size: 7.6,
        align: 'right',
      });
      pdf.text(MARGIN_X + 436, ty, r.credit > 0 ? formatAmountPdf(r.credit) : '-', {
        font: 'F3',
        size: 7.6,
        align: 'right',
      });
      const balStr = `${formatAmountPdf(Math.abs(r.runningBalance))} ${r.runningBalance >= 0 ? 'Dr' : 'Cr'}`;
      pdf.text(A4_WIDTH - MARGIN_X - 5, ty, balStr, { font: 'F4', size: 7.6, align: 'right' });
      pdf.y = bottom;
    });
  }

  pdf.ensureSpace(24);
  pdf.rectFill(MARGIN_X, pdf.y - 20, CONTENT_WIDTH, 20, 0.94);
  pdf.rectStroke(MARGIN_X, pdf.y - 20, CONTENT_WIDTH, 20, 0.2, 0.9);
  const totY = pdf.y - 13;
  pdf.text(MARGIN_X + 6, totY, `TOTAL (${params.rows.length} lines)`, { font: 'F2', size: 8.2 });
  pdf.text(MARGIN_X + 365, totY, formatAmountPdf(params.totalDebit, true), { font: 'F4', size: 7.8, align: 'right' });
  pdf.text(MARGIN_X + 436, totY, formatAmountPdf(params.totalCredit, true), { font: 'F4', size: 7.8, align: 'right' });
  pdf.text(
    A4_WIDTH - MARGIN_X - 5,
    totY,
    `${formatAmountPdf(Math.abs(closing))} ${closing >= 0 ? 'Dr' : 'Cr'}`,
    { font: 'F4', size: 7.8, align: 'right' }
  );
  pdf.y -= 26;

  if (showFooter) {
    drawAuditFooterSection(
      pdf,
      params.company,
      `Account ${params.account.code} (${params.account.name}) chronological running ledger under ${params.scopeLabel}.`
    );
  }

  return pdf.finalize(`Kosh IRD Accounting | Ledger ${params.account.code} | ${params.scopeLabel}`);
}

export function buildFullGeneralLedgerBinaryPdf(params: {
  company?: CompanyProfile | undefined;
  language: Language;
  scopeLabel: string;
  accounts: Account[];
  journalEntries: JournalEntry[];
  fiscalYear?: string | undefined;
  fromDateAd?: string | undefined;
  toDateAd?: string | undefined;
  dateAd?: string | undefined;
  options?: PdfFormatOptions | undefined;
}): Uint8Array {
  const opts = params.options ?? {};
  const rowH = opts.compactRows ? 13 : 16;
  const showFooter = opts.showAuditFooter ?? true;
  const sorted = [...params.accounts].sort((a, b) => a.code.localeCompare(b.code));

  const pdf = new PdfPageBuilder((b) => {
    drawCompanyHeader(b, {
      company: params.company,
      title: 'Complete General Ledger Book',
      subtitle: `${params.scopeLabel} (Cont.)`,
      dateAd: params.dateAd,
    });
  });

  drawCompanyHeader(pdf, {
    company: params.company,
    title: 'Complete General Ledger Book',
    subtitle: params.scopeLabel,
    dateAd: params.dateAd,
  });

  let activeCount = 0;
  let grandDr = 0;
  let grandCr = 0;

  for (const acc of sorted) {
    const ledger = computeAccountLedger(acc.code, params.accounts, params.journalEntries, {
      ...(params.fiscalYear ? { fiscalYear: params.fiscalYear } : {}),
      ...(params.fromDateAd ? { fromDateAd: params.fromDateAd } : {}),
      ...(params.toDateAd ? { toDateAd: params.toDateAd } : {}),
    });
    if (!opts.includeZeroBalance && ledger.rows.length === 0 && ledger.openingBalance === 0) continue;
    activeCount += 1;
    grandDr += ledger.totalDebit;
    grandCr += ledger.totalCredit;

    pdf.ensureSpace(56);
    // Account section bar
    pdf.rectFill(MARGIN_X, pdf.y - 18, CONTENT_WIDTH, 18, 0.91);
    pdf.rectStroke(MARGIN_X, pdf.y - 18, CONTENT_WIDTH, 18, 0.5, 0.7);
    pdf.text(MARGIN_X + 6, pdf.y - 12, truncateText(`${acc.code} | ${acc.name} (${acc.type})`, 52), {
      font: 'F2',
      size: 8.2,
    });
    pdf.text(
      A4_WIDTH - MARGIN_X - 6,
      pdf.y - 12,
      `Close: ${formatAmountPdf(Math.abs(ledger.closingBalance), true)} ${ledger.closingBalance >= 0 ? 'Dr' : 'Cr'}`,
      { font: 'F4', size: 7.8, align: 'right' }
    );
    pdf.y -= 18;

    // Column headers
    pdf.rectFill(MARGIN_X, pdf.y - 15, CONTENT_WIDTH, 15, 0.96);
    pdf.line(MARGIN_X, pdf.y - 15, A4_WIDTH - MARGIN_X, pdf.y - 15, 0.65, 0.5);
    pdf.text(MARGIN_X + 5, pdf.y - 10.5, 'Date', { font: 'F2', size: 7.2 });
    pdf.text(MARGIN_X + 64, pdf.y - 10.5, 'Voucher', { font: 'F2', size: 7.2 });
    pdf.text(MARGIN_X + 144, pdf.y - 10.5, 'Narration', { font: 'F2', size: 7.2 });
    pdf.text(MARGIN_X + 365, pdf.y - 10.5, 'Debit', { font: 'F2', size: 7.2, align: 'right' });
    pdf.text(MARGIN_X + 436, pdf.y - 10.5, 'Credit', { font: 'F2', size: 7.2, align: 'right' });
    pdf.text(A4_WIDTH - MARGIN_X - 5, pdf.y - 10.5, 'Balance', { font: 'F2', size: 7.2, align: 'right' });
    pdf.y -= 15;

    for (const r of ledger.rows) {
      pdf.ensureSpace(rowH + 4);
      pdf.line(MARGIN_X, pdf.y - rowH, A4_WIDTH - MARGIN_X, pdf.y - rowH, 0.88, 0.4);
      const ty = pdf.y - (opts.compactRows ? 9.5 : 11);
      pdf.text(MARGIN_X + 5, ty, r.dateBs, { font: 'F3', size: 7.2 });
      pdf.text(MARGIN_X + 64, ty, truncateText(r.voucherNo, 14), { font: 'F3', size: 7.2 });
      pdf.text(MARGIN_X + 144, ty, truncateText(r.narration, 32), { font: 'F1', size: 7.4 });
      pdf.text(MARGIN_X + 365, ty, r.debit > 0 ? formatAmountPdf(r.debit) : '-', { font: 'F3', size: 7.2, align: 'right' });
      pdf.text(MARGIN_X + 436, ty, r.credit > 0 ? formatAmountPdf(r.credit) : '-', { font: 'F3', size: 7.2, align: 'right' });
      pdf.text(
        A4_WIDTH - MARGIN_X - 5,
        ty,
        `${formatAmountPdf(Math.abs(r.runningBalance))} ${r.runningBalance >= 0 ? 'Dr' : 'Cr'}`,
        { font: 'F3', size: 7.2, align: 'right' }
      );
      pdf.y -= rowH;
    }

    // Account subtotal
    pdf.ensureSpace(22);
    pdf.rectFill(MARGIN_X, pdf.y - 16, CONTENT_WIDTH, 16, 0.96);
    pdf.line(MARGIN_X, pdf.y - 16, A4_WIDTH - MARGIN_X, pdf.y - 16, 0.5, 0.6);
    pdf.text(MARGIN_X + 5, pdf.y - 11, 'Subtotal', { font: 'F2', size: 7.5 });
    pdf.text(MARGIN_X + 365, pdf.y - 11, formatAmountPdf(ledger.totalDebit), { font: 'F4', size: 7.4, align: 'right' });
    pdf.text(MARGIN_X + 436, pdf.y - 11, formatAmountPdf(ledger.totalCredit), { font: 'F4', size: 7.4, align: 'right' });
    pdf.text(
      A4_WIDTH - MARGIN_X - 5,
      pdf.y - 11,
      `${formatAmountPdf(Math.abs(ledger.closingBalance))} ${ledger.closingBalance >= 0 ? 'Dr' : 'Cr'}`,
      { font: 'F4', size: 7.4, align: 'right' }
    );
    pdf.y -= 24;
  }

  pdf.ensureSpace(28);
  pdf.rectFill(MARGIN_X, pdf.y - 22, CONTENT_WIDTH, 22, 0.93);
  pdf.rectStroke(MARGIN_X, pdf.y - 22, CONTENT_WIDTH, 22, 0.15, 1);
  pdf.text(MARGIN_X + 6, pdf.y - 14, `GRAND TOTAL (${activeCount} active accounts)`, { font: 'F2', size: 8.5 });
  pdf.text(
    A4_WIDTH - MARGIN_X - 6,
    pdf.y - 14,
    `Dr ${formatAmountPdf(grandDr, true)} | Cr ${formatAmountPdf(grandCr, true)}`,
    { font: 'F4', size: 8.2, align: 'right' }
  );
  pdf.y -= 28;

  if (showFooter) {
    drawAuditFooterSection(pdf, params.company, `Complete General Ledger book under ${params.scopeLabel}.`);
  }

  return pdf.finalize(`Kosh IRD Accounting | General Ledger (${activeCount} accounts)`);
}

export function buildTransferVoucherBinaryPdf(params: {
  company?: CompanyProfile | undefined;
  voucher: StockTransferVoucher;
}): Uint8Array {
  const { voucher } = params;
  const pdf = new PdfPageBuilder((b) => {
    drawCompanyHeader(b, {
      company: params.company,
      title: `Stock Transfer Voucher: ${voucher.transferNo}`,
      subtitle: `${voucher.fromGodownName} -> ${voucher.toGodownName} (Cont.)`,
      dateAd: voucher.dateAd,
    });
  });

  drawCompanyHeader(pdf, {
    company: params.company,
    title: `Stock Transfer Voucher: ${voucher.transferNo}`,
    subtitle: `Status: ${voucher.status} | BS ${voucher.dateBs}`,
    dateAd: voucher.dateAd,
  });

  drawSummaryStrip(pdf, [
    { label: 'From Branch / Godown', value: voucher.fromGodownName },
    { label: 'To Branch / Godown', value: voucher.toGodownName },
    { label: 'Vehicle / Driver', value: voucher.vehicleNo ? `${voucher.vehicleNo} ${voucher.driverName ?? ''}` : (voucher.driverName || 'Internal') },
    { label: 'Est. Transfer Value', value: formatAmountPdf(voucher.totalEstimatedValue, true) },
  ]);

  const headerH = 20;
  pdf.rectFill(MARGIN_X, pdf.y - headerH, CONTENT_WIDTH, headerH, 0.93);
  pdf.rectStroke(MARGIN_X, pdf.y - headerH, CONTENT_WIDTH, headerH, 0.55, 0.8);
  const hy = pdf.y - 13;
  pdf.text(MARGIN_X + 6, hy, 'SKU', { font: 'F2', size: 8 });
  pdf.text(MARGIN_X + 76, hy, 'Item Description', { font: 'F2', size: 8 });
  pdf.text(MARGIN_X + 275, hy, 'Batch', { font: 'F2', size: 8 });
  pdf.text(MARGIN_X + 355, hy, 'Dispatched', { font: 'F2', size: 8, align: 'right' });
  pdf.text(MARGIN_X + 415, hy, 'Received', { font: 'F2', size: 8, align: 'right' });
  pdf.text(A4_WIDTH - MARGIN_X - 6, hy, 'Est. Value', { font: 'F2', size: 8, align: 'right' });
  pdf.y -= headerH;

  for (let i = 0; i < voucher.lines.length; i += 1) {
    const line = voucher.lines[i];
    if (!line) continue;
    pdf.ensureSpace(20);
    const rowH = 18;
    if (i % 2 === 1) pdf.rectFill(MARGIN_X, pdf.y - rowH, CONTENT_WIDTH, rowH, 0.975);
    pdf.line(MARGIN_X, pdf.y - rowH, A4_WIDTH - MARGIN_X, pdf.y - rowH, 0.87, 0.45);
    const ty = pdf.y - 12.5;
    pdf.text(MARGIN_X + 6, ty, line.sku, { font: 'F3', size: 8 });
    pdf.text(MARGIN_X + 76, ty, truncateText(line.itemName, 34), { font: 'F1', size: 8 });
    pdf.text(MARGIN_X + 275, ty, line.batchNo ? truncateText(line.batchNo, 12) : '-', { font: 'F3', size: 7.5 });
    pdf.text(MARGIN_X + 355, ty, `${line.dispatchedQty} ${line.unit}`, { font: 'F3', size: 7.8, align: 'right' });
    pdf.text(MARGIN_X + 415, ty, `${line.receivedQty} ${line.unit}`, { font: 'F3', size: 7.8, align: 'right' });
    pdf.text(
      A4_WIDTH - MARGIN_X - 6,
      ty,
      formatAmountPdf(line.dispatchedQty * line.unitCost),
      { font: 'F3', size: 7.8, align: 'right' }
    );
    pdf.y -= rowH;
  }

  drawAuditFooterSection(
    pdf,
    params.company,
    `Inter-branch stock transfer ${voucher.transferNo} dispatched by ${voucher.dispatchedBy}${voucher.receivedBy ? `, received by ${voucher.receivedBy}` : ''}.`
  );

  return pdf.finalize(`Kosh Logistics | ${voucher.transferNo}`);
}
