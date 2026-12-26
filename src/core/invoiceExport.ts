import { amountToWordsNpr } from './amountInWords';
import { formatBsDisplay, formatNpr } from './bikramSambat';
import { sanitizePrintFileTitle } from './printEngine';
import type {
  CompanyProfile,
  DeliveryChallan,
  GatePass,
  Language,
  TaxInvoice,
} from './types';

export function buildDocumentFilename(docNo: string, partyName: string, ext: 'pdf' | 'png'): string {
  const base = sanitizePrintFileTitle(`${docNo}_${partyName}`);
  return `${base}.${ext}`;
}

export function buildInvoiceRichShareText(
  company: CompanyProfile,
  invoice: TaxInvoice,
  lang: Language = 'en'
): string {
  const d = invoice.deliveryInfo;
  const lines: string[] = [];
  if (lang === 'ne') {
    lines.push(`कर बीजक: ${invoice.billNo}`);
    lines.push(`${company.legalName} (PAN/VAT: ${company.panVatNo})`);
    lines.push(`मिति: ${formatBsDisplay(invoice.dateBs)} (${invoice.dateAd})`);
    lines.push(`खरिदकर्ता: ${invoice.customerName}${invoice.customerPan ? ` (PAN ${invoice.customerPan})` : ''}`);
    lines.push(`कुल रकम: ${formatNpr(invoice.totalAmount)}`);
    if (!invoice.isPanOnlyBill) {
      lines.push(`(करयोग्य: ${formatNpr(invoice.taxableAmount)}, १३% भ्याट: ${formatNpr(invoice.vatAmount)})`);
    }
    if (invoice.challanNo) lines.push(`चलानी नं.: ${invoice.challanNo}`);
    if (invoice.gatePassNo) lines.push(`गेटपास नं.: ${invoice.gatePassNo}`);
    if (d?.vehicleNo) lines.push(`गाडी नं.: ${d.vehicleNo}`);
    if (d?.driverName) lines.push(`चालक: ${d.driverName}${d.driverPhone ? ` (${d.driverPhone})` : ''}`);
    if (company.bankDetailsText?.trim()) lines.push(`बैंक: ${company.bankDetailsText.trim()}`);
    lines.push('धन्यवाद।');
  } else {
    lines.push(`Tax Invoice: ${invoice.billNo}`);
    lines.push(`${company.legalName} (PAN/VAT: ${company.panVatNo})`);
    lines.push(`Date: ${formatBsDisplay(invoice.dateBs)} (${invoice.dateAd})`);
    lines.push(`Buyer: ${invoice.customerName}${invoice.customerPan ? ` (PAN ${invoice.customerPan})` : ''}`);
    lines.push(`Net Total: ${formatNpr(invoice.totalAmount)}`);
    if (!invoice.isPanOnlyBill) {
      lines.push(`(Taxable: ${formatNpr(invoice.taxableAmount)}, 13% VAT: ${formatNpr(invoice.vatAmount)})`);
    }
    if (invoice.challanNo) lines.push(`Challan: ${invoice.challanNo}`);
    if (invoice.gatePassNo) lines.push(`Gate Pass: ${invoice.gatePassNo}`);
    if (d?.vehicleNo) lines.push(`Vehicle: ${d.vehicleNo}`);
    if (d?.driverName) lines.push(`Driver: ${d.driverName}${d.driverPhone ? ` (${d.driverPhone})` : ''}`);
    if (company.bankDetailsText?.trim()) lines.push(`Bank: ${company.bankDetailsText.trim()}`);
    lines.push('Thank you for your business.');
  }
  return lines.join('\n');
}

export function buildChallanShareText(
  company: CompanyProfile,
  challan: DeliveryChallan,
  lang: Language = 'en'
): string {
  const lines = [
    lang === 'ne' ? `डेलिभरी चलानी: ${challan.challanNo}` : `Delivery Challan: ${challan.challanNo}`,
    `${company.legalName} (PAN: ${company.panVatNo})`,
    `${lang === 'ne' ? 'मिति' : 'Date'}: ${formatBsDisplay(challan.dateBs)} (${challan.dateAd})`,
    `${lang === 'ne' ? 'प्राप्तकर्ता' : 'To'}: ${challan.partyName}`,
    challan.linkedBillNo ? `${lang === 'ne' ? 'बीजक नं.' : 'Invoice Ref'}: ${challan.linkedBillNo}` : '',
    challan.fromGodownName ? `${lang === 'ne' ? 'बाट' : 'From'}: ${challan.fromGodownName}` : '',
    challan.toGodownName ? `${lang === 'ne' ? 'सम्म' : 'To Store'}: ${challan.toGodownName}` : '',
    challan.deliveryInfo.vehicleNo ? `${lang === 'ne' ? 'गाडी' : 'Vehicle'}: ${challan.deliveryInfo.vehicleNo}` : '',
    challan.deliveryInfo.driverName ? `${lang === 'ne' ? 'चालक' : 'Driver'}: ${challan.deliveryInfo.driverName}` : '',
    `${lang === 'ne' ? 'सामान संख्या' : 'Items'}: ${challan.lines.length}`,
  ];
  return lines.filter(Boolean).join('\n');
}

