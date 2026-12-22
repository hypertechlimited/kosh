import React, { useMemo } from 'react';
import { QrCode } from 'lucide-react';
import { tx } from '../core/i18n';
import { buildDynamicEmvCoQr } from '../core/paymentsEngine';
import type { Language } from '../core/types';
import { QrSvg } from './QrSvg';

export interface DynamicPaymentQrProps {
  baseEmvCoPayload?: string;
  staticQrImageUrl?: string;
  amountNpr?: number;
  referenceLabel?: string;
  alt: string;
  language: Language;
  compact?: boolean;
  className?: string;
}

/**
 * Renders a crisp vector SVG amount-locked dynamic EMVCo / NepalPay QR code
 * offline when a merchant has configured a valid base EMVCo payload.
 * Falls back cleanly to the uploaded static merchant QR image otherwise.
 */
export const DynamicPaymentQr: React.FC<DynamicPaymentQrProps> = ({
  baseEmvCoPayload,
  staticQrImageUrl,
  amountNpr,
  referenceLabel,
  alt,
  language,
  compact = false,
  className = 'w-60 h-60 object-contain border border-slate-200 dark:border-slate-700 rounded-md bg-white p-2',
}) => {
  const dynamicResult = useMemo(() => {
    if (!baseEmvCoPayload?.trim() || !amountNpr || amountNpr <= 0) return null;
    return buildDynamicEmvCoQr(baseEmvCoPayload, { amountNpr, referenceLabel });
  }, [baseEmvCoPayload, amountNpr, referenceLabel]);

  if (dynamicResult?.ok && dynamicResult.payload) {
    return (
      <div className={`flex flex-col items-center ${compact ? 'gap-0.5' : 'gap-2'}`}>
        <QrSvg
          payload={dynamicResult.payload}
          sizePx={compact ? 84 : 220}
          alt={`${alt} (dynamic amount-locked)`}
          className={className}
        />
        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 dark:text-emerald-300">
          <QrCode className="w-3 h-3" aria-hidden="true" />
          {compact
            ? tx(language, 'Pay QR (Locked)', 'पे QR (रकम लक)')
            : tx(language, 'Dynamic EMVCo · Amount Locked', 'डायनामिक EMVCo · रकम लक')}
        </span>
      </div>
    );
  }

  if (staticQrImageUrl) {
    return (
      <div className={`flex flex-col items-center ${compact ? 'gap-0.5' : 'gap-2'}`}>
        <img src={staticQrImageUrl} alt={alt} className={className} />
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {compact
            ? tx(language, 'Pay QR', 'पे QR')
            : tx(language, 'Static merchant QR (customer enters amount)', 'स्थिर मर्चेन्ट QR (ग्राहकले रकम राख्ने)')}
        </span>
      </div>
    );
  }

  return null;
};
