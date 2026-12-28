import React from 'react';
import { NEPAL_TDS_RULES } from '../../core/doubleEntry';
import { tx } from '../../core/i18n';
import type { Account, Language, Party, RecurringCadence, RecurringKind, TdsCategoryCode } from '../../core/types';
import { Button, DualDateField, Modal, SelectField, TextField } from '../ui';

export interface RecurringTemplateModalProps {
  open: boolean;
  onClose: () => void;
  language: Language;
  parties: Party[];
  accounts: Account[];
  expenseAccounts: Account[];
  tplName: string;
  onChangeTplName: (v: string) => void;
  tplKind: RecurringKind;
  onChangeTplKind: (v: RecurringKind) => void;
  tplCadence: RecurringCadence;
  onChangeTplCadence: (v: RecurringCadence) => void;
  tplNextDateAd: string;
  onChangeTplNextDateAd: (v: string) => void;
  tplDay: string;
  onChangeTplDay: (v: string) => void;
  tplPartyId: string;
  onChangeTplPartyId: (v: string) => void;
  tplAmount: string;
  onChangeTplAmount: (v: string) => void;
  tplExpenseCode: string;
  onChangeTplExpenseCode: (v: string) => void;
  tplTds: TdsCategoryCode | 'NONE';
  onChangeTplTds: (v: TdsCategoryCode | 'NONE') => void;
  tplDesc: string;
  onChangeTplDesc: (v: string) => void;
  tplPaymentMode: 'CASH' | 'BANK_QR' | 'UDHARO_CREDIT';
  onChangeTplPaymentMode: (v: 'CASH' | 'BANK_QR' | 'UDHARO_CREDIT') => void;
  tplDrCode: string;
  onChangeTplDrCode: (v: string) => void;
  tplCrCode: string;
  onChangeTplCrCode: (v: string) => void;
  tplVat: boolean;
  onChangeTplVat: (v: boolean) => void;
  tplError: string;
  onSubmit: (e: React.FormEvent) => void;
}

