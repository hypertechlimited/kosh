import React from 'react';
import { tx } from '../../core/i18n';
import type { BankReconEntry, Language } from '../../core/types';
import { Button, Modal, SelectField, TextField } from '../ui';

export interface UnmatchedBankQrDoc {
  docNo: string;
  label: string;
  amount: number;
}

export interface BankQrReconModalProps {
  open: boolean;
  language: Language;
  unmatchedBankQrDocs: UnmatchedBankQrDoc[];
  reconLinkedDoc: string;
  onChangeLinkedDoc: (docNo: string, matchedAmount?: number) => void;
  reconChannel: BankReconEntry['channel'];
  onChangeChannel: (channel: BankReconEntry['channel']) => void;
  reconRef: string;
  onChangeRef: (v: string) => void;
  reconGross: string;
  onChangeGross: (v: string) => void;
  reconMdr: string;
  onChangeMdr: (v: string) => void;
  reconSettleClearing: boolean;
  onChangeSettleClearing: (v: boolean) => void;
  reconError: string;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const BankQrReconModal: React.FC<BankQrReconModalProps> = ({
  open,
  language,
  unmatchedBankQrDocs,
  reconLinkedDoc,
  onChangeLinkedDoc,
  reconChannel,
  onChangeChannel,
  reconRef,
  onChangeRef,
  reconGross,
  onChangeGross,
  reconMdr,
  onChangeMdr,
  reconSettleClearing,
  onChangeSettleClearing,
  reconError,
  onClose,
  onSubmit,
}) => (
  <Modal
    open={open}
    onClose={onClose}
    labelledBy="recon-modal-title"
    title={tx(language, 'Log Bank / QR Settlement', 'बैंक / QR राफसाफ दर्ता')}
  >
    <p className="text-xs text-ink-secondary">
      {tx(
        language,
        'Records gateway settlement and posts any MDR fee cleanly (Dr 5080 / Cr 1020) so your bank book matches statement net credits.',
        'बैंक/गेटवे राफसाफ र शुल्क (Dr 5080 / Cr 1020) दर्ता गरी बैंक खाता र स्टेटमेन्ट मिलाउँछ।'
      )}
    </p>
    {reconError && (
      <div className="p-2.5 text-xs text-status-critical bg-status-critical-soft border border-status-critical-border/60 rounded">
        {reconError}
      </div>
    )}
    <form onSubmit={onSubmit} className="space-y-3 text-xs">
      <SelectField
        id="recon-link"
        label={tx(language, 'Link to Unmatched Bill / Udharo QR Receipt (Optional)', 'मिलान नभएको बिल / QR रसिद लिङ्क (ऐच्छिक)')}
        value={reconLinkedDoc}
        onChange={(e) => {
          const val = e.target.value;
          const match = unmatchedBankQrDocs.find((d) => d.docNo === val);
          onChangeLinkedDoc(val, match?.amount);
        }}
      >
        <option value="">{tx(language, 'General Batch / No Specific Document', 'सामान्य ब्याच / विशेष बिल छैन')}</option>
        {unmatchedBankQrDocs.map((d) => (
          <option key={d.docNo} value={d.docNo}>
            {d.label}
          </option>
        ))}
      </SelectField>
      <SelectField
        id="recon-channel"
        label={tx(language, 'Settlement Channel', 'भुक्तानी माध्यम')}
        value={reconChannel}
        onChange={(e) => onChangeChannel(e.target.value as BankReconEntry['channel'])}
      >
        <option value="FONEPAY_QR">Fonepay QR</option>
        <option value="ESEWA">eSewa Merchant</option>
        <option value="KHALTI">Khalti Merchant</option>
        <option value="IME_PAY">IME Pay</option>
        <option value="CONNECTIPS">connectIPS</option>
        <option value="CARD_POS">Card / POS Terminal</option>
        <option value="BANK_TRANSFER">Bank Transfer / IPS</option>
        <option value="BANK_DEPOSIT">{tx(language, 'Bank Deposit / Cheque Clearing', 'बैंक जम्मा / चेक क्लियरिङ')}</option>
      </SelectField>
      <TextField
        id="recon-ref"
        type="text"
        label={tx(language, 'Statement Reference ID', 'स्टेटमेन्ट सन्दर्भ नं.')}
        value={reconRef}
        onChange={(e) => onChangeRef(e.target.value)}
        placeholder="FP-830902-119"
        className="font-mono"
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField
          id="recon-gross"
          type="number"
          step="0.01"
          label={tx(language, 'Gross Settlement (NPR)', 'कुल राफसाफ (रू)')}
          value={reconGross}
          onChange={(e) => onChangeGross(e.target.value)}
          className="font-mono tabular-nums"
        />
        <TextField
          id="recon-mdr"
          type="number"
          step="0.01"
          label={tx(language, 'MDR / Gateway Fee', 'गेटवे शुल्क (MDR)')}
          value={reconMdr}
          onChange={(e) => onChangeMdr(e.target.value)}
          className="font-mono tabular-nums"
        />
      </div>
      {reconChannel !== 'BANK_DEPOSIT' && (
        <label className="flex items-start gap-2 text-xs text-ink-secondary cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={reconSettleClearing}
            onChange={(e) => onChangeSettleClearing(e.target.checked)}
            className="mt-0.5 rounded border-border-strong text-ink-primary"
          />
          <span>
            {tx(
              language,
              'Settle from Digital Wallet / QR Clearing (GL 1025 → Dr 1020 net + Dr 5080 MDR / Cr 1025 gross)',
              'डिजिटल वालेट क्लियरिङबाट राफसाफ गर्नुहोस् (GL 1025 → Dr 1020 खुद + Dr 5080 शुल्क / Cr 1025 कुल)'
            )}
          </span>
        </label>
      )}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" size="sm" variant="secondary" onClick={onClose}>
          {tx(language, 'Cancel', 'रद्द')}
        </Button>
        <Button type="submit" size="sm" variant="primary">
          {tx(language, 'Reconcile Entry', 'मिलान प्रविष्ट गर्नुहोस्')}
        </Button>
      </div>
    </form>
  </Modal>
);
