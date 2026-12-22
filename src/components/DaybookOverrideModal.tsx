import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { formatBsDisplay } from '../core/bikramSambat';
import { tx } from '../core/i18n';
import { DaybookClosingRecord, Language } from '../core/types';
import { Button, Modal } from './ui';

interface DaybookOverrideModalProps {
  open: boolean;
  onClose: () => void;
  language: Language;
  closedRecord: DaybookClosingRecord | null;
  targetDateAd: string;
  actionLabel: string;
  onConfirmOverride: (reason: string) => void;
}

export const DaybookOverrideModal: React.FC<DaybookOverrideModalProps> = ({
  open,
  onClose,
  language,
  closedRecord,
  targetDateAd,
  actionLabel,
  onConfirmOverride,
}) => {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  if (!closedRecord) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = reason.trim();
    if (clean.length < 4) {
      setError(
        tx(
          language,
          'Please enter a clear override reason (at least 4 characters).',
          'कृपया कम्तीमा ४ अक्षरको कारण उल्लेख गर्नुहोस्।'
        )
      );
      return;
    }
    setError('');
    setReason('');
    onConfirmOverride(clean);
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        setError('');
        setReason('');
        onClose();
      }}
      title={tx(language, 'Closed Daybook Override Required', 'बन्द दिन खाता ओभरराइड')}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-md flex items-start gap-2.5 text-amber-950 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">
              {tx(
                language,
                `Daybook closed through ${formatBsDisplay(closedRecord.dateBs, language)} (${closedRecord.dateAd})`,
                `दिन खाता ${formatBsDisplay(closedRecord.dateBs, language)} (${closedRecord.dateAd}) सम्म बन्द छ`
              )}
            </p>
            <p className="text-amber-900/90 dark:text-amber-300">
              {tx(
                language,
                `You are about to record "${actionLabel}" dated ${targetDateAd}. This action will be permanently recorded in the SHA-256 audit log.`,
                `तपाईं "${actionLabel}" (मिति ${targetDateAd}) राख्दै हुनुहुन्छ। यो कारण सहित SHA-256 अडिट लगमा स्थायी रूपमा सुरक्षित हुनेछ।`
              )}
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="override-reason" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            {tx(language, 'Mandatory Audit Reason', 'अडिट कारण (अनिवार्य)')}
          </label>
          <textarea
            id="override-reason"
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={tx(
              language,
              'e.g. Late supplier VAT bill received after evening cash count',
              'जस्तै: साँझ हिसाब बन्दपछि प्राप्त आपूर्तिकर्ता भ्याट बिल'
            )}
            className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md text-xs"
          />
          {error && <p className="text-rose-700 dark:text-rose-400 mt-1">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <Button type="button" variant="secondary" onClick={onClose}>
            {tx(language, 'Cancel', 'रद्द')}
          </Button>
          <Button type="submit" variant="primary">
            {tx(language, 'Log Override & Post', 'कारण सुरक्षित गरी पोस्ट गर्नुहोस्')}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
