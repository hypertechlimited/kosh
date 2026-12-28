import React from 'react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import type { GodownDefinition, Language, PurchaseBill } from '../../core/types';
import { Button, Modal, SelectField, TextField } from '../ui';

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
      <p className="text-xs text-ink-secondary">
        {tx(language, 'Returns goods/expense to', 'सामान वा खर्च फिर्ता:')}{' '}
        <span className="font-medium text-ink-primary">{dnTarget?.supplierName}</span> —{' '}
        {tx(
          language,
          'reverses proportional Input VAT & Annex 13 totals.',
          'समानुपातिक खरिद भ्याट र अनुसूची १३ मिलान गर्छ।'
        )}
      </p>
      {dnError && (
        <div
          role="alert"
          className="p-2.5 text-xs text-status-critical bg-status-critical-soft border border-status-critical-border rounded-md"
        >
          {dnError}
        </div>
      )}
      <form onSubmit={onSubmit} className="space-y-3 text-xs">
        <TextField
          id="dn-base"
          type="number"
          step="0.01"
          label={`${tx(language, 'Return Base Amount', 'फिर्ता आधार रकम')} (${tx(language, 'Max', 'अधिकतम')} ${formatNpr((dnTarget?.baseAmount ?? 0) - (dnTarget?.returnedAmount ?? 0), true, language)})`}
          value={dnBaseAmount}
          onChange={(e) => onChangeBaseAmount(e.target.value)}
          className="font-mono"
        />
        {dnTarget?.inventoryItemId && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TextField
              id="dn-qty"
              type="number"
              min="0"
              max={dnMaxReturnQty}
              step="0.01"
              label={tx(language, 'Inventory Qty Returned', 'फिर्ता हुने स्टक परिमाण')}
              value={dnQtyReturned}
              onChange={(e) => onChangeQtyReturned(e.target.value)}
              className="font-mono"
              hint={
                <span className="font-mono tabular-nums">
                  {tx(
                    language,
                    `Returnable: ${dnMaxReturnQty} of ${dnTarget.inventoryQty ?? 0} (${dnTarget.inventoryQtyReturned ?? 0} already returned)`,
                    `फिर्ता योग्य: ${dnMaxReturnQty} / ${dnTarget.inventoryQty ?? 0} (${dnTarget.inventoryQtyReturned ?? 0} पहिले फिर्ता)`
                  )}
                </span>
              }
            />
            {godowns.length > 1 && (
              <SelectField
                id="dn-godown"
                label={tx(language, 'Return from Godown', 'फिर्ता हुने गोदाम')}
                value={dnGodownId}
                onChange={(e) => onChangeGodownId(e.target.value)}
              >
                {godowns.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </SelectField>
            )}
          </div>
        )}
        <TextField
          id="dn-reason"
          type="text"
          label={tx(language, 'Return Reason', 'फिर्ता कारण')}
          value={dnReason}
          onChange={(e) => onChangeReason(e.target.value)}
          placeholder={tx(
            language,
            'e.g. Defective batch returned to supplier',
            'जस्तै बिग्रिएको सामान साहुलाई फिर्ता'
          )}
        />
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
