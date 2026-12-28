import React from 'react';
import { getCustomFieldsForEntity, PRICE_TIER_OPTIONS } from '../../core/customization';
import { tx } from '../../core/i18n';
import type { Language, Party, PriceTier } from '../../core/types';
import { Button, Modal, SelectField, TextField } from '../ui';

export interface PartyEditorModalProps {
  open: boolean;
  editingParty: Party | null;
  language: Language;
  name: string;
  onChangeName: (v: string) => void;
  panVatNo: string;
  onChangePanVatNo: (v: string) => void;
  role: Party['role'];
  onChangeRole: (v: Party['role']) => void;
  phone: string;
  onChangePhone: (v: string) => void;
  creditLimitNpr: string;
  onChangeCreditLimitNpr: (v: string) => void;
  address: string;
  onChangeAddress: (v: string) => void;
  priceTier: PriceTier;
  onChangePriceTier: (v: PriceTier) => void;
  partySalesman: string;
  onChangePartySalesman: (v: string) => void;
  partyArea: string;
  onChangePartyArea: (v: string) => void;
  customPartyFieldsDef: ReturnType<typeof getCustomFieldsForEntity>;
  partyCustomFields: Record<string, string>;
  onChangePartyCustomFields: (next: Record<string, string>) => void;
  partyError: string;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const PartyEditorModal: React.FC<PartyEditorModalProps> = ({
  open,
  editingParty,
  language,
  name,
  onChangeName,
  panVatNo,
  onChangePanVatNo,
  role,
  onChangeRole,
  phone,
  onChangePhone,
  creditLimitNpr,
  onChangeCreditLimitNpr,
  address,
  onChangeAddress,
  priceTier,
  onChangePriceTier,
  partySalesman,
  onChangePartySalesman,
  partyArea,
  onChangePartyArea,
  customPartyFieldsDef,
  partyCustomFields,
  onChangePartyCustomFields,
  partyError,
  onClose,
  onSubmit,
}) => (
  <Modal
    open={open}
    onClose={onClose}
    labelledBy="add-party-title"
    title={
      editingParty
        ? tx(language, `Edit Party: ${editingParty.name}`, `असामी सम्पादन: ${editingParty.name}`)
        : tx(language, 'Add Customer or Supplier', 'नयाँ ग्राहक वा आपूर्तिकर्ता थप्नुहोस्')
    }
  >
    {partyError && (
      <div className="p-2.5 text-xs text-status-critical bg-status-critical-soft border border-status-critical-border/60 rounded">
        {partyError}
      </div>
    )}
    <form onSubmit={onSubmit} className="space-y-3">
      <TextField
        id="party-name"
        type="text"
        label={tx(language, 'Business / Person Name', 'व्यवसाय वा व्यक्तिको नाम')}
        value={name}
        onChange={(e) => onChangeName(e.target.value)}
        placeholder="e.g. Lumbini Hardware Suppliers"
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField
          id="party-pan"
          type="text"
          maxLength={9}
          label={tx(language, '9-Digit PAN / VAT (Optional)', '९-अङ्के PAN / VAT (ऐच्छिक)')}
          value={panVatNo}
          onChange={(e) => onChangePanVatNo(e.target.value)}
          placeholder="601234567"
          className="font-mono"
        />
        <SelectField
          id="party-role"
          label={tx(language, 'Account Role', 'खाताको प्रकार')}
          value={role}
          onChange={(e) => onChangeRole(e.target.value as Party['role'])}
        >
          <option value="CUSTOMER">{tx(language, 'Customer', 'ग्राहक')}</option>
          <option value="SUPPLIER">{tx(language, 'Supplier', 'आपूर्तिकर्ता')}</option>
          <option value="BOTH">{tx(language, 'Both', 'दुवै')}</option>
        </SelectField>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TextField
          id="party-phone"
          type="text"
          label={tx(language, 'Phone', 'फोन नम्बर')}
          value={phone}
          onChange={(e) => onChangePhone(e.target.value)}
          placeholder="98XXXXXXXX"
          className="font-mono"
        />
        <TextField
          id="party-limit"
          type="number"
          min="0"
          step="1000"
          label={tx(language, 'Credit Limit (NPR, 0 = Unlimited)', 'उधारो सीमा (रू, ० = असीमित)')}
          value={creditLimitNpr}
          onChange={(e) => onChangeCreditLimitNpr(e.target.value)}
          className="font-mono tabular-nums"
        />
      </div>
      <TextField
        id="party-addr"
        type="text"
        label={tx(language, 'Address', 'ठेगाना')}
        value={address}
        onChange={(e) => onChangeAddress(e.target.value)}
        placeholder={tx(language, 'City / District', 'शहर / जिल्ला')}
      />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <SelectField
          id="party-tier"
          label={tx(language, 'Price Tier', 'मूल्य श्रेणी')}
          value={priceTier}
          onChange={(e) => onChangePriceTier(e.target.value as PriceTier)}
        >
          {PRICE_TIER_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {language === 'ne' ? opt.labelNe : opt.labelEn}
            </option>
          ))}
        </SelectField>
        <TextField
          id="party-salesman"
          type="text"
          label={tx(language, 'Salesman', 'बिक्रीकर्ता')}
          value={partySalesman}
          onChange={(e) => onChangePartySalesman(e.target.value)}
          placeholder={tx(language, 'Optional', 'ऐच्छिक')}
        />
        <TextField
          id="party-area"
          type="text"
          label={tx(language, 'Area / Route', 'क्षेत्र / रुट')}
          value={partyArea}
          onChange={(e) => onChangePartyArea(e.target.value)}
          placeholder={tx(language, 'Optional', 'ऐच्छिक')}
        />
      </div>
      {customPartyFieldsDef.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {customPartyFieldsDef.map((cf) => (
            <TextField
              key={cf.id}
              id={`party-cf-${cf.id}`}
              type="text"
              label={language === 'ne' && cf.labelNe ? cf.labelNe : cf.label}
              value={partyCustomFields[cf.id] ?? ''}
              onChange={(e) =>
                onChangePartyCustomFields({ ...partyCustomFields, [cf.id]: e.target.value })
              }
              placeholder={cf.placeholder ?? ''}
            />
          ))}
        </div>
      )}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" size="sm" variant="secondary" onClick={onClose}>
          {tx(language, 'Cancel', 'रद्द')}
        </Button>
        <Button type="submit" size="sm" variant="primary">
          {editingParty
            ? tx(language, 'Save Changes', 'परिवर्तन सुरक्षित गर्नुहोस्')
            : tx(language, 'Save Party', 'असामी सुरक्षित गर्नुहोस्')}
        </Button>
      </div>
    </form>
  </Modal>
);
