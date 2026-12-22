import React, { useState } from 'react';
import { Check, Copy, Download, FileDown, MessageCircle, Printer, Share2, Usb } from 'lucide-react';
import { tx } from '../../core/i18n';
import { shareDocumentNative, triggerBlobDownload } from '../../core/invoiceExport';
import { detectEscPosCapabilities, sendEscPosViaSerial } from '../../core/printEngine';
import type { Language } from '../../core/types';

export interface DocumentExportBarProps {
  language: Language;
  printLabel: string;
  onPrint: () => void;
  onDownloadPdf?: () => void;
  buildPng?: () => Promise<Blob | null>;
  pngFilename?: string;
  shareTitle: string;
  shareText: string;
  whatsappHref?: string;
  escPosLines?: string[];
  isThermal?: boolean;
}

export const DocumentExportBar: React.FC<DocumentExportBarProps> = ({
  language,
  printLabel,
  onPrint,
  onDownloadPdf,
  buildPng,
  pngFilename,
  shareTitle,
  shareText,
  whatsappHref,
  escPosLines,
  isThermal = false,
}) => {
  const [status, setStatus] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const flash = (msg: string) => {
    setStatus(msg);
    window.setTimeout(() => setStatus((prev) => (prev === msg ? '' : prev)), 3000);
  };

  const handleCopy = async () => {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareText);
        flash(tx(language, 'Copied summary', 'विवरण कपी भयो'));
        return;
      } catch {
        // fall through
      }
    }
    flash(tx(language, 'Copy unavailable', 'कपी गर्न सकिएन'));
  };

  const handlePng = async () => {
    if (!buildPng || !pngFilename) return;
    setBusy(true);
    try {
      const blob = await buildPng();
      if (!blob) {
        flash(tx(language, 'Could not render image', 'छवि बनाउन सकिएन'));
        return;
      }
      triggerBlobDownload(blob, pngFilename);
      flash(tx(language, 'PNG downloaded', 'PNG डाउनलोड भयो'));
    } finally {
      setBusy(false);
    }
  };

  const handleShare = async () => {
    setBusy(true);
    try {
      const blob = buildPng ? await buildPng() : null;
      const result = await shareDocumentNative({
        title: shareTitle,
        text: shareText,
        pngBlob: blob,
        filename: pngFilename,
      });
      if (result === 'copied') {
        flash(tx(language, 'Summary copied to share', 'सेयरका लागि कपी भयो'));
      } else if (result === 'unsupported') {
        flash(tx(language, 'Use Copy or WhatsApp', 'कपी वा WhatsApp प्रयोग गर्नुहोस्'));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEscPos = async () => {
    if (!escPosLines?.length) return;
    const result = await sendEscPosViaSerial(escPosLines);
    if (result.ok) {
      flash(tx(language, 'Sent to thermal printer', 'थर्मल प्रिन्टरमा पठाइयो'));
    } else {
      flash(result.error ?? tx(language, 'Thermal print failed', 'प्रिन्ट असफल'));
    }
  };

  const escCaps = isThermal && escPosLines?.length ? detectEscPosCapabilities() : null;

  return (
    <div className="space-y-1.5 no-print">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onPrint}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" aria-hidden="true" />
          {printLabel}
        </button>

        {onDownloadPdf && (
          <button
            type="button"
            onClick={onDownloadPdf}
            title={tx(language, 'Opens isolated print dialog pre-named for Save as PDF', 'PDF को रूपमा सुरक्षित गर्न प्रिन्ट संवाद खोल्छ')}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'PDF', 'PDF')}
          </button>
        )}

        {buildPng && pngFilename && (
          <button
            type="button"
            disabled={busy}
            onClick={handlePng}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'PNG', 'PNG')}
          </button>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={handleShare}
          className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'Share', 'सेयर')}
        </button>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'Copy', 'कपी')}
        </button>

        {whatsappHref && (
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-md hover:bg-emerald-100 dark:hover:bg-emerald-900/60 whitespace-nowrap shrink-0"
          >
            <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'WhatsApp', 'WhatsApp')}
          </a>
        )}

        {escCaps?.webSerial && (
          <button
            type="button"
            onClick={handleEscPos}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Usb className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'ESC/POS', 'ESC/POS')}
          </button>
        )}
      </div>

      {status && (
        <p className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <Check className="w-3.5 h-3.5" aria-hidden="true" />
          {status}
        </p>
      )}
    </div>
  );
};
