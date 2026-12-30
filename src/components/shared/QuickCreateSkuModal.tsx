import React, { useEffect, useState } from 'react';
import { PackagePlus } from 'lucide-react';
import { tx } from '../../core/i18n';
import { parseStrictAmount } from '../../core/money';
import type { InventoryItem, Language, PriceTier } from '../../core/types';
import { Button, Modal, TextField } from '../ui';

export interface QuickSkuInput {
  sku: string;
  barcode?: string;
  name: string;
  unit: string;
  reorderLevel: number;
  sellingPrice: number;
  isVatExempt: boolean;
  initialCost?: number;
  initialQty?: number;
  tierPrices?: Partial<Record<PriceTier, number>>;
}

interface QuickCreateSkuModalProps {
  open: boolean;
  onClose: () => void;
  language: Language;
  suggestedSku?: string;
  initialName?: string;
  onCreateSku: (input: QuickSkuInput) => InventoryItem;
  onCreated: (item: InventoryItem) => void;
}

export const QuickCreateSkuModal: React.FC<QuickCreateSkuModalProps> = ({
  open,
  onClose,
  language,
  suggestedSku = '',
  initialName = '',
  onCreateSku,
  onCreated,
}) => {
  const [sku, setSku] = useState(suggestedSku);
  const [name, setName] = useState(initialName);
  const [barcode, setBarcode] = useState('');
  const [unit, setUnit] = useState('Pcs');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [reorderLevel, setReorderLevel] = useState('5');
  const [isVatExempt, setIsVatExempt] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setSku(suggestedSku);
    setName(initialName);
    setBarcode('');
    setUnit('Pcs');
    setSellingPrice('0');
    setReorderLevel('5');
    setIsVatExempt(false);
    setError('');
  }, [open, suggestedSku, initialName]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const cleanSku = sku.trim().toUpperCase();
    const cleanName = name.trim();
    if (!cleanSku || !cleanName) {
      setError(tx(language, 'SKU code and item name are required.', 'SKU र सामानको नाम अनिवार्य छ।'));
      return;
    }
    const parsedPrice = parseStrictAmount(sellingPrice, { allowEmpty: true, emptyValue: 0, allowZero: true });
    if (!parsedPrice.ok) {
      setError(parsedPrice.error ?? tx(language, 'Enter a valid price.', 'सही मूल्य लेख्नुहोस्।'));
      return;
    }
    const parsedReorder = parseStrictAmount(reorderLevel, {
      allowEmpty: true,
      emptyValue: 0,
      allowZero: true,
      maxDecimals: 4,
    });
    if (!parsedReorder.ok) {
      setError(parsedReorder.error ?? tx(language, 'Enter a valid reorder level.', 'सही न्यूनतम स्टक लेख्नुहोस्।'));
      return;
    }
    try {
      const created = onCreateSku({
        sku: cleanSku,
        ...(barcode.trim() ? { barcode: barcode.trim() } : {}),
        name: cleanName,
        unit: unit.trim() || 'Pcs',
        reorderLevel: parsedReorder.value,
        sellingPrice: parsedPrice.value,
        isVatExempt,
      });
      onCreated(created);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tx(language, 'Could not create SKU.', 'सामान थप्न सकिएन।')
      );
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tx(language, 'Quick Add Inventory SKU', 'छिटो सामान (SKU) थप्नुहोस्')}
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        {error && (
          <div className="p-2 rounded border border-status-critical-border bg-status-critical-soft text-status-critical">
            {error}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <TextField
            id="qc-sku-code"
            type="text"
            required
            label={tx(language, 'SKU Code', 'SKU कोड')}
            value={sku}
            onChange={(e) => setSku(e.target.value)}
            placeholder="SKU-101"
            className="font-mono uppercase"
          />
          <TextField
            id="qc-sku-unit"
            type="text"
            required
            label={tx(language, 'Unit', 'एकाइ')}
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder="Pcs / Kg / Box"
          />
        </div>
        <TextField
          id="qc-sku-name"
          type="text"
          required
          label={tx(language, 'Item Name', 'सामानको नाम')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={tx(language, 'e.g. Basmati Rice 25kg', 'उदा. बासमती चामल २५ केजी')}
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <TextField
            id="qc-sku-price"
            type="number"
            min="0"
            step="0.01"
            label={tx(language, 'Selling Price', 'बिक्री मूल्य')}
            value={sellingPrice}
            onChange={(e) => setSellingPrice(e.target.value)}
            className="font-mono"
          />
          <TextField
            id="qc-sku-reorder"
            type="number"
            min="0"
            step="1"
            label={tx(language, 'Reorder Level', 'न्यूनतम स्टक')}
            value={reorderLevel}
            onChange={(e) => setReorderLevel(e.target.value)}
            className="font-mono"
          />
          <TextField
            id="qc-sku-barcode"
            type="text"
            label={tx(language, 'Barcode', 'बारकोड')}
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            placeholder="EAN-13"
            className="font-mono"
          />
        </div>
        <div className="flex items-center justify-between gap-3 p-2.5 rounded-md bg-surface-muted border border-border-hairline">
          <span className="text-ink-primary font-medium">
            {tx(language, 'VAT Exempt (0% VAT)', 'भ्याट छुट (०% भ्याट)')}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={isVatExempt}
            onClick={() => setIsVatExempt((prev) => !prev)}
            className={`relative inline-flex h-6 w-11 items-center rounded-md border transition-colors ${
              isVatExempt
                ? 'bg-emerald-700 border-emerald-700'
                : 'bg-surface-panel border-border-strong'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-sm bg-white border border-border-hairline transition-transform ${
                isVatExempt ? 'translate-x-5.5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" size="xs" variant="secondary" onClick={onClose}>
            {tx(language, 'Cancel', 'रद्द')}
          </Button>
          <Button type="submit" size="xs" variant="primary">
            <PackagePlus className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Create & Select', 'थपेर छान्नुहोस्')}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
