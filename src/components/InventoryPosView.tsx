import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Plus, SlidersHorizontal, Upload } from 'lucide-react';
import { resolveActiveDateAd } from '../core/bikramSambat';
import { SAMPLE_SKU_CSV, type CsvImportSkippedRow } from '../core/csvImport';
import type { OcrScanResult } from '../core/ocrEngine';
import {
  getBusinessModeProfile,
  resolveItemPriceForParty,
  shouldHideCostFromRole,
} from '../core/customization';
import { tx } from '../core/i18n';
import { computeInventoryValuation } from '../core/inventoryEngine';
import { calculateInvoiceLines, CreateInvoiceLineInput, getGodownList, type DispatchTransferVoucherInput, type PostBomAssemblyInput, type ReceiveTransferVoucherInput } from '../core/irdEngine';
import { GuideTopicId } from '../core/navigation';
import { resolvePosHotkeys } from '../core/posHotkeys';
import { resolveQuickGridItems } from '../core/posQuickGrid';
import { usePosHotkeysListener } from './pos/usePosHotkeysListener';
import { useInventorySkuAndAdj } from '../hooks/useInventorySkuAndAdj';
import { isReadOnlyRole, StaffRole } from '../core/security';
import {
  DeliveryChallan,
  GodownKind,
  KoshLedgerState,
  Language,
  ParkedPosCart,
  Party,
  PaymentChannel,
  PosHotkeyConfig,
  PosQuickGridConfig,
  PriceTier,
  SplitPaymentBreakdown,
  StockTransferVoucher,
  TaxInvoice,
} from '../core/types';
import { CsvImportModal } from './CsvImportModal';
import { HowItWorksLink } from './HowItWorksLink';
import { InvoicePrintModal } from './invoices/InvoicePrintModal';
import { InventoryValuationBanner } from './pos/InventoryValuationBanner';
import { PosQuickBillPanel } from './pos/PosQuickBillPanel';
import { PosScanModals } from './pos/PosScanModals';
import {
  StockAlertsSection,
  StockMovementsSection,
  StockValuationSection,
} from './pos/StockTabPanels';
import { Button, SegmentedTabs } from './ui';

const CashierZReportModal = lazy(() =>
  import('./pos/CashierZReportModal').then((m) => ({ default: m.CashierZReportModal }))
);
const StockModals = lazy(() =>
  import('./pos/StockModals').then((m) => ({ default: m.StockModals }))
);
const BomAssemblyPanel = lazy(() =>
  import('./pos/BomAssemblyPanel').then((m) => ({ default: m.BomAssemblyPanel }))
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
  onPostBomAssembly?: (input: Omit<PostBomAssemblyInput, 'timestampIso'>) => void;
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
  onPostBomAssembly,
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
  const [activeTab, setActiveTab] = useState<'pos' | 'stock' | 'bom' | 'movements' | 'alerts'>(
    requestedSubTab === 'stock' || requestedSubTab === 'bom' || requestedSubTab === 'movements' || requestedSubTab === 'alerts'
      ? requestedSubTab
      : 'pos'
  );
  useEffect(() => {
    if (
      requestedSubTab === 'pos' ||
      requestedSubTab === 'stock' ||
      requestedSubTab === 'bom' ||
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

  const {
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
  } = useInventorySkuAndAdj({
    language,
    company: state.company,
    inventory: state.inventory,
    godowns,
    onAddSku,
    onPostStockAdjustment,
  });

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

  return (
    <div className="space-y-6">
      <InventoryValuationBanner
        language={language}
        valuation={valuation}
        hideCostForRole={hideCostForRole}
        onOpenStockAdjustment={() => {
          setAdjError('');
          setShowAdjModal(true);
        }}
      />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <SegmentedTabs
          value={activeTab}
          onChange={setActiveTab}
          ariaLabel={tx(language, 'Inventory and POS sections', 'मौज्दात र POS खण्डहरू')}
          items={[
            { id: 'pos', label: tx(language, 'POS Quick-Bill', 'POS छिटो बिल') },
            { id: 'stock', label: tx(language, 'Stock Valuation', 'मौज्दात मूल्याङ्कन') },
            { id: 'bom', label: tx(language, 'BOM & Assembly', 'उत्पादन (BOM)') },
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
        <StockValuationSection
          state={state}
          language={language}
          focusTarget={focusTarget}
          godowns={godowns}
          modeProfile={modeProfile}
          hideCostForRole={hideCostForRole}
          readOnlyAuditor={readOnlyAuditor}
          onOpenLookupScan={() => setLookupScanOpen(true)}
          onAddGodown={onAddGodown}
          onTransferGodown={onTransferGodown}
          onIssueTransferChallan={onIssueTransferChallan}
          onTransferChallanCreated={setTransferChallan}
          onDispatchTransferVoucher={onDispatchTransferVoucher}
          onReceiveTransferVoucher={onReceiveTransferVoucher}
          onCancelTransferVoucher={onCancelTransferVoucher}
        />
      )}

      {activeTab === 'movements' && (
        <StockMovementsSection movements={state.stockMovements} language={language} />
      )}

      {activeTab === 'bom' && (
        <Suspense fallback={<div className="p-6 text-xs text-ink-muted">{tx(language, 'Loading BOM engine...', 'BOM लोड हुँदैछ...')}</div>}>
          <BomAssemblyPanel
            state={state}
            language={language}
            godowns={godowns}
            hideCostForRole={hideCostForRole}
            readOnlyAuditor={readOnlyAuditor}
            {...(onPostBomAssembly ? { onPostBomAssembly } : {})}
          />
        </Suspense>
      )}

      {activeTab === 'alerts' && (
        <StockAlertsSection
          state={state}
          language={language}
          onOpenLookupScan={() => setLookupScanOpen(true)}
          onWriteOffBatch={onWriteOffBatch}
          onPostStockAdjustment={onPostStockAdjustment}
          onPrefillPurchase={onPrefillPurchase}
        />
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
