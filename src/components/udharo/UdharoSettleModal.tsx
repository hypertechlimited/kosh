import React, { lazy, Suspense, useState } from 'react';
import { FlaskConical } from 'lucide-react';
import type { PartyUdharoBalance } from '../../core/doubleEntry';
import { tx } from '../../core/i18n';
import { PAYMENT_CHANNELS } from '../../core/paymentsEngine';
import type { Language, PaymentChannel, UdharoSettlement } from '../../core/types';
import { Button, Modal, SelectField, TextField } from '../ui';

const QrSandboxSimulator = lazy(() =>
  import('../pos/QrSandboxSimulator').then((m) => ({ default: m.QrSandboxSimulator }))
);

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
  const [showQrSandbox, setShowQrSandbox] = useState(false);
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
      <p className="text-xs text-ink-secondary">
        {tx(language, 'Party:', 'असामी:')} {settleTarget?.party.name}
      </p>
      {settleError && (
        <div
          role="alert"
          className="p-2.5 text-xs text-status-critical bg-status-critical-soft border border-status-critical-border/60 rounded-md"
        >
          {settleError}
        </div>
      )}
      <form onSubmit={onSubmit} className="space-y-4">
        <TextField
          id="settle-amt"
          type="number"
          step="0.01"
          label={tx(language, 'Amount (NPR)', 'रकम (रू)')}
          value={settleAmount}
          onChange={(e) => onChangeAmount(e.target.value)}
          className="font-mono"
        />
        <SelectField
          id="settle-method"
          label={tx(language, 'Payment Method', 'भुक्तानी माध्यम')}
          value={settleMethod}
          onChange={(e) => onChangeMethod(e.target.value as UdharoSettlement['method'])}
        >
          <option value="BANK_QR">{tx(language, 'QR / Wallet / Bank Transfer', 'QR / वालेट / बैंक ट्रान्सफर')}</option>
          <option value="CASH">{tx(language, 'Cash', 'नगद')}</option>
          <option value="CHEQUE">{tx(language, 'Cheque', 'चेक')}</option>
        </SelectField>
        {settleMethod === 'BANK_QR' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SelectField
                id="settle-channel"
                label={tx(language, 'Nepal Payment Channel', 'भुक्तानी च्यानल')}
                value={settleChannel}
                onChange={(e) => onChangeChannel(e.target.value as PaymentChannel)}
              >
                {PAYMENT_CHANNELS.filter((c) => c.settlementAccountCode === '1020').map((c) => (
                  <option key={c.code} value={c.code}>
                    {language === 'ne' ? c.labelNe : c.labelEn}
                  </option>
                ))}
              </SelectField>
              <TextField
                id="settle-ref-id"
                type="text"
                label={tx(language, 'PRN / Txn ID (Optional)', 'PRN / कारोबार नं. (ऐच्छिक)')}
                value={settleRefId}
                onChange={(e) => onChangeRefId(e.target.value)}
                placeholder="e.g. FP-830912-04"
                className="font-mono"
              />
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setShowQrSandbox(true)}
              className="w-full"
            >
              <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Simulate QR (Sandbox)', 'QR सिमुलेसन (स्यान्डबक्स)')}
            </Button>
          </div>
        )}
        <TextField
          id="settle-note"
          type="text"
          label={tx(language, 'Reference Note', 'कैफियत / सन्दर्भ')}
          value={settleNote}
          onChange={(e) => onChangeNote(e.target.value)}
          placeholder={tx(language, 'e.g. Partial settlement via eSewa/QR', 'उदा. इसेवा/QR मार्फत आंशिक भुक्तानी')}
        />
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={onClose}>
            {tx(language, 'Cancel', 'रद्द')}
          </Button>
          <Button type="submit" size="sm" variant="primary">
            {tx(language, 'Post Settlement', 'भुक्तानी प्रविष्ट गर्नुहोस्')}
          </Button>
        </div>
      </form>
      {showQrSandbox && (
        <Suspense fallback={null}>
          <QrSandboxSimulator
            open={showQrSandbox}
            onClose={() => setShowQrSandbox(false)}
            language={language}
            initialChannel={settleChannel}
            amountNpr={(() => {
              const trimmed = settleAmount.trim();
              const parsed = Number(trimmed);
              return trimmed !== '' && Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
            })()}
            onApply={({ channel, referenceId, note }) => {
              onChangeChannel(channel);
              onChangeRefId(referenceId);
              onChangeNote(settleNote.trim() ? `${settleNote.trim()} · ${note}` : note);
            }}
          />
        </Suspense>
      )}
    </Modal>
  );
};
