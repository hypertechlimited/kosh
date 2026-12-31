import React from 'react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import { PAYMENT_CHANNELS } from '../../core/paymentsEngine';
import type { AdvanceDepositRecord, ChequePdcRecord, Language, Party, PaymentChannel } from '../../core/types';
import { Button, DualDateField, Modal, SelectField, TextField } from '../ui';

interface PaymentsActionModalsProps {
  language: Language;
  parties: Party[];
  showPdcModal: boolean;
  onClosePdcModal: () => void;
  pdcDirection: 'RECEIVED' | 'ISSUED';
  onChangePdcDirection: (v: 'RECEIVED' | 'ISSUED') => void;
  pdcPartyId: string;
  onChangePdcPartyId: (v: string) => void;
  pdcChequeNo: string;
  onChangePdcChequeNo: (v: string) => void;
  pdcBankName: string;
  onChangePdcBankName: (v: string) => void;
  pdcIssueDate: string;
  onChangePdcIssueDate: (v: string) => void;
  pdcMaturityDate: string;
  onChangePdcMaturityDate: (v: string) => void;
  pdcAmount: string;
  onChangePdcAmount: (v: string) => void;
  pdcNote: string;
  onChangePdcNote: (v: string) => void;
  onSubmitPdc: (e: React.FormEvent) => void;
  bounceTarget: ChequePdcRecord | null;
  onCloseBounceModal: () => void;
  bouncePenalty: string;
  onChangeBouncePenalty: (v: string) => void;
  bounceReason: string;
  onChangeBounceReason: (v: string) => void;
  onConfirmBounce: (e: React.FormEvent) => void;
  showAdvModal: boolean;
  onCloseAdvModal: () => void;
  advDirection: 'CUSTOMER_ADVANCE' | 'SUPPLIER_ADVANCE';
  onChangeAdvDirection: (v: 'CUSTOMER_ADVANCE' | 'SUPPLIER_ADVANCE') => void;
  advPartyId: string;
  onChangeAdvPartyId: (v: string) => void;
  advDate: string;
  onChangeAdvDate: (v: string) => void;
  advAmount: string;
  onChangeAdvAmount: (v: string) => void;
  advChannel: PaymentChannel;
  onChangeAdvChannel: (v: PaymentChannel) => void;
  advRef: string;
  onChangeAdvRef: (v: string) => void;
  advNote: string;
  onChangeAdvNote: (v: string) => void;
  onSubmitAdvance: (e: React.FormEvent) => void;
  applyTarget: AdvanceDepositRecord | null;
  onCloseApplyModal: () => void;
  applyAmount: string;
  onChangeApplyAmount: (v: string) => void;
  applyRef: string;
  onChangeApplyRef: (v: string) => void;
  onSubmitApplyAdvance: (e: React.FormEvent) => void;
}

