import type React from 'react';
import { tx } from '../../core/i18n';
import type { InventoryItem, Language } from '../../core/types';
import { Button, Modal } from '../ui';

export interface StockModalsProps {
  language: Language;
  inventory: InventoryItem[];
  showAddSku: boolean;
  onCloseAddSku: () => void;
  newSku: string;
  onSetNewSku: (v: string) => void;
  newBarcode: string;
  onSetNewBarcode: (v: string) => void;
  newName: string;
  onSetNewName: (v: string) => void;
  newUnit: string;
  onSetNewUnit: (v: string) => void;
  newAltUnit: string;
  onSetNewAltUnit: (v: string) => void;
  newConvFactor: string;
  onSetNewConvFactor: (v: string) => void;
  newSellingPrice: string;
  onSetNewSellingPrice: (v: string) => void;
  newReorder: string;
  onSetNewReorder: (v: string) => void;
  newVatExempt: boolean;
  onSetNewVatExempt: (v: boolean) => void;
  skuError: string;
  onSubmitSku: (e: React.FormEvent) => void;
  showAdjModal: boolean;
  onCloseAdjModal: () => void;
  adjItemId: string;
  onSetAdjItemId: (v: string) => void;
  adjDirection: 'ADJUSTMENT_OUT' | 'ADJUSTMENT_IN';
  onSetAdjDirection: (v: 'ADJUSTMENT_OUT' | 'ADJUSTMENT_IN') => void;
  adjQty: string;
  onSetAdjQty: (v: string) => void;
  adjBatchNo: string;
  onSetAdjBatchNo: (v: string) => void;
  adjReason: string;
  onSetAdjReason: (v: string) => void;
  adjError: string;
  onSubmitAdj: (e: React.FormEvent) => void;
}

