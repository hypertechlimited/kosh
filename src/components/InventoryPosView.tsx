import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Package, Plus, SlidersHorizontal, Upload } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { CsvImportSkippedRow, SAMPLE_SKU_CSV } from '../core/csvImport';
import { tx } from '../core/i18n';
import { computeInventoryValuation } from '../core/inventoryEngine';
import { calculateInvoiceLines, CreateInvoiceLineInput } from '../core/irdEngine';
import { GuideTopicId } from '../core/navigation';
import {
  InventoryItem,
  KoshLedgerState,
  Language,
  PaymentChannel,
  StockMovement,
  TaxInvoice,
} from '../core/types';
import { CsvImportModal } from './CsvImportModal';
import { HowItWorksLink } from './HowItWorksLink';
import { InvoicePrintModal } from './invoices/InvoicePrintModal';
import { CashierZReportModal } from './pos/CashierZReportModal';
import { PosQuickBillPanel } from './pos/PosQuickBillPanel';
import { StockModals } from './pos/StockModals';
import { ReorderExpiryPanel } from './ReorderExpiryPanel';
import { ScanModal } from './ScanModal';
import { Button, DataTable, SegmentedTabs, type DataTableColumn } from './ui';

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
    paymentChannel?: PaymentChannel;
    paymentReferenceId?: string;
    lines: CreateInvoiceLineInput[];
    allowCreditLimitOverride?: boolean;
  }) => TaxInvoice | void;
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
  onWriteOffBatch?: (input: {
    itemId: string;
    batchNo: string;
    qty: number;
    dateAd: string;
    reason?: string;
  }) => void;
  onPrefillPurchase?: (itemId: string, qty: number, supplierId?: string) => void;
  activeOperatorName?: string;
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
  onWriteOffBatch,
  onPrefillPurchase,
  activeOperatorName,
}) => {
  const [activeTab, setActiveTab] = useState<'pos' | 'stock' | 'movements' | 'alerts'>(
    requestedSubTab === 'stock' || requestedSubTab === 'movements' || requestedSubTab === 'alerts'
      ? requestedSubTab
      : 'pos'
  );
  useEffect(() => {
    if (
      requestedSubTab === 'pos' ||
      requestedSubTab === 'stock' ||
      requestedSubTab === 'movements' ||
      requestedSubTab === 'alerts'
    ) {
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
  const [paymentChannel, setPaymentChannel] = useState<PaymentChannel>('FONEPAY_QR');
  const [paymentReferenceId, setPaymentReferenceId] = useState('');
  const [showPosQrModal, setShowPosQrModal] = useState(false);
  const [receiptInvoice, setReceiptInvoice] = useState<TaxInvoice | null>(null);
  const [lastPostedInvoice, setLastPostedInvoice] = useState<TaxInvoice | null>(null);
  const [showZReport, setShowZReport] = useState(false);
  const [posError, setPosError] = useState('');
  const [posCreditWarning, setPosCreditWarning] = useState('');
  const isPanOnlyCompany = state.company.isVatRegistered === false;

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

  const [showAdjModal, setShowAdjModal] = useState(false);
  const [adjItemId, setAdjItemId] = useState(state.inventory[0]?.id ?? '');
  const [adjDirection, setAdjDirection] = useState<'ADJUSTMENT_OUT' | 'ADJUSTMENT_IN'>('ADJUSTMENT_OUT');
  const [adjQty, setAdjQty] = useState('1');
  const [adjBatchNo, setAdjBatchNo] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjError, setAdjError] = useState('');

  useEffect(() => {
    if (activeTab === 'pos') {
      const id = window.setTimeout(() => scanInputRef.current?.focus(), 60);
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
      return calculateInvoiceLines(cart, { panOnly: isPanOnlyCompany });
    } catch {
      return null;
    }
  }, [cart, isPanOnlyCompany]);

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

  const handleRepeatLastBill = () => {
    const source = lastPostedInvoice ?? state.invoices[0];
    if (!source) return;
    setPosError('');
    setPartyId(source.partyId);
    setPaymentMode(source.paymentMode);
    if (source.paymentChannel && source.paymentChannel !== 'CASH') {
      setPaymentChannel(source.paymentChannel);
    }
    setPaymentReferenceId('');
    setCart(
      source.lines.map((line) => ({
        itemId: line.itemId,
        itemCode: line.itemCode,
        description: line.description,
        unit: line.unit,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        discountAmount: line.discountAmount,
        isVatExempt: line.isVatExempt,
      }))
    );
    setScanFeedback({
      type: 'added',
      text: tx(
        language,
        `Loaded ${source.lines.length} item(s) from ${source.billNo}.`,
        `${source.billNo} बाट ${source.lines.length} सामान कार्टमा लोड गरियो।`
      ),
    });
    scanInputRef.current?.focus();
  };

  const addScannedCode = (raw: string): boolean => {
    const q = raw.trim().toLowerCase();
    if (!q) return false;
    const exactBarcode = state.inventory.find((i) => i.barcode && i.barcode.trim().toLowerCase() === q);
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
        text: tx(language, `Added ${matched.sku} · ${matched.name}`, `कार्टमा थपियो: ${matched.sku} · ${matched.name}`),
      });
      setSkuSearch('');
    }
    scanInputRef.current?.focus();
    return Boolean(added);
  };

  const submitPosCheckout = (allowOverride: boolean) => {
    setPosError('');
    setPosCreditWarning('');
    if (cart.length === 0) {
      setPosError(tx(language, 'Select at least one product to create a POS tax bill.', 'POS कर बिल बनाउन कम्तीमा एक सामग्री छान्नुहोस्।'));
      return;
    }
    try {
      const posted = onPostPosInvoice({
        dateAd: activeDateAd,
        partyId,
        paymentMode,
        ...(paymentMode === 'BANK_QR'
          ? { paymentChannel, paymentReferenceId: paymentReferenceId.trim() || undefined }
          : { paymentChannel: paymentMode === 'CASH' ? 'CASH' : undefined }),
        lines: cart,
        allowCreditLimitOverride: allowOverride,
      });
      if (posted) {
        setLastPostedInvoice(posted);
        setReceiptInvoice(posted);
      }
      setCart([]);
      setPaymentReferenceId('');
      setPosCreditWarning('');
      setScanFeedback(null);
      scanInputRef.current?.focus();
    } catch (err) {
      const msg = err instanceof Error ? err.message : tx(language, 'Unable to post POS invoice.', 'POS बीजक जारी गर्न सकिएन।');
      if (msg.startsWith('[CREDIT_LIMIT_EXCEEDED]')) {
        setPosCreditWarning(msg.replace('[CREDIT_LIMIT_EXCEEDED]', '').trim());
      } else {
        setPosError(msg);
      }
    }
  };

  useEffect(() => {
    if (activeTab !== 'pos') return;
    const onPosKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (e.key === 'F2' || (e.key === '/' && !inEditable)) {
        e.preventDefault();
        scanInputRef.current?.focus();
        scanInputRef.current?.select();
      } else if ((e.key === 'F8' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) && cart.length > 0 && !receiptInvoice) {
        e.preventDefault();
        submitPosCheckout(false);
      } else if (e.key === 'Escape') {
        if (showPosQrModal) setShowPosQrModal(false);
        else if (receiptInvoice) setReceiptInvoice(null);
        else if (skuSearch) setSkuSearch('');
      }
    };
    window.addEventListener('keydown', onPosKey);
    return () => window.removeEventListener('keydown', onPosKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, cart, receiptInvoice, showPosQrModal, skuSearch, paymentMode, paymentChannel, paymentReferenceId, partyId]);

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

  return (
    <div className="space-y-6">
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
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              setAdjError('');
              setShowAdjModal(true);
            }}
            className="text-amber-950 underline underline-offset-2"
          >
            {tx(language, 'Adjust / Write Off', 'मिलान / घटाउनुहोस्')}
          </Button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <SegmentedTabs
          value={activeTab}
          onChange={setActiveTab}
          ariaLabel={tx(language, 'Inventory and POS sections', 'मौज्दात र POS खण्डहरू')}
          items={[
            { id: 'pos', label: tx(language, 'POS Quick-Bill', 'POS छिटो बिल') },
            { id: 'stock', label: tx(language, 'Stock Valuation', 'मौज्दात मूल्याङ्कन') },
            { id: 'movements', label: tx(language, 'Stock Ledger', 'स्टक खाता') },
            { id: 'alerts', label: tx(language, 'Reorder & Expiry', 'अर्डर र म्याद') },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2">
          {onOpenGuide && (
            <HowItWorksLink
              topic={activeTab === 'pos' ? 'sales' : 'inventory'}
              language={language}
              onOpenGuide={onOpenGuide}
            />
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setAdjError('');
              if (!adjItemId && state.inventory[0]) setAdjItemId(state.inventory[0].id);
              setShowAdjModal(true);
            }}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Stock Adjustment', 'स्टक मिलान')}
          </Button>
          {onBulkImportSkus && (
            <Button size="sm" variant="secondary" onClick={() => setShowImportSkuCsv(true)}>
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Import CSV', 'CSV आयात')}
            </Button>
          )}
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              setSkuError('');
              setShowAddSku(true);
            }}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Add Product SKU', 'नयाँ सामान (SKU)')}
          </Button>
        </div>
      </div>

      {activeTab === 'pos' && (
        <PosQuickBillPanel
          state={state}
          language={language}
          focusTarget={focusTarget}
          isPanOnlyCompany={isPanOnlyCompany}
          scanInputRef={scanInputRef}
          skuSearch={skuSearch}
          onSkuSearchChange={(val) => {
            setSkuSearch(val);
            if (scanFeedback) setScanFeedback(null);
          }}
          onBarcodeOrEnterAdd={(e) => {
            if (e.key !== 'Enter') return;
            const raw = skuSearch.trim();
            if (!raw) return;
            e.preventDefault();
            addScannedCode(raw);
          }}
          onOpenCameraScan={() => setCameraScanOpen(true)}
          scanFeedback={scanFeedback}
          filteredSkus={filteredSkus}
          onAddItemToCart={addItemToCart}
          cart={cart}
          onSetCart={setCart}
          cartTotals={cartTotals}
          customers={customers}
          partyId={partyId}
          onSetPartyId={setPartyId}
          paymentMode={paymentMode}
          onSetPaymentMode={setPaymentMode}
          paymentChannel={paymentChannel}
          onSetPaymentChannel={setPaymentChannel}
          paymentReferenceId={paymentReferenceId}
          onSetPaymentReferenceId={setPaymentReferenceId}
          showPosQrModal={showPosQrModal}
          onSetShowPosQrModal={setShowPosQrModal}
          lastPostedInvoice={lastPostedInvoice}
          onOpenReceipt={setReceiptInvoice}
          onRepeatLastBill={handleRepeatLastBill}
          onOpenZReport={() => setShowZReport(true)}
          posError={posError}
          posCreditWarning={posCreditWarning}
          onCheckout={() => submitPosCheckout(false)}
          onOverrideCheckout={() => submitPosCheckout(true)}
        />
      )}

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
          <div className="p-3 sm:p-4">
            <DataTable
              columns={[
                {
                  key: 'item',
                  header: tx(language, 'Product & SKU', 'सामान र SKU'),
                  primary: true,
                  cell: (item: InventoryItem) => {
                    const activeLots = item.batches?.filter((b) => b.qty > 0) ?? [];
                    return (
                      <div>
                        <p className="font-medium text-slate-900">{item.name}</p>
                        <p className="text-xs font-mono text-slate-500">
                          {item.sku}{item.barcode ? ` · ${item.barcode}` : ''}
                          {item.altUnit && item.conversionFactor
                            ? ` · 1 ${item.altUnit} = ${item.conversionFactor} ${item.unit}`
                            : ''}
                        </p>
                        {activeLots.length > 0 && (
                          <p className="text-xs font-mono text-teal-800 mt-0.5">
                            FEFO: {activeLots.map((b) => `${b.batchNo} (${b.qty}, exp ${b.expiryDateAd ?? 'N/A'})`).join(' · ')}
                          </p>
                        )}
                      </div>
                    );
                  },
                },
                {
                  key: 'vat',
                  header: tx(language, 'VAT', 'भ्याट'),
                  hideOnMobile: true,
                  muted: true,
                  cell: (item: InventoryItem) => (item.isVatExempt ? tx(language, 'Exempt', 'छुट') : '13%'),
                },
                {
                  key: 'qty',
                  header: tx(language, 'Stock Qty', 'मौज्दात'),
                  align: 'right',
                  numeric: true,
                  cell: (item: InventoryItem) => {
                    const isLow = item.stockQty <= item.reorderLevel;
                    return (
                      <span className={isLow ? 'text-amber-700 font-semibold' : 'text-slate-900 font-medium'}>
                        {item.stockQty} {item.unit}
                      </span>
                    );
                  },
                },
                {
                  key: 'avgCost',
                  header: tx(language, 'Avg Cost', 'औसत लागत'),
                  align: 'right',
                  numeric: true,
                  cell: (item: InventoryItem) => formatNpr(item.weightedAvgCost, false),
                },
                {
                  key: 'sellPrice',
                  header: tx(language, 'Selling Rate', 'बिक्री दर'),
                  align: 'right',
                  numeric: true,
                  hideOnMobile: true,
                  cell: (item: InventoryItem) => formatNpr(item.sellingPrice, false),
                },
                {
                  key: 'val',
                  header: tx(language, 'Stock Value (NPR)', 'मौज्दात मूल्य (रू)'),
                  align: 'right',
                  numeric: true,
                  cell: (item: InventoryItem) => (
                    <span className="font-semibold text-slate-900">
                      {formatNpr(item.stockQty * item.weightedAvgCost, false)}
                    </span>
                  ),
                },
              ] satisfies DataTableColumn<InventoryItem>[]}
              rows={state.inventory}
              rowKey={(item) => item.id}
              caption={tx(language, 'Inventory valuation', 'मौज्दात मूल्याङ्कन')}
            />
          </div>
        </section>
      )}

      {activeTab === 'movements' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              {tx(language, 'Chronological Stock Movements', 'क्रमानुसार स्टक आगत-निर्गत विवरण')}
            </h2>
          </div>
          <div className="p-3 sm:p-4">
            <DataTable
              columns={[
                {
                  key: 'item',
                  header: tx(language, 'SKU & Product', 'SKU र सामान'),
                  primary: true,
                  cell: (m: StockMovement) => (
                    <div>
                      <p className="font-medium text-slate-900">{m.itemName}</p>
                      <p className="text-xs font-mono text-slate-500">
                        {m.sku} · {m.referenceNo}
                        {m.batchNo ? ` · ${m.batchNo}` : ''}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'date',
                  header: tx(language, 'Date (BS)', 'मिति (बि.सं.)'),
                  muted: true,
                  cell: (m: StockMovement) => formatBsDisplay(m.dateBs),
                },
                {
                  key: 'type',
                  header: tx(language, 'Type', 'प्रकार'),
                  hideOnMobile: true,
                  muted: true,
                  cell: (m: StockMovement) => <span className="font-mono">{m.movementType}</span>,
                },
                {
                  key: 'delta',
                  header: tx(language, 'Qty Delta', 'परिमाण फरक'),
                  align: 'right',
                  numeric: true,
                  cell: (m: StockMovement) => (
                    <span className={m.qtyDelta < 0 ? 'text-rose-700 font-medium' : 'text-emerald-700 font-medium'}>
                      {m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                    </span>
                  ),
                },
                {
                  key: 'cost',
                  header: tx(language, 'Total Cost (NPR)', 'कुल लागत (रू)'),
                  align: 'right',
                  numeric: true,
                  cell: (m: StockMovement) => formatNpr(m.totalCost, false),
                },
              ] satisfies DataTableColumn<StockMovement>[]}
              rows={state.stockMovements}
              rowKey={(m) => m.id}
              caption={tx(language, 'Stock movement ledger', 'स्टक खाता')}
              size="xs"
            />
          </div>
        </section>
      )}

      {activeTab === 'alerts' && (
        <ReorderExpiryPanel
          state={state}
          language={language}
          onWriteOffBatch={(input) => {
            if (onWriteOffBatch) {
              onWriteOffBatch(input);
            } else {
              onPostStockAdjustment({
                itemId: input.itemId,
                direction: 'ADJUSTMENT_OUT',
                qty: input.qty,
                dateAd: input.dateAd,
                batchNo: input.batchNo,
                reasonDetail: input.reason || `Expired batch write-off (${input.batchNo})`,
              });
            }
          }}
          onPrefillPurchase={onPrefillPurchase}
        />
      )}

      <StockModals
        language={language}
        inventory={state.inventory}
        showAddSku={showAddSku}
        onCloseAddSku={() => setShowAddSku(false)}
        newSku={newSku}
        onSetNewSku={setNewSku}
        newBarcode={newBarcode}
        onSetNewBarcode={setNewBarcode}
        newName={newName}
        onSetNewName={setNewName}
        newUnit={newUnit}
        onSetNewUnit={setNewUnit}
        newAltUnit={newAltUnit}
        onSetNewAltUnit={setNewAltUnit}
        newConvFactor={newConvFactor}
        onSetNewConvFactor={setNewConvFactor}
        newSellingPrice={newSellingPrice}
        onSetNewSellingPrice={setNewSellingPrice}
        newReorder={newReorder}
        onSetNewReorder={setNewReorder}
        newVatExempt={newVatExempt}
        onSetNewVatExempt={setNewVatExempt}
        skuError={skuError}
        onSubmitSku={handleCreateSku}
        showAdjModal={showAdjModal}
        onCloseAdjModal={() => setShowAdjModal(false)}
        adjItemId={adjItemId}
        onSetAdjItemId={setAdjItemId}
        adjDirection={adjDirection}
        onSetAdjDirection={setAdjDirection}
        adjQty={adjQty}
        onSetAdjQty={setAdjQty}
        adjBatchNo={adjBatchNo}
        onSetAdjBatchNo={setAdjBatchNo}
        adjReason={adjReason}
        onSetAdjReason={setAdjReason}
        adjError={adjError}
        onSubmitAdj={handleConfirmAdjustment}
      />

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

      <InvoicePrintModal
        invoice={receiptInvoice}
        company={state.company}
        state={state}
        customerPhone={state.parties.find((p) => p.id === receiptInvoice?.partyId)?.phone}
        language={language}
        defaultFormat={state.company.defaultPrintFormat ?? '80mm'}
        onClose={() => setReceiptInvoice(null)}
      />

      <CashierZReportModal
        open={showZReport}
        state={state}
        language={language}
        operatorName={activeOperatorName}
        onClose={() => setShowZReport(false)}
      />

      <ScanModal
        open={cameraScanOpen}
        onClose={() => setCameraScanOpen(false)}
        onDetected={addScannedCode}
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