export const PaymentsActionModals: React.FC<PaymentsActionModalsProps> = ({
  language,
  parties,
  showPdcModal,
  onClosePdcModal,
  pdcDirection,
  onChangePdcDirection,
  pdcPartyId,
  onChangePdcPartyId,
  pdcChequeNo,
  onChangePdcChequeNo,
  pdcBankName,
  onChangePdcBankName,
  pdcIssueDate,
  onChangePdcIssueDate,
  pdcMaturityDate,
  onChangePdcMaturityDate,
  pdcAmount,
  onChangePdcAmount,
  pdcNote,
  onChangePdcNote,
  onSubmitPdc,
  bounceTarget,
  onCloseBounceModal,
  bouncePenalty,
  onChangeBouncePenalty,
  bounceReason,
  onChangeBounceReason,
  onConfirmBounce,
  showAdvModal,
  onCloseAdvModal,
  advDirection,
  onChangeAdvDirection,
  advPartyId,
  onChangeAdvPartyId,
  advDate,
  onChangeAdvDate,
  advAmount,
  onChangeAdvAmount,
  advChannel,
  onChangeAdvChannel,
  advRef,
  onChangeAdvRef,
  advNote,
  onChangeAdvNote,
  onSubmitAdvance,
  applyTarget,
  onCloseApplyModal,
  applyAmount,
  onChangeApplyAmount,
  applyRef,
  onChangeApplyRef,
  onSubmitApplyAdvance,
}) => (
  <>
    <Modal
      open={showPdcModal}
      onClose={onClosePdcModal}
      title={tx(language, 'Record Post-Dated Cheque (PDC)', 'PDC चेक दर्ता गर्नुहोस्')}
    >
      <form onSubmit={onSubmitPdc} className="space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <SelectField
            id="pdc-dir"
            label={tx(language, 'Direction', 'प्रकार')}
            value={pdcDirection}
            onChange={(e) => onChangePdcDirection(e.target.value as 'RECEIVED' | 'ISSUED')}
          >
            <option value="RECEIVED">{tx(language, 'Received from Customer', 'ग्राहकबाट प्राप्त')}</option>
            <option value="ISSUED">{tx(language, 'Issued to Supplier', 'आपूर्तिकर्तालाई जारी')}</option>
          </SelectField>
          <SelectField
            id="pdc-party"
            label={tx(language, 'Party', 'पार्टी')}
            value={pdcPartyId}
            onChange={(e) => onChangePdcPartyId(e.target.value)}
          >
            {parties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <TextField
            id="pdc-no"
            required
            label={tx(language, 'Cheque Number', 'चेक नम्बर')}
            value={pdcChequeNo}
            onChange={(e) => onChangePdcChequeNo(e.target.value)}
            placeholder="00451234"
            className="font-mono"
          />
          <TextField
            id="pdc-bank"
            required
            label={tx(language, 'Bank Name', 'बैंकको नाम')}
            value={pdcBankName}
            onChange={(e) => onChangePdcBankName(e.target.value)}
            placeholder="Nabil Bank"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <DualDateField
              id="pdc-issue"
              label={tx(language, 'Issue Date', 'जारी मिति')}
              value={pdcIssueDate}
              onChange={onChangePdcIssueDate}
              language={language}
              required
              compact
            />
          </div>
          <div>
            <DualDateField
              id="pdc-maturity"
              label={tx(language, 'Maturity Date', 'म्याद मिति')}
              value={pdcMaturityDate}
              onChange={onChangePdcMaturityDate}
              language={language}
              required
              compact
            />
          </div>
        </div>
        <TextField
          id="pdc-amt"
          type="number"
          step="0.01"
          min="0.01"
          required
          label={tx(language, 'Amount (NPR)', 'रकम')}
          value={pdcAmount}
          onChange={(e) => onChangePdcAmount(e.target.value)}
          className="font-mono"
        />
        <TextField
          id="pdc-note"
          label={tx(language, 'Note (Optional)', 'कैफियत (ऐच्छिक)')}
          value={pdcNote}
          onChange={(e) => onChangePdcNote(e.target.value)}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" type="button" onClick={onClosePdcModal}>
            {tx(language, 'Cancel', 'रद्द')}
          </Button>
          <Button variant="primary" type="submit">
            {tx(language, 'Save PDC Cheque', 'PDC सुरक्षित गर्नुहोस्')}
          </Button>
        </div>
      </form>
    </Modal>

    <Modal
      open={Boolean(bounceTarget)}
      onClose={onCloseBounceModal}
      title={tx(language, 'Mark PDC Cheque Bounced', 'PDC चेक बाउन्स दर्ता')}
    >
      <form onSubmit={onConfirmBounce} className="space-y-3 text-xs">
        <p className="text-ink-secondary">
          {bounceTarget &&
            tx(
              language,
              `Reversing cheque #${bounceTarget.chequeNo} (${formatNpr(bounceTarget.amount, true, 'en')}) back to ${bounceTarget.partyName}'s ledger.`,
              `चेक #${bounceTarget.chequeNo} (${formatNpr(bounceTarget.amount, true, 'ne')}) ${bounceTarget.partyName} को खातामा फिर्ता गरिनेछ।`
            )}
        </p>
        <TextField
          id="bounce-penalty"
          type="number"
          step="0.01"
          min="0"
          label={tx(language, 'Bank Bounce Charge / Penalty (NPR)', 'बैंक बाउन्स शुल्क (NPR)')}
          value={bouncePenalty}
          onChange={(e) => onChangeBouncePenalty(e.target.value)}
          className="font-mono"
        />
        <TextField
          id="bounce-reason"
          label={tx(language, 'Reason', 'कारण')}
          value={bounceReason}
          onChange={(e) => onChangeBounceReason(e.target.value)}
          placeholder={tx(language, 'e.g. Insufficient funds / signature mismatch', 'उदा. खातामा रकम अपुग')}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" type="button" onClick={onCloseBounceModal}>
            {tx(language, 'Cancel', 'रद्द')}
          </Button>
          <Button variant="danger" type="submit">
            {tx(language, 'Confirm Bounce Reversal', 'बाउन्स उल्ट्याउनुहोस्')}
          </Button>
        </div>
      </form>
    </Modal>

    <Modal
      open={showAdvModal}
      onClose={onCloseAdvModal}
      title={tx(language, 'Record Advance Deposit', 'पेस्की रकम दर्ता गर्नुहोस्')}
    >
      <form onSubmit={onSubmitAdvance} className="space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <SelectField
            id="adv-dir"
            label={tx(language, 'Type', 'प्रकार')}
            value={advDirection}
            onChange={(e) => onChangeAdvDirection(e.target.value as 'CUSTOMER_ADVANCE' | 'SUPPLIER_ADVANCE')}
          >
            <option value="CUSTOMER_ADVANCE">{tx(language, 'Customer Advance', 'ग्राहक पेस्की')}</option>
            <option value="SUPPLIER_ADVANCE">{tx(language, 'Supplier Advance', 'आपूर्तिकर्ता पेस्की')}</option>
          </SelectField>
          <SelectField
            id="adv-party"
            label={tx(language, 'Party', 'पार्टी')}
            value={advPartyId}
            onChange={(e) => onChangeAdvPartyId(e.target.value)}
          >
            {parties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <DualDateField
              id="adv-date"
              label={tx(language, 'Date', 'मिति')}
              value={advDate}
              onChange={onChangeAdvDate}
              language={language}
              required
              compact
            />
          </div>
          <TextField
            id="adv-amount"
            type="number"
            step="0.01"
            min="0.01"
            required
            label={tx(language, 'Amount (NPR)', 'रकम')}
            value={advAmount}
            onChange={(e) => onChangeAdvAmount(e.target.value)}
            className="font-mono"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <SelectField
            id="adv-ch"
            label={tx(language, 'Payment Channel', 'भुक्तानी माध्यम')}
            value={advChannel}
            onChange={(e) => onChangeAdvChannel(e.target.value as PaymentChannel)}
          >
            {PAYMENT_CHANNELS.filter((c) => c.code !== 'CHEQUE').map((c) => (
              <option key={c.code} value={c.code}>
                {language === 'ne' ? c.labelNe : c.labelEn}
              </option>
            ))}
          </SelectField>
          <TextField
            id="adv-ref"
            label={tx(language, 'PRN / Ref ID', 'PRN / रिफरेन्स')}
            value={advRef}
            onChange={(e) => onChangeAdvRef(e.target.value)}
            className="font-mono"
          />
        </div>
        <TextField
          id="adv-note"
          label={tx(language, 'Note (Optional)', 'कैफियत')}
          value={advNote}
          onChange={(e) => onChangeAdvNote(e.target.value)}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" type="button" onClick={onCloseAdvModal}>
            {tx(language, 'Cancel', 'रद्द')}
          </Button>
          <Button variant="primary" type="submit">
            {tx(language, 'Post Advance', 'पेस्की पोस्ट गर्नुहोस्')}
          </Button>
        </div>
      </form>
    </Modal>

    <Modal
      open={Boolean(applyTarget)}
      onClose={onCloseApplyModal}
      title={tx(language, 'Apply Advance to Party Ledger', 'पेस्की खातामा समायोजन')}
    >
      <form onSubmit={onSubmitApplyAdvance} className="space-y-3 text-xs">
        {applyTarget && (
          <p className="text-ink-secondary">
            {tx(
              language,
              `Applying ${applyTarget.advanceNo} (${applyTarget.partyName}) — remaining ${formatNpr(applyTarget.remainingAmount, true, 'en')}.`,
              `${applyTarget.advanceNo} (${applyTarget.partyName}) — बाँकी ${formatNpr(applyTarget.remainingAmount, true, 'ne')}।`
            )}
          </p>
        )}
        <TextField
          id="apply-amt"
          type="number"
          step="0.01"
          min="0.01"
          required
          label={tx(language, 'Amount to Apply (NPR)', 'समायोजन रकम')}
          value={applyAmount}
          onChange={(e) => onChangeApplyAmount(e.target.value)}
          className="font-mono"
        />
        <TextField
          id="apply-ref"
          label={tx(language, 'Invoice / Bill Ref (Optional)', 'बिल नम्बर (ऐच्छिक)')}
          value={applyRef}
          onChange={(e) => onChangeApplyRef(e.target.value)}
          placeholder="INV-2083/84-0001"
          className="font-mono"
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" type="button" onClick={onCloseApplyModal}>
            {tx(language, 'Cancel', 'रद्द')}
          </Button>
          <Button variant="primary" type="submit">
            {tx(language, 'Apply Advance', 'समायोजन गर्नुहोस्')}
          </Button>
        </div>
      </form>
    </Modal>
  </>
);
