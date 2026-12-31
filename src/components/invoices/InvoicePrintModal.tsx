import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileCheck2, ShieldCheck, Truck, X } from 'lucide-react';
import { useDialogA11y } from '../ui';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import {
  buildDocumentFilename,
  buildInvoicePngData,
  buildInvoiceRichShareText,
  renderDocumentPngBlob,
} from '../../core/invoiceExport';
import { getInvoicePrintLabel } from '../../core/irdEngine';
import { buildKoshQrPayload, computeKoshQrDigest } from '../../core/koshQr';
import {
  type ExtendedPrintFormat,
  getCopyLabels,
  printElementIsolated,
} from '../../core/printEngine';
import { buildSignedBillSummaryUrl } from '../../core/billSummaryLink';
import { buildWhatsAppShareUrl } from '../../core/shareTemplates';
import {
  CompanyProfile,
  KoshLedgerState,
  Language,
  PrintFormatPreset,
  TaxInvoice,
} from '../../core/types';
import { buildQrSvgMarkup } from '../QrSvg';
import { DocumentExportBar } from './DocumentExportBar';
import { InvoiceDocumentSheet } from './InvoiceDocumentSheet';

export { InvoiceDocumentSheet };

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

  const panelRef = useRef<HTMLDivElement>(null);
  const isOpen = Boolean(invoice);
  useDialogA11y({ open: isOpen, onClose, panelRef });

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

  const billSummaryUrl = buildSignedBillSummaryUrl(company, invoice);
  const shareText = `${buildInvoiceRichShareText(company, invoice, language)}\n${
    language === 'ne' ? `डिजिटल बिल प्रमाण: ${billSummaryUrl}` : `Verify Bill: ${billSummaryUrl}`
  }`;
  const whatsappHref = buildWhatsAppShareUrl(customerPhone, shareText);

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
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`bg-white text-slate-900 border border-slate-300 rounded-lg w-full max-h-[92dvh] overflow-y-auto overscroll-y-contain p-4 sm:p-5 space-y-4 focus:outline-none ${containerClass}`}
      >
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
