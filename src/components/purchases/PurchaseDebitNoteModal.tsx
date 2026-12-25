import React from 'react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import type { GodownDefinition, Language, PurchaseBill } from '../../core/types';
import { Button, Modal } from '../ui';

export interface PurchaseDebitNoteModalProps {
  dnTarget: PurchaseBill | null;
  language: Language;
  godowns: GodownDefinition[];
  dnBaseAmount: string;
  onChangeBaseAmount: (val: string) => void;
  dnQtyReturned: string;
  onChangeQtyReturned: (val: string) => void;
  dnMaxReturnQty: number;
  dnGodownId: string;
  onChangeGodownId: (val: string) => void;
  dnReason: string;
  onChangeReason: (val: string) => void;
  dnError: string;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const PurchaseDebitNoteModal: React.FC<PurchaseDebitNoteModalProps> = ({
  dnTarget,
  language,
  godowns,
  dnBaseAmount,
  onChangeBaseAmount,
  dnQtyReturned,
  onChangeQtyReturned,
  dnMaxReturnQty,
  dnGodownId,
  onChangeGodownId,
  dnReason,
  onChangeReason,
  dnError,
  onClose,
  onSubmit,
}) => {
  return (
    <Modal
      open={Boolean(dnTarget)}
      onClose={onClose}
      labelledBy="dn-modal-title"
      closeLabel={tx(language, 'Close dialog', 'बन्द गर्नुहोस्')}
      title={
        <>
          {tx(language, 'Issue Purchase Debit Note', 'खरिद डेबिट नोट जारी')} ({dnTarget?.billRefNo})
        </>
      }
    >
      <p className="text-xs text-slate-600 dark:text-slate-400">
        {tx(language, 'Returns goods/expense to', 'सामान वा खर्च फिर्ता:')}{' '}
        <span className="font-medium text-slate-900 dark:text-slate-100">{dnTarget?.supplierName}</span> —{' '}
        {tx(
          language,
          'reverses proportional Input VAT & Annex 13 totals.',
          'समानुपातिक खरिद भ्याट र अनुसूची १३ मिलान गर्छ।'
        )}
      </p>
      {dnError && (
        <div
          role="alert"
          className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-md"
        >
          {dnError}
        </div>
      )}
      <form onSubmit={onSubmit} className="space-y-3 text-xs">
        <div>
          <label htmlFor="dn-base" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            {tx(language, 'Return Base Amount', 'फिर्ता आधार रकम')} ({tx(language, 'Max', 'अधिकतम')}{' '}
            {formatNpr((dnTarget?.baseAmount ?? 0) - (dnTarget?.returnedAmount ?? 0), true, language)})
          </label>
          <input
            id="dn-base"
            type="number"
            step="0.01"
            value={dnBaseAmount}
            onChange={(e) => onChangeBaseAmount(e.target.value)}
            className="w-full min-h-10 px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
          />
        </div>
        {dnTarget?.inventoryItemId && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="dn-qty" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Inventory Qty Returned', 'फिर्ता हुने स्टक परिमाण')}
              </label>
              <input
                id="dn-qty"
                type="number"
                min="0"
                max={dnMaxReturnQty}
                step="0.01"
                value={dnQtyReturned}
                onChange={(e) => onChangeQtyReturned(e.target.value)}
                className="w-full min-h-10 px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                {tx(
                  language,
                  `Returnable: ${dnMaxReturnQty} of ${dnTarget.inventoryQty ?? 0} (${dnTarget.inventoryQtyReturned ?? 0} already returned)`,
                  `फिर्ता योग्य: ${dnMaxReturnQty} / ${dnTarget.inventoryQty ?? 0} (${dnTarget.inventoryQtyReturned ?? 0} पहिले फिर्ता)`
                )}
              </p>
            </div>
            {godowns.length > 1 && (
              <div>
                <label htmlFor="dn-godown" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Return from Godown', 'फिर्ता हुने गोदाम')}
                </label>
                <select
                  id="dn-godown"
                  value={dnGodownId}
                  onChange={(e) => onChangeGodownId(e.target.value)}
                  className="w-full min-h-10 px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                >
                  {godowns.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
        <div>
          <label htmlFor="dn-reason" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            {tx(language, 'Return Reason', 'फिर्ता कारण')}
          </label>
          <input
            id="dn-reason"
            type="text"
            value={dnReason}
            onChange={(e) => onChangeReason(e.target.value)}
            placeholder={tx(
              language,
              'e.g. Defective batch returned to supplier',
              'जस्तै बिग्रिएको सामान साहुलाई फिर्ता'
            )}
            className="w-full min-h-10 px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button size="sm" variant="secondary" onClick={onClose}>
            {tx(language, 'Cancel', 'रद्द गर्नुहोस्')}
          </Button>
          <Button type="submit" size="sm" variant="primary">
            {tx(language, 'Issue Debit Note', 'डेबिट नोट जारी गर्नुहोस्')}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
