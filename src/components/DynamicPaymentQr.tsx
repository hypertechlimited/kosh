import React, { useEffect, useMemo, useState } from 'react';
import qrcodeGenerator from 'qrcode-generator';
import { QrCode } from 'lucide-react';
import { tx } from '../core/i18n';
import { buildDynamicEmvCoQr } from '../core/paymentsEngine';
import type { Language } from '../core/types';

export interface DynamicPaymentQrProps {
  baseEmvCoPayload?: string;
  staticQrImageUrl?: string;
  amountNpr?: number;
  referenceLabel?: string;
  alt: string;
  language: Language;
  className?: string;
}

/**
 * Renders an amount-locked dynamic EMVCo / NepalPay QR code offline using
 * `qrcode-generator` when a merchant has configured a valid base EMVCo payload.
 * Falls back cleanly to the uploaded static merchant QR image otherwise.
 */
export const DynamicPaymentQr: React.FC<DynamicPaymentQrProps> = ({
  baseEmvCoPayload,
  staticQrImageUrl,
  amountNpr,
  referenceLabel,
  alt,
  language,
  className = 'w-60 h-60 object-contain border border-slate-200 rounded-md bg-white p-2',
}) => {
  const [dynamicDataUrl, setDynamicDataUrl] = useState<string | null>(null);

  const dynamicResult = useMemo(() => {
    if (!baseEmvCoPayload?.trim() || !amountNpr || amountNpr <= 0) return null;
    return buildDynamicEmvCoQr(baseEmvCoPayload, { amountNpr, referenceLabel });
  }, [baseEmvCoPayload, amountNpr, referenceLabel]);

  useEffect(() => {
    if (!dynamicResult?.ok || !dynamicResult.payload) {
      setDynamicDataUrl(null);
      return;
    }
    try {
      const qr = qrcodeGenerator(0, 'M');
      qr.addData(dynamicResult.payload);
      qr.make();
      setDynamicDataUrl(qr.createDataURL(6, 4));
    } catch {
      setDynamicDataUrl(null);
    }
  }, [dynamicResult]);

  if (dynamicDataUrl && dynamicResult?.ok) {
    return (
      <div className="flex flex-col items-center gap-2">
        <img src={dynamicDataUrl} alt={`${alt} (dynamic amount-locked)`} className={className} />
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200">
          <QrCode className="w-3 h-3" aria-hidden="true" />
          {tx(language, 'Dynamic EMVCo · Amount Locked', 'डायनामिक EMVCo · रकम लक')}
        </span>
      </div>
    );
  }

  if (staticQrImageUrl) {
    return (
      <div className="flex flex-col items-center gap-2">
        <img src={staticQrImageUrl} alt={alt} className={className} />
        <span className="text-xs text-slate-500">
          {tx(language, 'Static merchant QR (customer enters amount)', 'स्थिर मर्चेन्ट QR (ग्राहकले रकम राख्ने)')}
        </span>
      </div>
    );
  }

  return null;
};
