import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, ShoppingBag, Package, SlidersHorizontal, Trash2, X, ScanBarcode, Upload, Camera } from 'lucide-react';
import { ScanModal } from './ScanModal';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { CsvImportSkippedRow, SAMPLE_SKU_CSV } from '../core/csvImport';
import { tx } from '../core/i18n';
import { computeInventoryValuation } from '../core/inventoryEngine';
import { calculateInvoiceLines, CreateInvoiceLineInput } from '../core/irdEngine';
import { GuideTopicId } from '../core/navigation';
import { KoshLedgerState, Language, TaxInvoice } from '../core/types';
import { CsvImportModal } from './CsvImportModal';
import { HowItWorksLink } from './HowItWorksLink';

interface InventoryPosViewProps {
  state: KoshLedgerState;
  language?: Language;
  requestedSubTab?: string;
  focusTarget?: string;
  onOpenGuide?: (topic: GuideTopicId) => void;
  onPostPosInvoice: (input: {
    dateAd: string;
    partyId: string;
    paymentMode: TaxInvoice['paymentMode'];
    lines: CreateInvoiceLineInput[];
    allowCreditLimitOverride?: boolean;
  }) => void;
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
  }) => void;
  onBulkImportSkus?: (csvText: string) => { importedCount: number; skippedRows: CsvImportSkippedRow[] };
  onPostStockAdjustment: (input: {
    itemId: string;
    direction: 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT';
    qty: number;
    dateAd: string;
    reasonDetail: string;
    batchNo?: string;
    unitCostOverride?: number;
  }) => void;
}

