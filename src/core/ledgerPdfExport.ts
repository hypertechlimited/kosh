import { adToBs, formatBsDisplay, formatNpr, resolveActiveDateAd } from './bikramSambat';
import { computeAccountLedger, type TrialBalanceRow } from './doubleEntry';
import {
  escapePrintHtmlText,
  printElementIsolated,
  sanitizePrintHtmlFragment,
  type ExtendedPrintFormat,
} from './printEngine';
import type { PdfFormatOptions } from './pdfWriter';
import type { Account, CompanyProfile, JournalEntry, Language, StockTransferVoucher, TaxRulePack } from './types';

export type { PdfFormatOptions };

function renderBrandHeader(params: {
  company?: CompanyProfile | undefined;
  language: Language;
  titleEn: string;
  titleNe: string;
  subtitle: string;
  dateAd?: string | undefined;
}): string {
  const { company, language, titleEn, titleNe, subtitle } = params;
  const effectiveAd = resolveActiveDateAd(params.dateAd ?? company?.activeDateAd);
  const bsFormatted = adToBs(effectiveAd).formatted;
  const legal = escapePrintHtmlText(company?.legalName || 'Kosh Accounting Entity');
  const pan = escapePrintHtmlText(company?.panVatNo || '—');
  const addr = escapePrintHtmlText(company?.address || '');
  const phone = escapePrintHtmlText(company?.phone || '');
  const fy = escapePrintHtmlText(company?.fiscalYear || '—');
  const docTitle = escapePrintHtmlText(language === 'ne' ? titleNe : titleEn);
  const docAlt = escapePrintHtmlText(language === 'ne' ? titleEn : titleNe);
  const sub = escapePrintHtmlText(subtitle);
  const genDate = escapePrintHtmlText(`${formatBsDisplay(bsFormatted, language)} BS · ${effectiveAd} AD`);

  const metaParts = [`PAN/VAT: ${pan}`, `FY: ${fy}`];
  if (addr) metaParts.push(addr);
  if (phone) metaParts.push(phone);

  return `
    <div style="border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px;">
      <div>
        <div style="font-size: 16px; font-weight: 700; color: #0f172a; line-height: 1.25;">${legal}</div>
        <div style="font-size: 10px; color: #475569; margin-top: 3px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;">${metaParts.join(' · ')}</div>
      </div>
      <div style="text-align: right; flex-shrink: 0;">
        <div style="font-size: 13px; font-weight: 700; color: #0f172a;">${docTitle}</div>
        <div style="font-size: 10px; color: #475569;">${docAlt}</div>
        <div style="font-size: 9.5px; color: #64748b; margin-top: 3px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;">${sub} · ${genDate}</div>
      </div>
    </div>`;
}

function renderAuditFooter(params: {
  company?: CompanyProfile | undefined;
  language: Language;
  integrityNote: string;
}): string {
  const op = escapePrintHtmlText(params.company?.operatorName || 'Prepared by');
  const note = escapePrintHtmlText(params.integrityNote);
  return `
    <div style="margin-top: 22px; padding-top: 10px; border-top: 1px solid #cbd5e1; font-size: 9.5px; color: #475569; display: flex; justify-content: space-between; align-items: flex-end; gap: 24px;" class="print-break-avoid">
      <div style="max-width: 62%;">
        <div style="font-weight: 600; color: #0f172a;">${escapePrintHtmlText(params.language === 'ne' ? 'वैधानिक अडिट प्रमाण' : 'Statutory Audit Note')}</div>
        <div style="margin-top: 2px;">${note}</div>
      </div>
      <div style="display: flex; gap: 28px; flex-shrink: 0; text-align: center;">
        <div>
          <div style="width: 110px; border-top: 1px solid #64748b; padding-top: 4px; color: #0f172a; font-weight: 600;">${op}</div>
          <div style="font-size: 8.5px; color: #64748b;">Prepared By / तयारकर्ता</div>
        </div>
        <div>
          <div style="width: 110px; border-top: 1px solid #64748b; padding-top: 4px; color: #0f172a; font-weight: 600;">Authorized Sign</div>
          <div style="font-size: 8.5px; color: #64748b;">Stamp & Signature / छाप</div>
        </div>
      </div>
    </div>`;
}

