import React, { useEffect, useState } from 'react';
import qrcodeGenerator from 'qrcode-generator';
import { MessageCircle, X } from 'lucide-react';
import { amountToWordsNpr } from '../../core/amountInWords';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import {
  getCustomFieldsForEntity,
  getInvoiceAccentTokens,
  resolveInvoiceDesign,
} from '../../core/customization';
import { tx } from '../../core/i18n';
import { getInvoicePrintLabel } from '../../core/irdEngine';
import { buildKoshQrPayload } from '../../core/koshQr';
import { getPaymentChannelMeta, getVerificationStatusLabel } from '../../core/paymentsEngine';
import { getEnabledPrintFooterLines } from '../../core/plugins/harness';
import {
  buildInvoiceShareMessage,
  buildWhatsAppHref,
  normalizeNepalPhoneForShare,
} from '../../core/shareTemplates';
import {
  CompanyProfile,
  InvoiceDesignConfig,
  KoshLedgerState,
  Language,
  PrintFormatPreset,
  TaxInvoice,
} from '../../core/types';

interface InvoiceDocumentSheetProps {
  invoice: TaxInvoice;
  company: CompanyProfile;
  state?: KoshLedgerState;
  printFormat: PrintFormatPreset;
  uiLanguage: Language;
  designOverride?: InvoiceDesignConfig;
  qrDataUrl?: string | null;
}

function pLabel(lang: InvoiceDesignConfig['printLanguage'], en: string, ne: string): string {
  if (lang === 'en') return en;
  if (lang === 'ne') return ne;
  return `${en} / ${ne}`;
}

