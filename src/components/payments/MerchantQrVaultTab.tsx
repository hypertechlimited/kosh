import React, { useMemo, useState } from 'react';
import { QrCode, Trash2, Upload } from 'lucide-react';
import { tx } from '../../core/i18n';
import {
  getPaymentChannelMeta,
  inspectEmvCoQr,
  MERCHANT_QR_CHANNELS,
  validateMerchantQrDataUrl,
} from '../../core/paymentsEngine';
import type { KoshLedgerState, Language, MerchantQrChannel } from '../../core/types';
import { DynamicPaymentQr } from '../DynamicPaymentQr';
import { Button, TextareaField, TextField } from '../ui';

interface MerchantQrVaultTabProps {
  state: KoshLedgerState;
  language: Language;
  onError: (msg: string) => void;
  onSaveMerchantQr: (channel: MerchantQrChannel, dataUrl: string | null) => void;
  onSaveMerchantEmvCo?: (channel: MerchantQrChannel, payload: string | null) => void;
}

export const MerchantQrVaultTab: React.FC<MerchantQrVaultTabProps> = ({
  state,
  language,
  onError,
  onSaveMerchantQr,
  onSaveMerchantEmvCo,
}) => {
  const [emvInput, setEmvInput] = useState('');
  const [emvDrafts, setEmvDrafts] = useState<Partial<Record<MerchantQrChannel, string>>>({});
  const emvResult = useMemo(() => (emvInput.trim() ? inspectEmvCoQr(emvInput) : null), [emvInput]);

  const handleQrFileUpload = (channel: MerchantQrChannel, file: File | undefined) => {
    if (!file) return;
    onError('');
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const check = validateMerchantQrDataUrl(dataUrl);
      if (!check.ok) {
        onError(check.error ?? tx(language, 'Invalid QR image file.', 'अमान्य QR छवि फाइल।'));
        return;
      }
      onSaveMerchantQr(channel, dataUrl);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-ink-secondary bg-surface-muted border border-border-hairline rounded-lg p-3">
        {tx(
          language,
          'Upload your static Fonepay, eSewa, Khalti, IME Pay, or connectIPS merchant QR image (PNG/JPEG/WebP, max 250 KB) to display at checkout. No merchant API keys or secrets are ever stored in Kosh; always verify incoming payment via your bank/soundbox or daily CSV reconciliation.',
          'चेकआउटमा देखाउन आफ्नो फोनपे, इसेवा, खल्ती, आइएमई पे वा कनेक्टआईपीएसको स्थिर QR छवि (PNG/JPEG/WebP, अधिकतम २५० KB) अपलोड गर्नुहोस्। कुनै गोप्य API कुञ्जी राखिँदैन।'
        )}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {MERCHANT_QR_CHANNELS.map((ch) => {
          const meta = getPaymentChannelMeta(ch);
          const existingImg = state.company.merchantQrImages?.[ch];
          const savedEmv = state.company.merchantEmvCoPayloads?.[ch] ?? '';
          const draftEmv = emvDrafts[ch] ?? savedEmv;
          return (
            <div key={ch} className="bg-surface-panel border border-border-hairline rounded-lg p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-ink-primary">
                  {language === 'ne' ? meta.labelNe : meta.labelEn}
                </span>
                {existingImg && (
                  <button
                    type="button"
                    onClick={() => onSaveMerchantQr(ch, null)}
                    aria-label={`Remove ${meta.labelEn} QR`}
                    className="p-1.5 text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 rounded"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              {savedEmv || existingImg ? (
                <DynamicPaymentQr
                  baseEmvCoPayload={savedEmv || undefined}
                  staticQrImageUrl={existingImg}
                  amountNpr={savedEmv ? 100 : undefined}
                  referenceLabel={savedEmv ? 'PREVIEW' : undefined}
                  alt={`${meta.labelEn} Merchant QR`}
                  language={language}
                  className="w-40 h-40 object-contain mx-auto border border-slate-200 rounded p-1 bg-white"
                />
              ) : (
                <div className="w-40 h-40 mx-auto border border-dashed border-border-strong rounded flex flex-col items-center justify-center text-ink-muted text-xs">
                  <QrCode className="w-8 h-8 mb-1 opacity-50" aria-hidden="true" />
                  {tx(language, 'No QR uploaded', 'QR राखिएको छैन')}
                </div>
              )}
              <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-md hover:bg-teal-100 dark:hover:bg-teal-900/50 cursor-pointer min-h-11">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                {existingImg ? tx(language, 'Replace QR', 'QR बदल्नुहोस्') : tx(language, 'Upload QR', 'QR अपलोड गर्नुहोस्')}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => handleQrFileUpload(ch, e.target.files?.[0])}
                />
              </label>
              {onSaveMerchantEmvCo && (
                <div className="pt-2 border-t border-border-hairline space-y-1.5">
                  <TextField
                    id={`emv-${ch}`}
                    type="text"
                    label={tx(language, 'Dynamic EMVCo Base String', 'डायनामिक EMVCo आधार स्ट्रिङ')}
                    value={draftEmv}
                    onChange={(e) => setEmvDrafts((prev) => ({ ...prev, [ch]: e.target.value }))}
                    placeholder="000201010211...5303524...6304XXXX"
                    className="font-mono"
                  />
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        onError('');
                        try {
                          onSaveMerchantEmvCo(ch, draftEmv.trim() || null);
                        } catch (err) {
                          onError(err instanceof Error ? err.message : String(err));
                        }
                      }}
                    >
                      {tx(language, 'Save EMVCo', 'EMVCo सुरक्षित')}
                    </Button>
                    {savedEmv && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          onError('');
                          setEmvDrafts((prev) => ({ ...prev, [ch]: '' }));
                          onSaveMerchantEmvCo(ch, null);
                        }}
                      >
                        {tx(language, 'Clear', 'हटाउनुहोस्')}
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="bg-surface-panel border border-border-hairline rounded-lg p-4 space-y-2.5">
        <TextareaField
          id="emv-inspector-input"
          rows={2}
          label={tx(language, 'Offline EMVCo QR Payload Inspector (Fonepay / NepalPay)', 'अफलाइन EMVCo QR जाँच (फोनपे / नेपालपे)')}
          value={emvInput}
          onChange={(e) => setEmvInput(e.target.value)}
          placeholder="00020101021126...53035245802NP59...6304XXXX"
          className="font-mono"
        />
        {emvResult && (
          <div className="text-xs p-3 rounded-md bg-surface-muted border border-border-hairline text-ink-primary space-y-1 font-mono">
            <p>
              Format: <strong>{emvResult.validFormat ? 'OK' : 'INVALID'}</strong> · CRC16:{' '}
              <strong className={emvResult.crcValid ? 'text-status-positive' : 'text-status-critical'}>
                {emvResult.crcValid ? 'VALID' : 'MISMATCH'}
              </strong>{' '}
              · Currency: <strong>{emvResult.currencyCode ?? '—'} {emvResult.isNpr ? '(NPR)' : ''}</strong>
            </p>
            {emvResult.merchantName && (
              <p>
                Merchant: {emvResult.merchantName} {emvResult.merchantCity ? `(${emvResult.merchantCity})` : ''}
              </p>
            )}
            {emvResult.amount && <p>Prefilled Amount: NPR {emvResult.amount}</p>}
            {emvResult.referenceLabel && <p>Reference / PRN: {emvResult.referenceLabel}</p>}
            {emvResult.error && <p className="text-status-critical">{emvResult.error}</p>}
          </div>
        )}
      </div>
    </div>
  );
};