function baseWrapper(innerHtml: string): string {
  return `<div style="font-family: 'DM Sans', 'Noto Sans Devanagari', system-ui, -apple-system, sans-serif; color: #0f172a; font-size: 10.5px; line-height: 1.4;">${innerHtml}</div>`;
}

export function buildTrialBalancePdfHtml(params: {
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
}): string {
  const { language, totalDebit, totalCredit, isBalanced, voucherCount } = params;
  const opts = params.options ?? {};
  const includeZero = opts.includeZeroBalance ?? false;
  const langMode = opts.languageMode ?? language;
  const cellPad = opts.compactRows ? '3px 6px' : '5px 7px';
  const showFooter = opts.showAuditFooter ?? true;
  const rows = includeZero ? params.rows : params.rows.filter((r) => r.netDebit > 0 || r.netCredit > 0);
  const variance = Math.abs(totalDebit - totalCredit);
  const bodyRows = rows
    .map((r, idx) => {
      const nameEn = escapePrintHtmlText(r.accountName);
      const nameNe = escapePrintHtmlText(r.accountNameNe);
      const primary = langMode === 'ne' ? nameNe : nameEn;
      const secondary =
        langMode === 'bilingual' && nameNe && nameNe !== nameEn
          ? `<span style="color:#64748b; font-size:9.5px;"> · ${nameNe}</span>`
          : '';
      const dr = r.netDebit > 0 ? escapePrintHtmlText(formatNpr(r.netDebit, false, language)) : '-';
      const cr = r.netCredit > 0 ? escapePrintHtmlText(formatNpr(r.netCredit, false, language)) : '-';
      const bg = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
      return `
        <tr style="background: ${bg}; border-bottom: 1px solid #e2e8f0;">
          <td style="padding: ${cellPad}; font-family: ui-monospace, monospace;">${escapePrintHtmlText(r.accountCode)}</td>
          <td style="padding: ${cellPad};"><strong>${primary}</strong>${secondary}</td>
          <td style="padding: ${cellPad}; color: #475569; font-size: 9.5px;">${escapePrintHtmlText(r.accountType)}</td>
          <td style="padding: ${cellPad}; text-align: right; font-family: ui-monospace, monospace;">${dr}</td>
          <td style="padding: ${cellPad}; text-align: right; font-family: ui-monospace, monospace;">${cr}</td>
        </tr>`;
    })
    .join('');

  const summaryStrip = `
    <div style="display: grid; grid-template-columns: repeat(4, 1fr); border: 1px solid #cbd5e1; margin-bottom: 12px;" class="print-break-avoid">
      <div style="padding: 7px 10px; border-right: 1px solid #cbd5e1;">
        <div style="font-size: 9px; color: #64748b;">Total Debit / कुल डेबिट</div>
        <div style="font-size: 12px; font-weight: 700; font-family: ui-monospace, monospace; margin-top: 2px;">${escapePrintHtmlText(formatNpr(totalDebit, true, language))}</div>
      </div>
      <div style="padding: 7px 10px; border-right: 1px solid #cbd5e1;">
        <div style="font-size: 9px; color: #64748b;">Total Credit / कुल क्रेडिट</div>
        <div style="font-size: 12px; font-weight: 700; font-family: ui-monospace, monospace; margin-top: 2px;">${escapePrintHtmlText(formatNpr(totalCredit, true, language))}</div>
      </div>
      <div style="padding: 7px 10px; border-right: 1px solid #cbd5e1;">
        <div style="font-size: 9px; color: #64748b;">Vouchers / भौचर संख्या</div>
        <div style="font-size: 12px; font-weight: 700; font-family: ui-monospace, monospace; margin-top: 2px;">${voucherCount}</div>
      </div>
      <div style="padding: 7px 10px;">
        <div style="font-size: 9px; color: #64748b;">Check / सन्तुलन अवस्था</div>
        <div style="font-size: 11px; font-weight: 700; margin-top: 2px; color: ${isBalanced ? '#065f46' : '#9f1239'};">${isBalanced ? 'Balanced (Dr = Cr)' : `Variance ${escapePrintHtmlText(formatNpr(variance, true, language))}`}</div>
      </div>
    </div>`;

  const html = baseWrapper(`
    ${renderBrandHeader({
      company: params.company,
      language,
      titleEn: 'Trial Balance Statement',
      titleNe: 'सन्तुलन परीक्षण विवरण',
      subtitle: params.scopeLabel,
      dateAd: params.dateAd,
    })}
    ${summaryStrip}
    <table data-print-table="true" style="width: 100%; border-collapse: collapse; border: 1px solid #cbd5e1;">
      <thead>
        <tr style="background: #f1f5f9; border-bottom: 1.5px solid #0f172a;">
          <th style="padding: 6px 7px; text-align: left; width: 64px;">Code</th>
          <th style="padding: 6px 7px; text-align: left;">Account Head / खाताको शीर्षक</th>
          <th style="padding: 6px 7px; text-align: left; width: 84px;">Class</th>
          <th style="padding: 6px 7px; text-align: right; width: 118px;">Net Debit (NPR)</th>
          <th style="padding: 6px 7px; text-align: right; width: 118px;">Net Credit (NPR)</th>
        </tr>
      </thead>
      <tbody>${bodyRows || `<tr><td colspan="5" style="padding: 16px; text-align: center; color: #64748b;">No posted entries in scope.</td></tr>`}</tbody>
      <tfoot>
        <tr style="background: #f8fafc; border-top: 1.5px solid #0f172a; font-weight: 700;">
          <td colspan="3" style="padding: 7px;">TOTAL / जम्मा</td>
          <td style="padding: 7px; text-align: right; font-family: ui-monospace, monospace;">${escapePrintHtmlText(formatNpr(totalDebit, true, language))}</td>
          <td style="padding: 7px; text-align: right; font-family: ui-monospace, monospace;">${escapePrintHtmlText(formatNpr(totalCredit, true, language))}</td>
        </tr>
      </tfoot>
    </table>
    ${showFooter ? renderAuditFooter({
      company: params.company,
      language,
      integrityNote: `Generated from ${voucherCount} posted double-entry vouchers under ${params.scopeLabel}. ${isBalanced ? 'Verified Dr = Cr.' : `Out of balance by NPR ${variance.toFixed(2)}.`}`,
    }) : ''}
  `);
  return sanitizePrintHtmlFragment(html);
}

