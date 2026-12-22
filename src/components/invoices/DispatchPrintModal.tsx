import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useScrollLock } from '../../hooks/useScrollLock';
import { formatBsDisplay, formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import {
  buildChallanShareText,
  buildDocumentFilename,
  buildGatePassShareText,
  renderDocumentPngBlob,
} from '../../core/invoiceExport';
import { buildKoshQrPayload, computeKoshQrDigest } from '../../core/koshQr';
import { type ExtendedPrintFormat, printElementIsolated } from '../../core/printEngine';
import { buildWhatsAppHref, normalizeNepalPhoneForShare } from '../../core/shareTemplates';
import type { CompanyProfile, DeliveryChallan, GatePass, Language } from '../../core/types';
import { buildQrSvgMarkup, QrSvg } from '../QrSvg';
import { DocumentExportBar } from './DocumentExportBar';

export interface DispatchPrintModalProps {
  company: CompanyProfile;
  challan?: DeliveryChallan | null;
  gatePass?: GatePass | null;
  language: Language;
  onClose: () => void;
}

const PURPOSE_LABELS: Record<string, { en: string; ne: string }> = {
  SALES_DISPATCH: { en: 'Sales Dispatch', ne: 'बिक्री चलानी' },
  STOCK_TRANSFER: { en: 'Inter-Godown Transfer', ne: 'गोदाम ट्रान्सफर' },
  RETURNABLE_SAMPLE: { en: 'Returnable Sample', ne: 'फिर्ता हुने नमुना' },
  JOB_WORK: { en: 'Job Work / Repair', ne: 'मर्मत / काम' },
};

export const DispatchPrintModal: React.FC<DispatchPrintModalProps> = ({
  company,
  challan,
  gatePass,
  language,
  onClose,
}) => {
  const [format, setFormat] = useState<ExtendedPrintFormat>('a4');
  const printRef = useRef<HTMLDivElement>(null);

  const active = challan || gatePass;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isOpen = Boolean(active);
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

  const qrData = useMemo(() => {
    if (!active) return { payload: '', digest: '', svg: null };
    const isChallan = Boolean(challan);
    const docNo = challan ? challan.challanNo : gatePass!.gatePassNo;
    const total = challan ? challan.totalEstimatedValue : 0;
    const vehicleNo = challan ? challan.deliveryInfo.vehicleNo : gatePass!.vehicleNo;
    const digest = computeKoshQrDigest({
      pan: company.panVatNo,
      bill: docNo,
      dateAd: active.dateAd,
      taxable: 0,
      vat: 0,
      total,
      docType: isChallan ? 'DC' : 'GP',
    });
    const payload = buildKoshQrPayload({
      v: 2,
      docType: isChallan ? 'DC' : 'GP',
      pan: company.panVatNo,
      seller: company.legalName,
      bill: docNo,
      dateAd: active.dateAd,
      dateBs: active.dateBs,
      taxable: 0,
      vat: 0,
      total,
      lineCount: active.lines.length,
      vehicleNo,
      challanRef: gatePass?.linkedChallanNo || challan?.linkedBillNo,
      digest,
    });
    const svg = buildQrSvgMarkup(payload, { sizePx: 140, marginModules: 2, label: docNo });
    return { payload, digest, svg };
  }, [active, challan, gatePass, company.panVatNo, company.legalName]);

  if (!active) return null;

  const isChallan = Boolean(challan);
  const isThermal = format === '80mm' || format === '58mm';
  const docNo = challan ? challan.challanNo : gatePass!.gatePassNo;
  const partyName = active.partyName;
  const shareText = challan
    ? buildChallanShareText(company, challan, language)
    : buildGatePassShareText(company, gatePass!, language);
  const phone = challan?.partyPhone || challan?.deliveryInfo.receiverPhone || gatePass?.driverPhone;
  const whatsappHref =
    phone && normalizeNepalPhoneForShare(phone)
      ? buildWhatsAppHref(phone, shareText)
      : undefined;

  const purposeLabel = PURPOSE_LABELS[active.purpose] ?? { en: active.purpose, ne: active.purpose };

  const handlePrint = () => {
    if (printRef.current) {
      printElementIsolated({
        element: printRef.current,
        format,
        title: `${docNo}_${partyName}`,
      });
    } else {
      window.print();
    }
  };

  const buildPng = async () =>
    renderDocumentPngBlob({
      title: isChallan ? 'DELIVERY CHALLAN' : 'GATE PASS',
      subtitle: company.phone ? `Tel: ${company.phone}` : '',
      companyName: company.legalName,
      companyMeta: `${company.address} · PAN/VAT: ${company.panVatNo}`,
      docNo,
      dateLine: `${formatBsDisplay(active.dateBs, language)} (${active.dateAd})`,
      partyLine: `${isChallan ? 'Consignee' : 'Carrier / Party'}: ${partyName}`,
      metaLines: [
        `Purpose: ${purposeLabel.en}`,
        active.fromGodownName ? `From Store: ${active.fromGodownName}` : '',
        challan?.toGodownName ? `To Store: ${challan.toGodownName}` : '',
        gatePass?.destination ? `Destination: ${gatePass.destination}` : '',
        challan?.linkedBillNo || gatePass?.linkedBillNo
          ? `Invoice Ref: ${challan?.linkedBillNo || gatePass?.linkedBillNo}`
          : '',
        (challan?.deliveryInfo.vehicleNo || gatePass?.vehicleNo)
          ? `Vehicle: ${challan?.deliveryInfo.vehicleNo || gatePass?.vehicleNo}`
          : '',
        (challan?.deliveryInfo.driverName || gatePass?.driverName)
          ? `Driver: ${challan?.deliveryInfo.driverName || gatePass?.driverName}`
          : '',
      ].filter(Boolean),
      items: active.lines.map((l) => ({
        label: l.description,
        qtyText: `${l.itemCode}${l.batchNo ? ` · Lot ${l.batchNo}` : ''}`,
        amountText: `${l.quantity} ${l.unit}`,
      })),
      totals: [
        {
          label: 'Total Packages / Qty',
          value: String(active.totalPackages ?? active.lines.reduce((s, l) => s + l.quantity, 0)),
          bold: true,
        },
      ],
      qrSvgMarkup: qrData.svg ?? undefined,
      qrCaption: `Verify #${qrData.digest}`,
      footerLines: [
        isChallan
          ? 'Goods dispatched in good condition. Receiver signature confirms physical count.'
          : 'Security checkpoint gate pass. Verify vehicle & package count before exit.',
      ],
      statusStamp: active.status,
    });

  const containerClass =
    format === '80mm'
      ? 'max-w-md'
      : format === 'a5'
        ? 'max-w-xl'
        : 'max-w-3xl';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 dark:bg-slate-950/75 p-3 sm:p-4 overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dispatch-print-title"
    >
      <div className={`bg-white text-slate-900 border border-slate-300 rounded-lg w-full max-h-[92dvh] overflow-y-auto overscroll-y-contain p-4 sm:p-5 space-y-4 ${containerClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 no-print">
          <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded text-xs">
            {(['a4', 'a5', '80mm'] as ExtendedPrintFormat[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFormat(f)}
                className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                  format === f ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {f.toUpperCase()}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx(language, 'Close dispatch preview', 'पूर्वावलोकन बन्द गर्नुहोस्')}
            className="p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div ref={printRef} className={isThermal ? 'font-mono text-xs space-y-2.5 text-slate-900' : 'space-y-4 text-slate-900'}>
          <div className="flex items-start justify-between gap-3 border-b border-slate-300 pb-3">
            <div>
              <p id="dispatch-print-title" className="text-xs font-mono font-semibold text-teal-800">
                {isChallan
                  ? language === 'ne'
                    ? 'डेलिभरी चलानी / DELIVERY CHALLAN'
                    : 'DELIVERY CHALLAN'
                  : language === 'ne'
                    ? 'गेटपास / GATE PASS'
                    : 'GATE PASS'}
                {' · '}
                {active.status}
              </p>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 mt-0.5">{company.legalName}</h2>
              <p className="text-xs text-slate-600">
                {company.address}
                {company.phone && company.phone !== '-' ? ` · Tel: ${company.phone}` : ''}
                {' · PAN/VAT: '}
                <span className="font-mono">{company.panVatNo}</span>
              </p>
            </div>
            {qrData.payload && (
              <div className="flex flex-col items-center gap-0.5 shrink-0">
                <QrSvg
                  payload={qrData.payload}
                  sizePx={isThermal ? 64 : 72}
                  alt={`QR ${docNo}`}
                  className="border border-slate-300 rounded p-0.5 bg-white"
                />
                <span className="text-xs font-mono text-slate-500">#{qrData.digest}</span>
              </div>
            )}
          </div>

          <div className={`grid ${isThermal ? 'grid-cols-1 gap-1.5' : 'grid-cols-2 gap-4'} text-xs`}>
            <div className="space-y-0.5">
              <p className="font-mono font-semibold text-slate-900">{docNo}</p>
              <p className="text-slate-600">
                {tx(language, 'Date:', 'मिति:')} {formatBsDisplay(active.dateBs, language)} ({active.dateAd})
                {gatePass?.exitTime ? ` · ${gatePass.exitTime}` : ''}
              </p>
              <p className="text-slate-700 font-medium">
                {isChallan ? tx(language, 'To:', 'प्राप्तकर्ता:') : tx(language, 'Party:', 'पार्टी:')} {partyName}
              </p>
              {challan?.partyPan && <p className="font-mono text-slate-600">PAN: {challan.partyPan}</p>}
              <p className="text-slate-600">
                {tx(language, 'Destination:', 'गन्तव्य:')}{' '}
                {challan ? challan.deliveryInfo.destinationAddress || challan.partyAddress || '-' : gatePass!.destination}
              </p>
            </div>

            <div className={`space-y-0.5 ${isThermal ? '' : 'text-right'}`}>
              <p className="text-slate-700 font-medium">
                {tx(language, purposeLabel.en, purposeLabel.ne)}
                {gatePass ? (gatePass.returnable ? ' · Returnable' : ' · Non-Returnable') : ''}
              </p>
              {active.fromGodownName && (
                <p className="text-slate-600">
                  {tx(language, 'From Store:', 'गोदामबाट:')} {active.fromGodownName}
                </p>
              )}
              {challan?.toGodownName && (
                <p className="text-slate-600">
                  {tx(language, 'To Store:', 'गोदाममा:')} {challan.toGodownName}
                </p>
              )}
              {(challan?.linkedBillNo || gatePass?.linkedBillNo) && (
                <p className="font-mono text-slate-600">
                  Ref Bill: {challan?.linkedBillNo || gatePass?.linkedBillNo}
                </p>
              )}
              {gatePass?.linkedChallanNo && (
                <p className="font-mono text-slate-600">Ref DC: {gatePass.linkedChallanNo}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded text-xs print-break-avoid">
            <div>
              <span className="text-slate-500 block">{tx(language, 'Vehicle No', 'गाडी नं.')}</span>
              <span className="font-mono font-medium text-slate-900">
                {(challan ? challan.deliveryInfo.vehicleNo : gatePass!.vehicleNo) || '-'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">{tx(language, 'Driver', 'चालक')}</span>
              <span className="font-medium text-slate-900">
                {(challan ? challan.deliveryInfo.driverName : gatePass!.driverName) || '-'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">{tx(language, 'Phone', 'फोन')}</span>
              <span className="font-mono text-slate-900">
                {(challan ? challan.deliveryInfo.driverPhone : gatePass!.driverPhone) || '-'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">{tx(language, 'Packages', 'पोका / कार्टुन')}</span>
              <span className="font-mono font-medium text-slate-900">
                {active.totalPackages ?? '-'}
              </span>
            </div>
          </div>

          <table data-print-table="true" className="w-full text-left border-collapse border border-slate-300 text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-300 text-slate-700">
                <th className="py-1.5 px-2.5">SN</th>
                {!isThermal && <th className="py-1.5 px-2.5">SKU</th>}
                <th className="py-1.5 px-2.5">{tx(language, 'Particulars', 'विवरण')}</th>
                <th className="py-1.5 px-2.5 text-right">{tx(language, 'Qty', 'परिमाण')}</th>
                {isChallan && !isThermal && (
                  <th className="py-1.5 px-2.5 text-right">{tx(language, 'Est. Value', 'अनुमानित मूल्य')}</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {active.lines.map((line, i) => (
                <tr key={line.id}>
                  <td className="py-1.5 px-2.5 font-mono">{i + 1}</td>
                  {!isThermal && <td className="py-1.5 px-2.5 font-mono text-slate-600">{line.itemCode}</td>}
                  <td className="py-1.5 px-2.5">
                    <div>{line.description}</div>
                    {line.batchNo && <div className="font-mono text-slate-500">Lot: {line.batchNo}</div>}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-mono whitespace-nowrap">
                    {line.quantity} {line.unit}
                  </td>
                  {isChallan && !isThermal && (
                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                      {line.estimatedValue ? formatNpr(line.estimatedValue, false, language) : '-'}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          {challan?.receivedByName && (
            <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-3 py-2">
              {tx(language, 'Delivered & received by:', 'प्राप्तकर्ता:')} {challan.receivedByName}
              {challan.deliveredDateBs ? ` · ${formatBsDisplay(challan.deliveredDateBs, language)}` : ''}
              {challan.receivedNote ? ` — ${challan.receivedNote}` : ''}
            </p>
          )}

          {gatePass?.securityRemark && (
            <p className="text-xs text-slate-700 border-t border-slate-200 pt-2">
              {tx(language, 'Security Note:', 'सुरक्षा टिप्पणी:')} {gatePass.securityRemark}
            </p>
          )}

          <div className="grid grid-cols-3 gap-6 pt-6 border-t border-dashed border-slate-300 text-xs text-slate-600 text-center print-break-avoid">
            <div>
              <div className="border-b border-slate-400 h-8 mb-1" />
              <p>{tx(language, 'Prepared / Store', 'तयार / गोदाम')}</p>
            </div>
            <div>
              <div className="border-b border-slate-400 h-8 mb-1" />
              <p>{isChallan ? tx(language, 'Driver / Carrier', 'चालक') : tx(language, 'Security Guard', 'सुरक्षा गार्ड')}</p>
            </div>
            <div>
              <div className="border-b border-slate-400 h-8 mb-1" />
              <p>{isChallan ? tx(language, 'Receiver Signature', 'प्राप्तकर्ताको सही') : tx(language, 'Authorized Sign', 'अधिकृत सही')}</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 no-print">
          <DocumentExportBar
            language={language}
            printLabel={tx(language, `Print ${format.toUpperCase()}`, `${format.toUpperCase()} प्रिन्ट`)}
            onPrint={handlePrint}
            onDownloadPdf={handlePrint}
            buildPng={buildPng}
            pngFilename={buildDocumentFilename(docNo, partyName, 'png')}
            shareTitle={docNo}
            shareText={shareText}
            whatsappHref={whatsappHref}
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
  );
};