export function buildGatePassShareText(
  company: CompanyProfile,
  gatePass: GatePass,
  lang: Language = 'en'
): string {
  const lines = [
    lang === 'ne' ? `गेटपास: ${gatePass.gatePassNo}` : `Gate Pass: ${gatePass.gatePassNo}`,
    `${company.legalName}`,
    `${lang === 'ne' ? 'मिति' : 'Date'}: ${formatBsDisplay(gatePass.dateBs)}${gatePass.exitTime ? ` ${gatePass.exitTime}` : ''}`,
    `${lang === 'ne' ? 'पार्टी/गन्तव्य' : 'Party / Dest'}: ${gatePass.partyName} — ${gatePass.destination}`,
    gatePass.vehicleNo ? `${lang === 'ne' ? 'गाडी नं.' : 'Vehicle'}: ${gatePass.vehicleNo}` : '',
    gatePass.driverName ? `${lang === 'ne' ? 'चालक' : 'Driver'}: ${gatePass.driverName}` : '',
    gatePass.returnable
      ? lang === 'ne' ? 'प्रकार: फिर्ता हुने' : 'Type: Returnable'
      : lang === 'ne' ? 'प्रकार: फिर्ता नहुने' : 'Type: Non-Returnable',
  ];
  return lines.filter(Boolean).join('\n');
}

export interface ReceiptPngInput {
  title: string;
  subtitle: string;
  companyName: string;
  companyMeta: string;
  docNo: string;
  dateLine: string;
  partyLine: string;
  metaLines: string[];
  items: Array<{ label: string; qtyText: string; amountText: string }>;
  totals: Array<{ label: string; value: string; bold?: boolean }>;
  amountInWords?: string;
  footerLines: string[];
  qrSvgMarkup?: string;
  qrCaption?: string;
  statusStamp?: string;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) out.push(current);
      current = word;
    }
  }
  if (current) out.push(current);
  return out.length ? out : [''];
}

function loadSvgAsImage(svgMarkup: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    try {
      const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    } catch {
      resolve(null);
    }
  });
}

/**
 * Generates a crisp 2x DPI PNG image of any receipt/invoice/challan/gatepass
 * completely offline using HTML5 Canvas — ideal for sharing on WhatsApp/Viber on mobile.
 */
