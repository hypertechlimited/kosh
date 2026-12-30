import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Package, Plus, SlidersHorizontal, Upload } from 'lucide-react';
import { formatBsDisplay, formatNpr, resolveActiveDateAd } from '../core/bikramSambat';
import { CsvImportSkippedRow, SAMPLE_SKU_CSV } from '../core/csvImport';
import type { OcrScanResult } from '../core/ocrEngine';
import {
  getBusinessModeProfile,
  resolveItemPriceForParty,
  sanitizeCustomFieldValues,
  shouldHideCostFromRole,
} from '../core/customization';
import { tx } from '../core/i18n';
import { computeInventoryValuation } from '../core/inventoryEngine';
import { calculateInvoiceLines, CreateInvoiceLineInput, getGodownList, getItemGodownStockMap, type DispatchTransferVoucherInput, type ReceiveTransferVoucherInput } from '../core/irdEngine';
import { parseStrictAmount } from '../core/money';
import { GuideTopicId } from '../core/navigation';
import { resolvePosHotkeys } from '../core/posHotkeys';
import { resolveQuickGridItems } from '../core/posQuickGrid';
import { usePosHotkeysListener } from './pos/usePosHotkeysListener';
import { isReadOnlyRole, StaffRole } from '../core/security';
import {
  DeliveryChallan,
  GodownKind,
  InventoryItem,
  KoshLedgerState,
  Language,
  ParkedPosCart,
  Party,
  PaymentChannel,
  PosHotkeyConfig,
  PosQuickGridConfig,
  PriceTier,
  SplitPaymentBreakdown,
  StockMovement,
  StockTransferVoucher,
  TaxInvoice,
} from '../core/types';
import { CsvImportModal } from './CsvImportModal';
import { HowItWorksLink } from './HowItWorksLink';
import { InvoicePrintModal } from './invoices/InvoicePrintModal';
import { PosQuickBillPanel } from './pos/PosQuickBillPanel';
import { ReorderExpiryPanel } from './ReorderExpiryPanel';
import { PosScanModals } from './pos/PosScanModals';
import { Button, DataTable, SegmentedTabs, Skeleton, type DataTableColumn } from './ui';

const CashierZReportModal = lazy(() =>
  import('./pos/CashierZReportModal').then((m) => ({ default: m.CashierZReportModal }))
);
const GodownsPanel = lazy(() =>
  import('./pos/GodownsPanel').then((m) => ({ default: m.GodownsPanel }))
);
const StockModals = lazy(() =>
  import('./pos/StockModals').then((m) => ({ default: m.StockModals }))
);

interface InventoryPosViewProps {
  state: KoshLedgerState;
  language?: Language;
  activeStaffRole?: StaffRole | null;
  requestedSubTab?: string;
  focusTarget?: string;
  onOpenGuide?: (topic: GuideTopicId) => void;
  onPostPosInvoice: (input: {
    dateAd: string;
    partyId: string;
    paymentMode: TaxInvoice['paymentMode'];
    paymentChannel?: PaymentChannel;
    paymentReferenceId?: string;
    splitBreakdown?: SplitPaymentBreakdown;
    lines: CreateInvoiceLineInput[];
    dispatchGodownId?: string;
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
    tierPrices?: Partial<Record<PriceTier, number>>;
    hsCode?: string;
    rackLocation?: string;
    genericName?: string;
    customFields?: Record<string, string>;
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
    godownId?: string;
  }) => void;
  onWriteOffBatch?: (input: {
    itemId: string;
    batchNo: string;
    qty: number;
    dateAd: string;
    reason?: string;
  }) => void;
  onPrefillPurchase?: (itemId: string, qty: number, supplierId?: string) => void;
  onAddGodown?: (input: {
    name: string;
    location?: string;
    code?: string;
    kind?: GodownKind;
    managerName?: string;
    phone?: string;
  }) => void;
  onTransferGodown?: (input: {
    itemId: string;
    fromGodownId: string;
    toGodownId: string;
    qty: number;
    dateAd: string;
    note?: string;
  }) => string | void;
  onIssueTransferChallan?: (input: {
    itemId: string;
    fromGodownId: string;
    toGodownId: string;
    qty: number;
    note?: string;
  }) => DeliveryChallan | void;
  onDispatchTransferVoucher?: (input: DispatchTransferVoucherInput) => StockTransferVoucher | void;
  onReceiveTransferVoucher?: (input: ReceiveTransferVoucherInput) => StockTransferVoucher | void;
  onCancelTransferVoucher?: (voucherId: string, reason?: string) => StockTransferVoucher | void;
  onSavePosQuickGrid?: (config: PosQuickGridConfig) => void;
  onSavePosHotkeys?: (config: PosHotkeyConfig) => void;
  onAddParty?: (party: Omit<Party, 'id'>) => Party;
  onSaveParkedPosCarts?: (carts: ParkedPosCart[]) => void;
  activeOperatorName?: string;
}

