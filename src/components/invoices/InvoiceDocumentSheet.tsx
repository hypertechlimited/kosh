import React from 'react';
import { amountToWordsNpr } from '../../core/amountInWords';
import { adToBs, formatBsDisplay, formatNpr, getTodayAdIso } from '../../core/bikramSambat';
import {
  getCustomFieldsForEntity,
  getInvoiceAccentTokens,
  resolveInvoiceDesign,
} from '../../core/customization';
import { tx } from '../../core/i18n';
import { getInvoicePrintLabel } from '../../core/irdEngine';
import { getPaymentChannelMeta, getVerificationStatusLabel } from '../../core/paymentsEngine';
import { getEnabledPrintFooterLines } from '../../core/plugins/harness';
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
import { QrSvg } from '../QrSvg';

export interface InvoiceDocumentSheetProps {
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

  const nowAd = getTodayAdIso();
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