export function StockModals({
  language,
  inventory,
  showAddSku,
  onCloseAddSku,
  newSku,
  onSetNewSku,
  newBarcode,
  onSetNewBarcode,
  newName,
  onSetNewName,
  newUnit,
  onSetNewUnit,
  newAltUnit,
  onSetNewAltUnit,
  newConvFactor,
  onSetNewConvFactor,
  newSellingPrice,
  onSetNewSellingPrice,
  newReorder,
  onSetNewReorder,
  newVatExempt,
  onSetNewVatExempt,
  skuError,
  onSubmitSku,
  showAdjModal,
  onCloseAdjModal,
  adjItemId,
  onSetAdjItemId,
  adjDirection,
  onSetAdjDirection,
  adjQty,
  onSetAdjQty,
  adjBatchNo,
  onSetAdjBatchNo,
  adjReason,
  onSetAdjReason,
  adjError,
  onSubmitAdj,
}: StockModalsProps) {
  const adjSelectedItem = inventory.find((i) => i.id === adjItemId);

  return (
    <>
      <Modal
        open={showAddSku}
        onClose={onCloseAddSku}
        labelledBy="add-sku-title"
        title={tx(language, 'Add Product SKU', 'नयाँ सामान (SKU) थप्नुहोस्')}
      >
        {skuError && (
          <div className="p-2.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded">
            {skuError}
          </div>
        )}
        <form onSubmit={onSubmitSku} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sku-code" className="block text-xs font-medium text-slate-700 mb-1">
                {tx(language, 'SKU Code', 'SKU कोड')}
              </label>
              <input
                id="sku-code"
                type="text"
                value={newSku}
                onChange={(e) => onSetNewSku(e.target.value)}
                placeholder="CARD-01"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label htmlFor="sku-barcode" className="block text-xs font-medium text-slate-700 mb-1">
                {tx(language, 'Barcode (Optional)', 'बारकोड (ऐच्छिक)')}
              </label>
              <input
                id="sku-barcode"
                type="text"
                value={newBarcode}
                onChange={(e) => onSetNewBarcode(e.target.value)}
                placeholder="8901491101837"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label htmlFor="sku-name" className="block text-xs font-medium text-slate-700 mb-1">
                {tx(language, 'Product Name', 'सामानको नाम')}
              </label>
              <input
                id="sku-name"
                type="text"
                value={newName}
                onChange={(e) => onSetNewName(e.target.value)}
                placeholder="Ilam Large Cardamom 1kg"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded"
              />
            </div>
            <div>
              <label htmlFor="sku-unit" className="block text-xs font-medium text-slate-700 mb-1">
                {tx(language, 'Base Unit', 'एकाइ')}
              </label>
              <input
                id="sku-unit"
                type="text"
                value={newUnit}
                onChange={(e) => onSetNewUnit(e.target.value)}
                placeholder="Kg / Pcs"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sku-alt-unit" className="block text-xs font-medium text-slate-700 mb-1">
                {tx(language, 'Alt Bulk Unit (Optional)', 'थोक एकाइ (ऐच्छिक)')}
              </label>
              <input
                id="sku-alt-unit"
                type="text"
                value={newAltUnit}
                onChange={(e) => onSetNewAltUnit(e.target.value)}
                placeholder="Carton / Sack"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded"
              />
            </div>
            <div>
              <label htmlFor="sku-conv" className="block text-xs font-medium text-slate-700 mb-1">
                {tx(language, 'Base Units per Bulk', 'प्रति थोक एकाइ संख्या')}
              </label>
              <input
                id="sku-conv"
                type="number"
                min="2"
                value={newConvFactor}
                onChange={(e) => onSetNewConvFactor(e.target.value)}
                placeholder="12"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sku-price" className="block text-xs font-medium text-slate-700 mb-1">
                {tx(language, 'Selling Rate / Base Unit', 'बिक्री दर / एकाइ')}
              </label>
              <input
                id="sku-price"
                type="number"
                step="0.01"
                value={newSellingPrice}
                onChange={(e) => onSetNewSellingPrice(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label htmlFor="sku-reorder" className="block text-xs font-medium text-slate-700 mb-1">
                {tx(language, 'Reorder Level', 'रिअर्डर तह')}
              </label>
              <input
                id="sku-reorder"
                type="number"
                value={newReorder}
                onChange={(e) => onSetNewReorder(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded font-mono"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={newVatExempt}
              onChange={(e) => onSetNewVatExempt(e.target.checked)}
            />
            {tx(language, 'VAT Exempt Agricultural / Basic Commodity', 'भ्याट छुट कृषि वा आधारभूत वस्तु')}
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button size="sm" variant="secondary" onClick={onCloseAddSku}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" size="sm" variant="primary">
              {tx(language, 'Save SKU', 'SKU सुरक्षित गर्नुहोस्')}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={showAdjModal}
        onClose={onCloseAdjModal}
        labelledBy="stock-adj-title"
        title={tx(language, 'Stock Adjustment / Physical Count', 'स्टक मिलान / भौतिक गणना')}
      >
        <p className="text-xs text-slate-600">
          {tx(
            language,
            'Posts balanced adjustment vouchers between Merchandise Inventory (1300) and Shrinkage & Wastage (5060).',
            'मौज्दात खाता (१३००) र नोक्सानी/क्षति खाता (५०६०) बीच सन्तुलित भौचर प्रविष्ट गर्छ।'
          )}
        </p>
        {adjError && (
          <div className="p-2.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded">
            {adjError}
          </div>
        )}
        <form onSubmit={onSubmitAdj} className="space-y-3">
          <div>
            <label htmlFor="adj-sku" className="block text-xs font-medium text-slate-700 mb-1">
              {tx(language, 'Inventory SKU', 'सामान (SKU)')}
            </label>
            <select
              id="adj-sku"
              value={adjItemId}
              onChange={(e) => {
                onSetAdjItemId(e.target.value);
                onSetAdjBatchNo('');
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            >
              {inventory.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.sku} · {item.name} ({item.stockQty} {item.unit})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="adj-dir" className="block text-xs font-medium text-slate-700 mb-1">
                {tx(language, 'Adjustment Type', 'मिलान प्रकार')}
              </label>
              <select
                id="adj-dir"
                value={adjDirection}
                onChange={(e) => onSetAdjDirection(e.target.value as 'ADJUSTMENT_OUT' | 'ADJUSTMENT_IN')}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
              >
                <option value="ADJUSTMENT_OUT">{tx(language, 'Shrinkage / Expired Write-off', 'क्षति / म्याद समाप्त कटौती')}</option>
                <option value="ADJUSTMENT_IN">{tx(language, 'Physical Count Surplus (+)', 'भौतिक गणना बचत (+)')}</option>
              </select>
            </div>
            <div>
              <label htmlFor="adj-qty" className="block text-xs font-medium text-slate-700 mb-1">
                {tx(language, 'Quantity', 'परिमाण')} ({adjSelectedItem?.unit ?? tx(language, 'Unit', 'एकाइ')})
              </label>
              <input
                id="adj-qty"
                type="number"
                min="0.01"
                step="0.01"
                value={adjQty}
                onChange={(e) => onSetAdjQty(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono"
              />
            </div>
          </div>
          {adjSelectedItem?.batches && adjSelectedItem.batches.some((b) => b.qty > 0) && (
            <div>
              <label htmlFor="adj-batch" className="block text-xs font-medium text-slate-700 mb-1">
                {tx(language, 'Target Batch Lot (Optional)', 'ब्याच लट (ऐच्छिक)')}
              </label>
              <select
                id="adj-batch"
                value={adjBatchNo}
                onChange={(e) => onSetAdjBatchNo(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md font-mono"
              >
                <option value="">{tx(language, 'Auto (Earliest Lot)', 'स्वचालित (पुरानो ब्याच)')}</option>
                {adjSelectedItem.batches
                  .filter((b) => b.qty > 0)
                  .map((b) => (
                    <option key={b.id} value={b.batchNo}>
                      {b.batchNo} ({b.qty} {adjSelectedItem.unit}, exp {b.expiryDateAd ?? 'N/A'})
                    </option>
                  ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="adj-reason" className="block text-xs font-medium text-slate-700 mb-1">
              {tx(language, 'Audit Reason', 'अडिट कारण')}
            </label>
            <input
              id="adj-reason"
              type="text"
              value={adjReason}
              onChange={(e) => onSetAdjReason(e.target.value)}
              placeholder={tx(language, 'e.g. Damaged packaging / physical count variance', 'उदा. प्याकेजिङ क्षति / भौतिक गणना फरक')}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button size="sm" variant="secondary" onClick={onCloseAdjModal}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" size="sm" variant="primary">
              {tx(language, 'Post Stock Adjustment', 'स्टक मिलान प्रविष्ट गर्नुहोस्')}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
