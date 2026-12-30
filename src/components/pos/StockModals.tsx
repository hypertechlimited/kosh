import type React from 'react';
import { Camera } from 'lucide-react';
import { getCustomFieldsForEntity } from '../../core/customization';
import { tx } from '../../core/i18n';
import { getItemGodownStockMap } from '../../core/irdEngine';
import type { CompanyProfile, GodownDefinition, InventoryItem, Language } from '../../core/types';
import { Button, Modal, SelectField, TextField } from '../ui';

export interface StockModalsProps {
  language: Language;
  company?: CompanyProfile;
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
  newHsCode: string;
  onSetNewHsCode: (v: string) => void;
  newRackLocation: string;
  onSetNewRackLocation: (v: string) => void;
  newGenericName: string;
  onSetNewGenericName: (v: string) => void;
  newWholesalePrice: string;
  onSetNewWholesalePrice: (v: string) => void;
  newDealerPrice: string;
  onSetNewDealerPrice: (v: string) => void;
  newMrpPrice: string;
  onSetNewMrpPrice: (v: string) => void;
  newSkuCustomFields: Record<string, string>;
  onSetNewSkuCustomFields: (v: Record<string, string>) => void;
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
  adjUnitCost?: string;
  onSetAdjUnitCost?: (v: string) => void;
  godowns?: GodownDefinition[];
  adjGodownId?: string;
  onSetAdjGodownId?: (v: string) => void;
  adjReason: string;
  onSetAdjReason: (v: string) => void;
  adjError: string;
  onSubmitAdj: (e: React.FormEvent) => void;
  onOpenStockVerifyScan?: (() => void) | undefined;
  verifiedScanSummary?: string | undefined;
}