export async function renderDocumentPngBlob(data: ReceiptPngInput): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;

  const width = 760;
  const pad = 44;
  const innerW = width - pad * 2;
  const lineH = 26;

  // Estimate height generously, then draw onto exact-sized canvas
  const estHeight =
    260 +
    data.metaLines.length * 24 +
    data.items.length * 46 +
    data.totals.length * 30 +
    (data.amountInWords ? 54 : 0) +
    (data.qrSvgMarkup ? 200 : 0) +
    data.footerLines.length * 24 +
    90;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.max(520, estHeight);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  let y = pad;

  // Top accent hairline
  ctx.fillStyle = '#0f766e';
  ctx.fillRect(pad, y, innerW, 4);
  y += 26;

  ctx.fillStyle = '#0f766e';
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.fillText(data.title, pad, y);

  if (data.statusStamp) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.fillText(data.statusStamp, width - pad, y);
    ctx.textAlign = 'left';
  }
  y += 30;

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 28px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.fillText(data.companyName, pad, y, innerW);
  y += 28;

  ctx.fillStyle = '#475569';
  ctx.font = '400 16px "DM Sans", system-ui, sans-serif';
  for (const wrapped of wrapText(ctx, data.companyMeta, innerW)) {
    ctx.fillText(wrapped, pad, y);
    y += 22;
  }
  if (data.subtitle) {
    ctx.fillStyle = '#64748b';
    ctx.font = '400 14px "DM Sans", system-ui, sans-serif';
    ctx.fillText(data.subtitle, pad, y);
    y += 20;
  }

  y += 10;
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.stroke();
  y += 26;

  // Document meta
  ctx.fillStyle = '#0f172a';
  ctx.font = '600 17px "JetBrains Mono", monospace';
  ctx.fillText(data.docNo, pad, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#334155';
  ctx.font = '400 15px "DM Sans", system-ui, sans-serif';
  ctx.fillText(data.dateLine, width - pad, y);
  ctx.textAlign = 'left';
  y += lineH;

  ctx.fillStyle = '#0f172a';
  ctx.font = '600 16px "DM Sans", system-ui, sans-serif';
  for (const wrapped of wrapText(ctx, data.partyLine, innerW)) {
    ctx.fillText(wrapped, pad, y);
    y += 22;
  }

  ctx.fillStyle = '#475569';
  ctx.font = '400 14px "DM Sans", system-ui, sans-serif';
  for (const meta of data.metaLines) {
    for (const wrapped of wrapText(ctx, meta, innerW)) {
      ctx.fillText(wrapped, pad, y);
      y += 20;
    }
  }

  y += 10;
  ctx.strokeStyle = '#94a3b8';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.stroke();
  ctx.setLineDash([]);
  y += 24;

  // Items header
  ctx.fillStyle = '#334155';
  ctx.font = '700 14px "DM Sans", system-ui, sans-serif';
  ctx.fillText('Particulars', pad, y);
  ctx.textAlign = 'right';
  ctx.fillText('Amount', width - pad, y);
  ctx.textAlign = 'left';
  y += 10;
  ctx.strokeStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.stroke();
  y += 24;

  // Items
  for (const item of data.items) {
    ctx.fillStyle = '#0f172a';
    ctx.font = '500 16px "DM Sans", system-ui, sans-serif';
    ctx.fillText(item.label, pad, y, innerW - 150);
    ctx.textAlign = 'right';
    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.fillText(item.amountText, width - pad, y);
    ctx.textAlign = 'left';
    y += 20;

    ctx.fillStyle = '#64748b';
    ctx.font = '400 13px "JetBrains Mono", monospace';
    ctx.fillText(item.qtyText, pad, y);
    y += 24;
  }

  y += 4;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.stroke();
  ctx.lineWidth = 1;
  y += 26;

  // Totals
  for (const row of data.totals) {
    ctx.fillStyle = row.bold ? '#0f172a' : '#475569';
    ctx.font = row.bold
      ? '700 20px "Bricolage Grotesque", system-ui, sans-serif'
      : '400 16px "DM Sans", system-ui, sans-serif';
    ctx.fillText(row.label, pad, y);
    ctx.textAlign = 'right';
    ctx.font = row.bold
      ? '700 20px "JetBrains Mono", monospace'
      : '500 16px "JetBrains Mono", monospace';
    ctx.fillText(row.value, width - pad, y);
    ctx.textAlign = 'left';
    y += row.bold ? 34 : 26;
  }

  if (data.amountInWords) {
    y += 6;
    ctx.fillStyle = '#475569';
    ctx.font = 'italic 14px "DM Sans", system-ui, sans-serif';
    for (const wrapped of wrapText(ctx, data.amountInWords, innerW)) {
      ctx.fillText(wrapped, pad, y);
      y += 20;
    }
  }

  // Optional QR code
  if (data.qrSvgMarkup) {
    const img = await loadSvgAsImage(data.qrSvgMarkup);
    if (img) {
      y += 18;
      const qrSize = 148;
      const qrX = Math.round((width - qrSize) / 2);
      ctx.drawImage(img, qrX, y, qrSize, qrSize);
      y += qrSize + 18;
      if (data.qrCaption) {
        ctx.textAlign = 'center';
        ctx.fillStyle = '#64748b';
        ctx.font = '400 13px "DM Sans", system-ui, sans-serif';
        ctx.fillText(data.qrCaption, width / 2, y);
        ctx.textAlign = 'left';
        y += 20;
      }
    }
  }

  // Footer
  y += 12;
  ctx.strokeStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.stroke();
  y += 22;

  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'center';
  ctx.font = '400 13px "DM Sans", system-ui, sans-serif';
  for (const foot of data.footerLines) {
    for (const wrapped of wrapText(ctx, foot, innerW)) {
      ctx.fillText(wrapped, width / 2, y);
      y += 19;
    }
  }
  ctx.textAlign = 'left';

  // Crop cleanly to final height
  const finalH = Math.min(canvas.height, y + pad - 12);
  const cropped = document.createElement('canvas');
  cropped.width = width;
  cropped.height = Math.max(360, finalH);
  const cctx = cropped.getContext('2d');
  if (!cctx) return null;
  cctx.fillStyle = '#ffffff';
  cctx.fillRect(0, 0, cropped.width, cropped.height);
  cctx.drawImage(canvas, 0, 0);

  return new Promise((resolve) => {
    cropped.toBlob((blob) => resolve(blob), 'image/png', 1);
  });
}

