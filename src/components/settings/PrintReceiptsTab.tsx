import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { tx } from '../../core/i18n';
import { canPerformAction, type StaffRole } from '../../core/security';
import type { CompanyProfile, KoshLedgerState, Language, PrintFormatPreset } from '../../core/types';
import { BrandingSettingsPanel } from '../compliance/BrandingSettingsPanel';
import { Button, Skeleton } from '../ui';

const CustomizationStudioPanel = lazy(() =>
  import('../compliance/CustomizationStudioPanel').then((m) => ({
    default: m.CustomizationStudioPanel,
  }))
);

export interface PrintReceiptsTabProps {
  state: KoshLedgerState;
  language: Language;
  activeStaffRole?: StaffRole | null;
  focusTarget?: string;
  onUpdateCompany: (updates: Partial<CompanyProfile>) => void;
}

const PRINT_PRESETS: { id: PrintFormatPreset; labelEn: string; labelNe: string; descEn: string; descNe: string }[] = [
  {
    id: 'a4',
    labelEn: 'A4 B2B Invoice',
    labelNe: 'A4 B2B बीजक',
    descEn: 'Full-page tax invoice with bank & stamp block.',
    descNe: 'बैंक विवरण र छाप सहितको पूर्ण पृष्ठ कर बीजक।',
  },
  {
    id: 'a5',
    labelEn: 'A5 Half-Sheet',
    labelNe: 'A5 आधा पाना',
    descEn: 'Compact wholesale & clinic billing format.',
    descNe: 'थोक तथा क्लिनिक बिलिङका लागि उपयुक्त।',
  },
  {
    id: '80mm',
    labelEn: '80mm Thermal POS',
    labelNe: '८० मिमी थर्मल POS',
    descEn: 'Standard counter roll receipt with QR.',
    descNe: 'काउन्टर रसिद प्रिन्टर (QR सहित)।',
  },
  {
    id: '58mm',
    labelEn: '58mm Compact Thermal',
    labelNe: '५८ मिमी कम्प्याक्ट थर्मल',
    descEn: 'Portable Bluetooth receipt printers.',
    descNe: 'पोर्टेबल ब्लुटुथ रसिद प्रिन्टरका लागि।',
  },
];

export const PrintReceiptsTab: React.FC<PrintReceiptsTabProps> = ({
  state,
  language,
  activeStaffRole,
  focusTarget,
  onUpdateCompany,
}) => {
  const canEdit = canPerformAction(activeStaffRole, 'EDIT_COMPANY');
  const [defaultFormat, setDefaultFormat] = useState<PrintFormatPreset>(
    state.company.defaultPrintFormat ?? 'a4'
  );
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    setDefaultFormat(state.company.defaultPrintFormat ?? 'a4');
  }, [state.company.defaultPrintFormat]);

  const handleSavePreset = () => {
    onUpdateCompany({ defaultPrintFormat: defaultFormat });
    setSavedMsg(tx(language, 'Default print layout updated.', 'डिफल्ट प्रिन्ट साइज सुरक्षित भयो।'));
    window.setTimeout(() => setSavedMsg(''), 2500);
  };

  return (
    <div
      id="print-settings-card"
      className={`space-y-6 ${focusTarget === 'print-settings-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
    >
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
        <div className="flex items-start gap-2.5 border-b border-slate-200 dark:border-slate-800 pb-3">
          <Printer className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx(language, 'Default Print Layout & Receipt Branding', 'डिफल्ट प्रिन्ट साइज र रसिद ब्रान्डिङ')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx(
                language,
                'Applies across new Tax Invoices, POS bills, and Credit Notes. Works offline with zero external assets.',
                'नयाँ कर बीजक, POS रसिद र क्रेडिट नोटमा स्वतः लागू हुन्छ।'
              )}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {PRINT_PRESETS.map((preset) => {
            const active = defaultFormat === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={!canEdit}
                aria-pressed={active}
                onClick={() => setDefaultFormat(preset.id)}
                className={`text-left p-3 rounded-md border transition-colors ${
                  active
                    ? 'border-teal-600 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/50 text-teal-950 dark:text-teal-100'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                } disabled:opacity-60`}
              >
                <p className="font-semibold">{tx(language, preset.labelEn, preset.labelNe)}</p>
                <p className="text-slate-500 dark:text-slate-400 mt-1">{tx(language, preset.descEn, preset.descNe)}</p>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="primary" disabled={!canEdit} onClick={handleSavePreset}>
            {tx(language, 'Save Default Layout', 'प्रिन्ट साइज सुरक्षित')}
          </Button>
          {savedMsg && (
            <span className="text-xs text-emerald-700 dark:text-emerald-400" role="status">
              {savedMsg}
            </span>
          )}
        </div>

        <BrandingSettingsPanel
          company={state.company}
          language={language}
          disabled={!canEdit}
          onUpdateCompany={onUpdateCompany}
        />
      </section>

      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <CustomizationStudioPanel
          state={state}
          language={language}
          disabled={!canEdit}
          onUpdateCompany={onUpdateCompany}
        />
      </Suspense>
    </div>
  );
};