export function StockModals({
  language,
  company,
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
  newHsCode,
  onSetNewHsCode,
  newRackLocation,
  onSetNewRackLocation,
  newGenericName,
  onSetNewGenericName,
  newWholesalePrice,
  onSetNewWholesalePrice,
  newDealerPrice,
  onSetNewDealerPrice,
  newMrpPrice,
  onSetNewMrpPrice,
  newSkuCustomFields,
  onSetNewSkuCustomFields,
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
  adjUnitCost = '',
  onSetAdjUnitCost,
  godowns = [],
  adjGodownId = '',
  onSetAdjGodownId,
  adjReason,
  onSetAdjReason,
  adjError,
  onSubmitAdj,
  onOpenStockVerifyScan,
  verifiedScanSummary,
}: StockModalsProps) {
  const adjSelectedItem = inventory.find((i) => i.id === adjItemId);
  const adjGodownStockMap =
    adjSelectedItem && godowns.length > 1
      ? getItemGodownStockMap(adjSelectedItem, godowns)
      : null;
  const invCustomFields = getCustomFieldsForEntity(company, 'INVENTORY');

  return (
    <>
      <Modal
        open={showAddSku}
        onClose={onCloseAddSku}
        labelledBy="add-sku-title"
        title={tx(language, 'Add Product SKU', 'नयाँ सामान (SKU) थप्नुहोस्')}
      >
        {skuError && (
          <div className="p-2.5 text-xs text-status-critical bg-status-critical-soft border border-status-critical-border rounded">
            {skuError}
          </div>
        )}
        <form onSubmit={onSubmitSku} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <TextField
              id="sku-code"
              label={tx(language, 'SKU Code', 'SKU कोड')}
              type="text"
              value={newSku}
              onChange={(e) => onSetNewSku(e.target.value)}
              placeholder="CARD-01"
              className="font-mono"
            />
            <TextField
              id="sku-barcode"
              label={tx(language, 'Barcode (Optional)', 'बारकोड (ऐच्छिक)')}
              type="text"
              value={newBarcode}
              onChange={(e) => onSetNewBarcode(e.target.value)}
              placeholder="8901491101837"
              className="font-mono"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <TextField
                id="sku-name"
                label={tx(language, 'Product Name', 'सामानको नाम')}
                type="text"
                value={newName}
                onChange={(e) => onSetNewName(e.target.value)}
                placeholder="Ilam Large Cardamom 1kg"
              />
            </div>
            <TextField
              id="sku-unit"
              label={tx(language, 'Base Unit', 'एकाइ')}
              type="text"
              value={newUnit}
              onChange={(e) => onSetNewUnit(e.target.value)}
              placeholder="Kg / Pcs"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <TextField
              id="sku-alt-unit"
              label={tx(language, 'Alt Bulk Unit (Optional)', 'थोक एकाइ (ऐच्छिक)')}
              type="text"
              value={newAltUnit}
              onChange={(e) => onSetNewAltUnit(e.target.value)}
              placeholder="Carton / Sack"
            />
            <TextField
              id="sku-conv"
              label={tx(language, 'Base Units per Bulk', 'प्रति थोक एकाइ संख्या')}
              type="number"
              min="2"
              value={newConvFactor}
              onChange={(e) => onSetNewConvFactor(e.target.value)}
              placeholder="12"
              className="font-mono"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <TextField
              id="sku-price"
              label={tx(language, 'Selling Rate / Base Unit', 'बिक्री दर / एकाइ')}
              type="number"
              step="0.01"
              value={newSellingPrice}
              onChange={(e) => onSetNewSellingPrice(e.target.value)}
              className="font-mono"
            />
            <TextField
              id="sku-reorder"
              label={tx(language, 'Reorder Level', 'रिअर्डर तह')}
              type="number"
              value={newReorder}
              onChange={(e) => onSetNewReorder(e.target.value)}
              className="font-mono"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <TextField
              id="sku-hs"
              label={tx(language, 'HS Code (Opt)', 'HS कोड (ऐच्छिक)')}
              type="text"
              value={newHsCode}
              onChange={(e) => onSetNewHsCode(e.target.value)}
              placeholder="0908.31"
              className="font-mono"
            />
            <TextField
              id="sku-rack"
              label={tx(language, 'Rack / Shelf', 'र‍्याक स्थान')}
              type="text"
              value={newRackLocation}
              onChange={(e) => onSetNewRackLocation(e.target.value)}
              placeholder="A-12"
            />
            <TextField
              id="sku-generic"
              label={tx(language, 'Salt / Brand', 'जेनेरिक / ब्रान्ड')}
              type="text"
              value={newGenericName}
              onChange={(e) => onSetNewGenericName(e.target.value)}
              placeholder="Paracetamol"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <TextField
              id="sku-mrp"
              label={tx(language, 'MRP Tier (Opt)', 'MRP दर')}
              type="number"
              step="0.01"
              value={newMrpPrice}
              onChange={(e) => onSetNewMrpPrice(e.target.value)}
              className="font-mono"
            />
            <TextField
              id="sku-wholesale"
              label={tx(language, 'Wholesale Rate', 'थोक दर')}
              type="number"
              step="0.01"
              value={newWholesalePrice}
              onChange={(e) => onSetNewWholesalePrice(e.target.value)}
              className="font-mono"
            />
            <TextField
              id="sku-dealer"
              label={tx(language, 'Dealer Rate', 'डिलर दर')}
              type="number"
              step="0.01"
              value={newDealerPrice}
              onChange={(e) => onSetNewDealerPrice(e.target.value)}
              className="font-mono"
            />
          </div>
          {invCustomFields.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {invCustomFields.map((cf) => (
                <TextField
                  key={cf.id}
                  id={`sku-cf-${cf.id}`}
                  label={language === 'ne' && cf.labelNe ? cf.labelNe : cf.label}
                  type="text"
                  value={newSkuCustomFields[cf.id] ?? ''}
                  onChange={(e) =>
                    onSetNewSkuCustomFields({ ...newSkuCustomFields, [cf.id]: e.target.value })
                  }
                  placeholder={cf.placeholder ?? ''}
                />
              ))}
            </div>
          )}
          <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={newVatExempt}
              onChange={(e) => onSetNewVatExempt(e.target.checked)}
              className="rounded border-border-strong accent-slate-900 dark:accent-slate-100"
            />
            {tx(language, 'VAT Exempt Agricultural / Basic Commodity', 'भ्याट छुट कृषि वा आधारभूत वस्तु')}
          </label>
          <div className="flex items-center justify-end gap-2 pt-2">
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
        <p className="text-xs text-ink-secondary">
          {tx(
            language,
            'Posts balanced adjustment vouchers between Merchandise Inventory (1300) and Shrinkage & Wastage (5060).',
            'मौज्दात खाता (१३००) र नोक्सानी/क्षति खाता (५०६०) बीच सन्तुलित भौचर प्रविष्ट गर्छ।'
          )}
        </p>
        {adjError && (
          <div className="p-2.5 text-xs text-status-critical bg-status-critical-soft border border-status-critical-border rounded">
            {adjError}
          </div>
        )}
        {verifiedScanSummary && (
          <div className="p-2.5 text-xs font-mono text-status-positive bg-status-positive-soft border border-status-positive-border rounded">
            {verifiedScanSummary}
          </div>
        )}
        <form onSubmit={onSubmitAdj} className="space-y-3">
          {onOpenStockVerifyScan && (
            <div className="flex items-center justify-between gap-2 pb-1">
              <span className="text-xs text-ink-muted">
                {tx(language, 'Verify SKU & count via camera barcode scan.', 'क्यामेरा बारकोड स्क्यानबाट SKU र संख्या प्रमाणित गर्नुहोस्।')}
              </span>
              <Button type="button" size="xs" variant="secondary" onClick={onOpenStockVerifyScan}>
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Scan Barcode', 'बारकोड स्क्यान')}
              </Button>
            </div>
          )}
          <SelectField
            id="adj-sku"
            label={tx(language, 'Inventory SKU', 'सामान (SKU)')}
            value={adjItemId}
            onChange={(e) => {
              onSetAdjItemId(e.target.value);
              onSetAdjBatchNo('');
            }}
          >
            {inventory.map((item) => (
              <option key={item.id} value={item.id}>
                {item.sku} · {item.name} ({item.stockQty} {item.unit})
              </option>
            ))}
          </SelectField>
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              id="adj-dir"
              label={tx(language, 'Adjustment Type', 'मिलान प्रकार')}
              value={adjDirection}
              onChange={(e) => onSetAdjDirection(e.target.value as 'ADJUSTMENT_OUT' | 'ADJUSTMENT_IN')}
            >
              <option value="ADJUSTMENT_OUT">{tx(language, 'Shrinkage / Expired Write-off', 'क्षति / म्याद समाप्त कटौती')}</option>
              <option value="ADJUSTMENT_IN">{tx(language, 'Physical Count Surplus (+)', 'भौतिक गणना बचत (+)')}</option>
            </SelectField>
            <TextField
              id="adj-qty"
              label={`${tx(language, 'Quantity', 'परिमाण')} (${adjSelectedItem?.unit ?? tx(language, 'Unit', 'एकाइ')})`}
              type="number"
              min="0.01"
              step="0.01"
              value={adjQty}
              onChange={(e) => onSetAdjQty(e.target.value)}
              className="font-mono"
            />
          </div>
          {godowns.length > 1 && onSetAdjGodownId && (
            <SelectField
              id="adj-godown"
              label={tx(language, 'Target Godown / Store', 'लक्षित गोदाम / पसल')}
              value={adjGodownId}
              onChange={(e) => onSetAdjGodownId(e.target.value)}
            >
              {godowns.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                  {adjGodownStockMap ? ` (${adjGodownStockMap[g.id] ?? 0} ${adjSelectedItem?.unit ?? ''})` : ''}
                </option>
              ))}
            </SelectField>
          )}
          {adjDirection === 'ADJUSTMENT_IN' && onSetAdjUnitCost && (
            <TextField
              id="adj-unit-cost"
              label={tx(
                language,
                adjSelectedItem && adjSelectedItem.weightedAvgCost > 0
                  ? 'Unit Cost Override (NPR, Optional)'
                  : 'Unit Cost (NPR, Required for zero-cost SKU)',
                adjSelectedItem && adjSelectedItem.weightedAvgCost > 0
                  ? 'एकाइ लागत ओभरराइड (रु., ऐच्छिक)'
                  : 'एकाइ लागत (रु., शून्य लागत SKU को लागि अनिवार्य)'
              )}
              type="number"
              min="0.01"
              step="0.01"
              value={adjUnitCost}
              onChange={(e) => onSetAdjUnitCost(e.target.value)}
              required={Boolean(adjSelectedItem && adjSelectedItem.weightedAvgCost <= 0)}
              placeholder={
                adjSelectedItem && adjSelectedItem.weightedAvgCost > 0
                  ? adjSelectedItem.weightedAvgCost.toFixed(2)
                  : '0.00'
              }
              className="font-mono"
            />
          )}
          {adjSelectedItem?.batches && adjSelectedItem.batches.some((b) => b.qty > 0) && (
            <SelectField
              id="adj-batch"
              label={tx(language, 'Target Batch Lot (Optional)', 'ब्याच लट (ऐच्छिक)')}
              value={adjBatchNo}
              onChange={(e) => onSetAdjBatchNo(e.target.value)}
              className="font-mono"
            >
              <option value="">{tx(language, 'Auto (Earliest Lot)', 'स्वचालित (पुरानो ब्याच)')}</option>
              {adjSelectedItem.batches
                .filter((b) => b.qty > 0)
                .map((b) => (
                  <option key={b.id} value={b.batchNo}>
                    {b.batchNo} ({b.qty} {adjSelectedItem.unit}, exp {b.expiryDateAd ?? 'N/A'})
                  </option>
                ))}
            </SelectField>
          )}
          <TextField
            id="adj-reason"
            label={tx(language, 'Audit Reason', 'अडिट कारण')}
            type="text"
            value={adjReason}
            onChange={(e) => onSetAdjReason(e.target.value)}
            placeholder={tx(language, 'e.g. Damaged packaging / physical count variance', 'उदा. प्याकेजिङ क्षति / भौतिक गणना फरक')}
          />
          <div className="flex items-center justify-end gap-2 pt-2">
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
