import React from 'react';
import { tx } from '../../core/i18n';
import type { Account, Language } from '../../core/types';
import { Button, Modal, SelectField, TextField } from '../ui';

export interface AddGlAccountModalProps {
  open: boolean;
  language: Language;
  accCode: string;
  onChangeAccCode: (val: string) => void;
  accType: Account['type'];
  onChangeAccType: (val: Account['type']) => void;
  accName: string;
  onChangeAccName: (val: string) => void;
  accNameNe: string;
  onChangeAccNameNe: (val: string) => void;
  accError: string;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const AddGlAccountModal: React.FC<AddGlAccountModalProps> = ({
  open,
  language,
  accCode,
  onChangeAccCode,
  accType,
  onChangeAccType,
  accName,
  onChangeAccName,
  accNameNe,
  onChangeAccNameNe,
  accError,
  onClose,
  onSubmit,
}) => {
  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="add-acc-title"
      closeLabel={tx(language, 'Close dialog', 'बन्द गर्नुहोस्')}
      title={tx(language, 'Create Custom GL Account', 'नयाँ GL खाता थप्नुहोस्')}
    >
      {accError && (
        <div
          role="alert"
          className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-md"
        >
          {accError}
        </div>
      )}
      <form onSubmit={onSubmit} className="space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <TextField
            id="acc-code"
            type="text"
            maxLength={4}
            label={tx(language, '4-Digit GL Code', '४-अङ्के GL कोड')}
            value={accCode}
            onChange={(e) => onChangeAccCode(e.target.value)}
            placeholder="5120"
            className="font-mono"
          />
          <SelectField
            id="acc-type"
            label={tx(language, 'Account Class', 'खाताको वर्ग')}
            value={accType}
            onChange={(e) => onChangeAccType(e.target.value as Account['type'])}
          >
            <option value="EXPENSE">{tx(language, 'Expense (Dr)', 'खर्च (Dr)')}</option>
            <option value="INCOME">{tx(language, 'Income (Cr)', 'आम्दानी (Cr)')}</option>
            <option value="ASSET">{tx(language, 'Asset (Dr)', 'सम्पत्ति (Dr)')}</option>
            <option value="LIABILITY">{tx(language, 'Liability (Cr)', 'दायित्व (Cr)')}</option>
            <option value="EQUITY">{tx(language, 'Equity (Cr)', 'पूँजी (Cr)')}</option>
          </SelectField>
        </div>
        <TextField
          id="acc-name"
          type="text"
          label={tx(language, 'Account Name (English)', 'खाताको नाम (अंग्रेजी)')}
          value={accName}
          onChange={(e) => onChangeAccName(e.target.value)}
          placeholder="Electricity & Water Expense"
        />
        <TextField
          id="acc-name-ne"
          type="text"
          label={tx(language, 'Nepali Label (Optional)', 'नेपाली नाम (ऐच्छिक)')}
          value={accNameNe}
          onChange={(e) => onChangeAccNameNe(e.target.value)}
          placeholder="बिजुली र पानी खर्च"
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button size="sm" variant="secondary" onClick={onClose}>
            {tx(language, 'Cancel', 'रद्द')}
          </Button>
          <Button type="submit" size="sm" variant="primary">
            {tx(language, 'Create Account', 'खाता बनाउनुहोस्')}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
