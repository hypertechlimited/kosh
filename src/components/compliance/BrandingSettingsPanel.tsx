import React, { useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { tx } from '../../core/i18n';
import { validateBrandingImageDataUrl } from '../../core/shareTemplates';
import type { CompanyProfile, Language } from '../../core/types';

interface BrandingSettingsPanelProps {
  company: CompanyProfile;
  language: Language;
  disabled?: boolean;
  onUpdateCompany: (updates: Partial<CompanyProfile>) => void;
}

export const BrandingSettingsPanel: React.FC<BrandingSettingsPanelProps> = ({
  company,
  language,
  disabled,
  onUpdateCompany,
}) => {
  const [error, setError] = useState('');
  const [bankText, setBankText] = useState(company.bankDetailsText ?? '');
  const [savedMsg, setSavedMsg] = useState('');

  const handleImageUpload = (
    field: 'logoDataUrl' | 'stampSignatureDataUrl',
    file: File | null
  ) => {
    setError('');
    setSavedMsg('');
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const check = validateBrandingImageDataUrl(dataUrl);
      if (!check.ok) {
        setError(check.error || 'Invalid image file.');
        return;
      }
      onUpdateCompany({ [field]: dataUrl });
      setSavedMsg(
        tx(
          language,
          field === 'logoDataUrl' ? 'Business logo updated.' : 'Signature/stamp updated.',
          field === 'logoDataUrl' ? 'व्यवसाय लोगो अपडेट भयो।' : 'हस्ताक्षर/छाप अपडेट भयो।'
        )
      );
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
      <div>
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {tx(language, 'Invoice Branding & WhatsApp Share Details', 'बीजक ब्रान्डिङ र WhatsApp विवरण')}
        </h4>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {tx(
            language,
            'PNG, JPEG, or WebP under 250 KB. Stored offline on this device and printed on A4 invoices and balance confirmations.',
            'PNG, JPEG वा WebP (२५० KB भित्र)। A4 बीजक र ब्यालेन्स कन्फर्मेसनमा छापिन्छ।'
          )}
        </p>
      </div>

      {error && (
        <p className="text-xs text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded px-3 py-2">{error}</p>
      )}
      {savedMsg && (
        <p className="text-xs text-emerald-700 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded px-3 py-2">{savedMsg}</p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 rounded-md p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-medium text-slate-800 dark:text-slate-200">{tx(language, 'Business Logo', 'व्यवसायको लोगो')}</span>
            {company.logoDataUrl && !disabled && (
              <button
                type="button"
                onClick={() => onUpdateCompany({ logoDataUrl: undefined })}
                className="inline-flex items-center gap-1 text-xs text-rose-700 dark:text-rose-400 hover:underline"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                {tx(language, 'Remove', 'हटाउनुहोस्')}
              </button>
            )}
          </div>
          {company.logoDataUrl ? (
            <img
              src={company.logoDataUrl}
              alt="Business logo"
              className="h-16 w-auto max-w-[180px] object-contain border border-slate-200 dark:border-slate-700 rounded p-1 bg-white"
            />
          ) : (
            <div className="h-16 flex items-center justify-center border border-dashed border-slate-300 dark:border-slate-700 rounded text-slate-400 dark:text-slate-500">
              {tx(language, 'No logo uploaded', 'लोगो राखिएको छैन')}
            </div>
          )}
          <label className={`inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer font-medium text-slate-700 dark:text-slate-200 ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
            <ImagePlus className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            {tx(language, 'Upload Logo', 'लोगो अपलोड')}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={disabled}
              className="hidden"
              onChange={(e) => handleImageUpload('logoDataUrl', e.target.files?.[0] ?? null)}
            />
          </label>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 rounded-md p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-medium text-slate-800 dark:text-slate-200">{tx(language, 'Authorized Signature & Stamp', 'अधिकृत हस्ताक्षर र छाप')}</span>
            {company.stampSignatureDataUrl && !disabled && (
              <button
                type="button"
                onClick={() => onUpdateCompany({ stampSignatureDataUrl: undefined })}
                className="inline-flex items-center gap-1 text-xs text-rose-700 dark:text-rose-400 hover:underline"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                {tx(language, 'Remove', 'हटाउनुहोस्')}
              </button>
            )}
          </div>
          {company.stampSignatureDataUrl ? (
            <img
              src={company.stampSignatureDataUrl}
              alt="Signature and stamp"
              className="h-16 w-auto max-w-[180px] object-contain border border-slate-200 dark:border-slate-700 rounded p-1 bg-white"
            />
          ) : (
            <div className="h-16 flex items-center justify-center border border-dashed border-slate-300 dark:border-slate-700 rounded text-slate-400 dark:text-slate-500">
              {tx(language, 'No stamp/signature uploaded', 'छाप/हस्ताक्षर राखिएको छैन')}
            </div>
          )}
          <label className={`inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer font-medium text-slate-700 dark:text-slate-200 ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
            <ImagePlus className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            {tx(language, 'Upload Stamp/Sign', 'छाप अपलोड')}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={disabled}
              className="hidden"
              onChange={(e) => handleImageUpload('stampSignatureDataUrl', e.target.files?.[0] ?? null)}
            />
          </label>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end gap-2 text-xs">
        <div className="flex-1">
          <label htmlFor="branding-bank-text" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            {tx(language, 'Bank / QR Details Line (printed & shared via WhatsApp)', 'बैंक / QR विवरण (प्रिन्ट र WhatsApp को लागि)')}
          </label>
          <input
            id="branding-bank-text"
            type="text"
            disabled={disabled}
            value={bankText}
            onChange={(e) => setBankText(e.target.value)}
            placeholder="e.g. Nabil Bank 01234567890 · Fonepay ID: KOSH-KTM"
            className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
          />
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            onUpdateCompany({ bankDetailsText: bankText.trim() || undefined });
            setSavedMsg(tx(language, 'Bank details saved.', 'बैंक विवरण सुरक्षित भयो।'));
          }}
          className="px-4 py-2 font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50"
        >
          {tx(language, 'Save Line', 'सुरक्षित')}
        </button>
      </div>
    </div>
  );
};
