import React, { useEffect, useState } from 'react';
import qrcodeGenerator from 'qrcode-generator';
import { MessageCircle, X } from 'lucide-react';
import { amountToWordsNpr } from '../../core/amountInWords';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { getInvoicePrintLabel } from '../../core/irdEngine';
import { buildKoshQrPayload } from '../../core/koshQr';
import { getPaymentChannelMeta, getVerificationStatusLabel } from '../../core/paymentsEngine';
import {
  buildInvoiceShareMessage,
  buildWhatsAppHref,
  normalizeNepalPhoneForShare,
} from '../../core/shareTemplates';
import { CompanyProfile, KoshLedgerState, Language, PrintFormatPreset, TaxInvoice } from '../../core/types';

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-invoice-title"
    >
      <div
        className={`bg-white border border-slate-300 rounded-lg w-full max-h-[90vh] overflow-y-auto ${
          printFormat === '58mm'
            ? 'max-w-[260px] p-3 space-y-2 print-thermal-58mm'
            : printFormat === '80mm'
              ? 'max-w-sm p-4 space-y-3 print-thermal-80mm'
              : 'max-w-2xl p-6 space-y-5 print-a4-invoice'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 no-print">
          <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded text-[11px]">
            <button
              type="button"
              onClick={() => setPrintFormat('a4')}
              className={`px-2.5 py-1 rounded font-medium ${printFormat === 'a4' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              {tx(language, 'A4 B2B', 'A4 B2B')}
            </button>
            <button
              type="button"
              onClick={() => setPrintFormat('80mm')}
              className={`px-2.5 py-1 rounded font-medium ${printFormat === '80mm' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              {tx(language, '80mm Thermal', '८० मिमी')}
            </button>
            <button
              type="button"
              onClick={() => setPrintFormat('58mm')}
              className={`px-2.5 py-1 rounded font-medium ${printFormat === '58mm' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              {tx(language, '58mm Compact', '५८ मिमी')}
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

        {printFormat !== 'a4' ? (
          <div className={`space-y-2.5 font-mono text-slate-900 ${printFormat === '58mm' ? 'text-[9.5px]' : 'text-[11px]'}`}>
            <div className="text-center border-b border-dashed border-slate-300 pb-2">
              <p id="print-invoice-title" className="font-bold text-[10px] tracking-wide">
                {getInvoicePrintLabel(invoice.printCount, Boolean(invoice.isPanOnlyBill))}
              </p>
              <p className={`${printFormat === '58mm' ? 'text-xs' : 'text-sm'} font-bold mt-0.5`}>{company.legalName}</p>
              <p>{company.address}</p>
              <p>{invoice.isPanOnlyBill ? 'PAN' : 'PAN/VAT'}: {company.panVatNo}</p>
            </div>
            <div className="space-y-0.5 border-b border-dashed border-slate-300 pb-2">
              <p>Bill No: {invoice.billNo}</p>
              <p>Miti: {formatBsDisplay(invoice.dateBs)} ({invoice.dateAd})</p>
              <p>Buyer: {invoice.customerName}</p>
              {invoice.customerPan && <p>Buyer PAN: {invoice.customerPan}</p>}
              <p>
                Mode: {invoice.paymentChannel ? getPaymentChannelMeta(invoice.paymentChannel).labelEn : invoice.paymentMode.replace('_', ' ')}
              </p>
              {invoice.paymentReferenceId && (
                <p>Ref/PRN: {invoice.paymentReferenceId} ({getVerificationStatusLabel(invoice.paymentVerificationStatus, language)})</p>
              )}
            </div>
            <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-2">
              <div className="flex justify-between font-bold border-b border-slate-200 pb-1">
                <span>Item x Qty</span>
                <span>Amt</span>
              </div>
              {invoice.lines.map((line) => (
                <div key={line.id}>
                  <div className="flex justify-between gap-2">
                    <span className="truncate">{line.description}</span>
                    <span className="tabular-nums shrink-0">{formatNpr(line.lineTotal, false)}</span>
                  </div>
                  <p className="text-[9px] text-slate-500">
                    {line.quantity} {line.unit} @ {formatNpr(line.unitPrice, false)}{' '}
                    {invoice.isPanOnlyBill ? '(PAN)' : line.isVatExempt ? '(Exempt)' : '(+13%)'}
                  </p>
                </div>
              ))}
            </div>
            <div className="space-y-1">
              {!invoice.isPanOnlyBill && (
                <div className="flex justify-between">
                  <span>Taxable Value</span>
                  <span className="tabular-nums">{formatNpr(invoice.taxableAmount, false)}</span>
                </div>
              )}
              {invoice.nonTaxableAmount > 0 && (
                <div className="flex justify-between">
                  <span>{invoice.isPanOnlyBill ? 'Subtotal' : 'Exempt Value'}</span>
                  <span className="tabular-nums">{formatNpr(invoice.nonTaxableAmount, false)}</span>
                </div>
              )}
              {!invoice.isPanOnlyBill && (
                <div className="flex justify-between">
                  <span>13% VAT</span>
                  <span className="tabular-nums">{formatNpr(invoice.vatAmount, false)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-xs border-t border-slate-900 pt-1">
                <span>NET TOTAL NPR</span>
                <span className="tabular-nums">{formatNpr(invoice.totalAmount, false)}</span>
              </div>
              <p className="text-[9px] text-slate-600 pt-1 leading-snug">
                {amountToWordsNpr(invoice.totalAmount, 'en')}
              </p>
              <p className="text-[9px] text-slate-600 leading-snug font-sans">
                {amountToWordsNpr(invoice.totalAmount, 'ne')}
              </p>
            </div>
            {invoiceQrDataUrl && (
              <div className="flex flex-col items-center gap-1 pt-1">
                <img src={invoiceQrDataUrl} alt="Kosh bill QR" className={printFormat === '58mm' ? 'w-20 h-20' : 'w-24 h-24'} />
                <p className="text-[9px] text-slate-500">
                  {tx(language, 'Scan in Kosh to import this purchase', 'कोशमा स्क्यान गरी खरिद आयात गर्नुहोस्')}
                </p>
              </div>
            )}
            <p className="text-center text-[9px] text-slate-500 pt-1">
              Thank you · {invoice.isPanOnlyBill ? 'PAN Invoice' : invoice.cbmsStatus === 'SYNCED' ? 'CBMS Synced' : 'Offline IRD Bill'}
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div className="flex items-start gap-3">
                {company.logoDataUrl && (
                  <img
                    src={company.logoDataUrl}
                    alt=""
                    className="h-12 w-auto max-w-[110px] object-contain"
                  />
                )}
                <div>
                  <p id="print-invoice-title" className="text-xs font-mono font-semibold text-teal-800">
                    {getInvoicePrintLabel(invoice.printCount, Boolean(invoice.isPanOnlyBill))}
                  </p>
                  <h2 className="text-lg font-bold text-slate-900 mt-1">{company.legalName}</h2>
                  <p className="text-xs text-slate-600">
                    {company.address} · {invoice.isPanOnlyBill ? 'PAN' : 'PAN/VAT'}:{' '}
                    <span className="font-mono font-medium">{company.panVatNo}</span>
                  </p>
                </div>
              </div>
              {invoiceQrDataUrl && (
                <img src={invoiceQrDataUrl} alt="Kosh bill QR" className="w-20 h-20 border border-slate-200 rounded p-1" />
              )}
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="space-y-1">
                <p className="text-slate-500">{tx(language, 'Buyer Details', 'खरिदकर्ताको विवरण')}</p>
                <p className="font-semibold text-slate-900">{invoice.customerName}</p>
                <p className="text-slate-600 font-mono">PAN/VAT: {invoice.customerPan || 'N/A'}</p>
                <p className="text-slate-600">
                  {tx(language, 'Payment:', 'भुक्तानी:')}{' '}
                  {invoice.paymentChannel
                    ? getPaymentChannelMeta(invoice.paymentChannel).labelEn
                    : invoice.paymentMode.replace('_', ' ')}
                  {invoice.paymentReferenceId ? ` · Ref: ${invoice.paymentReferenceId}` : ''}
                </p>
                {invoice.paymentMode === 'BANK_QR' && invoice.paymentVerificationStatus && (
                  <p className="text-[11px] text-slate-500">
                    {getVerificationStatusLabel(invoice.paymentVerificationStatus, language)}
                  </p>
                )}
              </div>
              <div className="space-y-1 text-right">
                <p className="font-mono font-semibold text-slate-900">Invoice: {invoice.billNo}</p>
                <p className="text-slate-600">
                  Miti: {formatBsDisplay(invoice.dateBs)} ({invoice.dateAd})
                </p>
                <p className="text-slate-600">Fiscal Year: {invoice.fiscalYear}</p>
              </div>
            </div>

            <table className="w-full text-left border-collapse border border-slate-200 text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2 px-3">SN</th>
                  <th className="py-2 px-3">{tx(language, 'Particulars', 'विवरण')}</th>
                  <th className="py-2 px-3 text-right">{tx(language, 'Qty', 'परिमाण')}</th>
                  <th className="py-2 px-3 text-right">{tx(language, 'Rate', 'दर')}</th>
                  {!invoice.isPanOnlyBill && (
                    <th className="py-2 px-3 text-right">{tx(language, 'VAT', 'भ्याट')}</th>
                  )}
                  <th className="py-2 px-3 text-right">{tx(language, 'Amount', 'रकम')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {invoice.lines.map((line, i) => (
                  <tr key={line.id}>
                    <td className="py-2 px-3 font-mono">{i + 1}</td>
                    <td className="py-2 px-3">{line.description}</td>
                    <td className="py-2 px-3 text-right font-mono">{line.quantity} {line.unit}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNpr(line.unitPrice, false)}</td>
                    {!invoice.isPanOnlyBill && (
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {line.isVatExempt ? tx(language, 'Exempt', 'छुट') : formatNpr(line.vatAmount, false)}
                      </td>
                    )}
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">{formatNpr(line.lineTotal, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 print-break-avoid">
              <div className="text-xs text-slate-700 space-y-1 max-w-sm">
                <p className="font-semibold text-slate-900">{tx(language, 'Amount in Words:', 'अक्षरेपी रकम:')}</p>
                <p>{amountToWordsNpr(invoice.totalAmount, 'en')}</p>
                <p className="text-slate-600">{amountToWordsNpr(invoice.totalAmount, 'ne')}</p>
              </div>
              <div className="w-64 space-y-1 text-xs">
                {!invoice.isPanOnlyBill ? (
                  <>
                    <div className="flex justify-between text-slate-600">
                      <span>{tx(language, 'Taxable Value', 'करयोग्य मूल्य')}</span>
                      <span className="font-mono tabular-nums">{formatNpr(invoice.taxableAmount)}</span>
                    </div>
                    {invoice.nonTaxableAmount > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>{tx(language, 'Exempt Value', 'भ्याट छुट')}</span>
                        <span className="font-mono tabular-nums">{formatNpr(invoice.nonTaxableAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-600">
                      <span>{tx(language, '13% VAT', '१३% भ्याट')}</span>
                      <span className="font-mono tabular-nums">{formatNpr(invoice.vatAmount)}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between text-slate-600">
                    <span>{tx(language, 'VAT (N/A — PAN Bill)', 'भ्याट (लाग्दैन — पान बिल)')}</span>
                    <span className="font-mono tabular-nums">{formatNpr(0)}</span>
                  </div>
                )}
                <div className="flex justify-between font-semibold text-sm text-slate-900 border-t border-slate-200 pt-1.5">
                  <span>{tx(language, 'Net Total', 'कुल जम्मा')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(invoice.totalAmount)}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-8 pt-8 border-t border-dashed border-slate-200 text-xs text-slate-600 print-break-avoid">
              <div className="text-center">
                <div className="border-b border-slate-400 h-8 mb-1" />
                <p>{tx(language, "Receiver's Signature", 'प्राप्तकर्ताको सही')}</p>
              </div>
              <div className="text-center flex flex-col items-center">
                {company.stampSignatureDataUrl ? (
                  <img
                    src={company.stampSignatureDataUrl}
                    alt="Authorized signatory stamp"
                    className="h-8 w-auto max-w-[120px] object-contain mb-1"
                  />
                ) : (
                  <div className="border-b border-slate-400 h-8 w-full mb-1" />
                )}
                <p>{tx(language, 'Authorized Signatory & Stamp', 'अधिकृत सही र छाप')}</p>
              </div>
            </div>
          </>
        )}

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
                `Print ${printFormat === 'a4' ? 'A4' : printFormat}`,
                `${printFormat === 'a4' ? 'A4' : printFormat === '80mm' ? '८० मिमी' : '५८ मिमी'} प्रिन्ट`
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
