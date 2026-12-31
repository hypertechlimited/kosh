import { useState, type FormEvent } from 'react';
import { resolveActiveDateAd } from '../core/bikramSambat';
import { sanitizeCustomFieldValues } from '../core/customization';
import { tx } from '../core/i18n';
import { parseStrictAmount } from '../core/money';
import type { GodownDefinition, InventoryItem, KoshLedgerState, Language, PriceTier } from '../core/types';

export function useInventorySkuAndAdj(params: {
  language: Language;
  company: KoshLedgerState['company'];
  inventory: InventoryItem[];
  godowns: GodownDefinition[];
  onAddSku: (input: {
    sku: string;
    barcode?: string;
    name: string;
    unit: string;
    altUnit?: string;
    conversionFactor?: number;
    reorderLevel: number;
    sellingPrice: number;
    isVatExempt: boolean;
    initialCost?: number;
    initialQty?: number;
    tierPrices?: Partial<Record<PriceTier, number>>;
    hsCode?: string;
    rackLocation?: string;
    genericName?: string;
    customFields?: Record<string, string>;
  }) => void;
  onPostStockAdjustment: (input: {
    itemId: string;
    direction: 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT';
    qty: number;
    dateAd: string;
    reasonDetail: string;
    batchNo?: string;
    unitCostOverride?: number;
    godownId?: string;
  }) => void;
}) {
  const { language, company, inventory, godowns, onAddSku, onPostStockAdjustment } = params;

  const [showAddSku, setShowAddSku] = useState(false);
  const [showImportSkuCsv, setShowImportSkuCsv] = useState(false);
  const [newSku, setNewSku] = useState('');
  const [newBarcode, setNewBarcode] = useState('');
  const [newName, setNewName] = useState('');
  const [newUnit, setNewUnit] = useState('Pcs');
  const [newAltUnit, setNewAltUnit] = useState('');
  const [newConvFactor, setNewConvFactor] = useState('');
  const [newSellingPrice, setNewSellingPrice] = useState('');
  const [newReorder, setNewReorder] = useState('5');
  const [newVatExempt, setNewVatExempt] = useState(false);
  const [newHsCode, setNewHsCode] = useState('');
  const [newRackLocation, setNewRackLocation] = useState('');
  const [newGenericName, setNewGenericName] = useState('');
  const [newWholesalePrice, setNewWholesalePrice] = useState('');
  const [newDealerPrice, setNewDealerPrice] = useState('');
  const [newMrpPrice, setNewMrpPrice] = useState('');
  const [newSkuCustomFields, setNewSkuCustomFields] = useState<Record<string, string>>({});
  const [skuError, setSkuError] = useState('');

  const [showAdjModal, setShowAdjModal] = useState(false);
  const [adjItemId, setAdjItemId] = useState(inventory[0]?.id ?? '');
  const [adjDirection, setAdjDirection] = useState<'ADJUSTMENT_OUT' | 'ADJUSTMENT_IN'>('ADJUSTMENT_OUT');
  const [adjQty, setAdjQty] = useState('1');
  const [adjBatchNo, setAdjBatchNo] = useState('');
  const [adjUnitCost, setAdjUnitCost] = useState('');
  const [adjGodownId, setAdjGodownId] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjError, setAdjError] = useState('');
  const [verifiedScanSummary, setVerifiedScanSummary] = useState('');

  const handleCreateSku = (e: FormEvent) => {
    e.preventDefault();
    setSkuError('');
    try {
      const tierPrices: Partial<Record<PriceTier, number>> = {};
      if (Number(newWholesalePrice) > 0) tierPrices.WHOLESALE = Number(newWholesalePrice);
      if (Number(newDealerPrice) > 0) tierPrices.DEALER = Number(newDealerPrice);
      if (Number(newMrpPrice) > 0) tierPrices.MRP = Number(newMrpPrice);
      const parsedReorder = parseStrictAmount(newReorder, {
        allowEmpty: true,
        emptyValue: 0,
        allowZero: true,
        maxDecimals: 4,
      });
      if (!parsedReorder.ok) {
        setSkuError(tx(language, `Reorder level: ${parsedReorder.error}`, `पुनः अर्डर तह: ${parsedReorder.error}`));
        return;
      }
      const parsedSellingPrice = parseStrictAmount(newSellingPrice, {
        allowEmpty: true,
        emptyValue: 0,
        allowZero: true,
      });
      if (!parsedSellingPrice.ok) {
        setSkuError(tx(language, `Selling price: ${parsedSellingPrice.error}`, `बिक्री मूल्य: ${parsedSellingPrice.error}`));
        return;
      }
      const parsedConv = newAltUnit.trim()
        ? parseStrictAmount(newConvFactor, { allowZero: false, maxDecimals: 4 })
        : null;
      if (parsedConv && !parsedConv.ok) {
        setSkuError(tx(language, `Conversion factor: ${parsedConv.error}`, `रूपान्तरण गुणक: ${parsedConv.error}`));
        return;
      }
      onAddSku({
        sku: newSku,
        barcode: newBarcode.trim() || undefined,
        name: newName,
        unit: newUnit,
        altUnit: newAltUnit.trim() || undefined,
        conversionFactor: parsedConv ? parsedConv.value : undefined,
        reorderLevel: parsedReorder.value,
        sellingPrice: parsedSellingPrice.value,
        isVatExempt: newVatExempt,
        ...(Object.keys(tierPrices).length > 0 ? { tierPrices } : {}),
        ...(newHsCode.trim() ? { hsCode: newHsCode.trim() } : {}),
        ...(newRackLocation.trim() ? { rackLocation: newRackLocation.trim() } : {}),
        ...(newGenericName.trim() ? { genericName: newGenericName.trim() } : {}),
        customFields: sanitizeCustomFieldValues(newSkuCustomFields),
      });
      setNewSku('');
      setNewBarcode('');
      setNewName('');
      setNewAltUnit('');
      setNewConvFactor('');
      setNewSellingPrice('');
      setNewHsCode('');
      setNewRackLocation('');
      setNewGenericName('');
      setNewWholesalePrice('');
      setNewDealerPrice('');
      setNewMrpPrice('');
      setNewSkuCustomFields({});
      setShowAddSku(false);
    } catch (err) {
      setSkuError(err instanceof Error ? err.message : tx(language, 'Invalid SKU details.', 'अमान्य SKU विवरण।'));
    }
  };

  const handleConfirmAdjustment = (e: FormEvent) => {
    e.preventDefault();
    setAdjError('');
    try {
      const parsedAdjQty = parseStrictAmount(adjQty, { allowZero: false, maxDecimals: 4 });
      if (!parsedAdjQty.ok) {
        setAdjError(tx(language, `Adjustment qty: ${parsedAdjQty.error}`, `मिलान परिमाण: ${parsedAdjQty.error}`));
        return;
      }
      let unitCostOverride: number | undefined;
      if (adjDirection === 'ADJUSTMENT_IN' && adjUnitCost.trim() !== '') {
        const parsedCost = parseStrictAmount(adjUnitCost, { allowZero: false, maxDecimals: 2 });
        if (!parsedCost.ok) {
          setAdjError(tx(language, `Unit cost: ${parsedCost.error}`, `एकाइ लागत: ${parsedCost.error}`));
          return;
        }
        unitCostOverride = parsedCost.value;
      }
      onPostStockAdjustment({
        itemId: adjItemId,
        direction: adjDirection,
        qty: parsedAdjQty.value,
        dateAd: resolveActiveDateAd(company.activeDateAd),
        reasonDetail: adjReason,
        batchNo: adjBatchNo.trim() || undefined,
        unitCostOverride,
        ...(adjGodownId ? { godownId: adjGodownId } : {}),
      });
      setAdjReason('');
      setAdjBatchNo('');
      setAdjUnitCost('');
      setShowAdjModal(false);
    } catch (err) {
      setAdjError(err instanceof Error ? err.message : tx(language, 'Failed to post adjustment.', 'स्टक मिलान गर्न सकिएन।'));
    }
  };

  const verifyStockInScannedCode = (raw: string): boolean => {
    const q = raw.trim().toLowerCase();
    if (!q) return false;
    const matched =
      inventory.find((i) => i.barcode && i.barcode.trim().toLowerCase() === q) ??
      inventory.find((i) => i.sku.trim().toLowerCase() === q);
    if (!matched) {
      setAdjError(tx(language, `No inventory SKU matches barcode "${raw}".`, `"${raw}" बारकोड सँग मिल्ने SKU भेटिएन।`));
      return false;
    }
    setAdjError('');
    setAdjDirection('ADJUSTMENT_IN');
    if (adjItemId === matched.id && showAdjModal) {
      const nextQty = Math.max(1, (Number(adjQty) || 0) + 1);
      setAdjQty(String(nextQty));
      setVerifiedScanSummary(
        tx(
          language,
          `Verified ${matched.sku} (${matched.name}) · Count: ${nextQty} ${matched.unit}`,
          `प्रमाणित ${matched.sku} (${matched.name}) · गणना: ${nextQty} ${matched.unit}`
        )
      );
    } else {
      setAdjItemId(matched.id);
      setAdjBatchNo('');
      setAdjQty('1');
      if (!adjReason) {
        setAdjReason(tx(language, 'Barcode stock-in verification', 'बारकोड स्टक-इन प्रमाणिकरण'));
      }
      if (!adjGodownId && godowns[0]) setAdjGodownId(godowns[0].id);
      setVerifiedScanSummary(
        tx(
          language,
          `Verified ${matched.sku} (${matched.name}) · Current stock: ${matched.stockQty} ${matched.unit}`,
          `प्रमाणित ${matched.sku} (${matched.name}) · हालको स्टक: ${matched.stockQty} ${matched.unit}`
        )
      );
      setShowAdjModal(true);
    }
    return true;
  };

  return {
    showAddSku, setShowAddSku, showImportSkuCsv, setShowImportSkuCsv,
    newSku, setNewSku, newBarcode, setNewBarcode, newName, setNewName,
    newUnit, setNewUnit, newAltUnit, setNewAltUnit, newConvFactor, setNewConvFactor,
    newSellingPrice, setNewSellingPrice, newReorder, setNewReorder,
    newVatExempt, setNewVatExempt, newHsCode, setNewHsCode,
    newRackLocation, setNewRackLocation, newGenericName, setNewGenericName,
    newWholesalePrice, setNewWholesalePrice, newDealerPrice, setNewDealerPrice,
    newMrpPrice, setNewMrpPrice, newSkuCustomFields, setNewSkuCustomFields,
    skuError, setSkuError, handleCreateSku,
    showAdjModal, setShowAdjModal, adjItemId, setAdjItemId,
    adjDirection, setAdjDirection, adjQty, setAdjQty, adjBatchNo, setAdjBatchNo,
    adjUnitCost, setAdjUnitCost, adjGodownId, setAdjGodownId,
    adjReason, setAdjReason, adjError, setAdjError,
    verifiedScanSummary, setVerifiedScanSummary,
    handleConfirmAdjustment, verifyStockInScannedCode,
  };
}
