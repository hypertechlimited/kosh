import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileCheck2, ShieldCheck, Truck, X } from 'lucide-react';
import { useScrollLock } from '../../hooks/useScrollLock';
import { amountToWordsNpr } from '../../core/amountInWords';
import { adToBs, formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import {
  getCustomFieldsForEntity,
  getInvoiceAccentTokens,
  resolveInvoiceDesign,
} from '../../core/customization';
import { tx } from '../../core/i18n';
import {
  buildDocumentFilename,
  buildInvoicePngData,
  buildInvoiceRichShareText,
  renderDocumentPngBlob,
} from '../../core/invoiceExport';
import { getInvoicePrintLabel } from '../../core/irdEngine';
import { buildKoshQrPayload, computeKoshQrDigest } from '../../core/koshQr';
import { getPaymentChannelMeta, getVerificationStatusLabel } from '../../core/paymentsEngine';
import { getEnabledPrintFooterLines } from '../../core/plugins/harness';
import {
  type ExtendedPrintFormat,
  getCopyLabels,
  printElementIsolated,
} from '../../core/printEngine';
import { buildWhatsAppHref, normalizeNepalPhoneForShare } from '../../core/shareTemplates';
import {
  CompanyProfile,
  InvoiceDesignConfig,
  KoshLedgerState,
  Language,
  MerchantQrChannel,
  PrintFormatPreset,
  TaxInvoice,
} from '../../core/types';
import { DynamicPaymentQr } from '../DynamicPaymentQr';
import { buildQrSvgMarkup, QrSvg } from '../QrSvg';
import { DocumentExportBar } from './DocumentExportBar';

interface InvoiceDocumentSheetProps {
  invoice: TaxInvoice;
  company: CompanyProfile;
  state?: KoshLedgerState;
  printFormat: PrintFormatPreset;
  uiLanguage: Language;
  designOverride?: InvoiceDesignConfig;
  qrPayload?: string | null;
  abbreviated?: boolean;
  copyStampEn?: string;
  copyStampNe?: string;
  copyTitleOverride?: string;
  buyerAddress?: string;
  qrDigest?: string;
  showPayQr?: boolean;
  paymentQrChannel?: MerchantQrChannel;
}

function pLabel(lang: InvoiceDesignConfig['printLanguage'], en: string, ne: string): string {
  if (lang === 'en') return en;
  if (lang === 'ne') return ne;
  return `${en} / ${ne}`;
}

function resolvePaymentStamp(invoice: TaxInvoice): { label: string; toneClass: string } {
  if (invoice.status === 'REVERSED') {
    return { label: 'REVERSED', toneClass: 'border-rose-400 text-rose-800 bg-rose-50' };
  }
  if (invoice.status === 'PARTIALLY_REVERSED') {
    return { label: 'PARTIAL CN', toneClass: 'border-amber-400 text-amber-800 bg-amber-50' };
  }
  if (invoice.paymentMode === 'UDHARO_CREDIT') {
    return { label: 'CREDIT / UDHARO', toneClass: 'border-amber-400 text-amber-800 bg-amber-50' };
  }
  if (invoice.paymentMode === 'SPLIT') {
    const u = invoice.splitBreakdown?.udharo ?? 0;
    return u > 0
      ? { label: 'PARTIAL PAID', toneClass: 'border-amber-400 text-amber-800 bg-amber-50' }
      : { label: 'PAID (SPLIT)', toneClass: 'border-emerald-400 text-emerald-800 bg-emerald-50' };
  }
  return { label: 'PAID', toneClass: 'border-emerald-400 text-emerald-800 bg-emerald-50' };
}

export const InvoiceDocumentSheet: React.FC<InvoiceDocumentSheetProps> = ({
  invoice,
  company,
  state,
  printFormat,
  uiLanguage,
  designOverride,
  qrPayload,
  abbreviated = false,
  copyStampEn,
  copyStampNe,
  copyTitleOverride,
  buyerAddress,
  qrDigest,
  showPayQr = true,
  paymentQrChannel = 'FONEPAY_QR',
}) => {
  const design = designOverride ?? resolveInvoiceDesign(company);
  const pluginFooters = state ? getEnabledPrintFooterLines(state) : [];
  const cols = design.columns;
  const accent = getInvoiceAccentTokens(design.accentTone, design.ecoBwMode);
  const printLang = design.printLanguage;
  const sheetLang: Language =
    printLang === 'ne' ? 'ne' : printLang === 'en' ? 'en' : uiLanguage;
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
  const showVerifyQr = cols.showQr && Boolean(qrPayload);
  const resolvedBuyerAddress =
    buyerAddress ||
    invoice.customerAddress ||
    invoice.deliveryInfo?.destinationAddress ||
    state?.parties.find((p) => p.id === invoice.partyId)?.address ||
    '';

  const d = invoice.deliveryInfo;
  const hasDeliveryBlock = Boolean(
    invoice.challanNo ||
      invoice.gatePassNo ||
      d?.vehicleNo ||
      d?.driverName ||
      d?.transporterName ||
      d?.dispatchGodownName ||
      d?.ewayOrRefNo ||
      d?.packageCount
  );

  const paymentStamp = resolvePaymentStamp(invoice);
  const baseDocTitle = abbreviated
    ? 'ABBREVIATED TAX INVOICE'
    : getInvoicePrintLabel(invoice.printCount, Boolean(invoice.isPanOnlyBill));
  const headingTitle = copyTitleOverride || baseDocTitle;

  const emvCoPayload =
    company.merchantEmvCoPayloads?.[paymentQrChannel] ||
    company.merchantEmvCoPayloads?.FONEPAY_QR ||
    company.merchantEmvCoPayloads?.CONNECTIPS ||
    company.merchantEmvCoPayloads?.ESEWA ||
    Object.values(company.merchantEmvCoPayloads ?? {}).find(Boolean);
  const staticQrUrl =
    company.merchantQrImages?.[paymentQrChannel] ||
    company.merchantQrImages?.FONEPAY_QR ||
    Object.values(company.merchantQrImages ?? {}).find(Boolean);
  const hasPayQr =
    showPayQr &&
    invoice.status !== 'REVERSED' &&
    Boolean(emvCoPayload || staticQrUrl);

  const nowAd = new Date().toISOString().slice(0, 10);
  const printedBs = adToBs(nowAd).formatted;

  if (isThermal) {
    return (
      <div
        className={`space-y-2.5 font-mono text-slate-900 ${
          printFormat === '58mm' ? 'text-[9.5px]' : 'text-[11px]'
        }`}
      >
        <div className="text-center border-b border-dashed border-slate-400 pb-2">
          <p id="print-invoice-title" className={`font-bold text-[10px] tracking-wide ${accent.headingText}`}>
            {headingTitle}
          </p>
          {copyStampEn && (
            <p className="text-[9px] text-slate-600">{copyStampEn}</p>
          )}
          <p className={`${printFormat === '58mm' ? 'text-xs' : 'text-sm'} font-bold mt-0.5`}>
            {company.legalName}
          </p>
          {design.headerTagline?.trim() && (
            <p className="text-[9px] text-slate-600">{design.headerTagline.trim()}</p>
          )}
          <p>{company.address}</p>
          {company.phone && company.phone !== '-' && <p>Tel: {company.phone}</p>}
          <p>
            {invoice.isPanOnlyBill ? 'PAN' : 'PAN/VAT'}: {company.panVatNo}
          </p>
        </div>

        <div className="space-y-0.5 border-b border-dashed border-slate-400 pb-2">
          <p className="font-bold">Bill No: {invoice.billNo}</p>
          <p>
            Miti: {formatBsDisplay(invoice.dateBs, sheetLang)} ({invoice.dateAd})
          </p>
          <p>Buyer: {invoice.customerName}</p>
          {invoice.customerPan && <p>Buyer PAN: {invoice.customerPan}</p>}
          {resolvedBuyerAddress && <p>Addr: {resolvedBuyerAddress}</p>}
          <p>
            Mode:{' '}
            {invoice.paymentChannel
              ? getPaymentChannelMeta(invoice.paymentChannel).labelEn
              : invoice.paymentMode.replace('_', ' ')}
            {' · '}
            {paymentStamp.label}
          </p>
          {invoice.paymentReferenceId && (
            <p>
              Ref/PRN: {invoice.paymentReferenceId} (
              {getVerificationStatusLabel(invoice.paymentVerificationStatus, uiLanguage)})
            </p>
          )}
          {hasDeliveryBlock && (
            <p className="pt-0.5 text-[9px] text-slate-600">
              {[
                invoice.challanNo ? `DC: ${invoice.challanNo}` : '',
                invoice.gatePassNo ? `GP: ${invoice.gatePassNo}` : '',
                d?.vehicleNo ? `Veh: ${d.vehicleNo}` : '',
                d?.driverName ? `Drv: ${d.driverName}` : '',
                d?.dispatchGodownName ? `From: ${d.dispatchGodownName}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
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
                <span className="tabular-nums shrink-0">{formatNpr(line.lineTotal, false, sheetLang)}</span>
              </div>
              {!abbreviated && (
                <p className="text-[9px] text-slate-600">
                  {line.quantity}
                  {cols.showUnit ? ` ${line.unit}` : ''} @ {formatNpr(line.unitPrice, false, sheetLang)}{' '}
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
                  {showDiscountCol && line.discountAmount > 0 ? ` · Disc ${formatNpr(line.discountAmount, false, sheetLang)}` : ''}
                </p>
              )}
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
          {!abbreviated && (
            <>
              {(invoice.exciseAmount ?? 0) > 0 && (
                <div className="flex justify-between">
                  <span>{printLang === 'ne' ? 'अन्तःशुल्क' : 'Excise Duty'}</span>
                  <span className="tabular-nums">{formatNpr(invoice.exciseAmount ?? 0, false, sheetLang)}</span>
                </div>
              )}
              {!invoice.isPanOnlyBill && (
                <div className="flex justify-between">
                  <span>{printLang === 'ne' ? 'करयोग्य मूल्य' : 'Taxable Value'}</span>
                  <span className="tabular-nums">{formatNpr(invoice.taxableAmount, false, sheetLang)}</span>
                </div>
              )}
              {invoice.nonTaxableAmount > 0 && (
                <div className="flex justify-between">
                  <span>{invoice.isPanOnlyBill ? 'Subtotal' : printLang === 'ne' ? 'भ्याट छुट' : 'Exempt Value'}</span>
                  <span className="tabular-nums">{formatNpr(invoice.nonTaxableAmount, false, sheetLang)}</span>
                </div>
              )}
              {cols.showDiscount && invoice.discountAmount > 0 && (
                <div className="flex justify-between">
                  <span>Discount</span>
                  <span className="tabular-nums">-{formatNpr(invoice.discountAmount, false, sheetLang)}</span>
                </div>
              )}
              {!invoice.isPanOnlyBill && (
                <div className="flex justify-between">
                  <span>{printLang === 'ne' ? '१३% भ्याट' : '13% VAT'}</span>
                  <span className="tabular-nums">{formatNpr(invoice.vatAmount, false, sheetLang)}</span>
                </div>
              )}
            </>
          )}
          <div className="flex justify-between font-bold text-xs border-t border-slate-900 pt-1">
            <span>{printLang === 'ne' ? 'कुल जम्मा रु.' : abbreviated ? 'TOTAL (INCL. VAT)' : 'NET TOTAL NPR'}</span>
            <span className="tabular-nums">{formatNpr(invoice.totalAmount, false, sheetLang)}</span>
          </div>
          {abbreviated && !invoice.isPanOnlyBill && (
            <p className="text-[9px] text-slate-600 text-center">
              Includes 13% VAT: {formatNpr(invoice.vatAmount, true, sheetLang)} (Rule 18 retail bill)
            </p>
          )}
          {cols.showAmountInWords && (
            <p className="text-[9px] text-slate-600 pt-0.5 leading-snug">
              {amountToWordsNpr(invoice.totalAmount, printLang === 'ne' ? 'ne' : 'en')}
            </p>
          )}
        </div>

        {cols.showBankDetails && company.bankDetailsText?.trim() && (
          <p className="text-[9px] text-slate-600 border-t border-dashed border-slate-300 pt-1">
            Bank: {company.bankDetailsText.trim()}
          </p>
        )}

        {(showVerifyQr || hasPayQr) && (
          <div className="flex items-start justify-center gap-3 pt-1">
            {showVerifyQr && qrPayload && (
              <div className="flex flex-col items-center gap-0.5">
                <QrSvg
                  payload={qrPayload}
                  sizePx={printFormat === '58mm' ? 72 : 84}
                  alt="Kosh verify QR"
                  className={printFormat === '58mm' ? 'w-16 h-16' : 'w-20 h-20'}
                />
                <p className="text-[8.5px] text-slate-500">Verify / Import</p>
              </div>
            )}
            {hasPayQr && (
              <DynamicPaymentQr
                baseEmvCoPayload={emvCoPayload}
                staticQrImageUrl={staticQrUrl}
                amountNpr={invoice.totalAmount}
                referenceLabel={invoice.billNo}
                alt="Pay QR"
                language={uiLanguage}
                compact
                className={printFormat === '58mm' ? 'w-16 h-16 object-contain' : 'w-20 h-20 object-contain'}
              />
            )}
          </div>
        )}

        {design.footerTerms?.trim() && (
          <p className="text-center text-[9px] text-slate-600 border-t border-dashed border-slate-300 pt-1">
            {design.footerTerms.trim()}
          </p>
        )}
        <p className="text-center text-[8.5px] text-slate-500 pt-0.5">
          {invoice.isPanOnlyBill ? 'PAN Invoice' : invoice.cbmsStatus === 'SYNCED' ? 'CBMS Synced' : 'Offline IRD Bill'}
          {qrDigest ? ` · #${qrDigest}` : ''}
        </p>
      </div>
    );
  }

  const isA5 = printFormat === 'a5';

  return (
    <div className={isA5 ? 'space-y-3 text-slate-900' : 'space-y-4 text-slate-900'}>
      <div className={`flex items-start justify-between gap-3 border-b pb-3 ${accent.borderAccent}`}>
        <div className="flex items-start gap-3">
          {company.logoDataUrl && (
            <img
              src={company.logoDataUrl}
              alt=""
              className={`${isA5 ? 'h-10' : 'h-12'} w-auto max-w-[110px] object-contain ${design.ecoBwMode ? 'grayscale' : ''}`}
            />
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p id="print-invoice-title" className={`text-xs font-mono font-semibold ${accent.headingText}`}>
                {headingTitle}
              </p>
              {copyStampEn && (
                <span className="text-[10px] font-mono text-slate-600">
                  · {printLang === 'ne' ? copyStampNe : copyStampEn}
                </span>
              )}
              <span
                className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 border rounded ${
                  design.ecoBwMode ? 'border-slate-900 text-slate-900 bg-white' : paymentStamp.toneClass
                }`}
              >
                {paymentStamp.label}
              </span>
            </div>
            <h2 className={`${isA5 ? 'text-base' : 'text-lg'} font-bold text-slate-900 mt-0.5`}>
              {company.legalName}
            </h2>
            {design.headerTagline?.trim() && (
              <p className="text-xs text-slate-600">{design.headerTagline.trim()}</p>
            )}
            <p className="text-xs text-slate-600">
              {company.address}
              {company.phone && company.phone !== '-' ? ` · Tel: ${company.phone}` : ''}
              {' · '}
              {invoice.isPanOnlyBill ? 'PAN' : 'PAN/VAT'}:{' '}
              <span className="font-mono font-medium">{company.panVatNo}</span>
            </p>
          </div>
        </div>

        {(showVerifyQr || hasPayQr) && (
          <div className="flex items-start gap-2 shrink-0">
            {hasPayQr && (
              <DynamicPaymentQr
                baseEmvCoPayload={emvCoPayload}
                staticQrImageUrl={staticQrUrl}
                amountNpr={invoice.totalAmount}
                referenceLabel={invoice.billNo}
                alt="Payment QR"
                language={uiLanguage}
                compact
                className={`${isA5 ? 'w-14 h-14' : 'w-[72px] h-[72px]'} border border-slate-300 rounded p-0.5 bg-white ${
                  design.ecoBwMode ? 'grayscale' : ''
                }`}
              />
            )}
            {showVerifyQr && qrPayload && (
              <div className="flex flex-col items-center gap-0.5">
                <QrSvg
                  payload={qrPayload}
                  sizePx={isA5 ? 56 : 72}
                  alt="Kosh verify QR"
                  className={`${isA5 ? 'w-14 h-14' : 'w-[72px] h-[72px]'} border border-slate-300 rounded p-0.5 bg-white ${
                    design.ecoBwMode ? 'grayscale' : ''
                  }`}
                />
                <span className="text-[10px] text-slate-500">
                  {tx(uiLanguage, 'Verify QR', 'जाँच QR')}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className={`grid grid-cols-2 gap-4 ${scaleBodyClass}`}>
        <div className="space-y-0.5">
          <p className="text-slate-500">{pLabel(printLang, 'Buyer Details', 'खरिदकर्ताको विवरण')}</p>
          <p className="font-semibold text-slate-900">{invoice.customerName}</p>
          {resolvedBuyerAddress && (
            <p className="text-slate-600">{resolvedBuyerAddress}</p>
          )}
          <p className="text-slate-600 font-mono">PAN/VAT: {invoice.customerPan || 'N/A'}</p>
          <p className="text-slate-600">
            {pLabel(printLang, 'Payment', 'भुक्तानी')}:{' '}
            {invoice.paymentChannel
              ? getPaymentChannelMeta(invoice.paymentChannel).labelEn
              : invoice.paymentMode.replace('_', ' ')}
            {invoice.paymentReferenceId ? ` · Ref: ${invoice.paymentReferenceId}` : ''}
          </p>
        </div>
        <div className="space-y-0.5 text-right">
          <p className="font-mono font-semibold text-slate-900">
            {pLabel(printLang, 'Invoice', 'बीजक नं.')}: {invoice.billNo}
          </p>
          <p className="text-slate-600">
            Miti: {formatBsDisplay(invoice.dateBs, sheetLang)} ({invoice.dateAd})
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

      {hasDeliveryBlock && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded text-[11px] print-break-avoid">
          {(invoice.challanNo || invoice.gatePassNo) && (
            <div>
              <span className="text-slate-500 block">{pLabel(printLang, 'Challan / GP', 'चलानी / गेटपास')}</span>
              <span className="font-mono font-medium text-slate-900">
                {[invoice.challanNo, invoice.gatePassNo].filter(Boolean).join(' · ')}
              </span>
            </div>
          )}
          {d?.dispatchGodownName && (
            <div>
              <span className="text-slate-500 block">{pLabel(printLang, 'Dispatch Store', 'गोदाम / पसल')}</span>
              <span className="font-medium text-slate-900">{d.dispatchGodownName}</span>
            </div>
          )}
          {(d?.vehicleNo || d?.transporterName) && (
            <div>
              <span className="text-slate-500 block">{pLabel(printLang, 'Vehicle / Carrier', 'गाडी / ट्रान्सपोर्ट')}</span>
              <span className="font-mono font-medium text-slate-900">
                {[d.vehicleNo, d.transporterName].filter(Boolean).join(' · ')}
              </span>
            </div>
          )}
          {(d?.driverName || d?.packageCount) && (
            <div>
              <span className="text-slate-500 block">{pLabel(printLang, 'Driver / Pkgs', 'चालक / पोका')}</span>
              <span className="font-medium text-slate-900">
                {[
                  d.driverName ? `${d.driverName}${d.driverPhone ? ` (${d.driverPhone})` : ''}` : '',
                  d.packageCount ? `${d.packageCount} pkgs` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
          )}
        </div>
      )}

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
            {!invoice.isPanOnlyBill && !abbreviated && (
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
              <td className={`py-1.5 ${isA5 ? 'px-1.5' : 'px-2.5'} text-right font-mono whitespace-nowrap`}>
                {line.quantity}
                {cols.showUnit ? ` ${line.unit}` : ''}
              </td>
              <td className={`py-1.5 ${isA5 ? 'px-1.5' : 'px-2.5'} text-right font-mono tabular-nums whitespace-nowrap`}>
                {formatNpr(line.unitPrice, false, sheetLang)}
              </td>
              {showDiscountCol && (
                <td className={`py-1.5 ${isA5 ? 'px-1.5' : 'px-2.5'} text-right font-mono tabular-nums whitespace-nowrap text-slate-600`}>
                  {line.discountAmount > 0 ? formatNpr(line.discountAmount, false, sheetLang) : '-'}
                </td>
              )}
              {!invoice.isPanOnlyBill && !abbreviated && (
                <td className={`py-1.5 ${isA5 ? 'px-1.5' : 'px-2.5'} text-right font-mono tabular-nums whitespace-nowrap`}>
                  {line.isExportSale
                    ? '0% Exp'
                    : line.isHstApplicable
                      ? `HST ${formatNpr(line.hstAmount ?? 0, false, sheetLang)}`
                      : (line.esfRatePercent ?? 0) > 0
                        ? `ESF ${formatNpr(line.esfAmount ?? 0, false, sheetLang)}`
                        : (line.exciseRatePercent ?? 0) > 0
                          ? `Exc ${formatNpr(line.exciseAmount ?? 0, false, sheetLang)} + ${formatNpr(line.vatAmount, false, sheetLang)}`
                          : line.isVatExempt
                            ? printLang === 'ne'
                              ? 'छुट'
                              : 'Exempt'
                            : formatNpr(line.vatAmount, false, sheetLang)}
                </td>
              )}
              <td className={`py-1.5 ${isA5 ? 'px-1.5' : 'px-2.5'} text-right font-mono tabular-nums font-medium whitespace-nowrap`}>
                {formatNpr(line.lineTotal, false, sheetLang)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className={`flex ${isA5 ? 'flex-col-reverse gap-2.5' : 'flex-col sm:flex-row sm:items-end justify-between gap-4'} print-break-avoid`}>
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
        <div className={`${isA5 ? 'w-full' : 'w-64 shrink-0'} space-y-1 text-xs`}>
          {!abbreviated && (
            <>
              {cols.showDiscount && invoice.discountAmount > 0 && (
                <div className="flex justify-between gap-3 text-slate-600">
                  <span>{pLabel(printLang, 'Discount', 'छुट')}</span>
                  <span className="font-mono tabular-nums whitespace-nowrap">-{formatNpr(invoice.discountAmount, true, sheetLang)}</span>
                </div>
              )}
              {(invoice.exciseAmount ?? 0) > 0 && (
                <div className="flex justify-between gap-3 text-slate-600">
                  <span>{pLabel(printLang, 'Excise Duty', 'अन्तःशुल्क')}</span>
                  <span className="font-mono tabular-nums whitespace-nowrap">{formatNpr(invoice.exciseAmount ?? 0, true, sheetLang)}</span>
                </div>
              )}
              {!invoice.isPanOnlyBill ? (
                <>
                  <div className="flex justify-between gap-3 text-slate-600">
                    <span>{pLabel(printLang, 'Taxable Value', 'करयोग्य मूल्य')}</span>
                    <span className="font-mono tabular-nums whitespace-nowrap">{formatNpr(invoice.taxableAmount, true, sheetLang)}</span>
                  </div>
                  {invoice.nonTaxableAmount > 0 && (
                    <div className="flex justify-between gap-3 text-slate-600">
                      <span>{pLabel(printLang, 'Exempt Value', 'भ्याट छुट')}</span>
                      <span className="font-mono tabular-nums whitespace-nowrap">{formatNpr(invoice.nonTaxableAmount, true, sheetLang)}</span>
                    </div>
                  )}
                  {(invoice.exportSalesAmount ?? 0) > 0 && (
                    <div className="flex justify-between gap-3 text-slate-600">
                      <span>{pLabel(printLang, '0% Export Sales', '०% निर्यात बिक्री')}</span>
                      <span className="font-mono tabular-nums whitespace-nowrap">{formatNpr(invoice.exportSalesAmount ?? 0, true, sheetLang)}</span>
                    </div>
                  )}
                  {(invoice.hstAmount ?? 0) > 0 && (
                    <div className="flex justify-between gap-3 text-slate-600">
                      <span>{pLabel(printLang, 'Health Service Tax (5%)', 'स्वास्थ्य सेवा कर (५%)')}</span>
                      <span className="font-mono tabular-nums whitespace-nowrap">{formatNpr(invoice.hstAmount ?? 0, true, sheetLang)}</span>
                    </div>
                  )}
                  {(invoice.esfAmount ?? 0) > 0 && (
                    <div className="flex justify-between gap-3 text-slate-600">
                      <span>{pLabel(printLang, 'Education Service Fee', 'शिक्षा सेवा शुल्क')}</span>
                      <span className="font-mono tabular-nums whitespace-nowrap">{formatNpr(invoice.esfAmount ?? 0, true, sheetLang)}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-3 text-slate-600">
                    <span>{pLabel(printLang, '13% VAT', '१३% भ्याट')}</span>
                    <span className="font-mono tabular-nums whitespace-nowrap">{formatNpr(invoice.vatAmount, true, sheetLang)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between gap-3 text-slate-600">
                  <span>{pLabel(printLang, 'VAT (N/A — PAN)', 'भ्याट (लाग्दैन)')}</span>
                  <span className="font-mono tabular-nums whitespace-nowrap">{formatNpr(0, true, sheetLang)}</span>
                </div>
              )}
            </>
          )}
          <div className={`flex justify-between gap-3 font-semibold text-sm text-slate-900 border-t pt-1.5 ${accent.borderAccent}`}>
            <span className="whitespace-nowrap">{pLabel(printLang, abbreviated ? 'Total (Incl. VAT)' : 'Net Total', 'कुल जम्मा')}</span>
            <span className="font-mono tabular-nums whitespace-nowrap">{formatNpr(invoice.totalAmount, true, sheetLang)}</span>
          </div>
          {abbreviated && !invoice.isPanOnlyBill && (
            <p className="text-[10px] text-slate-500 text-right">
              Includes 13% VAT: {formatNpr(invoice.vatAmount, true, sheetLang)}
            </p>
          )}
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

      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-500 pt-1">
        <span>
          {invoice.cbmsStatus === 'SYNCED'
            ? `CBMS Synced${invoice.cbmsAckId ? ` (${invoice.cbmsAckId})` : ''}`
            : 'Offline IRD Bill (Pending Sync)'}
          {company.irdAuthorizationRef ? ` · ${company.irdAuthorizationRef}` : ''}
        </span>
        <span>
          Printed: {formatBsDisplay(printedBs, sheetLang)} · By: {invoice.enteredBy}
          {qrDigest ? ` · #${qrDigest}` : ''}
        </span>
      </div>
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
  onIssueChallan?: (invoice: TaxInvoice) => void;
  onIssueGatePass?: (invoice: TaxInvoice) => void;
  onClose: () => void;
}

export const InvoicePrintModal: React.FC<InvoicePrintModalProps> = ({
  invoice,
  company,
  state,
  customerPhone,
  language,
  defaultFormat = 'a4',
  onIssueChallan,
  onIssueGatePass,
  onClose,
}) => {
  const [printFormat, setPrintFormat] = useState<ExtendedPrintFormat>(defaultFormat);
  const [copyCount, setCopyCount] = useState<1 | 2 | 3>(1);
  const [abbreviated, setAbbreviated] = useState<boolean>(false);
  const printAreaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPrintFormat(defaultFormat);
    setCopyCount(1);
    setAbbreviated(Boolean(invoice?.isAbbreviatedTaxInvoice));
  }, [defaultFormat, invoice?.id, invoice?.isAbbreviatedTaxInvoice]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isOpen = Boolean(invoice);
  useScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const qrMeta = useMemo(() => {
    if (!invoice) return { payload: null, digest: '', svg: null };
    const firstLine = invoice.lines[0];
    const exemptAmount = Math.max(0, invoice.totalAmount - invoice.taxableAmount - invoice.vatAmount);
    const digest = computeKoshQrDigest({
      pan: company.panVatNo,
      buyerPan: invoice.customerPan,
      bill: invoice.billNo,
      dateAd: invoice.dateAd,
      taxable: invoice.taxableAmount,
      vat: invoice.vatAmount,
      total: invoice.totalAmount,
      exempt: exemptAmount,
      docType: 'INV',
    });
    const payload = buildKoshQrPayload({
      v: 2,
      docType: 'INV',
      pan: company.panVatNo,
      buyerPan: invoice.customerPan || undefined,
      seller: company.legalName,
      bill: invoice.billNo,
      dateAd: invoice.dateAd,
      dateBs: invoice.dateBs,
      taxable: invoice.taxableAmount,
      vat: invoice.vatAmount,
      total: invoice.totalAmount,
      exempt: exemptAmount > 0.0001 ? exemptAmount : undefined,
      lineCount: invoice.lines.length,
      challanRef: invoice.challanNo,
      vehicleNo: invoice.deliveryInfo?.vehicleNo,
      digest,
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
    const svg = buildQrSvgMarkup(payload, { sizePx: 160, marginModules: 2, label: `QR ${invoice.billNo}` });
    return { payload, digest, svg };
  }, [invoice, company.panVatNo, company.legalName]);

  if (!invoice) return null;

  const isEligibleForAbbreviated = !invoice.isPanOnlyBill && invoice.totalAmount < 10_000;
  const effectiveSheetFormat: PrintFormatPreset = printFormat === 'a5-2up' ? 'a5' : printFormat;
  const baseTitle = abbreviated
    ? 'ABBREVIATED TAX INVOICE'
    : getInvoicePrintLabel(invoice.printCount, Boolean(invoice.isPanOnlyBill));
  const copies =
    printFormat === 'a5-2up'
      ? getCopyLabels(2, baseTitle)
      : getCopyLabels(copyCount, baseTitle);

  const shareText = buildInvoiceRichShareText(company, invoice, language);
  const whatsappHref =
    customerPhone && normalizeNepalPhoneForShare(customerPhone)
      ? buildWhatsAppHref(customerPhone, shareText)
      : undefined;

  const fileTitle = `${invoice.billNo}_${invoice.customerName}`;
  const pngFilename = buildDocumentFilename(invoice.billNo, invoice.customerName, 'png');

  const escPosLines = [
    baseTitle,
    company.legalName,
    company.address,
    `PAN/VAT: ${company.panVatNo}`,
    '--------------------------------',
    `Bill: ${invoice.billNo}`,
    `Date: ${formatBsDisplay(invoice.dateBs)}`,
    `Buyer: ${invoice.customerName}`,
    '--------------------------------',
    ...invoice.lines.map((l) => `${l.description.slice(0, 22)} x${l.quantity}  ${formatNpr(l.lineTotal, false)}`),
    '--------------------------------',
    `NET TOTAL: ${formatNpr(invoice.totalAmount)}`,
    invoice.challanNo ? `Challan: ${invoice.challanNo}` : '',
    `Verify #${qrMeta.digest}`,
  ].filter(Boolean);

  const handlePrint = () => {
    if (printAreaRef.current) {
      printElementIsolated({
        element: printAreaRef.current,
        format: printFormat,
        title: fileTitle,
      });
    } else {
      window.print();
    }
  };

  const containerClass =
    printFormat === '58mm'
      ? 'max-w-[290px]'
      : printFormat === '80mm'
        ? 'max-w-md'
        : printFormat === 'a5'
          ? 'max-w-xl'
          : 'max-w-4xl';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 dark:bg-slate-950/75 p-3 sm:p-4 overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-invoice-title"
    >
      <div className={`bg-white text-slate-900 border border-slate-300 rounded-lg w-full max-h-[92dvh] overflow-y-auto overscroll-y-contain p-4 sm:p-5 space-y-4 ${containerClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200 no-print">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 p-0.5 bg-slate-100 rounded text-xs">
              {(
                [
                  { id: 'a4', label: 'A4 B2B' },
                  { id: 'a5', label: 'A5' },
                  { id: 'a5-2up', label: '2-up A5' },
                  { id: '80mm', label: tx(language, '80mm', '८० मिमी') },
                  { id: '58mm', label: tx(language, '58mm', '५८ मिमी') },
                ] as Array<{ id: ExtendedPrintFormat; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPrintFormat(opt.id)}
                  className={`px-2 py-1 rounded font-medium cursor-pointer ${
                    printFormat === opt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {printFormat !== 'a5-2up' && (
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded text-xs">
                {([1, 2, 3] as Array<1 | 2 | 3>).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCopyCount(n)}
                    className={`px-2 py-1 rounded font-mono font-medium cursor-pointer ${
                      copyCount === n ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                    title={n === 1 ? 'Original only' : n === 2 ? 'Original + Duplicate' : 'Original + Duplicate + Triplicate'}
                  >
                    {n}x
                  </button>
                ))}
              </div>
            )}

            {isEligibleForAbbreviated && (
              <button
                type="button"
                onClick={() => setAbbreviated((v) => !v)}
                className={`px-2 py-1 rounded text-xs font-medium border cursor-pointer ${
                  abbreviated
                    ? 'bg-teal-50 text-teal-800 border-teal-300'
                    : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                {tx(language, 'Rule 18 Abbreviated', 'संक्षिप्त कर बीजक')}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={tx(language, 'Close print preview', 'प्रिन्ट पूर्वावलोकन बन्द गर्नुहोस्')}
            className="p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div ref={printAreaRef}>
          {printFormat === 'a5-2up' ? (
            <div className="kosh-2up-grid grid grid-cols-1 md:grid-cols-2 gap-6">
              {copies.map((c) => (
                <div key={c.copyIndex} className="kosh-2up-cell md:border-r md:border-dashed md:border-slate-300 md:pr-5 last:border-r-0 last:pr-0">
                  <InvoiceDocumentSheet
                    invoice={invoice}
                    company={company}
                    state={state}
                    printFormat="a5"
                    uiLanguage={language}
                    qrPayload={qrMeta.payload}
                    qrDigest={qrMeta.digest}
                    abbreviated={abbreviated}
                    copyStampEn={c.stampEn}
                    copyStampNe={c.stampNe}
                    copyTitleOverride={c.title}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-6">
              {copies.map((c) => (
                <div
                  key={c.copyIndex}
                  className={`kosh-print-copy ${c.copyIndex > 1 ? 'pt-6 border-t-2 border-dashed border-slate-300' : ''}`}
                >
                  <InvoiceDocumentSheet
                    invoice={invoice}
                    company={company}
                    state={state}
                    printFormat={effectiveSheetFormat}
                    uiLanguage={language}
                    qrPayload={qrMeta.payload}
                    qrDigest={qrMeta.digest}
                    abbreviated={abbreviated}
                    copyStampEn={c.stampEn}
                    copyStampNe={c.stampNe}
                    copyTitleOverride={c.title}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3 pt-3 border-t border-slate-200 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              {tx(language, 'Print count:', 'प्रिन्ट संख्या:')} #{invoice.printCount}
              <span aria-hidden="true">·</span>
              {tx(language, 'QR v2 Integrity:', 'QR जाँच:')} <span className="font-mono">{qrMeta.digest}</span>
            </span>

            <div className="flex flex-wrap items-center gap-2">
              {onIssueChallan && (
                <button
                  type="button"
                  onClick={() => onIssueChallan(invoice)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 cursor-pointer"
                >
                  <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                  {invoice.challanNo
                    ? tx(language, `Challan ${invoice.challanNo}`, `चलानी ${invoice.challanNo}`)
                    : tx(language, 'Issue Challan', 'चलानी बनाउनुहोस्')}
                </button>
              )}
              {onIssueGatePass && (
                <button
                  type="button"
                  onClick={() => onIssueGatePass(invoice)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {invoice.gatePassNo
                    ? tx(language, `Gate Pass ${invoice.gatePassNo}`, `गेटपास ${invoice.gatePassNo}`)
                    : tx(language, 'Gate Pass', 'गेटपास')}
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <DocumentExportBar
              language={language}
              printLabel={tx(
                language,
                `Print ${printFormat === 'a5-2up' ? '2-up A5' : printFormat.toUpperCase()}`,
                `${printFormat === 'a5-2up' ? '2-up A5' : printFormat.toUpperCase()} प्रिन्ट`
              )}
              onPrint={handlePrint}
              onDownloadPdf={handlePrint}
              buildPng={() => renderDocumentPngBlob(buildInvoicePngData(company, invoice, qrMeta.svg ?? undefined))}
              pngFilename={pngFilename}
              shareTitle={`Tax Invoice ${invoice.billNo}`}
              shareText={shareText}
              whatsappHref={whatsappHref}
              escPosLines={escPosLines}
              isThermal={printFormat === '58mm' || printFormat === '80mm'}
            />
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              {tx(language, 'Close', 'बन्द')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
