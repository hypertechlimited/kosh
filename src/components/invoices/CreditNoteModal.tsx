import type React from 'react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { parseStrictAmount } from '../../core/money';
import type { CreditNote, Language, TaxInvoice } from '../../core/types';
import { Button, Modal } from '../ui';

export interface CreditNoteModalProps {
  target: TaxInvoice | null;
  onClose: () => void;
  language: Language;
  remainingForTarget: Record<string, number>;
  cnQuantities: Record<string, number>;
  onSetCnQuantities: (next: Record<string, number>) => void;
  cnReasonCode: CreditNote['reasonCode'];
  onSetCnReasonCode: (code: CreditNote['reasonCode']) => void;
  cnReasonDetail: string;
  onSetCnReasonDetail: (detail: string) => void;
  cnError: string;
  onSubmit: (e: React.FormEvent) => void;
}

export function CreditNoteModal({
  target,
  onClose,
  language,
  remainingForTarget,
  cnQuantities,
  onSetCnQuantities,
  cnReasonCode,
  onSetCnReasonCode,
  cnReasonDetail,
  onSetCnReasonDetail,
  cnError,
  onSubmit,
}: CreditNoteModalProps) {
  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      labelledBy="cn-modal-title"
      title={tx(
        language,
        `Issue Credit Note for ${target?.billNo}`,
        `${target?.billNo} को क्रेडिट नोट जारी गर्नुहोस्`
      )}
      maxWidthClass="max-w-lg"
    >
      <p className="text-xs text-slate-600 dark:text-slate-400">
        {tx(language, 'Customer:', 'ग्राहक:')}{' '}
        <span className="font-medium text-slate-900 dark:text-slate-100">{target?.customerName}</span>.{' '}
        {tx(
          language,
          'Adjust return quantities below for partial returns or keep full quantities to reverse the whole bill.',
          'आंशिक फिर्ताको लागि परिमाण घटाउनुहोस् वा पूरा बिल रद्द गर्न पूरै परिमाण राख्नुहोस्।'
        )}
      </p>

      {cnError && (
        <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded">
          {cnError}
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-4">
        <div className="border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between font-medium text-slate-600 dark:text-slate-300">
            <span>{tx(language, 'Line Item (Remaining Returnable)', 'सामान (फिर्ता गर्न बाँकी परिमाण)')}</span>
            <Button size="xs" variant="ghost" onClick={() => onSetCnQuantities(remainingForTarget)}>
              {tx(language, 'Reset Full Qty', 'पूरा परिमाण राख्नुहोस्')}
            </Button>
          </div>
          {(target?.lines ?? []).map((line) => {
            const maxRem = remainingForTarget[line.id] ?? 0;
            return (
              <div key={line.id} className="px-3 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{line.description}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    {tx(language, 'Remaining:', 'बाँकी:')} {maxRem} {line.unit} @{' '}
                    {formatNpr(line.unitPrice, false, language)}
                  </p>
                </div>
                <input
                  type="number"
                  min="0"
                  max={maxRem}
                  step="0.01"
                  disabled={maxRem <= 0}
                  aria-label={`Return quantity for ${line.description}`}
                  value={cnQuantities[line.id] ?? 0}
                  onChange={(e) => {
                    const parsed = parseStrictAmount(e.target.value, {
                      allowEmpty: true,
                      emptyValue: 0,
                      allowZero: true,
                      maxDecimals: 4,
                    });
                    if (!parsed.ok) return;
                    onSetCnQuantities({
                      ...cnQuantities,
                      [line.id]: Math.min(maxRem, parsed.value),
                    });
                  }}
                  className="w-20 px-2 py-1 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono text-right"
                />
              </div>
            );
          })}
        </div>

        <div>
          <label htmlFor="cn-reason-code" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            {tx(language, 'IRD Reason Code', 'IRD कारण कोड')}
          </label>
          <select
            id="cn-reason-code"
            value={cnReasonCode}
            onChange={(e) => onSetCnReasonCode(e.target.value as CreditNote['reasonCode'])}
            className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
          >
            <option value="DAMAGED_GOODS">{tx(language, 'Damaged Goods Returned', 'बिग्रिएको सामान फिर्ता')}</option>
            <option value="GOODS_RETURNED">{tx(language, 'Customer Sales Return', 'ग्राहक बिक्री फिर्ता')}</option>
            <option value="BILLING_ERROR">{tx(language, 'Billing / PAN Entry Error', 'बिल वा PAN त्रुटि')}</option>
            <option value="PRICE_ADJUSTMENT">{tx(language, 'Rate / Price Adjustment', 'दर / मूल्य मिलान')}</option>
          </select>
        </div>

        <div>
          <label htmlFor="cn-reason-detail" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            {tx(language, 'Mandatory Reason Details', 'अनिवार्य कारण विवरण')}
          </label>
          <textarea
            id="cn-reason-detail"
            rows={2}
            value={cnReasonDetail}
            onChange={(e) => onSetCnReasonDetail(e.target.value)}
            placeholder={tx(
              language,
              'Specify exact reason for IRD audit trail...',
              'IRD अडिटको लागि स्पष्ट कारण लेख्नुहोस्...'
            )}
            className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
          />
        </div>

        <div className="flex justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={onClose}>
            {tx(language, 'Cancel', 'रद्द')}
          </Button>
          <Button type="submit" size="sm" variant="danger">
            {tx(language, 'Issue Credit Note', 'क्रेडिट नोट जारी गर्नुहोस्')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