export const InventoryPosView: React.FC<InventoryPosViewProps> = ({
  state,
  language = 'en',
  requestedSubTab,
  focusTarget,
  onOpenGuide,
  onPostPosInvoice,
  onAddSku,
  onBulkImportSkus,
  onPostStockAdjustment,
}) => {
  const [activeTab, setActiveTab] = useState<'pos' | 'stock' | 'movements'>(
    requestedSubTab === 'stock' || requestedSubTab === 'movements' ? requestedSubTab : 'pos'
  );
  useEffect(() => {
    if (requestedSubTab === 'pos' || requestedSubTab === 'stock' || requestedSubTab === 'movements') {
      setActiveTab(requestedSubTab);
    }
  }, [requestedSubTab]);

  const scanInputRef = useRef<HTMLInputElement>(null);
  const [skuSearch, setSkuSearch] = useState('');
  const [scanFeedback, setScanFeedback] = useState<{ type: 'added' | 'error'; text: string } | null>(null);
  const [cameraScanOpen, setCameraScanOpen] = useState(false);
  const [cart, setCart] = useState<CreateInvoiceLineInput[]>([]);
  const [partyId, setPartyId] = useState(
    state.parties.find((p) => p.id === 'p_walkin')?.id ?? state.parties[0]?.id ?? ''
  );
  const [paymentMode, setPaymentMode] = useState<TaxInvoice['paymentMode']>('CASH');
  const [posError, setPosError] = useState('');
  const [posCreditWarning, setPosCreditWarning] = useState('');

  // Add SKU modal state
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
  const [skuError, setSkuError] = useState('');

  // Stock adjustment modal state
  const [showAdjModal, setShowAdjModal] = useState(false);
  const [adjItemId, setAdjItemId] = useState(state.inventory[0]?.id ?? '');
  const [adjDirection, setAdjDirection] = useState<'ADJUSTMENT_OUT' | 'ADJUSTMENT_IN'>('ADJUSTMENT_OUT');
  const [adjQty, setAdjQty] = useState('1');
  const [adjBatchNo, setAdjBatchNo] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjError, setAdjError] = useState('');

  useEffect(() => {
    if (activeTab === 'pos') {
      const id = window.setTimeout(() => {
        scanInputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(id);
    }
  }, [activeTab]);

  const activeDateAd = state.company.activeDateAd ?? '2026-12-17';
  const valuation = useMemo(
    () => computeInventoryValuation(state.inventory, activeDateAd),
    [state.inventory, activeDateAd]
  );
  const customers = useMemo(
    () => state.parties.filter((p) => p.role === 'CUSTOMER' || p.role === 'BOTH'),
    [state.parties]
  );

  const filteredSkus = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    if (!q) return state.inventory;
    return state.inventory.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        (i.barcode && i.barcode.toLowerCase().includes(q))
    );
  }, [state.inventory, skuSearch]);

  const cartTotals = useMemo(() => {
    if (cart.length === 0) return null;
    try {
      return calculateInvoiceLines(cart);
    } catch {
      return null;
    }
  }, [cart]);

  const addItemToCart = (itemId: string): boolean => {
    const item = state.inventory.find((i) => i.id === itemId);
    if (!item) return false;
    setPosError('');

    const existingIdx = cart.findIndex((c) => c.itemId === item.id);
    if (existingIdx >= 0) {
      const curr = cart[existingIdx];
      const factor = curr.unit === item.altUnit && item.conversionFactor ? item.conversionFactor : 1;
      if ((curr.quantity + 1) * factor > item.stockQty) {
        setPosError(
          tx(
            language,
            `Only ${item.stockQty} ${item.unit} available for ${item.name}.`,
            `${item.name} को लागि केवल ${item.stockQty} ${item.unit} मात्र मौज्दात उपलब्ध छ।`
          )
        );
        return false;
      }
      const next = [...cart];
      next[existingIdx] = { ...curr, quantity: curr.quantity + 1 };
      setCart(next);
      return true;
    }

    if (item.stockQty < 1) {
      setPosError(tx(language, `${item.name} is currently out of stock.`, `${item.name} हाल मौज्दातमा सकिएको छ।`));
      return false;
    }
    setCart([
      ...cart,
      {
        itemId: item.id,
        itemCode: item.sku,
        description: item.name,
        unit: item.unit,
        quantity: 1,
        unitPrice: item.sellingPrice,
        discountAmount: 0,
        isVatExempt: item.isVatExempt,
      },
    ]);
    return true;
  };

  const addScannedCode = (raw: string): boolean => {
    const q = raw.trim().toLowerCase();
    if (!q) return false;

    const exactBarcode = state.inventory.find(
      (i) => i.barcode && i.barcode.trim().toLowerCase() === q
    );
    const exactSku = state.inventory.find((i) => i.sku.trim().toLowerCase() === q);
    const singleFiltered = filteredSkus.length === 1 ? filteredSkus[0] : undefined;
    const matched = exactBarcode ?? exactSku ?? singleFiltered;

    if (!matched) {
      setScanFeedback({
        type: 'error',
        text: tx(language, `No matching SKU or barcode: "${raw}"`, `मिल्ने SKU वा बारकोड भेटिएन: "${raw}"`),
      });
      return false;
    }

    const added = addItemToCart(matched.id);
    if (added) {
      setScanFeedback({
        type: 'added',
        text: tx(
          language,
          `Added ${matched.sku} · ${matched.name}`,
          `कार्टमा थपियो: ${matched.sku} · ${matched.name}`
        ),
      });
      setSkuSearch('');
    }
    scanInputRef.current?.focus();
    return Boolean(added);
  };

  const handleBarcodeOrEnterAdd = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const raw = skuSearch.trim();
    if (!raw) return;
    e.preventDefault();
    addScannedCode(raw);
  };

  const handleCameraScan = (rawValue: string) => {
    addScannedCode(rawValue);
  };

  const submitPosCheckout = (allowOverride: boolean) => {
    setPosError('');
    setPosCreditWarning('');
    if (cart.length === 0) {
      setPosError(tx(language, 'Select at least one product to create a POS tax bill.', 'POS कर बिल बनाउन कम्तीमा एक सामग्री छान्नुहोस्।'));
      return;
    }
    try {
      onPostPosInvoice({
        dateAd: activeDateAd,
        partyId,
        paymentMode,
        lines: cart,
        allowCreditLimitOverride: allowOverride,
      });
      setCart([]);
      setPosCreditWarning('');
      setScanFeedback(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : tx(language, 'Unable to post POS invoice.', 'POS बीजक जारी गर्न सकिएन।');
      if (msg.startsWith('[CREDIT_LIMIT_EXCEEDED]')) {
        setPosCreditWarning(msg.replace('[CREDIT_LIMIT_EXCEEDED]', '').trim());
      } else {
        setPosError(msg);
      }
    }
  };

  const handleCheckoutPos = () => submitPosCheckout(false);

  const handleCreateSku = (e: React.FormEvent) => {
    e.preventDefault();
    setSkuError('');
    try {
      onAddSku({
        sku: newSku,
        barcode: newBarcode.trim() || undefined,
        name: newName,
        unit: newUnit,
        altUnit: newAltUnit.trim() || undefined,
        conversionFactor: newAltUnit.trim() ? Number(newConvFactor) || 1 : undefined,
        reorderLevel: Number(newReorder) || 0,
        sellingPrice: Number(newSellingPrice) || 0,
        isVatExempt: newVatExempt,
      });
      setNewSku('');
      setNewBarcode('');
      setNewName('');
      setNewAltUnit('');
      setNewConvFactor('');
      setNewSellingPrice('');
      setShowAddSku(false);
    } catch (err) {
      setSkuError(err instanceof Error ? err.message : tx(language, 'Invalid SKU details.', 'अमान्य SKU विवरण।'));
    }
  };

  const handleConfirmAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    setAdjError('');
    try {
      onPostStockAdjustment({
        itemId: adjItemId,
        direction: adjDirection,
        qty: Number(adjQty) || 0,
        dateAd: state.company.activeDateAd ?? '2026-12-17',
        reasonDetail: adjReason,
        batchNo: adjBatchNo.trim() || undefined,
      });
      setAdjReason('');
      setAdjBatchNo('');
      setShowAdjModal(false);
    } catch (err) {
      setAdjError(err instanceof Error ? err.message : tx(language, 'Failed to post adjustment.', 'स्टक मिलान गर्न सकिएन।'));
    }
  };

  const adjSelectedItem = state.inventory.find((i) => i.id === adjItemId);

  return (
    <div className="space-y-6">
      {/* Stock Valuation Summary Strip */}
      <section
        className="grid grid-cols-1 sm:grid-cols-3 gap-4"
        aria-label={tx(language, 'Inventory valuation metrics', 'मौज्दात मूल्याङ्कन विवरण')}
      >
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">
            {tx(language, 'Inventory Asset Value (GL 1300)', 'मौज्दात सम्पत्ति मूल्य (GL 1300)')}
          </p>
          <p className="mt-1.5 text-xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatNpr(valuation.totalAssetValue)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">
            {tx(language, 'Active SKUs & Base Units', 'सक्रिय SKU र एकाइ')}
          </p>
          <p className="mt-1.5 text-xl font-semibold text-slate-900 font-mono tabular-nums">
            {valuation.skuCount} {tx(language, 'SKUs', 'SKU')} · {valuation.totalUnits} {tx(language, 'units', 'एकाइ')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">
            {tx(language, 'Reorder & FEFO Alerts', 'रिअर्डर र म्याद (FEFO) सूचना')}
          </p>
          <p
            className={`mt-1.5 text-xl font-semibold font-mono tabular-nums ${
              valuation.lowStockItems.length + valuation.expiredBatches.length > 0
                ? 'text-amber-700'
                : 'text-emerald-700'
            }`}
          >
            {valuation.lowStockItems.length} {tx(language, 'low', 'कम')} ·{' '}
            {valuation.expiringSoonBatches.length + valuation.expiredBatches.length} FEFO
          </p>
        </div>
      </section>

      {(valuation.expiredBatches.length > 0 || valuation.expiringSoonBatches.length > 0) && (
        <div className="px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            {tx(language, 'FEFO Batch Watch:', 'FEFO ब्याच निगरानी:')}{' '}
            {valuation.expiredBatches.length > 0
              ? tx(
                  language,
                  `${valuation.expiredBatches.length} expired batch(es) blocked from sale. `,
                  `${valuation.expiredBatches.length} म्याद सकिएको ब्याच बिक्रीबाट रोकिएको छ। `
                )
              : ''}
            {valuation.expiringSoonBatches.length > 0
              ? tx(
                  language,
                  `${valuation.expiringSoonBatches.length} lot(s) expiring within 30 days (${valuation.expiringSoonBatches
                    .map((b) => `${b.item.sku} ${b.batch.batchNo} · ${b.batch.expiryDateAd}`)
                    .join(', ')}).`,
                  `${valuation.expiringSoonBatches.length} ब्याच ३० दिनभित्र म्याद सकिँदैछ (${valuation.expiringSoonBatches
                    .map((b) => `${b.item.sku} ${b.batch.batchNo} · ${b.batch.expiryDateAd}`)
                    .join(', ')})।`
                )
              : ''}
          </span>
          <button
            type="button"
            onClick={() => {
              setAdjError('');
              setShowAdjModal(true);
            }}
            className="font-medium text-amber-950 underline underline-offset-2"
          >
            {tx(language, 'Adjust / Write Off', 'मिलान / घटाउनुहोस्')}
          </button>
        </div>
      )}

      {/* Sub-navigation + Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md w-fit">
          {(
            [
              { id: 'pos', label: tx(language, 'POS Quick-Bill', 'POS छिटो बिल') },
              { id: 'stock', label: tx(language, 'Stock Valuation', 'मौज्दात मूल्याङ्कन') },
              { id: 'movements', label: tx(language, 'Stock Ledger', 'स्टक खाता') },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={activeTab === t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                activeTab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenGuide && (
            <HowItWorksLink
              topic={activeTab === 'pos' ? 'sales' : 'inventory'}
              language={language}
              onOpenGuide={onOpenGuide}
            />
          )}
          <button
            type="button"
            onClick={() => {
              setAdjError('');
              if (!adjItemId && state.inventory[0]) setAdjItemId(state.inventory[0].id);
              setShowAdjModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 w-fit"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Stock Adjustment', 'स्टक मिलान')}
          </button>
          {onBulkImportSkus && (
            <button
              type="button"
              onClick={() => setShowImportSkuCsv(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 w-fit"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Import CSV', 'CSV आयात')}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSkuError('');
              setShowAddSku(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 w-fit"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Add Product SKU', 'नयाँ सामान (SKU)')}
          </button>
        </div>
      </div>

      {/* POS Quick-Bill Mode */}
      {activeTab === 'pos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {tx(language, 'Scan Barcode or Tap Product for POS Bill', 'बारकोड स्क्यान वा सामान छानेर POS बिल बनाउनुहोस्')}
                </h2>
                <p className="text-xs text-slate-500">
                  {tx(
                    language,
                    'Press Enter after scanning a barcode/SKU to add directly to cart. Enforces FEFO and 13% VAT.',
                    'बारकोड/SKU स्क्यान गरी Enter थिच्दा सिधै कार्टमा थपिन्छ। FEFO र १३% भ्याट स्वतः लाग्छ।'
                  )}
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <ScanBarcode className="w-3.5 h-3.5 text-teal-700 absolute left-2.5 top-2.5 pointer-events-none" aria-hidden="true" />
                <input
                  ref={scanInputRef}
                  type="search"
                  value={skuSearch}
                  onChange={(e) => {
                    setSkuSearch(e.target.value);
                    if (scanFeedback) setScanFeedback(null);
                  }}
                  onKeyDown={handleBarcodeOrEnterAdd}
                  placeholder={tx(language, 'Scan barcode / SKU + Enter...', 'बारकोड / SKU स्क्यान + Enter...')}
                  aria-label={tx(language, 'Scan barcode or filter POS items', 'बारकोड स्क्यान वा सामान खोज्नुहोस्')}
                  className="pl-8 pr-12 py-1.5 text-xs bg-white border border-slate-300 rounded-md w-full focus:border-teal-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setCameraScanOpen(true)}
                  aria-label={tx(language, 'Scan with camera', 'क्यामेराले स्क्यान गर्नुहोस्')}
                  className="absolute right-1 top-1 inline-flex items-center justify-center w-8 h-8 rounded-md text-teal-700 hover:bg-teal-50"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {scanFeedback && (
              <div
                className={`px-3 py-2 rounded text-xs border ${
                  scanFeedback.type === 'added'
                    ? 'bg-teal-50 border-teal-200 text-teal-900'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {scanFeedback.text}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredSkus.map((item) => {
                const isLow = item.stockQty <= item.reorderLevel;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => addItemToCart(item.id)}
                    disabled={item.stockQty <= 0}
                    className="text-left p-3.5 border border-slate-200 rounded-md hover:border-teal-600 hover:bg-teal-50/30 disabled:opacity-50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-[11px] text-slate-500">
                        {item.sku}
                        {item.barcode ? ` · ${item.barcode}` : ''}
                      </span>
                      <span className={`font-mono text-[11px] font-medium ${isLow ? 'text-amber-700' : 'text-slate-600'}`}>
                        {item.stockQty} {item.unit}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-slate-900 line-clamp-1">{item.name}</p>
                    <div className="mt-1.5 flex items-center justify-between text-xs">
                      <span className="font-mono tabular-nums font-medium text-teal-800">
                        {formatNpr(item.sellingPrice)} / {item.unit}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {item.altUnit
                          ? `1 ${item.altUnit} = ${item.conversionFactor} ${item.unit}`
                          : item.isVatExempt
                            ? tx(language, 'VAT Exempt', 'भ्याट छुट')
                            : tx(language, '+13% VAT', '+१३% भ्याट')}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section
            id="pos-cart-card"
            className={`lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4 ${focusTarget === 'pos-cart-card' ? 'kosh-focus-highlight' : ''}`}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-teal-700" aria-hidden="true" />
                <h2 className="text-base font-semibold text-slate-900">
                  {tx(language, 'POS Counter Cart', 'POS काउन्टर कार्ट')}
                </h2>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs text-slate-500 hover:text-red-700"
                >
                  {tx(language, 'Clear', 'खाली गर्नुहोस्')}
                </button>
              )}
            </div>

            {posError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">
                {posError}
              </div>
            )}
            {posCreditWarning && (
              <div className="p-3 text-xs text-amber-950 bg-amber-50 border border-amber-300 rounded space-y-2">
                <p className="font-semibold">{tx(language, 'Credit Limit Exceeded', 'उधारो सीमा नाघ्यो')}</p>
                <p>{posCreditWarning}</p>
                <button
                  type="button"
                  onClick={() => submitPosCheckout(true)}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-amber-700 rounded hover:bg-amber-800"
                >
                  {tx(language, 'Override Credit Limit & Bill', 'सीमा नाघेर पनि बिल काट्नुहोस्')}
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="pos-party" className="block text-[11px] font-medium text-slate-600 mb-1">
                  {tx(language, 'Customer', 'ग्राहक')}
                </label>
                <select
                  id="pos-party"
                  value={partyId}
                  onChange={(e) => setPartyId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="pos-mode" className="block text-[11px] font-medium text-slate-600 mb-1">
                  {tx(language, 'Payment Mode', 'भुक्तानी माध्यम')}
                </label>
                <select
                  id="pos-mode"
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value as TaxInvoice['paymentMode'])}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                >
                  <option value="CASH">{tx(language, 'Cash', 'नगद')}</option>
                  <option value="BANK_QR">{tx(language, 'Fonepay QR / Bank', 'फोनपे QR / बैंक')}</option>
                  <option value="UDHARO_CREDIT">{tx(language, 'Udharo Credit', 'उधारो')}</option>
                </select>
              </div>
            </div>

            {cart.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-md">
                {tx(
                  language,
                  'Scan a barcode or select products from the left to build an IRD POS Tax Invoice.',
                  'छिटो IRD POS कर बीजक बनाउन बारकोड स्क्यान गर्नुहोस् वा बायाँबाट सामान छान्नुहोस्।'
                )}
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto divide-y divide-slate-100">
                {cart.map((line, idx) => {
                  const invItem = state.inventory.find((i) => i.id === line.itemId);
                  return (
                    <div key={line.itemCode} className="pt-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-slate-900 truncate">{line.description}</p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          {formatNpr(line.unitPrice, false)} / {line.unit}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {invItem?.altUnit && invItem.conversionFactor && (
                          <select
                            aria-label={`Unit for ${line.description}`}
                            value={line.unit}
                            onChange={(e) => {
                              const nextUnit = e.target.value;
                              const isAlt = nextUnit === invItem.altUnit;
                              const nextPrice = isAlt
                                ? invItem.sellingPrice * (invItem.conversionFactor ?? 1)
                                : invItem.sellingPrice;
                              const next = [...cart];
                              next[idx] = { ...line, unit: nextUnit, unitPrice: nextPrice };
                              setCart(next);
                            }}
                            className="px-1.5 py-1 text-[11px] bg-white border border-slate-300 rounded"
                          >
                            <option value={invItem.unit}>{invItem.unit}</option>
                            <option value={invItem.altUnit}>{invItem.altUnit}</option>
                          </select>
                        )}
                        <input
                          type="number"
                          min="1"
                          aria-label={`Quantity for ${line.description}`}
                          value={line.quantity}
                          onChange={(e) => {
                            const qty = Math.max(1, Number(e.target.value) || 1);
                            const next = [...cart];
                            next[idx] = { ...line, quantity: qty };
                            setCart(next);
                          }}
                          className="w-14 px-2 py-1 text-xs border border-slate-300 rounded font-mono text-right"
                        />
                        <button
                          type="button"
                          onClick={() => setCart(cart.filter((_, i) => i !== idx))}
                          aria-label={`Remove ${line.description}`}
                          className="p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {cartTotals && (
              <div className="border-t border-slate-200 pt-3 space-y-1 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>{tx(language, 'Taxable + Exempt', 'करयोग्य + करछुट')}</span>
                  <span className="font-mono tabular-nums">
                    {formatNpr(cartTotals.taxableAmount + cartTotals.nonTaxableAmount)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>{tx(language, '13% VAT', '१३% भ्याट')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(cartTotals.vatAmount)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-slate-900 border-t border-slate-200 pt-1.5">
                  <span>{tx(language, 'POS Net Total', 'कुल जम्मा')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(cartTotals.totalAmount)}</span>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleCheckoutPos}
              disabled={cart.length === 0}
              className="w-full py-2.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50"
            >
              {tx(language, 'Complete POS Bill & Deduct Stock', 'POS बिल पूरा गरी स्टक घटाउनुहोस्')}
            </button>
          </section>
        </div>
      )}

      {/* Stock Valuation Register */}
      {activeTab === 'stock' && (
        <section
          id="stock-master-card"
          className={`bg-white border border-slate-200 rounded-lg overflow-hidden ${focusTarget === 'stock-master-card' ? 'kosh-focus-highlight' : ''}`}
        >
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
            <Package className="w-4 h-4 text-teal-700" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">
              {tx(language, 'Weighted-Average Inventory Valuation & Batches', 'भारित औसत (Weighted Average) मौज्दात र ब्याच विवरण')}
            </h2>
          </div>

          {/* Mobile Card View */}
          <div className="md:hidden divide-y divide-slate-100">
            {state.inventory.map((item) => {
              const totalVal = item.stockQty * item.weightedAvgCost;
              const isLow = item.stockQty <= item.reorderLevel;
              const activeLots = item.batches?.filter((b) => b.qty > 0) ?? [];
              return (
                <div key={item.id} className="p-4 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-medium text-slate-700">
                      {item.sku}{item.barcode ? ` · ${item.barcode}` : ''}
                    </span>
                    <span className={`font-mono font-semibold ${isLow ? 'text-amber-700' : 'text-slate-900'}`}>
                      {item.stockQty} {item.unit} {isLow ? tx(language, '(Low)', '(कम)') : ''}
                    </span>
                  </div>
                  <p className="font-medium text-slate-900">{item.name}</p>
                  {item.altUnit && item.conversionFactor && (
                    <p className="text-[11px] text-slate-500">
                      {tx(language, 'Bulk UoM', 'थोक एकाइ')}: 1 {item.altUnit} = {item.conversionFactor} {item.unit}
                    </p>
                  )}
                  {activeLots.length > 0 && (
                    <p className="text-[11px] font-mono text-teal-800">
                      FEFO: {activeLots.map((b) => `${b.batchNo} (${b.qty}, exp ${b.expiryDateAd ?? 'N/A'})`).join(' · ')}
                    </p>
                  )}
                  <div className="flex justify-between text-slate-600 pt-1">
                    <span>{tx(language, 'Avg Cost', 'औसत लागत')}: {formatNpr(item.weightedAvgCost, false)}</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {tx(language, 'Val', 'मूल्य')}: {formatNpr(totalVal, false)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-4">{tx(language, 'SKU / Barcode', 'SKU / बारकोड')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'Product, UoM & FEFO Batches', 'सामान, एकाइ र FEFO ब्याच')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'VAT', 'भ्याट')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Stock Qty', 'मौज्दात')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Weighted Avg Cost', 'औसत लागत')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Selling Rate', 'बिक्री दर')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Stock Value (NPR)', 'मौज्दात मूल्य (रू)')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.inventory.map((item) => {
                  const isLow = item.stockQty <= item.reorderLevel;
                  const activeLots = item.batches?.filter((b) => b.qty > 0) ?? [];
                  return (
                    <tr key={item.id}>
                      <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                        <div>{item.sku}</div>
                        {item.barcode && <div className="text-[11px] font-normal text-slate-500">{item.barcode}</div>}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{item.name}</div>
                        {item.altUnit && item.conversionFactor && (
                          <div className="text-[11px] text-slate-500">
                            UoM: 1 {item.altUnit} = {item.conversionFactor} {item.unit}
                          </div>
                        )}
                        {activeLots.length > 0 && (
                          <div className="text-[11px] font-mono text-teal-800">
                            FEFO: {activeLots.map((b) => `${b.batchNo} (${b.qty}, exp ${b.expiryDateAd ?? 'N/A'})`).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {item.isVatExempt ? tx(language, 'Exempt', 'छुट') : '13%'}
                      </td>
                      <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-medium ${isLow ? 'text-amber-700' : 'text-slate-900'}`}>
                        {item.stockQty} {item.unit}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNpr(item.weightedAvgCost, false)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNpr(item.sellingPrice, false)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatNpr(item.stockQty * item.weightedAvgCost, false)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Stock Movement Ledger */}
      {activeTab === 'movements' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              {tx(language, 'Chronological Stock Movements', 'क्रमानुसार स्टक आगत-निर्गत विवरण')}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-4">{tx(language, 'Date (BS)', 'मिति (बि.सं.)')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'Ref No', 'सन्दर्भ नं.')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'SKU & Product', 'SKU र सामान')}</th>
                  <th className="py-2.5 px-4">{tx(language, 'Type', 'प्रकार')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Qty Delta', 'परिमाण फरक')}</th>
                  <th className="py-2.5 px-4 text-right">{tx(language, 'Total Cost (NPR)', 'कुल लागत (रू)')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.stockMovements.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 px-4 whitespace-nowrap text-slate-600">{formatBsDisplay(m.dateBs)}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-900">{m.referenceNo}</td>
                    <td className="py-2.5 px-4">
                      <span className="font-mono text-slate-500 mr-1.5">{m.sku}</span>
                      <span className="text-slate-900">{m.itemName}</span>
                      {m.batchNo && <span className="ml-1.5 font-mono text-[11px] text-teal-800">[{m.batchNo}]</span>}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600">{m.movementType}</td>
                    <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-medium ${m.qtyDelta < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                      {m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {formatNpr(m.totalCost, false)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Add SKU Modal */}
      {showAddSku && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-labelledby="add-sku-title">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="add-sku-title" className="text-base font-semibold text-slate-900">
                {tx(language, 'Add Product SKU', 'नयाँ सामान (SKU) थप्नुहोस्')}
              </h3>
              <button type="button" onClick={() => setShowAddSku(false)} aria-label={tx(language, 'Close add SKU dialog', 'बन्द गर्नुहोस्')} className="p-1 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            {skuError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">{skuError}</div>
            )}
            <form onSubmit={handleCreateSku} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sku-code" className="block text-xs font-medium text-slate-700 mb-1">
                    {tx(language, 'SKU Code', 'SKU कोड')}
                  </label>
                  <input id="sku-code" type="text" value={newSku} onChange={(e) => setNewSku(e.target.value)} placeholder="CARD-01" className="w-full px-3 py-2 text-xs border border-slate-300 rounded font-mono" />
                </div>
                <div>
                  <label htmlFor="sku-barcode" className="block text-xs font-medium text-slate-700 mb-1">
                    {tx(language, 'Barcode (Optional)', 'बारकोड (ऐच्छिक)')}
                  </label>
                  <input id="sku-barcode" type="text" value={newBarcode} onChange={(e) => setNewBarcode(e.target.value)} placeholder="8901491101837" className="w-full px-3 py-2 text-xs border border-slate-300 rounded font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label htmlFor="sku-name" className="block text-xs font-medium text-slate-700 mb-1">
                    {tx(language, 'Product Name', 'सामानको नाम')}
                  </label>
                  <input id="sku-name" type="text" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ilam Large Cardamom 1kg" className="w-full px-3 py-2 text-xs border border-slate-300 rounded" />
                </div>
                <div>
                  <label htmlFor="sku-unit" className="block text-xs font-medium text-slate-700 mb-1">
                    {tx(language, 'Base Unit', 'एकाइ')}
                  </label>
                  <input id="sku-unit" type="text" value={newUnit} onChange={(e) => setNewUnit(e.target.value)} placeholder="Kg / Pcs" className="w-full px-3 py-2 text-xs border border-slate-300 rounded" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sku-alt-unit" className="block text-xs font-medium text-slate-700 mb-1">
                    {tx(language, 'Alt Bulk Unit (Optional)', 'थोक एकाइ (ऐच्छिक)')}
                  </label>
                  <input id="sku-alt-unit" type="text" value={newAltUnit} onChange={(e) => setNewAltUnit(e.target.value)} placeholder="Carton / Sack" className="w-full px-3 py-2 text-xs border border-slate-300 rounded" />
                </div>
                <div>
                  <label htmlFor="sku-conv" className="block text-xs font-medium text-slate-700 mb-1">
                    {tx(language, 'Base Units per Bulk', 'प्रति थोक एकाइ संख्या')}
                  </label>
                  <input id="sku-conv" type="number" min="2" value={newConvFactor} onChange={(e) => setNewConvFactor(e.target.value)} placeholder="12" className="w-full px-3 py-2 text-xs border border-slate-300 rounded font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sku-price" className="block text-xs font-medium text-slate-700 mb-1">
                    {tx(language, 'Selling Rate / Base Unit', 'बिक्री दर / एकाइ')}
                  </label>
                  <input id="sku-price" type="number" step="0.01" value={newSellingPrice} onChange={(e) => setNewSellingPrice(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded font-mono" />
                </div>
                <div>
                  <label htmlFor="sku-reorder" className="block text-xs font-medium text-slate-700 mb-1">
                    {tx(language, 'Reorder Level', 'रिअर्डर तह')}
                  </label>
                  <input id="sku-reorder" type="number" value={newReorder} onChange={(e) => setNewReorder(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded font-mono" />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" checked={newVatExempt} onChange={(e) => setNewVatExempt(e.target.checked)} />
                {tx(language, 'VAT Exempt Agricultural / Basic Commodity', 'भ्याट छुट कृषि वा आधारभूत वस्तु')}
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAddSku(false)} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md">
                  {tx(language, 'Cancel', 'रद्द')}
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800">
                  {tx(language, 'Save SKU', 'SKU सुरक्षित गर्नुहोस्')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk CSV Import Modal for SKUs */}
      {onBulkImportSkus && (
        <CsvImportModal
          isOpen={showImportSkuCsv}
          onClose={() => setShowImportSkuCsv(false)}
          language={language}
          titleEn="Bulk Import Inventory SKUs via CSV"
          titleNe="CSV बाट एकमुष्ट सामान (SKU) आयात गर्नुहोस्"
          descriptionEn="Import multiple products with optional barcodes and opening stock. Opening Qty + Cost automatically balances GL 1300."
          descriptionNe="बारकोड र प्रारम्भिक स्टक सहित धेरै सामान एकैपटक आयात गर्नुहोस्। प्रारम्भिक स्टक र लागतले GL 1300 स्वतः सन्तुलन गर्छ।"
          sampleCsv={SAMPLE_SKU_CSV}
          sampleFilename="kosh-sample-skus.csv"
          onImportCsv={onBulkImportSkus}
        />
      )}

      {/* Stock Adjustment / Physical Count Modal */}
      {showAdjModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-labelledby="stock-adj-title">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="stock-adj-title" className="text-base font-semibold text-slate-900">
                {tx(language, 'Stock Adjustment / Physical Count', 'स्टक मिलान / भौतिक गणना')}
              </h3>
              <button type="button" onClick={() => setShowAdjModal(false)} aria-label={tx(language, 'Close stock adjustment dialog', 'बन्द गर्नुहोस्')} className="p-1 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              {tx(
                language,
                'Posts balanced adjustment vouchers between Merchandise Inventory (1300) and Shrinkage & Wastage (5060).',
                'मौज्दात खाता (१३००) र नोक्सानी/क्षति खाता (५०६०) बीच सन्तुलित भौचर प्रविष्ट गर्छ।'
              )}
            </p>
            {adjError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">{adjError}</div>
            )}
            <form onSubmit={handleConfirmAdjustment} className="space-y-3">
              <div>
                <label htmlFor="adj-sku" className="block text-xs font-medium text-slate-700 mb-1">
                  {tx(language, 'Inventory SKU', 'सामान (SKU)')}
                </label>
                <select
                  id="adj-sku"
                  value={adjItemId}
                  onChange={(e) => {
                    setAdjItemId(e.target.value);
                    setAdjBatchNo('');
                  }}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                >
                  {state.inventory.map((item) => (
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
                    onChange={(e) => setAdjDirection(e.target.value as 'ADJUSTMENT_OUT' | 'ADJUSTMENT_IN')}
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
                    onChange={(e) => setAdjQty(e.target.value)}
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
                    onChange={(e) => setAdjBatchNo(e.target.value)}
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
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder={tx(language, 'e.g. Damaged packaging / physical count variance', 'उदा. प्याकेजिङ क्षति / भौतिक गणना फरक')}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAdjModal(false)} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md">
                  {tx(language, 'Cancel', 'रद्द')}
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800">
                  {tx(language, 'Post Stock Adjustment', 'स्टक मिलान प्रविष्ट गर्नुहोस्')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ScanModal
        open={cameraScanOpen}
        onClose={() => setCameraScanOpen(false)}
        onDetected={handleCameraScan}
        language={language}
        title={tx(language, 'Scan Barcode', 'बारकोड स्क्यान गर्नुहोस्')}
        hint={tx(
          language,
          'Point the camera at the product barcode. A matching SKU is added to the cart directly.',
          'उत्पादनको बारकोडमा क्यामेरा तेर्साउनुहोस्। मिल्ने SKU सिधै कार्टमा थपिन्छ।'
        )}
      />
    </div>
  );
};
