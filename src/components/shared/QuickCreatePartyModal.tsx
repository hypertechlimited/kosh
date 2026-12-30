import React, { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { tx } from '../../core/i18n';
import type { Language, Party, PriceTier } from '../../core/types';
import { Button, Modal, SelectField, TextField } from '../ui';

interface QuickCreatePartyModalProps {
  open: boolean;
  onClose: () => void;
  language: Language;
  defaultRole: Party['role'];
  lockRole?: boolean;
  initialName?: string;
  initialPanVatNo?: string;
  onCreateParty: (party: Omit<Party, 'id'>) => Party;
  onCreated: (party: Party) => void;
}

export const QuickCreatePartyModal: React.FC<QuickCreatePartyModalProps> = ({
  open,
  onClose,
  language,
  defaultRole,
  lockRole = false,
  initialName = '',
  initialPanVatNo = '',
  onCreateParty,
  onCreated,
}) => {
  const [name, setName] = useState(initialName);
  const [role, setRole] = useState<Party['role']>(defaultRole);
  const [panVatNo, setPanVatNo] = useState(initialPanVatNo);
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [priceTier, setPriceTier] = useState<PriceTier>('RETAIL');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setRole(defaultRole);
    setPanVatNo(initialPanVatNo);
    setPhone('');
    setAddress('');
    setPriceTier('RETAIL');
    setError('');
  }, [open, defaultRole, initialName, initialPanVatNo]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const cleanName = name.trim();
    const cleanPan = panVatNo.trim();
    if (!cleanName) {
      setError(tx(language, 'Party name is required.', 'नाम अनिवार्य छ।'));
      return;
    }
    if (cleanPan && !/^\d{9}$/.test(cleanPan)) {
      setError(tx(language, 'PAN / VAT must be exactly 9 digits.', 'प्यान / भ्याट ९ अंकको हुनुपर्छ।'));
      return;
    }
    try {
      const created = onCreateParty({
        name: cleanName,
        role,
        panVatNo: cleanPan,
        isVatRegistered: cleanPan.length === 9,
        phone: phone.trim(),
        address: address.trim(),
        creditLimitNpr: 0,
        ...(role === 'SUPPLIER' ? {} : { priceTier }),
      });
      onCreated(created);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tx(language, 'Could not create party.', 'पार्टी थप्न सकिएन।')
      );
    }
  };

  const title =
    defaultRole === 'SUPPLIER'
      ? tx(language, 'Quick Add Vendor / Supplier', 'छिटो आपूर्तिकर्ता थप्नुहोस्')
      : defaultRole === 'CUSTOMER'
        ? tx(language, 'Quick Add Customer', 'छिटो ग्राहक थप्नुहोस्')
        : tx(language, 'Quick Add Party', 'छिटो पार्टी थप्नुहोस्');

  return (
    <Modal open={open} onClose={onClose} title={title} maxWidthClass="max-w-md">
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        {error && (
          <div className="p-2 rounded border border-status-critical-border bg-status-critical-soft text-status-critical">
            {error}
          </div>
        )}
        <TextField
          id="qc-party-name"
          type="text"
          required
          label={
            defaultRole === 'SUPPLIER'
              ? tx(language, 'Vendor / Business Name', 'आपूर्तिकर्ताको नाम')
              : tx(language, 'Customer / Party Name', 'ग्राहकको नाम')
          }
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={tx(language, 'e.g. Everest Traders Pvt. Ltd.', 'उदा. एभरेस्ट ट्रेडर्स प्रा.लि.')}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <TextField
            id="qc-party-pan"
            type="text"
            label={tx(language, 'PAN / VAT No (9 digits)', 'प्यान / भ्याट नं (९ अंक)')}
            value={panVatNo}
            onChange={(e) => setPanVatNo(e.target.value.replace(/\D/g, '').slice(0, 9))}
            placeholder="601234567"
            className="font-mono"
          />
          <TextField
            id="qc-party-phone"
            type="tel"
            label={tx(language, 'Phone / WhatsApp', 'फोन / व्हाट्सएप')}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="98XXXXXXXX"
            className="font-mono"
          />
        </div>
        <TextField
          id="qc-party-address"
          type="text"
          label={tx(language, 'Address (Optional)', 'ठेगाना (ऐच्छिक)')}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder={tx(language, 'e.g. New Road, Kathmandu', 'उदा. न्यूरोड, काठमाडौं')}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {!lockRole && (
            <SelectField
              id="qc-party-role"
              label={tx(language, 'Party Type', 'पार्टी प्रकार')}
              value={role}
              onChange={(e) => setRole(e.target.value as Party['role'])}
            >
              <option value="SUPPLIER">{tx(language, 'Supplier / Vendor', 'आपूर्तिकर्ता')}</option>
              <option value="CUSTOMER">{tx(language, 'Customer', 'ग्राहक')}</option>
              <option value="BOTH">{tx(language, 'Both', 'दुवै')}</option>
            </SelectField>
          )}
          {role !== 'SUPPLIER' && (
            <SelectField
              id="qc-party-tier"
              label={tx(language, 'Price Tier', 'मूल्य तह')}
              value={priceTier}
              onChange={(e) => setPriceTier(e.target.value as PriceTier)}
            >
              <option value="RETAIL">{tx(language, 'Retail', 'खुद्रा')}</option>
              <option value="WHOLESALE">{tx(language, 'Wholesale', 'थोक')}</option>
              <option value="DEALER">{tx(language, 'Dealer', 'डिलर')}</option>
              <option value="MRP">{tx(language, 'MRP', 'MRP')}</option>
            </SelectField>
          )}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" size="xs" variant="secondary" onClick={onClose}>
            {tx(language, 'Cancel', 'रद्द')}
          </Button>
          <Button type="submit" size="xs" variant="primary">
            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Create & Select', 'थपेर छान्नुहोस्')}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
