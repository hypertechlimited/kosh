import React, { useState } from 'react';
import { FileDown, Printer } from 'lucide-react';
import { tx } from '../../core/i18n';
import type { PdfFormatOptions } from '../../core/pdfWriter';
import type { Language } from '../../core/types';
import { Button, Modal, SelectField } from '../ui';

export interface ReportPdfExportModalProps {
  open: boolean;
  onClose: () => void;
  target: 'TB' | 'GL';
  language: Language;
  onDownloadPdf: (options: PdfFormatOptions) => void;
  onPrintHtmlPdf: (options: PdfFormatOptions) => void;
}

export const ReportPdfExportModal: React.FC<ReportPdfExportModalProps> = ({
  open,
  onClose,
  target,
  language,
  onDownloadPdf,
  onPrintHtmlPdf,
}) => {
  const [languageMode, setLanguageMode] = useState<'en' | 'ne' | 'bilingual'>('en');
  const [includeZeroBalance, setIncludeZeroBalance] = useState(false);
  const [compactRows, setCompactRows] = useState(false);
  const [showAuditFooter, setShowAuditFooter] = useState(true);

  const options: PdfFormatOptions = {
    languageMode,
    includeZeroBalance,
    compactRows,
    showAuditFooter,
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={
        target === 'TB'
          ? tx(language, 'Trial Balance PDF Formatter', 'ट्रायल ब्यालेन्स PDF फर्म्याटर')
          : tx(language, 'General Ledger PDF Formatter', 'सामान्य लेजर PDF फर्म्याटर')
      }
    >
      <div className="space-y-3 text-xs">
        <SelectField
          id="pdf-opt-lang"
          label={tx(language, 'Report Label Mode', 'प्रतिवेदन भाषा')}
          value={languageMode}
          onChange={(e) => setLanguageMode(e.target.value as 'en' | 'ne' | 'bilingual')}
        >
          <option value="en">{tx(language, 'English Statutory Labels', 'अङ्ग्रेजी मानक')}</option>
          <option value="ne">{tx(language, 'Nepali (Romanized / Print)', 'नेपाली')}</option>
          <option value="bilingual">{tx(language, 'Bilingual Account Names', 'द्विभाषिक खाता नाम')}</option>
        </SelectField>

        <div className="grid grid-cols-1 gap-2">
          <Button
            type="button"
            size="sm"
            variant={includeZeroBalance ? 'secondary' : 'subtle'}
            onClick={() => setIncludeZeroBalance((v) => !v)}
            className="justify-between"
          >
            <span>{tx(language, 'Include Zero-Balance Accounts', 'शून्य बाँकी खाता समावेश')}</span>
            <span className="font-mono">{includeZeroBalance ? 'ON' : 'OFF'}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant={compactRows ? 'secondary' : 'subtle'}
            onClick={() => setCompactRows((v) => !v)}
            className="justify-between"
          >
            <span>{tx(language, 'Compact Ledger Density', 'सघन (Compact) तालिका')}</span>
            <span className="font-mono">{compactRows ? 'ON' : 'OFF'}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant={showAuditFooter ? 'secondary' : 'subtle'}
            onClick={() => setShowAuditFooter((v) => !v)}
            className="justify-between"
          >
            <span>{tx(language, 'Audit Verification Sign-Off Footer', 'अडिट हस्ताक्षर फुटर')}</span>
            <span className="font-mono">{showAuditFooter ? 'ON' : 'OFF'}</span>
          </Button>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-border-hairline">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => {
              onPrintHtmlPdf(options);
              onClose();
            }}
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Print Preview', 'प्रिन्ट पूर्वावलोकन')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => {
              onDownloadPdf(options);
              onClose();
            }}
          >
            <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Download .PDF', '.PDF डाउनलोड')}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
