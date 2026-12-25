import React from 'react';
import type { PartyUdharoBalance } from '../../core/doubleEntry';
import { tx } from '../../core/i18n';
import { PAYMENT_CHANNELS } from '../../core/paymentsEngine';
import type { Language, PaymentChannel, UdharoSettlement } from '../../core/types';
import { Button, Modal } from '../ui';

export interface UdharoSettleModalProps {
  settleTarget: PartyUdharoBalance | null;
  settleDirection: UdharoSettlement['direction'];
  language: Language;
  settleAmount: string;
  onChangeAmount: (val: string) => void;
  settleMethod: UdharoSettlement['method'];
  onChangeMethod: (val: UdharoSettlement['method']) => void;
  settleChannel: PaymentChannel;
  onChangeChannel: (val: PaymentChannel) => void;
  settleRefId: string;
  onChangeRefId: (val: string) => void;
  settleNote: string;
  onChangeNote: (val: string) => void;
  settleError: string;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const UdharoSettleModal: React.FC<UdharoSettleModalProps> = ({
  settleTarget,
  settleDirection,
  language,
  settleAmount,
  onChangeAmount,
  settleMethod,
  onChangeMethod,
  settleChannel,
  onChangeChannel,
  settleRefId,
  onChangeRefId,
  settleNote,
  onChangeNote,
  settleError,
  onClose,
  onSubmit,
}) => {
  return (
    <Modal
      open={Boolean(settleTarget)}
      onClose={onClose}
      labelledBy="settle-modal-title"
      closeLabel={tx(language, 'Close dialog', 'बन्द गर्नुहोस्')}
      title={
        settleDirection === 'RECEIPT_FROM_CUSTOMER'
          ? tx(language, 'Collect Udharo Payment', 'उधारो रकम असुली')
          : tx(language, 'Pay Supplier Balance', 'आपूर्तिकर्तालाई भुक्तानी')
      }
    >
      <p className="text-xs text-slate-600 dark:text-slate-400">
        {tx(language, 'Party:', 'असामी:')} {settleTarget?.party.name}
      </p>
      {settleError && (
        <div
          role="alert"
          className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-md"
        >
          {settleError}
        </div>
      )}
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="settle-amt" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            {tx(language, 'Amount (NPR)', 'रकम (रू)')}
          </label>
          <input
            id="settle-amt"
            type="number"
            step="0.01"
            value={settleAmount}
            onChange={(e) => onChangeAmount(e.target.value)}
            className="w-full min-h-10 px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
          />
        </div>
        <div>
          <label htmlFor="settle-method" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            {tx(language, 'Payment Method', 'भुक्तानी माध्यम')}
          </label>
          <select
            id="settle-method"
            value={settleMethod}
            onChange={(e) => onChangeMethod(e.target.value as UdharoSettlement['method'])}
            className="w-full min-h-10 px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
          >
            <option value="BANK_QR">{tx(language, 'QR / Wallet / Bank Transfer', 'QR / वालेट / बैंक ट्रान्सफर')}</option>
            <option value="CASH">{tx(language, 'Cash', 'नगद')}</option>
            <option value="CHEQUE">{tx(language, 'Cheque', 'चेक')}</option>
          </select>
        </div>
        {settleMethod === 'BANK_QR' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="settle-channel" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'Nepal Payment Channel', 'भुक्तानी च्यानल')}
              </label>
              <select
                id="settle-channel"
                value={settleChannel}
                onChange={(e) => onChangeChannel(e.target.value as PaymentChannel)}
                className="w-full min-h-10 px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
              >
                {PAYMENT_CHANNELS.filter((c) => c.settlementAccountCode === '1020').map((c) => (
                  <option key={c.code} value={c.code}>
                    {language === 'ne' ? c.labelNe : c.labelEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="settle-ref-id" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx(language, 'PRN / Txn ID (Optional)', 'PRN / कारोबार नं. (ऐच्छिक)')}
              </label>
              <input
                id="settle-ref-id"
                type="text"
                value={settleRefId}
                onChange={(e) => onChangeRefId(e.target.value)}
                placeholder="e.g. FP-830912-04"
                className="w-full min-h-10 px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono"
              />
            </div>
          </div>
        )}
        <div>
          <label htmlFor="settle-note" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            {tx(language, 'Reference Note', 'कैफियत / सन्दर्भ')}
          </label>
          <input
            id="settle-note"
            type="text"
            value={settleNote}
            onChange={(e) => onChangeNote(e.target.value)}
            placeholder={tx(language, 'e.g. Partial settlement via eSewa/QR', 'उदा. इसेवा/QR मार्फत आंशिक भुक्तानी')}
            className="w-full min-h-10 px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={onClose}>
            {tx(language, 'Cancel', 'रद्द')}
          </Button>
          <Button type="submit" size="sm" variant="primary">
            {tx(language, 'Post Settlement', 'भुक्तानी प्रविष्ट गर्नुहोस्')}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