export function buildInvoicePngData(
  company: CompanyProfile,
  invoice: TaxInvoice,
  qrSvgMarkup?: string
): ReceiptPngInput {
  const d = invoice.deliveryInfo;
  const metaLines: string[] = [];
  if (invoice.customerPan) metaLines.push(`Buyer PAN/VAT: ${invoice.customerPan}`);
  if (invoice.customerAddress) metaLines.push(`Address: ${invoice.customerAddress}`);
  metaLines.push(`Payment: ${invoice.paymentChannel || invoice.paymentMode.replace('_', ' ')}`);
  if (invoice.challanNo) metaLines.push(`Challan: ${invoice.challanNo}`);
  if (invoice.gatePassNo) metaLines.push(`Gate Pass: ${invoice.gatePassNo}`);
  if (d?.vehicleNo) metaLines.push(`Vehicle: ${d.vehicleNo}${d.driverName ? ` · Driver: ${d.driverName}` : ''}`);
  if (d?.dispatchGodownName) metaLines.push(`Dispatch From: ${d.dispatchGodownName}`);

  const totals: ReceiptPngInput['totals'] = [];
  if (invoice.discountAmount > 0) {
    totals.push({ label: 'Discount', value: `-${formatNpr(invoice.discountAmount)}` });
  }
  if (!invoice.isPanOnlyBill) {
    totals.push({ label: 'Taxable Value', value: formatNpr(invoice.taxableAmount) });
    if (invoice.nonTaxableAmount > 0) {
      totals.push({ label: 'Exempt Value', value: formatNpr(invoice.nonTaxableAmount) });
    }
    totals.push({ label: '13% VAT', value: formatNpr(invoice.vatAmount) });
  }
  totals.push({ label: 'Net Total', value: formatNpr(invoice.totalAmount), bold: true });

  const statusStamp =
    invoice.status === 'REVERSED'
      ? 'REVERSED'
      : invoice.paymentMode === 'UDHARO_CREDIT'
        ? 'CREDIT / UDHARO'
        : 'PAID';

  return {
    title: invoice.isPanOnlyBill ? 'PAN INVOICE' : invoice.isAbbreviatedTaxInvoice ? 'ABBREVIATED TAX INVOICE' : 'TAX INVOICE',
    subtitle: company.phone ? `Tel: ${company.phone}` : '',
    companyName: company.legalName,
    companyMeta: `${company.address} · PAN/VAT: ${company.panVatNo}`,
    docNo: invoice.billNo,
    dateLine: `${formatBsDisplay(invoice.dateBs)} (${invoice.dateAd})`,
    partyLine: `Buyer: ${invoice.customerName}`,
    metaLines,
    items: invoice.lines.map((l) => ({
      label: l.description,
      qtyText: `${l.quantity} ${l.unit} @ ${formatNpr(l.unitPrice, false)}${l.isVatExempt ? ' (Exempt)' : ''}`,
      amountText: formatNpr(l.lineTotal, false),
    })),
    totals,
    amountInWords: amountToWordsNpr(invoice.totalAmount, 'en'),
    qrSvgMarkup,
    qrCaption: qrSvgMarkup ? 'Scan in Kosh to verify or import bill' : undefined,
    footerLines: [
      company.bankDetailsText?.trim() ? `Bank: ${company.bankDetailsText.trim()}` : '',
      company.invoiceDesign?.footerTerms?.trim() || 'Generated by Kosh · Offline IRD Accounting',
    ].filter(Boolean),
    statusStamp,
  };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function shareDocumentNative(params: {
  title: string;
  text: string;
  pngBlob?: Blob | null;
  filename?: string;
}): Promise<'shared' | 'copied' | 'unsupported'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      if (params.pngBlob && params.filename) {
        const file = new File([params.pngBlob], params.filename, { type: 'image/png' });
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: params.title, text: params.text, files: [file] });
          return 'shared';
        }
      }
      await navigator.share({ title: params.title, text: params.text });
      return 'shared';
    } catch {
      // User cancelled or file-sharing declined — fall back cleanly
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(params.text);
      return 'copied';
    } catch {
      return 'unsupported';
    }
  }
  return 'unsupported';
}