export const RecurringTemplateModal: React.FC<RecurringTemplateModalProps> = ({
  open,
  onClose,
  language,
  parties,
  accounts,
  expenseAccounts,
  tplName,
  onChangeTplName,
  tplKind,
  onChangeTplKind,
  tplCadence,
  onChangeTplCadence,
  tplNextDateAd,
  onChangeTplNextDateAd,
  tplDay,
  onChangeTplDay,
  tplPartyId,
  onChangeTplPartyId,
  tplAmount,
  onChangeTplAmount,
  tplExpenseCode,
  onChangeTplExpenseCode,
  tplTds,
  onChangeTplTds,
  tplDesc,
  onChangeTplDesc,
  tplPaymentMode,
  onChangeTplPaymentMode,
  tplDrCode,
  onChangeTplDrCode,
  tplCrCode,
  onChangeTplCrCode,
  tplVat,
  onChangeTplVat,
  tplError,
  onSubmit,
}) => (
  <Modal
    open={open}
    onClose={onClose}
    title={tx(language, 'New Recurring Schedule', 'नयाँ नियमित तालिका')}
    size="lg"
  >
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <TextField
            id="tpl-name"
            type="text"
            label={tx(language, 'Schedule Name', 'नाम')}
            value={tplName}
            onChange={(e) => onChangeTplName(e.target.value)}
            placeholder="e.g. Shop Rent (Putalisadak)"
          />
        </div>
        <SelectField
          id="tpl-kind"
          label={tx(language, 'Document Type', 'प्रकार')}
          value={tplKind}
          onChange={(e) => onChangeTplKind(e.target.value as RecurringKind)}
        >
          <option value="PURCHASE_TDS">{tx(language, 'Purchase / Expense with TDS', 'खरिद / खर्च (TDS सहित)')}</option>
          <option value="TAX_INVOICE">{tx(language, 'Recurring Sales Invoice', 'नियमित बिक्री बीजक')}</option>
          <option value="MANUAL_JOURNAL">{tx(language, 'Balanced Journal Voucher', 'म्यानुअल भौचर')}</option>
        </SelectField>
        <SelectField
          id="tpl-cadence"
          label={tx(language, 'Frequency', 'आवृत्ति')}
          value={tplCadence}
          onChange={(e) => onChangeTplCadence(e.target.value as RecurringCadence)}
        >
          <option value="MONTHLY">{tx(language, 'Monthly (BS)', 'मासिक (BS)')}</option>
          <option value="QUARTERLY">{tx(language, 'Quarterly (BS)', 'त्रैमासिक (BS)')}</option>
          <option value="WEEKLY">{tx(language, 'Weekly', 'साप्ताहिक')}</option>
        </SelectField>
        <div>
          <DualDateField
            id="tpl-next-date"
            label={tx(language, 'First / Next Due Date', 'अर्को मिति')}
            value={tplNextDateAd}
            onChange={onChangeTplNextDateAd}
            language={language}
          />
        </div>
        <TextField
          id="tpl-day"
          type="number"
          min={1}
          max={28}
          label={tx(language, 'Day of BS Month (1–28)', 'महिनाको गते (१–२८)')}
          value={tplDay}
          onChange={(e) => onChangeTplDay(e.target.value)}
          className="font-mono"
        />
        {tplKind !== 'MANUAL_JOURNAL' && (
          <SelectField
            id="tpl-party"
            label={tx(language, 'Party', 'पार्टी')}
            value={tplPartyId}
            onChange={(e) => onChangeTplPartyId(e.target.value)}
          >
            {parties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.role})
              </option>
            ))}
          </SelectField>
        )}
        <TextField
          id="tpl-amount"
          type="number"
          step="0.01"
          label={tx(language, 'Base Amount (NPR)', 'आधार रकम (NPR)')}
          value={tplAmount}
          onChange={(e) => onChangeTplAmount(e.target.value)}
          placeholder="25000"
          className="font-mono"
        />

        {tplKind === 'PURCHASE_TDS' && (
          <>
            <SelectField
              id="tpl-exp"
              label={tx(language, 'Expense Account', 'खर्च खाता')}
              value={tplExpenseCode}
              onChange={(e) => onChangeTplExpenseCode(e.target.value)}
            >
              {expenseAccounts.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.code} — {a.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              id="tpl-tds"
              label={tx(language, 'TDS Category', 'TDS वर्ग')}
              value={tplTds}
              onChange={(e) => onChangeTplTds(e.target.value as TdsCategoryCode | 'NONE')}
            >
              <option value="NONE">{tx(language, 'No TDS', 'TDS छैन')}</option>
              {Object.values(NEPAL_TDS_RULES).map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label}
                </option>
              ))}
            </SelectField>
          </>
        )}

        {tplKind === 'TAX_INVOICE' && (
          <>
            <TextField
              id="tpl-desc"
              type="text"
              label={tx(language, 'Line Description', 'विवरण')}
              value={tplDesc}
              onChange={(e) => onChangeTplDesc(e.target.value)}
            />
            <SelectField
              id="tpl-mode"
              label={tx(language, 'Payment Mode', 'भुक्तानी माध्यम')}
              value={tplPaymentMode}
              onChange={(e) => onChangeTplPaymentMode(e.target.value as 'CASH' | 'BANK_QR' | 'UDHARO_CREDIT')}
            >
              <option value="UDHARO_CREDIT">{tx(language, 'Udharo Credit', 'उधारो क्रेडिट')}</option>
              <option value="BANK_QR">{tx(language, 'Bank / QR', 'बैंक / QR')}</option>
              <option value="CASH">{tx(language, 'Cash', 'नगद')}</option>
            </SelectField>
          </>
        )}

        {tplKind === 'MANUAL_JOURNAL' && (
          <>
            <SelectField
              id="tpl-dr"
              label={tx(language, 'Debit Account', 'डेबिट खाता')}
              value={tplDrCode}
              onChange={(e) => onChangeTplDrCode(e.target.value)}
            >
              {accounts.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.code} — {a.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              id="tpl-cr"
              label={tx(language, 'Credit Account', 'क्रेडिट खाता')}
              value={tplCrCode}
              onChange={(e) => onChangeTplCrCode(e.target.value)}
            >
              {accounts.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.code} — {a.name}
                </option>
              ))}
            </SelectField>
          </>
        )}

        {tplKind !== 'MANUAL_JOURNAL' && (
          <label className="flex items-center gap-2 text-xs text-ink-secondary sm:col-span-2">
            <input
              type="checkbox"
              checked={tplVat}
              onChange={(e) => onChangeTplVat(e.target.checked)}
            />
            {tx(language, 'Apply 13% Nepal VAT', '१३% भ्याट लागू गर्नुहोस्')}
          </label>
        )}
      </div>

      {tplError && <p className="text-xs text-status-critical">{tplError}</p>}

      <div className="flex justify-end gap-2 pt-2 border-t border-border-hairline">
        <Button type="button" variant="secondary" onClick={onClose}>
          {tx(language, 'Cancel', 'रद्द')}
        </Button>
        <Button type="submit" variant="primary">
          {tx(language, 'Save Schedule', 'तालिका सेभ')}
        </Button>
      </div>
    </form>
  </Modal>
);