export const InvoiceDocumentSheet: React.FC<InvoiceDocumentSheetProps> = ({
  invoice,
  company,
  state,
  printFormat,
  uiLanguage,
  designOverride,
  qrDataUrl,
}) => {
  const design = designOverride ?? resolveInvoiceDesign(company);
  const pluginFooters = state ? getEnabledPrintFooterLines(state) : [];
  const cols = design.columns;
  const accent = getInvoiceAccentTokens(design.accentTone, design.ecoBwMode);
  const printLang = design.printLanguage;
  const invoiceCustomFieldDefs = getCustomFieldsForEntity(company, 'INVOICE').filter(
    (def) => def.showOnPrint && invoice.customFields?.[def.id]
  );

  const scaleBodyClass =
    design.fontScale === 'compact'
      ? 'text-[11px]'
      : design.fontScale === 'large'
        ? 'text-sm'
        : 'text-xs';

  const scaleTableClass =
    design.fontScale === 'compact'
      ? 'text-[11px]'
      : design.fontScale === 'large'
        ? 'text-xs'
        : 'text-xs';

  const isThermal = printFormat === '58mm' || printFormat === '80mm';
  const hasAnyDiscount = invoice.discountAmount > 0 || invoice.lines.some((l) => l.discountAmount > 0);
  const showDiscountCol = cols.showDiscount && hasAnyDiscount;
  const showQrBlock = cols.showQr && Boolean(qrDataUrl);

  if (isThermal) {
    return (
      <div
        className={`space-y-2.5 font-mono text-slate-900 ${
          printFormat === '58mm' ? 'text-[9.5px]' : 'text-[11px]'
        }`}
      >
        <div className="text-center border-b border-dashed border-slate-400 pb-2">
          <p id="print-invoice-title" className={`font-bold text-[10px] tracking-wide ${accent.headingText}`}>
            {getInvoicePrintLabel(invoice.printCount, Boolean(invoice.isPanOnlyBill))}
          </p>
          <p className={`${printFormat === '58mm' ? 'text-xs' : 'text-sm'} font-bold mt-0.5`}>
            {company.legalName}
          </p>
          {design.headerTagline?.trim() && (
            <p className="text-[9px] text-slate-600">{design.headerTagline.trim()}</p>
          )}
          <p>{company.address}</p>
          <p>
            {invoice.isPanOnlyBill ? 'PAN' : 'PAN/VAT'}: {company.panVatNo}
          </p>
        </div>

        <div className="space-y-0.5 border-b border-dashed border-slate-400 pb-2">
          <p>Bill No: {invoice.billNo}</p>
          <p>
            Miti: {formatBsDisplay(invoice.dateBs)} ({invoice.dateAd})
          </p>
          <p>Buyer: {invoice.customerName}</p>
          {invoice.customerPan && <p>Buyer PAN: {invoice.customerPan}</p>}
          <p>
            Mode:{' '}
            {invoice.paymentChannel
              ? getPaymentChannelMeta(invoice.paymentChannel).labelEn
              : invoice.paymentMode.replace('_', ' ')}
          </p>
          {invoice.paymentReferenceId && (
            <p>
              Ref/PRN: {invoice.paymentReferenceId} (
              {getVerificationStatusLabel(invoice.paymentVerificationStatus, uiLanguage)})
            </p>
          )}
          {invoiceCustomFieldDefs.map((def) => (
            <p key={def.id}>
              {def.label}: {invoice.customFields?.[def.id]}
            </p>
          ))}
        </div>

        <div className="space-y-1.5 border-b border-dashed border-slate-400 pb-2">
          <div className="flex justify-between font-bold border-b border-slate-300 pb-1">
            <span>{printLang === 'ne' ? 'विवरण x परिमाण' : 'Item x Qty'}</span>
            <span>{printLang === 'ne' ? 'रकम' : 'Amt'}</span>
          </div>
          {invoice.lines.map((line) => (
            <div key={line.id}>
              <div className="flex justify-between gap-2">
                <span className="truncate">
                  {cols.showSku ? `[${line.itemCode}] ` : ''}
                  {line.description}
                </span>
                <span className="tabular-nums shrink-0">{formatNpr(line.lineTotal, false)}</span>
              </div>
              <p className="text-[9px] text-slate-600">
                {line.quantity}
                {cols.showUnit ? ` ${line.unit}` : ''} @ {formatNpr(line.unitPrice, false)}{' '}
                {invoice.isPanOnlyBill
                  ? '(PAN)'
                  : line.isExportSale
                    ? '(0% Export)'
                    : line.isHstApplicable
                      ? '(+5% HST)'
                      : (line.esfRatePercent ?? 0) > 0
                        ? `(+${line.esfRatePercent}% ESF)`
                        : (line.exciseRatePercent ?? 0) > 0
                          ? `(+${line.exciseRatePercent}% Exc +13% VAT)`
                          : line.isVatExempt
                            ? '(Exempt)'
                            : '(+13%)'}
                {showDiscountCol && line.discountAmount > 0 ? ` · Disc ${formatNpr(line.discountAmount, false)}` : ''}
              </p>
              {(cols.showHsCode && line.hsCode) || (cols.showBatchExpiry && (line.batchNo || line.batchExpiryAd)) ? (
                <p className="text-[9px] text-slate-500">
                  {cols.showHsCode && line.hsCode ? `HS ${line.hsCode}` : ''}
                  {cols.showHsCode && line.hsCode && cols.showBatchExpiry && line.batchNo ? ' · ' : ''}
                  {cols.showBatchExpiry && line.batchNo
                    ? `Lot ${line.batchNo}${line.batchExpiryAd ? ` (Exp ${line.batchExpiryAd})` : ''}`
                    : ''}
                </p>
              ) : null}
            </div>
          ))}
        </div>

        <div className="space-y-1">
          {(invoice.exciseAmount ?? 0) > 0 && (
            <div className="flex justify-between">
              <span>{printLang === 'ne' ? 'अन्तःशुल्क' : 'Excise Duty'}</span>
              <span className="tabular-nums">{formatNpr(invoice.exciseAmount ?? 0, false)}</span>
            </div>
          )}
          {!invoice.isPanOnlyBill && (
            <div className="flex justify-between">
              <span>{printLang === 'ne' ? 'करयोग्य मूल्य' : 'Taxable Value'}</span>
              <span className="tabular-nums">{formatNpr(invoice.taxableAmount, false)}</span>
            </div>
          )}
          {invoice.nonTaxableAmount > 0 && (
            <div className="flex justify-between">
              <span>{invoice.isPanOnlyBill ? 'Subtotal' : printLang === 'ne' ? 'भ्याट छुट' : 'Exempt Value'}</span>
              <span className="tabular-nums">{formatNpr(invoice.nonTaxableAmount, false)}</span>
            </div>
          )}
          {(invoice.exportSalesAmount ?? 0) > 0 && (
            <div className="flex justify-between">
              <span>{printLang === 'ne' ? 'निर्यात बिक्री (०%)' : '0% Export Sales'}</span>
              <span className="tabular-nums">{formatNpr(invoice.exportSalesAmount ?? 0, false)}</span>
            </div>
          )}
          {(invoice.hstAmount ?? 0) > 0 && (
            <div className="flex justify-between">
              <span>{printLang === 'ne' ? 'स्वास्थ्य सेवा कर (५%)' : '5% HST'}</span>
              <span className="tabular-nums">{formatNpr(invoice.hstAmount ?? 0, false)}</span>
            </div>
          )}
          {(invoice.esfAmount ?? 0) > 0 && (
            <div className="flex justify-between">
              <span>{printLang === 'ne' ? 'शिक्षा सेवा शुल्क' : 'ESF Levy'}</span>
              <span className="tabular-nums">{formatNpr(invoice.esfAmount ?? 0, false)}</span>
            </div>
          )}
          {cols.showDiscount && invoice.discountAmount > 0 && (
            <div className="flex justify-between">
              <span>Discount</span>
              <span className="tabular-nums">-{formatNpr(invoice.discountAmount, false)}</span>
            </div>
          )}
          {!invoice.isPanOnlyBill && (
            <div className="flex justify-between">
              <span>{printLang === 'ne' ? '१३% भ्याट' : '13% VAT'}</span>
              <span className="tabular-nums">{formatNpr(invoice.vatAmount, false)}</span>
            </div>
          )}
          <div className="flex justify-between font-bold text-xs border-t border-slate-900 pt-1">
            <span>{printLang === 'ne' ? 'कुल जम्मा रु.' : 'NET TOTAL NPR'}</span>
            <span className="tabular-nums">{formatNpr(invoice.totalAmount, false)}</span>
          </div>
          {cols.showAmountInWords && (
            <>
              {(printLang === 'en' || printLang === 'bilingual') && (
                <p className="text-[9px] text-slate-600 pt-1 leading-snug">
                  {amountToWordsNpr(invoice.totalAmount, 'en')}
                </p>
              )}
              {(printLang === 'ne' || printLang === 'bilingual') && (
                <p className="text-[9px] text-slate-600 leading-snug font-sans">
                  {amountToWordsNpr(invoice.totalAmount, 'ne')}
                </p>
              )}
            </>
          )}
        </div>

        {cols.showBankDetails && company.bankDetailsText?.trim() && (
          <p className="text-[9px] text-slate-600 border-t border-dashed border-slate-300 pt-1">
            Bank: {company.bankDetailsText.trim()}
          </p>
        )}

        {showQrBlock && qrDataUrl && (
          <div className="flex flex-col items-center gap-1 pt-1">
            <img
              src={qrDataUrl}
              alt="Kosh bill QR"
              className={printFormat === '58mm' ? 'w-20 h-20' : 'w-24 h-24'}
            />
            <p className="text-[9px] text-slate-500">
              {tx(uiLanguage, 'Scan in Kosh to import this purchase', 'कोशमा स्क्यान गरी खरिद आयात गर्नुहोस्')}
            </p>
          </div>
        )}

        {design.footerTerms?.trim() && (
          <p className="text-center text-[9px] text-slate-600 border-t border-dashed border-slate-300 pt-1">
            {design.footerTerms.trim()}
          </p>
        )}
        <p className="text-center text-[9px] text-slate-500 pt-0.5">
          {invoice.isPanOnlyBill ? 'PAN Invoice' : invoice.cbmsStatus === 'SYNCED' ? 'CBMS Synced' : 'Offline IRD Bill'}
        </p>
      </div>
    );
  }

  const isA5 = printFormat === 'a5';

  return (
    <div className={isA5 ? 'space-y-3 text-slate-900' : 'space-y-4 text-slate-900'}>
      <div className={`flex items-start justify-between border-b pb-3 ${accent.borderAccent}`}>
        <div className="flex items-start gap-3">
          {company.logoDataUrl && (
            <img
              src={company.logoDataUrl}
              alt=""
              className={`${isA5 ? 'h-10' : 'h-12'} w-auto max-w-[110px] object-contain ${design.ecoBwMode ? 'grayscale' : ''}`}
            />
          )}
          <div>
            <p id="print-invoice-title" className={`text-xs font-mono font-semibold ${accent.headingText}`}>
              {getInvoicePrintLabel(invoice.printCount, Boolean(invoice.isPanOnlyBill))}
            </p>
            <h2 className={`${isA5 ? 'text-base' : 'text-lg'} font-bold text-slate-900 mt-0.5`}>
              {company.legalName}
            </h2>
            {design.headerTagline?.trim() && (
              <p className="text-xs text-slate-600">{design.headerTagline.trim()}</p>
            )}
            <p className="text-xs text-slate-600">
              {company.address} · {invoice.isPanOnlyBill ? 'PAN' : 'PAN/VAT'}:{' '}
              <span className="font-mono font-medium">{company.panVatNo}</span>
            </p>
          </div>
        </div>
        {showQrBlock && qrDataUrl && (
          <img
            src={qrDataUrl}
            alt="Kosh bill QR"
            className={`${isA5 ? 'w-16 h-16' : 'w-20 h-20'} border border-slate-300 rounded p-1 ${
              design.ecoBwMode ? 'grayscale' : ''
            }`}
          />
        )}
      </div>

      <div className={`grid grid-cols-2 gap-4 ${scaleBodyClass}`}>
        <div className="space-y-0.5">
          <p className="text-slate-500">{pLabel(printLang, 'Buyer Details', 'खरिदकर्ताको विवरण')}</p>
          <p className="font-semibold text-slate-900">{invoice.customerName}</p>
          <p className="text-slate-600 font-mono">PAN/VAT: {invoice.customerPan || 'N/A'}</p>
          <p className="text-slate-600">
            {pLabel(printLang, 'Payment', 'भुक्तानी')}:{' '}
            {invoice.paymentChannel
              ? getPaymentChannelMeta(invoice.paymentChannel).labelEn
              : invoice.paymentMode.replace('_', ' ')}
            {invoice.paymentReferenceId ? ` · Ref: ${invoice.paymentReferenceId}` : ''}
          </p>
          {invoice.paymentMode === 'BANK_QR' && invoice.paymentVerificationStatus && (
            <p className="text-[11px] text-slate-500">
              {getVerificationStatusLabel(invoice.paymentVerificationStatus, uiLanguage)}
            </p>
          )}
        </div>
        <div className="space-y-0.5 text-right">
          <p className="font-mono font-semibold text-slate-900">
            {pLabel(printLang, 'Invoice', 'बीजक नं.')}: {invoice.billNo}
          </p>
          <p className="text-slate-600">
            Miti: {formatBsDisplay(invoice.dateBs)} ({invoice.dateAd})
          </p>
          <p className="text-slate-600">
            {pLabel(printLang, 'Fiscal Year', 'आ.व.')}: {invoice.fiscalYear}
          </p>
          {(invoice.salesman || invoice.projectTag || invoice.area) && (
            <p className="text-slate-600">
              {[invoice.salesman, invoice.area, invoice.projectTag].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
      </div>

      {invoiceCustomFieldDefs.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded text-xs">
          {invoiceCustomFieldDefs.map((def) => (
            <div key={def.id}>
              <span className="text-slate-500">
                {printLang === 'ne' && def.labelNe ? def.labelNe : def.label}:{' '}
              </span>
              <span className="font-medium text-slate-900">{invoice.customFields?.[def.id]}</span>
            </div>
          ))}
        </div>
      )}

      <table data-print-table="true" className={`w-full text-left border-collapse border border-slate-300 ${scaleTableClass}`}>
        <thead>
          <tr className={accent.tableHeaderBg}>
            <th className="py-1.5 px-2.5">SN</th>
            {cols.showSku && <th className="py-1.5 px-2.5">SKU</th>}
            {cols.showHsCode && <th className="py-1.5 px-2.5">HS Code</th>}
            <th className="py-1.5 px-2.5">{pLabel(printLang, 'Particulars', 'विवरण')}</th>
            <th className="py-1.5 px-2.5 text-right">{pLabel(printLang, 'Qty', 'परिमाण')}</th>
            <th className="py-1.5 px-2.5 text-right">{pLabel(printLang, 'Rate', 'दर')}</th>
            {showDiscountCol && (
              <th className="py-1.5 px-2.5 text-right">{pLabel(printLang, 'Disc.', 'छुट')}</th>
            )}
            {!invoice.isPanOnlyBill && (
              <th className="py-1.5 px-2.5 text-right">{pLabel(printLang, 'VAT', 'भ्याट')}</th>
            )}
            <th className="py-1.5 px-2.5 text-right">{pLabel(printLang, 'Amount', 'रकम')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {invoice.lines.map((line, i) => (
            <tr key={line.id}>
              <td className="py-1.5 px-2.5 font-mono">{i + 1}</td>
              {cols.showSku && <td className="py-1.5 px-2.5 font-mono text-slate-600">{line.itemCode}</td>}
              {cols.showHsCode && (
                <td className="py-1.5 px-2.5 font-mono text-slate-600">{line.hsCode || '-'}</td>
              )}
              <td className="py-1.5 px-2.5">
                <div>{line.description}</div>
                {cols.showBatchExpiry && (line.batchNo || line.batchExpiryAd) && (
                  <div className="text-[11px] font-mono text-slate-500">
                    {line.batchNo ? `Lot: ${line.batchNo}` : ''}
                    {line.batchExpiryAd ? ` · Exp: ${line.batchExpiryAd}` : ''}
                  </div>
                )}
              </td>
              <td className="py-1.5 px-2.5 text-right font-mono whitespace-nowrap">
                {line.quantity}
                {cols.showUnit ? ` ${line.unit}` : ''}
              </td>
              <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                {formatNpr(line.unitPrice, false)}
              </td>
              {showDiscountCol && (
                <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-slate-600">
                  {line.discountAmount > 0 ? formatNpr(line.discountAmount, false) : '-'}
                </td>
              )}
              {!invoice.isPanOnlyBill && (
                <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                  {line.isExportSale
                    ? '0% Exp'
                    : line.isHstApplicable
                      ? `HST ${formatNpr(line.hstAmount ?? 0, false)}`
                      : (line.esfRatePercent ?? 0) > 0
                        ? `ESF ${formatNpr(line.esfAmount ?? 0, false)}`
                        : (line.exciseRatePercent ?? 0) > 0
                          ? `Exc ${formatNpr(line.exciseAmount ?? 0, false)} + ${formatNpr(line.vatAmount, false)}`
                          : line.isVatExempt
                            ? printLang === 'ne'
                              ? 'छुट'
                              : 'Exempt'
                            : formatNpr(line.vatAmount, false)}
                </td>
              )}
              <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-medium">
                {formatNpr(line.lineTotal, false)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 print-break-avoid">
        <div className="text-xs text-slate-700 space-y-1 max-w-sm">
          {cols.showAmountInWords && (
            <>
              <p className="font-semibold text-slate-900">
                {pLabel(printLang, 'Amount in Words', 'अक्षरेपी रकम')}:
              </p>
              {(printLang === 'en' || printLang === 'bilingual') && (
                <p>{amountToWordsNpr(invoice.totalAmount, 'en')}</p>
              )}
              {(printLang === 'ne' || printLang === 'bilingual') && (
                <p className="text-slate-600">{amountToWordsNpr(invoice.totalAmount, 'ne')}</p>
              )}
            </>
          )}
          {cols.showBankDetails && company.bankDetailsText?.trim() && (
            <p className="text-slate-600 pt-1">
              <span className="font-medium text-slate-800">{pLabel(printLang, 'Bank', 'बैंक')}:</span>{' '}
              {company.bankDetailsText.trim()}
            </p>
          )}
        </div>
        <div className="w-64 space-y-1 text-xs">
          {cols.showDiscount && invoice.discountAmount > 0 && (
            <div className="flex justify-between text-slate-600">
              <span>{pLabel(printLang, 'Discount', 'छुट')}</span>
              <span className="font-mono tabular-nums">-{formatNpr(invoice.discountAmount)}</span>
            </div>
          )}
          {(invoice.exciseAmount ?? 0) > 0 && (
            <div className="flex justify-between text-slate-600">
              <span>{pLabel(printLang, 'Excise Duty', 'अन्तःशुल्क')}</span>
              <span className="font-mono tabular-nums">{formatNpr(invoice.exciseAmount ?? 0)}</span>
            </div>
          )}
          {!invoice.isPanOnlyBill ? (
            <>
              <div className="flex justify-between text-slate-600">
                <span>{pLabel(printLang, 'Taxable Value', 'करयोग्य मूल्य')}</span>
                <span className="font-mono tabular-nums">{formatNpr(invoice.taxableAmount)}</span>
              </div>
              {invoice.nonTaxableAmount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>{pLabel(printLang, 'Exempt Value', 'भ्याट छुट')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(invoice.nonTaxableAmount)}</span>
                </div>
              )}
              {(invoice.exportSalesAmount ?? 0) > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>{pLabel(printLang, '0% Export Sales', '०% निर्यात बिक्री')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(invoice.exportSalesAmount ?? 0)}</span>
                </div>
              )}
              {(invoice.hstAmount ?? 0) > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>{pLabel(printLang, 'Health Service Tax (5%)', 'स्वास्थ्य सेवा कर (५%)')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(invoice.hstAmount ?? 0)}</span>
                </div>
              )}
              {(invoice.esfAmount ?? 0) > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>{pLabel(printLang, 'Education Service Fee', 'शिक्षा सेवा शुल्क')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(invoice.esfAmount ?? 0)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>{pLabel(printLang, '13% VAT', '१३% भ्याट')}</span>
                <span className="font-mono tabular-nums">{formatNpr(invoice.vatAmount)}</span>
              </div>
            </>
          ) : (
            <div className="flex justify-between text-slate-600">
              <span>{pLabel(printLang, 'VAT (N/A — PAN)', 'भ्याट (लाग्दैन)')}</span>
              <span className="font-mono tabular-nums">{formatNpr(0)}</span>
            </div>
          )}
          <div className={`flex justify-between font-semibold text-sm text-slate-900 border-t pt-1.5 ${accent.borderAccent}`}>
            <span>{pLabel(printLang, 'Net Total', 'कुल जम्मा')}</span>
            <span className="font-mono tabular-nums">{formatNpr(invoice.totalAmount)}</span>
          </div>
        </div>
      </div>

      {design.footerTerms?.trim() && (
        <p className="text-[11px] text-slate-500 border-t border-slate-200 pt-2">
          {design.footerTerms.trim()}
        </p>
      )}
      {pluginFooters.length > 0 && (
        <div className="text-[11px] text-slate-600 border-t border-slate-200 pt-2 space-y-0.5">
          {pluginFooters.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      )}

      {cols.showStamp && (
        <div className="grid grid-cols-2 gap-8 pt-6 border-t border-dashed border-slate-300 text-xs text-slate-600 print-break-avoid">
          <div className="text-center">
            <div className="border-b border-slate-400 h-8 mb-1" />
            <p>{pLabel(printLang, "Receiver's Signature", 'प्राप्तकर्ताको सही')}</p>
          </div>
          <div className="text-center flex flex-col items-center">
            {company.stampSignatureDataUrl ? (
              <img
                src={company.stampSignatureDataUrl}
                alt="Authorized signatory stamp"
                className={`h-8 w-auto max-w-[120px] object-contain mb-1 ${design.ecoBwMode ? 'grayscale' : ''}`}
              />
            ) : (
              <div className="border-b border-slate-400 h-8 w-full mb-1" />
            )}
            <p>{pLabel(printLang, 'Authorized Signatory & Stamp', 'अधिकृत सही र छाप')}</p>
          </div>
        </div>
      )}
    </div>
  );
};

interface InvoicePrintModalProps {
  invoice: TaxInvoice | null;
  company: CompanyProfile;
  state?: KoshLedgerState;
  customerPhone?: string;
  language: Language;
  defaultFormat?: PrintFormatPreset;
  onClose: () => void;
}

export const InvoicePrintModal: React.FC<InvoicePrintModalProps> = ({
  invoice,
  company,
  state,
  customerPhone,
  language,
  defaultFormat = '80mm',
  onClose,
}) => {
  const [printFormat, setPrintFormat] = useState<PrintFormatPreset>(defaultFormat);
  const [invoiceQrDataUrl, setInvoiceQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    setPrintFormat(defaultFormat);
  }, [defaultFormat, invoice?.id]);

  useEffect(() => {
    if (!invoice) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [invoice, onClose]);

  useEffect(() => {
    if (!invoice) {
      setInvoiceQrDataUrl(null);
      return;
    }
    try {
      const firstLine = invoice.lines[0];
      const exemptAmount = invoice.totalAmount - invoice.taxableAmount - invoice.vatAmount;
      const payload = buildKoshQrPayload({
        v: 1,
        pan: company.panVatNo,
        seller: company.legalName,
        bill: invoice.billNo,
        dateAd: invoice.dateAd,
        taxable: invoice.taxableAmount,
        vat: invoice.vatAmount,
        total: invoice.totalAmount,
        exempt: exemptAmount > 0.0001 ? exemptAmount : undefined,
        item: firstLine
          ? {
              name: firstLine.description,
              sku: firstLine.itemCode || undefined,
              qty: firstLine.quantity,
              unit: firstLine.unit,
              rate: firstLine.unitPrice,
              isVatExempt: firstLine.isVatExempt,
            }
          : undefined,
      });
      const qr = qrcodeGenerator(0, 'M');
      qr.addData(payload);
      qr.make();
      setInvoiceQrDataUrl(qr.createDataURL(4, 2));
    } catch {
      setInvoiceQrDataUrl(null);
    }
  }, [invoice, company.panVatNo, company.legalName]);

  if (!invoice) return null;

  const containerClass =
    printFormat === '58mm'
      ? 'max-w-[260px] p-3 space-y-2 print-thermal-58mm'
      : printFormat === '80mm'
        ? 'max-w-sm p-4 space-y-3 print-thermal-80mm'
        : printFormat === 'a5'
          ? 'max-w-xl p-5 space-y-3 print-a5-invoice'
          : 'max-w-2xl p-6 space-y-5 print-a4-invoice';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-invoice-title"
    >
      <div className={`bg-white border border-slate-300 rounded-lg w-full max-h-[90vh] overflow-y-auto ${containerClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 no-print">
          <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded text-[11px]">
            <button
              type="button"
              onClick={() => setPrintFormat('a4')}
              className={`px-2.5 py-1 rounded font-medium ${printFormat === 'a4' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              A4 B2B
            </button>
            <button
              type="button"
              onClick={() => setPrintFormat('a5')}
              className={`px-2.5 py-1 rounded font-medium ${printFormat === 'a5' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              A5 Half
            </button>
            <button
              type="button"
              onClick={() => setPrintFormat('80mm')}
              className={`px-2.5 py-1 rounded font-medium ${printFormat === '80mm' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              {tx(language, '80mm', '८० मिमी')}
            </button>
            <button
              type="button"
              onClick={() => setPrintFormat('58mm')}
              className={`px-2.5 py-1 rounded font-medium ${printFormat === '58mm' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              {tx(language, '58mm', '५८ मिमी')}
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx(language, 'Close print preview', 'प्रिन्ट पूर्वावलोकन बन्द गर्नुहोस्')}
            className="p-1 text-slate-500 hover:text-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <InvoiceDocumentSheet
          invoice={invoice}
          company={company}
          state={state}
          printFormat={printFormat}
          uiLanguage={language}
          qrDataUrl={invoiceQrDataUrl}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 text-xs text-slate-500 no-print">
          <span>
            {tx(language, 'Print count recorded in audit log:', 'अडिट लगमा दर्ता प्रिन्ट संख्या:')} #{invoice.printCount}
          </span>
          <div className="flex items-center gap-2">
            {state && customerPhone && normalizeNepalPhoneForShare(customerPhone) && (
              <a
                href={buildWhatsAppHref(
                  customerPhone,
                  buildInvoiceShareMessage(state, invoice, language)
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-md hover:bg-emerald-100"
              >
                <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'WhatsApp', 'WhatsApp')}
              </a>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800"
            >
              {tx(
                language,
                `Print ${printFormat.toUpperCase()}`,
                `${printFormat === 'a4' ? 'A4' : printFormat === 'a5' ? 'A5' : printFormat === '80mm' ? '८० मिमी' : '५८ मिमी'} प्रिन्ट`
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              {tx(language, 'Close', 'बन्द')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