export interface PrintableAccountLedgerRow {
  dateBs: string;
  voucherNo: string;
  narration: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

export function buildAccountLedgerPdfHtml(params: {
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
}): string {
  const { language, account, rows, totalDebit, totalCredit } = params;
  const opts = params.options ?? {};
  const cellPad = opts.compactRows ? '3px 5px' : '5px 6px';
  const showFooter = opts.showAuditFooter ?? true;
  const opening = params.openingBalance ?? 0;
  const closing = rows.length > 0 ? (rows[rows.length - 1]?.runningBalance ?? opening) : opening;

  const bodyRows = rows
    .map((r, idx) => {
      const bg = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
      const dr = r.debit > 0 ? escapePrintHtmlText(formatNpr(r.debit, false, language)) : '-';
      const cr = r.credit > 0 ? escapePrintHtmlText(formatNpr(r.credit, false, language)) : '-';
      const bal = `${escapePrintHtmlText(formatNpr(Math.abs(r.runningBalance), false, language))} ${r.runningBalance >= 0 ? 'Dr' : 'Cr'}`;
      return `
        <tr style="background: ${bg}; border-bottom: 1px solid #e2e8f0;">
          <td style="padding: ${cellPad}; font-family: ui-monospace, monospace; white-space: nowrap;">${escapePrintHtmlText(formatBsDisplay(r.dateBs, language))}</td>
          <td style="padding: ${cellPad}; font-family: ui-monospace, monospace; white-space: nowrap;">${escapePrintHtmlText(r.voucherNo)}</td>
          <td style="padding: ${cellPad};">${escapePrintHtmlText(r.narration)}</td>
          <td style="padding: ${cellPad}; text-align: right; font-family: ui-monospace, monospace; white-space: nowrap;">${dr}</td>
          <td style="padding: ${cellPad}; text-align: right; font-family: ui-monospace, monospace; white-space: nowrap;">${cr}</td>
          <td style="padding: ${cellPad}; text-align: right; font-family: ui-monospace, monospace; font-weight: 600; white-space: nowrap;">${bal}</td>
        </tr>`;
    })
    .join('');

  const html = baseWrapper(`
    ${renderBrandHeader({
      company: params.company,
      language,
      titleEn: `General Ledger · ${account.code} ${account.name}`,
      titleNe: `खाता विवरण · ${account.code} ${account.nameNe}`,
      subtitle: `${account.type} · ${params.scopeLabel}`,
      dateAd: params.dateAd,
    })}
    <div style="display: grid; grid-template-columns: repeat(4, 1fr); border: 1px solid #cbd5e1; margin-bottom: 12px;" class="print-break-avoid">
      <div style="padding: 7px 10px; border-right: 1px solid #cbd5e1;">
        <div style="font-size: 9px; color: #64748b;">Opening / प्रारम्भिक</div>
        <div style="font-size: 11.5px; font-weight: 700; font-family: ui-monospace, monospace; margin-top: 2px;">${escapePrintHtmlText(formatNpr(Math.abs(opening), true, language))} ${opening >= 0 ? 'Dr' : 'Cr'}</div>
      </div>
      <div style="padding: 7px 10px; border-right: 1px solid #cbd5e1;">
        <div style="font-size: 9px; color: #64748b;">Total Debit / कुल डेबिट</div>
        <div style="font-size: 11.5px; font-weight: 700; font-family: ui-monospace, monospace; margin-top: 2px;">${escapePrintHtmlText(formatNpr(totalDebit, true, language))}</div>
      </div>
      <div style="padding: 7px 10px; border-right: 1px solid #cbd5e1;">
        <div style="font-size: 9px; color: #64748b;">Total Credit / कुल क्रेडिट</div>
        <div style="font-size: 11.5px; font-weight: 700; font-family: ui-monospace, monospace; margin-top: 2px;">${escapePrintHtmlText(formatNpr(totalCredit, true, language))}</div>
      </div>
      <div style="padding: 7px 10px;">
        <div style="font-size: 9px; color: #64748b;">Closing / अन्तिम बाँकी</div>
        <div style="font-size: 11.5px; font-weight: 700; font-family: ui-monospace, monospace; margin-top: 2px;">${escapePrintHtmlText(formatNpr(Math.abs(closing), true, language))} ${closing >= 0 ? 'Dr' : 'Cr'}</div>
      </div>
    </div>
    <table data-print-table="true" style="width: 100%; border-collapse: collapse; border: 1px solid #cbd5e1;">
      <thead>
        <tr style="background: #f1f5f9; border-bottom: 1.5px solid #0f172a;">
          <th style="padding: 6px; text-align: left; width: 76px;">Date (BS)</th>
          <th style="padding: 6px; text-align: left; width: 96px;">Voucher</th>
          <th style="padding: 6px; text-align: left;">Narration / विवरण</th>
          <th style="padding: 6px; text-align: right; width: 88px;">Debit</th>
          <th style="padding: 6px; text-align: right; width: 88px;">Credit</th>
          <th style="padding: 6px; text-align: right; width: 104px;">Balance</th>
        </tr>
      </thead>
      <tbody>${bodyRows || `<tr><td colspan="6" style="padding: 16px; text-align: center; color: #64748b;">No ledger entries recorded.</td></tr>`}</tbody>
      <tfoot>
        <tr style="background: #f8fafc; border-top: 1.5px solid #0f172a; font-weight: 700;">
          <td colspan="3" style="padding: 6px;">TOTAL / जम्मा (${rows.length} lines)</td>
          <td style="padding: 6px; text-align: right; font-family: ui-monospace, monospace;">${escapePrintHtmlText(formatNpr(totalDebit, true, language))}</td>
          <td style="padding: 6px; text-align: right; font-family: ui-monospace, monospace;">${escapePrintHtmlText(formatNpr(totalCredit, true, language))}</td>
          <td style="padding: 6px; text-align: right; font-family: ui-monospace, monospace;">${escapePrintHtmlText(formatNpr(Math.abs(closing), true, language))} ${closing >= 0 ? 'Dr' : 'Cr'}</td>
        </tr>
      </tfoot>
    </table>
    ${showFooter ? renderAuditFooter({
      company: params.company,
      language,
      integrityNote: `Account ${account.code} (${account.name}) chronological running ledger extract under ${params.scopeLabel}.`,
    }) : ''}
  `);
  return sanitizePrintHtmlFragment(html);
}

export function buildFullGeneralLedgerPdfHtml(params: {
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
}): string {
  const { language, accounts, journalEntries } = params;
  const opts = params.options ?? {};
  const includeZero = opts.includeZeroBalance ?? false;
  const cellPad = opts.compactRows ? '3px 5px' : '4px 6px';
  const showFooter = opts.showAuditFooter ?? true;
  const sections: string[] = [];
  let grandDr = 0;
  let grandCr = 0;
  let activeCount = 0;

  const sorted = [...accounts].sort((a, b) => a.code.localeCompare(b.code));
  for (const acc of sorted) {
    const ledger = computeAccountLedger(acc.code, accounts, journalEntries, {
      ...(params.fiscalYear ? { fiscalYear: params.fiscalYear } : {}),
      ...(params.fromDateAd ? { fromDateAd: params.fromDateAd } : {}),
      ...(params.toDateAd ? { toDateAd: params.toDateAd } : {}),
    });
    if (!includeZero && ledger.rows.length === 0 && ledger.openingBalance === 0) continue;
    activeCount += 1;
    grandDr += ledger.totalDebit;
    grandCr += ledger.totalCredit;

    const lineRows = ledger.rows
      .map(
        (r) => `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: ${cellPad}; font-family: ui-monospace, monospace; white-space: nowrap;">${escapePrintHtmlText(formatBsDisplay(r.dateBs, language))}</td>
            <td style="padding: ${cellPad}; font-family: ui-monospace, monospace; white-space: nowrap;">${escapePrintHtmlText(r.voucherNo)}</td>
            <td style="padding: ${cellPad};">${escapePrintHtmlText(r.narration)}</td>
            <td style="padding: ${cellPad}; text-align: right; font-family: ui-monospace, monospace;">${r.debit > 0 ? escapePrintHtmlText(formatNpr(r.debit, false, language)) : '-'}</td>
            <td style="padding: ${cellPad}; text-align: right; font-family: ui-monospace, monospace;">${r.credit > 0 ? escapePrintHtmlText(formatNpr(r.credit, false, language)) : '-'}</td>
            <td style="padding: ${cellPad}; text-align: right; font-family: ui-monospace, monospace;">${escapePrintHtmlText(formatNpr(Math.abs(r.runningBalance), false, language))} ${r.runningBalance >= 0 ? 'Dr' : 'Cr'}</td>
          </tr>`
      )
      .join('');

    sections.push(`
      <div style="margin-bottom: 14px;" class="print-break-avoid">
        <div style="background: #f1f5f9; border: 1px solid #cbd5e1; border-bottom: none; padding: 5px 8px; display: flex; justify-content: space-between; font-weight: 700;">
          <span>${escapePrintHtmlText(acc.code)} · ${escapePrintHtmlText(language === 'ne' ? acc.nameNe : acc.name)} <span style="font-weight: 400; color: #475569;">(${escapePrintHtmlText(acc.type)})</span></span>
          <span style="font-family: ui-monospace, monospace;">Closing: ${escapePrintHtmlText(formatNpr(Math.abs(ledger.closingBalance), true, language))} ${ledger.closingBalance >= 0 ? 'Dr' : 'Cr'}</span>
        </div>
        <table data-print-table="true" style="width: 100%; border-collapse: collapse; border: 1px solid #cbd5e1; font-size: 9.5px;">
          <thead>
            <tr style="border-bottom: 1px solid #94a3b8; background: #f8fafc;">
              <th style="padding: 4px 6px; text-align: left; width: 70px;">Date (BS)</th>
              <th style="padding: 4px 6px; text-align: left; width: 90px;">Voucher</th>
              <th style="padding: 4px 6px; text-align: left;">Narration</th>
              <th style="padding: 4px 6px; text-align: right; width: 82px;">Debit</th>
              <th style="padding: 4px 6px; text-align: right; width: 82px;">Credit</th>
              <th style="padding: 4px 6px; text-align: right; width: 96px;">Balance</th>
            </tr>
          </thead>
          <tbody>${lineRows}</tbody>
          <tfoot>
            <tr style="background: #f8fafc; border-top: 1px solid #64748b; font-weight: 700;">
              <td colspan="3" style="padding: 4px 6px;">Account Subtotal</td>
              <td style="padding: 4px 6px; text-align: right; font-family: ui-monospace, monospace;">${escapePrintHtmlText(formatNpr(ledger.totalDebit, false, language))}</td>
              <td style="padding: 4px 6px; text-align: right; font-family: ui-monospace, monospace;">${escapePrintHtmlText(formatNpr(ledger.totalCredit, false, language))}</td>
              <td style="padding: 4px 6px; text-align: right; font-family: ui-monospace, monospace;">${escapePrintHtmlText(formatNpr(Math.abs(ledger.closingBalance), false, language))} ${ledger.closingBalance >= 0 ? 'Dr' : 'Cr'}</td>
            </tr>
          </tfoot>
        </table>
      </div>`);
  }

  const html = baseWrapper(`
    ${renderBrandHeader({
      company: params.company,
      language,
      titleEn: 'Complete General Ledger Book',
      titleNe: 'सम्पूर्ण मुख्य खाता (General Ledger)',
      subtitle: `${params.scopeLabel} · ${activeCount} accounts`,
      dateAd: params.dateAd,
    })}
    ${sections.join('') || `<p style="text-align:center; padding: 20px; color: #64748b;">No active ledger accounts in scope.</p>`}
    <div style="border: 1.5px solid #0f172a; padding: 8px 10px; background: #f8fafc; display: flex; justify-content: space-between; font-weight: 700; font-family: ui-monospace, monospace;" class="print-break-avoid">
      <span>GRAND TOTAL (${activeCount} active accounts)</span>
      <span>Dr ${escapePrintHtmlText(formatNpr(grandDr, true, language))} &nbsp;|&nbsp; Cr ${escapePrintHtmlText(formatNpr(grandCr, true, language))}</span>
    </div>
    ${showFooter ? renderAuditFooter({
      company: params.company,
      language,
      integrityNote: `Complete General Ledger book grouped by GL account code under ${params.scopeLabel}.`,
    }) : ''}
  `);
  return sanitizePrintHtmlFragment(html);
}

export function buildTaxSlabReferencePdfHtml(params: {
  company?: CompanyProfile | undefined;
  language: Language;
  pack: TaxRulePack;
  dateAd?: string | undefined;
}): string {
  const { language, pack } = params;
  const renderTable = (heading: string, slabs: TaxRulePack['unifiedSalarySlabs']) => {
    let cum = 0;
    const rows = slabs
      .map((s, idx) => {
        const start = cum;
        const label =
          s.limitWidthNpr === null
            ? `Above ${formatNpr(start, true, language)}`
            : `${formatNpr(start, true, language)} – ${formatNpr(start + s.limitWidthNpr, true, language)}`;
        if (s.limitWidthNpr !== null) cum += s.limitWidthNpr;
        return `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 5px 8px; font-family: ui-monospace, monospace;">#${idx + 1}</td>
            <td style="padding: 5px 8px;">${escapePrintHtmlText(label)}</td>
            <td style="padding: 5px 8px; text-align: right; font-family: ui-monospace, monospace;">${s.limitWidthNpr === null ? 'Balance' : escapePrintHtmlText(formatNpr(s.limitWidthNpr, true, language))}</td>
            <td style="padding: 5px 8px; text-align: right; font-weight: 700; font-family: ui-monospace, monospace;">${(s.rate * 100).toFixed(1)}%</td>
          </tr>`;
      })
      .join('');
    return `
      <div style="margin-bottom: 14px;" class="print-break-avoid">
        <div style="font-weight: 700; margin-bottom: 4px; color: #0f172a;">${escapePrintHtmlText(heading)}</div>
        <table data-print-table="true" style="width: 100%; border-collapse: collapse; border: 1px solid #cbd5e1;">
          <thead>
            <tr style="background: #f1f5f9; border-bottom: 1px solid #0f172a;">
              <th style="padding: 5px 8px; text-align: left; width: 42px;">Slab</th>
              <th style="padding: 5px 8px; text-align: left;">Taxable Income Band</th>
              <th style="padding: 5px 8px; text-align: right; width: 130px;">Band Width</th>
              <th style="padding: 5px 8px; text-align: right; width: 70px;">Rate</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  };

  const tdsRows = Object.entries(pack.tdsRates ?? {})
    .map(
      ([code, rate]) => `
        <tr style="border-bottom: 1px solid #e2e8f0;">
          <td style="padding: 4px 8px; font-family: ui-monospace, monospace;">${escapePrintHtmlText(code)}</td>
          <td style="padding: 4px 8px; text-align: right; font-family: ui-monospace, monospace; font-weight: 700;">${Number(rate).toFixed(1)}%</td>
        </tr>`
    )
    .join('');

  const html = baseWrapper(`
    ${renderBrandHeader({
      company: params.company,
      language,
      titleEn: `IRD Nepal Tax Slab Schedule (${pack.effectiveFy})`,
      titleNe: `आन्तरिक राजस्व कर स्ल्याब तालिका (${pack.effectiveFy})`,
      subtitle: `${pack.packId} · ${pack.trustLevel}`,
      dateAd: params.dateAd,
    })}
    <div style="margin-bottom: 12px; font-size: 10px; color: #334155;">
      <strong>${escapePrintHtmlText(pack.title)}</strong> · Female Resident Rebate: <strong>${(pack.femaleRebateRate * 100).toFixed(1)}%</strong> · 1% SST waived on first bracket for SSF-enrolled employees.
    </div>
    ${renderTable('Unified Salary Tax Slabs (FY 2083/84+)', pack.unifiedSalarySlabs)}
    ${renderTable('Classic Single Individual Slabs', pack.classicSingleSlabs)}
    ${renderTable('Classic Married Couple Slabs', pack.classicMarriedSlabs)}
    ${tdsRows ? `
      <div style="margin-bottom: 14px;" class="print-break-avoid">
        <div style="font-weight: 700; margin-bottom: 4px; color: #0f172a;">Withholding TDS Rates (Heading 11112 / 11113)</div>
        <table data-print-table="true" style="width: 100%; border-collapse: collapse; border: 1px solid #cbd5e1; max-width: 340px;">
          <thead><tr style="background: #f1f5f9; border-bottom: 1px solid #0f172a;"><th style="padding: 4px 8px; text-align: left;">Category Code</th><th style="padding: 4px 8px; text-align: right;">Rate %</th></tr></thead>
          <tbody>${tdsRows}</tbody>
        </table>
      </div>` : ''}
    ${renderAuditFooter({
      company: params.company,
      language,
      integrityNote: `Reference tax rule schedule (${pack.packId}). Verify against latest Nepal Finance Act gazette before final filing.`,
    })}
  `);
  return sanitizePrintHtmlFragment(html);
}

/**
 * Prints sanitized HTML inside the isolated sandboxed print iframe with exact
 * page geometry (defaults to A4 portrait PDF/print export).
 */
export function printSanitizedHtmlReport(params: {
  rawHtml: string;
  title: string;
  format?: ExtendedPrintFormat | undefined;
}): boolean {
  if (typeof document === 'undefined') return false;
  const safeHtml = sanitizePrintHtmlFragment(params.rawHtml);
  const host = document.createElement('div');
  host.innerHTML = safeHtml;
  return printElementIsolated({
    element: host,
    format: params.format ?? 'a4',
    title: params.title,
  });
}

export function buildTransferVoucherPdfHtml(params: {
  company?: CompanyProfile | undefined;
  language: Language;
  voucher: StockTransferVoucher;
}): string {
  const { language, voucher } = params;
  const rowsHtml = voucher.lines
    .map(
      (line, idx) => `
      <tr style="background: ${idx % 2 === 1 ? '#f8fafc' : '#ffffff'}; border-bottom: 1px solid #e2e8f0;">
        <td style="padding: 5px 7px; font-family: ui-monospace, monospace;">${escapePrintHtmlText(line.sku)}</td>
        <td style="padding: 5px 7px;"><strong>${escapePrintHtmlText(line.itemName)}</strong></td>
        <td style="padding: 5px 7px; font-family: ui-monospace, monospace;">${escapePrintHtmlText(line.batchNo || '-')}</td>
        <td style="padding: 5px 7px; text-align: right; font-family: ui-monospace, monospace;">${line.dispatchedQty} ${escapePrintHtmlText(line.unit)}</td>
        <td style="padding: 5px 7px; text-align: right; font-family: ui-monospace, monospace;">${line.receivedQty} ${escapePrintHtmlText(line.unit)}</td>
        <td style="padding: 5px 7px; text-align: right; font-family: ui-monospace, monospace;">${escapePrintHtmlText(formatNpr(line.dispatchedQty * line.unitCost, false, language))}</td>
      </tr>`
    )
    .join('');

  const html = baseWrapper(`
    ${renderBrandHeader({
      company: params.company,
      language,
      titleEn: `Stock Transfer Voucher · ${voucher.transferNo}`,
      titleNe: `स्टक ट्रान्सफर भौचर · ${voucher.transferNo}`,
      subtitle: `${voucher.fromGodownName} → ${voucher.toGodownName} (${voucher.status})`,
      dateAd: voucher.dateAd,
    })}
    <div style="display: grid; grid-template-columns: repeat(4, 1fr); border: 1px solid #cbd5e1; margin-bottom: 12px;" class="print-break-avoid">
      <div style="padding: 7px 10px; border-right: 1px solid #cbd5e1;">
        <div style="font-size: 9px; color: #64748b;">From Branch / पठाउने शाखा</div>
        <div style="font-size: 11px; font-weight: 700; margin-top: 2px;">${escapePrintHtmlText(voucher.fromGodownName)}</div>
      </div>
      <div style="padding: 7px 10px; border-right: 1px solid #cbd5e1;">
        <div style="font-size: 9px; color: #64748b;">To Branch / प्राप्त गर्ने शाखा</div>
        <div style="font-size: 11px; font-weight: 700; margin-top: 2px;">${escapePrintHtmlText(voucher.toGodownName)}</div>
      </div>
      <div style="padding: 7px 10px; border-right: 1px solid #cbd5e1;">
        <div style="font-size: 9px; color: #64748b;">Vehicle & Driver / गाडी</div>
        <div style="font-size: 11px; font-weight: 700; margin-top: 2px;">${escapePrintHtmlText(voucher.vehicleNo || voucher.driverName || 'Internal')}</div>
      </div>
      <div style="padding: 7px 10px;">
        <div style="font-size: 9px; color: #64748b;">Est. Value / अनुमानित मूल्य</div>
        <div style="font-size: 11px; font-weight: 700; font-family: ui-monospace, monospace; margin-top: 2px;">${escapePrintHtmlText(formatNpr(voucher.totalEstimatedValue, true, language))}</div>
      </div>
    </div>
    <table data-print-table="true" style="width: 100%; border-collapse: collapse; border: 1px solid #cbd5e1;">
      <thead>
        <tr style="background: #f1f5f9; border-bottom: 1.5px solid #0f172a;">
          <th style="padding: 6px 7px; text-align: left;">SKU</th>
          <th style="padding: 6px 7px; text-align: left;">Item Description</th>
          <th style="padding: 6px 7px; text-align: left;">Batch</th>
          <th style="padding: 6px 7px; text-align: right;">Dispatched</th>
          <th style="padding: 6px 7px; text-align: right;">Received</th>
          <th style="padding: 6px 7px; text-align: right;">Est. Value</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    ${renderAuditFooter({
      company: params.company,
      language,
      integrityNote: `Inter-branch transfer voucher ${voucher.transferNo} dispatched by ${voucher.dispatchedBy}${voucher.receivedBy ? `, verified & received by ${voucher.receivedBy}` : ''}.`,
    })}
  `);
  return sanitizePrintHtmlFragment(html);
}