export const InventoryPosView: React.FC<InventoryPosViewProps> = ({
  state,
  language = 'en',
  activeStaffRole,
  requestedSubTab,
  focusTarget,
  onOpenGuide,
  onPostPosInvoice,
  onAddSku,
  onBulkImportSkus,
  onPostStockAdjustment,
  onWriteOffBatch,
  onPrefillPurchase,
  onAddGodown,
  onTransferGodown,
  onIssueTransferChallan,
  onDispatchTransferVoucher,
  onReceiveTransferVoucher,
  onCancelTransferVoucher,
  onSavePosQuickGrid,
  onSavePosHotkeys,
  onAddParty,
  onSaveParkedPosCarts,
  activeOperatorName,
}) => {
  const [transferChallan, setTransferChallan] = useState<DeliveryChallan | null>(null);
  const hideCostForRole = shouldHideCostFromRole(activeStaffRole, state.company.staffGuardrails);
  const readOnlyAuditor = isReadOnlyRole(activeStaffRole);
  const modeProfile = getBusinessModeProfile(state.company.businessMode);
  const godowns = useMemo(() => getGodownList(state), [state]);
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
  const [unknownScannedCode, setUnknownScannedCode] = useState<string | null>(null);
  const [cameraScanOpen, setCameraScanOpen] = useState(false);
  const [lookupScanOpen, setLookupScanOpen] = useState(false);
  const [stockVerifyScanOpen, setStockVerifyScanOpen] = useState(false);
  const [lookupItemId, setLookupItemId] = useState<string | null>(null);
  const [verifiedScanSummary, setVerifiedScanSummary] = useState('');
  const [productAddScanOpen, setProductAddScanOpen] = useState(false);
  const [cart, setCart] = useState<CreateInvoiceLineInput[]>([]);
  const [partyId, setPartyId] = useState(
    state.parties.find((p) => p.id === 'p_walkin')?.id ?? state.parties[0]?.id ?? ''
  );
  const [paymentMode, setPaymentMode] = useState<TaxInvoice['paymentMode']>('CASH');
  const [paymentChannel, setPaymentChannel] = useState<PaymentChannel>('FONEPAY_QR');
  const [paymentReferenceId, setPaymentReferenceId] = useState('');
  const [splitBreakdown, setSplitBreakdown] = useState<SplitPaymentBreakdown>({ cash: 0, bankQr: 0, udharo: 0 });
  const [posGodownId, setPosGodownId] = useState(godowns[0]?.id ?? '');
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
  const [newHsCode, setNewHsCode] = useState('');
  const [newRackLocation, setNewRackLocation] = useState('');
  const [newGenericName, setNewGenericName] = useState('');
  const [newWholesalePrice, setNewWholesalePrice] = useState('');
  const [newDealerPrice, setNewDealerPrice] = useState('');
  const [newMrpPrice, setNewMrpPrice] = useState('');
  const [newSkuCustomFields, setNewSkuCustomFields] = useState<Record<string, string>>({});
  const [skuError, setSkuError] = useState('');

  const [showAdjModal, setShowAdjModal] = useState(false);
  const [adjItemId, setAdjItemId] = useState(state.inventory[0]?.id ?? '');
  const [adjDirection, setAdjDirection] = useState<'ADJUSTMENT_OUT' | 'ADJUSTMENT_IN'>('ADJUSTMENT_OUT');
  const [adjQty, setAdjQty] = useState('1');
  const [adjBatchNo, setAdjBatchNo] = useState('');
  const [adjUnitCost, setAdjUnitCost] = useState('');
  const [adjGodownId, setAdjGodownId] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjError, setAdjError] = useState('');

  useEffect(() => {
    if (activeTab === 'pos') {
      const id = window.setTimeout(() => {
        if (!document.querySelector('[role="dialog"]')) {
          scanInputRef.current?.focus();
        }
      }, 60);
      return () => window.clearTimeout(id);
    }
  }, [activeTab]);

  const activeDateAd = resolveActiveDateAd(state.company.activeDateAd);
  const valuation = useMemo(
    () => computeInventoryValuation(state.inventory, activeDateAd),
    [state.inventory, activeDateAd]
  );
  const customers = useMemo(
    () => state.parties.filter((p) => p.role === 'CUSTOMER' || p.role === 'BOTH'),
    [state.parties]
  );
  const selectedParty = useMemo(
    () => customers.find((c) => c.id === partyId) ?? null,
    [customers, partyId]
  );

  const handleChangePosParty = (nextPartyId: string) => {
    setPartyId(nextPartyId);
    const nextParty = customers.find((c) => c.id === nextPartyId) ?? null;
    setCart((prev) =>
      prev.map((c) => {
        if (!c.itemId) return c;
        const item = state.inventory.find((i) => i.id === c.itemId);
        return item
          ? { ...c, unitPrice: resolveItemPriceForParty(item, nextParty, c.unit) }
          : c;
      })
    );
  };

  const filteredSkus = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    if (!q) return state.inventory;
    return state.inventory.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        (i.barcode && i.barcode.toLowerCase().includes(q)) ||
        (i.genericName && i.genericName.toLowerCase().includes(q))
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
        hsCode: item.hsCode,
        description: item.name,
        unit: item.unit,
        quantity: 1,
        unitPrice: resolveItemPriceForParty(item, selectedParty, item.unit),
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
      setUnknownScannedCode(raw.trim());
      setScanFeedback({
        type: 'error',
        text: tx(language, `No matching SKU or barcode: "${raw}"`, `मिल्ने SKU वा बारकोड भेटिएन: "${raw}"`),
      });
      return false;
    }
    setUnknownScannedCode(null);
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

  const lookupScannedCode = (raw: string): boolean => {
    const q = raw.trim().toLowerCase();
    if (!q) return false;
    const matched =
      state.inventory.find((i) => i.barcode && i.barcode.trim().toLowerCase() === q) ??
      state.inventory.find((i) => i.sku.trim().toLowerCase() === q);
    if (!matched) {
      setUnknownScannedCode(raw.trim());
      setScanFeedback({
        type: 'error',
        text: tx(language, `Lookup: no item matches "${raw}"`, `खोज: "${raw}" सँग मिल्ने सामान भेटिएन`),
      });
      return false;
    }
    setUnknownScannedCode(null);
    setLookupItemId(matched.id);
    setScanFeedback(null);
    return true;
  };

  const verifyStockInScannedCode = (raw: string): boolean => {
    const q = raw.trim().toLowerCase();
    if (!q) return false;
    const matched =
      state.inventory.find((i) => i.barcode && i.barcode.trim().toLowerCase() === q) ??
      state.inventory.find((i) => i.sku.trim().toLowerCase() === q);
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

  const lookupItem = lookupItemId ? state.inventory.find((i) => i.id === lookupItemId) ?? null : null;

  const handleParkCurrentCart = () => {
    if (!onSaveParkedPosCarts || cart.length === 0) return;
    const customerName = customers.find((c) => c.id === partyId)?.name || 'Counter';
    const nextCart: ParkedPosCart = {
      id: `park_${Date.now()}`,
      label: `${customerName.split(' ')[0]} · ${cart.length}x`,
      createdAtIso: new Date().toISOString(),
      partyId,
      paymentMode,
      ...(posGodownId ? { godownId: posGodownId } : {}),
      lines: cart.map((l) => ({ itemId: l.itemId || '', itemCode: l.itemCode, description: l.description, unit: l.unit, quantity: l.quantity, unitPrice: l.unitPrice, discountAmount: l.discountAmount, isVatExempt: Boolean(l.isVatExempt), ...(l.hsCode ? { hsCode: l.hsCode } : {}) })),
    };
    onSaveParkedPosCarts([nextCart, ...(state.parkedPosCarts ?? [])]);
    setCart([]);
    setScanFeedback({ type: 'added', text: tx(language, `Held cart "${nextCart.label}".`, `कार्ट "${nextCart.label}" होल्ड गरियो।`) });
  };

  const handleResumeParkedCart = (parked: ParkedPosCart) => {
    setPartyId(parked.partyId);
    setPaymentMode(parked.paymentMode);
    if (parked.godownId) setPosGodownId(parked.godownId);
    setCart(parked.lines.map((l) => ({ ...l })));
    onSaveParkedPosCarts?.((state.parkedPosCarts ?? []).filter((c) => c.id !== parked.id));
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
        ...(paymentMode === 'SPLIT'
          ? { paymentChannel, paymentReferenceId: paymentReferenceId.trim() || undefined, splitBreakdown }
          : paymentMode === 'BANK_QR'
            ? { paymentChannel, paymentReferenceId: paymentReferenceId.trim() || undefined }
            : { paymentChannel: paymentMode === 'CASH' ? 'CASH' : undefined }),
        lines: cart,
        ...(godowns.length > 1 && posGodownId ? { dispatchGodownId: posGodownId } : {}),
        allowCreditLimitOverride: allowOverride,
      });
      if (posted) {
        setLastPostedInvoice(posted);
        setReceiptInvoice(posted);
      }
      setCart([]);
      setPaymentReferenceId('');
      setSplitBreakdown({ cash: 0, bankQr: 0, udharo: 0 });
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

  const submitPosCheckoutRef = useRef(submitPosCheckout);
  submitPosCheckoutRef.current = submitPosCheckout;

  const quickHotkeyTiles = useMemo(
    () => resolveQuickGridItems(state, { godownId: posGodownId || godowns[0]?.id, party: selectedParty }),
    [state, posGodownId, godowns, selectedParty]
  );
  const addItemToCartRef = useRef(addItemToCart);
  addItemToCartRef.current = addItemToCart;

  const activeHotkeys = useMemo(() => resolvePosHotkeys(state.company.posHotkeys), [state.company.posHotkeys]);

  usePosHotkeysListener({
    active: activeTab === 'pos',
    hotkeys: activeHotkeys,
    quickTiles: quickHotkeyTiles,
    cartLength: cart.length,
    hasBlockingOverlay: Boolean(receiptInvoice || showPosQrModal),
    hasSearchQuery: Boolean(skuSearch),
    onAddQuickTile: (id) => addItemToCartRef.current(id),
    onFocusLookup: () => { scanInputRef.current?.focus(); scanInputRef.current?.select(); },
    onCompleteBill: () => submitPosCheckoutRef.current(false),
    onSelectPaymentMode: setPaymentMode,
    onParkCart: handleParkCurrentCart,
    onQtyStep: (d) => setCart((prev) => prev.length === 0 ? prev : prev[prev.length - 1]!.quantity + d < 1 ? prev.slice(0, -1) : prev.map((l, i) => (i === prev.length - 1 ? { ...l, quantity: l.quantity + d } : l))),
    onEscape: () => { if (showPosQrModal) setShowPosQrModal(false); else if (receiptInvoice) setReceiptInvoice(null); else if (skuSearch) setSkuSearch(''); },
  });

  const handleCreateSku = (e: React.FormEvent) => {
    e.preventDefault();
    setSkuError('');
    try {
      const tierPrices: Partial<Record<PriceTier, number>> = {};
      if (Number(newWholesalePrice) > 0) tierPrices.WHOLESALE = Number(newWholesalePrice);
      if (Number(newDealerPrice) > 0) tierPrices.DEALER = Number(newDealerPrice);
      if (Number(newMrpPrice) > 0) tierPrices.MRP = Number(newMrpPrice);
      const parsedReorder = parseStrictAmount(newReorder, { allowEmpty: true, emptyValue: 0, allowZero: true, maxDecimals: 4 });
      if (!parsedReorder.ok) {
        setSkuError(tx(language, `Reorder level: ${parsedReorder.error}`, `पुनः अर्डर तह: ${parsedReorder.error}`));
        return;
      }
      const parsedSellingPrice = parseStrictAmount(newSellingPrice, { allowEmpty: true, emptyValue: 0, allowZero: true });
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
      setNewSku(''); setNewBarcode(''); setNewName(''); setNewAltUnit('');
      setNewConvFactor(''); setNewSellingPrice(''); setNewHsCode(''); setNewRackLocation('');
      setNewGenericName(''); setNewWholesalePrice(''); setNewDealerPrice(''); setNewMrpPrice('');
      setNewSkuCustomFields({});
      setShowAddSku(false);
    } catch (err) {
      setSkuError(err instanceof Error ? err.message : tx(language, 'Invalid SKU details.', 'अमान्य SKU विवरण।'));
    }
  };

  const handleConfirmAdjustment = (e: React.FormEvent) => {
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
        dateAd: resolveActiveDateAd(state.company.activeDateAd),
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

  return (
    <div className="space-y-6">
      <section
        className="grid grid-cols-1 sm:grid-cols-3 gap-4"
        aria-label={tx(language, 'Inventory valuation metrics', 'मौज्दात मूल्याङ्कन विवरण')}
      >
        <div className="bg-surface-panel border border-border-hairline rounded-lg p-4">
          <p className="text-xs font-medium text-ink-muted">
            {tx(language, 'Inventory Asset Value (GL 1300)', 'मौज्दात सम्पत्ति मूल्य (GL 1300)')}
          </p>
          <p className="mt-1.5 text-xl font-semibold text-ink-primary font-mono tabular-nums">
            {hideCostForRole
              ? tx(language, 'Restricted (Policy)', 'सीमित (नियम)')
              : formatNpr(valuation.totalAssetValue, true, language)}
          </p>
        </div>
        <div className="bg-surface-panel border border-border-hairline rounded-lg p-4">
          <p className="text-xs font-medium text-ink-muted">
            {tx(language, 'Active SKUs & Base Units', 'सक्रिय SKU र एकाइ')}
          </p>
          <p className="mt-1.5 text-xl font-semibold text-ink-primary font-mono tabular-nums">
            {valuation.skuCount} {tx(language, 'SKUs', 'SKU')} · {valuation.totalUnits} {tx(language, 'units', 'एकाइ')}
          </p>
        </div>
        <div className="bg-surface-panel border border-border-hairline rounded-lg p-4">
          <p className="text-xs font-medium text-ink-muted">
            {tx(language, 'Reorder & FEFO Alerts', 'रिअर्डर र म्याद (FEFO) सूचना')}
          </p>
          <p
            className={`mt-1.5 text-xl font-semibold font-mono tabular-nums ${
              valuation.lowStockItems.length + valuation.expiredBatches.length > 0
                ? 'text-status-caution'
                : 'text-status-positive'
            }`}
          >
            {valuation.lowStockItems.length} {tx(language, 'low', 'कम')} ·{' '}
            {valuation.expiringSoonBatches.length + valuation.expiredBatches.length} FEFO
          </p>
        </div>
      </section>

      {(valuation.expiredBatches.length > 0 || valuation.expiringSoonBatches.length > 0) && (
        <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/35 border border-status-caution-border/60 rounded-md text-xs text-status-caution flex flex-wrap items-center justify-between gap-2">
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
            className="text-amber-950 dark:text-amber-200 underline underline-offset-2"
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
            disabled={readOnlyAuditor}
            onClick={() => {
              setAdjError('');
              setVerifiedScanSummary('');
              if (!adjItemId && state.inventory[0]) setAdjItemId(state.inventory[0].id);
              if (!adjGodownId && godowns[0]) setAdjGodownId(godowns[0].id);
              setShowAdjModal(true);
            }}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Stock Adjustment', 'स्टक मिलान')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={readOnlyAuditor}
            onClick={() => {
              setAdjError('');
              setVerifiedScanSummary('');
              setAdjDirection('ADJUSTMENT_IN');
              if (!adjGodownId && godowns[0]) setAdjGodownId(godowns[0].id);
              setStockVerifyScanOpen(true);
            }}
          >
            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Verify Stock-In', 'स्टक-इन स्क्यान')}
          </Button>
          {onBulkImportSkus && (
            <Button size="sm" variant="secondary" disabled={readOnlyAuditor} onClick={() => setShowImportSkuCsv(true)}>
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Import CSV', 'CSV आयात')}
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            disabled={readOnlyAuditor}
            onClick={() => {
              setSkuError('');
              setProductAddScanOpen(true);
            }}
          >
            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Scan to Add', 'स्क्यान गरी थप्नु')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={readOnlyAuditor}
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
            if (unknownScannedCode) setUnknownScannedCode(null);
          }}
          onBarcodeOrEnterAdd={(e) => {
            if (e.key !== 'Enter') return;
            const raw = skuSearch.trim();
            if (!raw) return;
            e.preventDefault();
            addScannedCode(raw);
          }}
          onOpenCameraScan={() => setCameraScanOpen(true)}
          onOpenLookupScan={() => setLookupScanOpen(true)}
          lookupItem={lookupItem}
          onClearLookup={() => setLookupItemId(null)}
          onAdjustLookupStock={(itemId) => {
            setAdjError('');
            setVerifiedScanSummary('');
            setAdjItemId(itemId);
            setAdjDirection('ADJUSTMENT_IN');
            setAdjQty('1');
            if (!adjGodownId && godowns[0]) setAdjGodownId(godowns[0].id);
            setShowAdjModal(true);
          }}
          scanFeedback={scanFeedback}
          unknownBarcode={unknownScannedCode}
          onQuickAddUnknownBarcode={(code) => {
            setSkuError('');
            setNewBarcode(code);
            setNewSku(code.replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase() || '');
            setUnknownScannedCode(null);
            setShowAddSku(true);
          }}
          filteredSkus={filteredSkus}
          onAddItemToCart={addItemToCart}
          cart={cart}
          onSetCart={setCart}
          cartTotals={cartTotals}
          customers={customers}
          partyId={partyId}
          onSetPartyId={handleChangePosParty}
          paymentMode={paymentMode}
          onSetPaymentMode={setPaymentMode}
          paymentChannel={paymentChannel}
          onSetPaymentChannel={setPaymentChannel}
          paymentReferenceId={paymentReferenceId}
          onSetPaymentReferenceId={setPaymentReferenceId}
          godowns={godowns}
          dispatchGodownId={posGodownId || godowns[0]?.id || ''}
          onSetDispatchGodownId={setPosGodownId}
          showPosQrModal={showPosQrModal}
          onSetShowPosQrModal={setShowPosQrModal}
          lastPostedInvoice={lastPostedInvoice}
          onOpenReceipt={setReceiptInvoice}
          onRepeatLastBill={handleRepeatLastBill}
          onOpenZReport={() => setShowZReport(true)}
          posError={posError}
          posCreditWarning={posCreditWarning}
          splitBreakdown={splitBreakdown}
          onSetSplitBreakdown={setSplitBreakdown}
          onSavePosQuickGrid={onSavePosQuickGrid}
          onSavePosHotkeys={onSavePosHotkeys}
          onAddParty={onAddParty}
          onParkCurrentCart={handleParkCurrentCart}
          onResumeParkedCart={handleResumeParkedCart}
          onDiscardParkedCart={(cid) => onSaveParkedPosCarts?.((state.parkedPosCarts ?? []).filter((c) => c.id !== cid))}
          readOnlyAuditor={readOnlyAuditor}
          onCheckout={() => submitPosCheckout(false)}
          onOverrideCheckout={() => submitPosCheckout(true)}
        />
      )}

      {activeTab === 'stock' && (
        <section
          id="stock-master-card"
          className={`bg-surface-panel border border-border-hairline rounded-lg overflow-hidden ${focusTarget === 'stock-master-card' ? 'kosh-focus-highlight' : ''}`}
        >
          <div className="px-5 py-3.5 border-b border-border-hairline flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-ink-primary">
                {tx(language, 'Weighted-Average Inventory Valuation & Batches', 'भारित औसत (Weighted Average) मौज्दात र ब्याच विवरण')}
              </h2>
            </div>
            <Button type="button" size="xs" variant="secondary" onClick={() => setLookupScanOpen(true)}>
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Scan Barcode / QR', 'बारकोड / QR स्क्यान')}
            </Button>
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
                        <p className="font-medium text-ink-primary">
                          {item.name}
                          {item.genericName && modeProfile.features.emphasizeGenericSalt
                            ? ` (${item.genericName})`
                            : ''}
                        </p>
                        <p className="text-xs font-mono text-ink-muted">
                          {item.sku}
                          {item.barcode ? ` · ${item.barcode}` : ''}
                          {item.hsCode ? ` · HS ${item.hsCode}` : ''}
                          {item.rackLocation ? ` · ${item.rackLocation}` : ''}
                          {item.altUnit && item.conversionFactor
                            ? ` · 1 ${item.altUnit} = ${item.conversionFactor} ${item.unit}`
                            : ''}
                        </p>
                        {activeLots.length > 0 && (
                          <p className="text-xs font-mono text-teal-800 dark:text-teal-400 mt-0.5">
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
                    const byGd = godowns.length > 1 ? getItemGodownStockMap(item, godowns) : null;
                    return (
                      <div>
                        <span className={isLow ? 'text-status-caution font-semibold' : 'text-ink-primary font-medium'}>
                          {item.stockQty} {item.unit}
                        </span>
                        {byGd && (
                          <div className="text-xs font-mono text-ink-muted">
                            {godowns.map((g) => `${g.name.split(' ')[0]}:${byGd[g.id] ?? 0}`).join(' · ')}
                          </div>
                        )}
                      </div>
                    );
                  },
                },
                ...(!hideCostForRole
                  ? [
                      {
                        key: 'avgCost',
                        header: tx(language, 'Avg Cost', 'औसत लागत'),
                        align: 'right' as const,
                        numeric: true,
                        cell: (item: InventoryItem) => formatNpr(item.weightedAvgCost, false, language),
                      },
                    ]
                  : []),
                {
                  key: 'sellPrice',
                  header: tx(language, 'Selling Rate', 'बिक्री दर'),
                  align: 'right',
                  numeric: true,
                  hideOnMobile: true,
                  cell: (item: InventoryItem) => formatNpr(item.sellingPrice, false, language),
                },
                ...(!hideCostForRole
                  ? [
                      {
                        key: 'val',
                        header: tx(language, 'Stock Value (NPR)', 'मौज्दात मूल्य (रु)'),
                        align: 'right' as const,
                        numeric: true,
                        cell: (item: InventoryItem) => (
                          <span className="font-semibold text-ink-primary">
                            {formatNpr(item.stockQty * item.weightedAvgCost, false, language)}
                          </span>
                        ),
                      },
                    ]
                  : []),
              ] satisfies DataTableColumn<InventoryItem>[]}
              rows={state.inventory}
              rowKey={(item) => item.id}
              caption={tx(language, 'Inventory valuation', 'मौज्दात मूल्याङ्कन')}
            />
          </div>
        </section>
      )}

      {activeTab === 'stock' && (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <GodownsPanel
            state={state}
            language={language}
            readOnlyAuditor={readOnlyAuditor}
            onAddGodown={onAddGodown}
            onTransferGodown={onTransferGodown}
            onDispatchTransferVoucher={onDispatchTransferVoucher}
            onReceiveTransferVoucher={onReceiveTransferVoucher}
            onCancelTransferVoucher={onCancelTransferVoucher}
            onIssueTransferChallan={
              onIssueTransferChallan
                ? (input) => {
                    const created = onIssueTransferChallan(input);
                    if (created) setTransferChallan(created);
                  }
                : undefined
            }
          />
        </Suspense>
      )}

      {activeTab === 'movements' && (
        <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border-hairline">
            <h2 className="text-sm font-semibold text-ink-primary">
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
                      <p className="font-medium text-ink-primary">{m.itemName}</p>
                      <p className="text-xs font-mono text-ink-muted">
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
                  cell: (m: StockMovement) => formatBsDisplay(m.dateBs, language),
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
                    <span className={m.qtyDelta < 0 ? 'text-status-critical font-medium' : 'text-status-positive font-medium'}>
                      {m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                    </span>
                  ),
                },
                {
                  key: 'cost',
                  header: tx(language, 'Total Cost (NPR)', 'कुल लागत (रु)'),
                  align: 'right',
                  numeric: true,
                  cell: (m: StockMovement) => formatNpr(m.totalCost, false, language),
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
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button type="button" size="xs" variant="secondary" onClick={() => setLookupScanOpen(true)}>
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Scan Item Barcode / QR', 'सामान बारकोड / QR स्क्यान')}
            </Button>
          </div>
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
        </div>
      )}

      {(showAddSku || showAdjModal) && (
        <Suspense fallback={null}>
          <StockModals
            language={language}
            company={state.company}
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
            newHsCode={newHsCode}
            onSetNewHsCode={setNewHsCode}
            newRackLocation={newRackLocation}
            onSetNewRackLocation={setNewRackLocation}
            newGenericName={newGenericName}
            onSetNewGenericName={setNewGenericName}
            newWholesalePrice={newWholesalePrice}
            onSetNewWholesalePrice={setNewWholesalePrice}
            newDealerPrice={newDealerPrice}
            onSetNewDealerPrice={setNewDealerPrice}
            newMrpPrice={newMrpPrice}
            onSetNewMrpPrice={setNewMrpPrice}
            newSkuCustomFields={newSkuCustomFields}
            onSetNewSkuCustomFields={setNewSkuCustomFields}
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
            adjUnitCost={adjUnitCost}
            onSetAdjUnitCost={setAdjUnitCost}
            godowns={godowns}
            adjGodownId={adjGodownId || godowns[0]?.id || ''}
            onSetAdjGodownId={setAdjGodownId}
            adjReason={adjReason}
            onSetAdjReason={setAdjReason}
            adjError={adjError}
            onSubmitAdj={handleConfirmAdjustment}
            onOpenStockVerifyScan={() => setStockVerifyScanOpen(true)}
            verifiedScanSummary={verifiedScanSummary || undefined}
          />
        </Suspense>
      )}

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

      {showZReport && (
        <Suspense fallback={null}>
          <CashierZReportModal
            open={showZReport}
            state={state}
            language={language}
            operatorName={activeOperatorName}
            onClose={() => setShowZReport(false)}
          />
        </Suspense>
      )}

      <PosScanModals
        state={state}
        language={language}
        cameraScanOpen={cameraScanOpen}
        onCloseCameraScan={() => setCameraScanOpen(false)}
        onAddScannedCode={addScannedCode}
        productAddScanOpen={productAddScanOpen}
        onCloseProductAddScan={() => setProductAddScanOpen(false)}
        onProductDetected={(raw) => {
          setNewBarcode(raw.trim());
          setNewSku((prev) => prev || raw.trim().replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase());
          setSkuError('');
          setShowAddSku(true);
        }}
        onProductOcrParsed={(result: OcrScanResult) => {
          const p = result.product;
          if (p?.barcode) setNewBarcode(p.barcode);
          if (p?.sku) setNewSku(p.sku);
          else if (p?.barcode) setNewSku(p.barcode.slice(-8));
          if (p?.name) setNewName(p.name);
          if (p?.hsCode) setNewHsCode(p.hsCode);
          if (p?.mrp) {
            setNewMrpPrice(String(p.mrp));
            setNewSellingPrice((prev) => prev || String(p.mrp));
          }
          setSkuError('');
          setShowAddSku(true);
        }}
        lookupScanOpen={lookupScanOpen}
        onCloseLookupScan={() => setLookupScanOpen(false)}
        onLookupScannedCode={lookupScannedCode}
        stockVerifyScanOpen={stockVerifyScanOpen}
        onCloseStockVerifyScan={() => setStockVerifyScanOpen(false)}
        onVerifyStockInScannedCode={verifyStockInScannedCode}
        transferChallan={transferChallan}
        onCloseTransferChallan={() => setTransferChallan(null)}
      />
    </div>
  );
};
