import type React from 'react';
import { lazy, Suspense, useState } from 'react';
import { Camera, Check, Copy, FlaskConical, MessageCircle, Printer, QrCode, RotateCcw, ScanBarcode, Search, ShoppingBag, Trash2, UserPlus, X } from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import { buildSignedBillSummaryUrl } from '../../core/billSummaryLink';
import { getBusinessModeProfile, resolveItemPriceForParty } from '../../core/customization';
import { tx } from '../../core/i18n';
import type { CreateInvoiceLineInput } from '../../core/irdEngine';
import { getPaymentChannelMeta, isDigitalWalletQrChannel, PAYMENT_CHANNELS } from '../../core/paymentsEngine';
import { fromPaisa, parseStrictAmount, toPaisa } from '../../core/money';
import { buildInvoiceShareMessage, buildWhatsAppShareUrl } from '../../core/shareTemplates';
import type {
  GodownDefinition,
  InventoryItem,
  KoshLedgerState,
  Language,
  MerchantQrChannel,
  ParkedPosCart,
  Party,
  PaymentChannel,
  PosHotkeyConfig,
  PosQuickGridConfig,
  SplitPaymentBreakdown,
  TaxInvoice,
} from '../../core/types';
import { DynamicPaymentQr } from '../DynamicPaymentQr';
import { QuickCreatePartyModal } from '../shared/QuickCreatePartyModal';
import { Button, Modal, SelectField, TextField } from '../ui';
import { PosHotkeysBar } from './PosHotkeysBar';
import { PosQuickGridPanel } from './PosQuickGridPanel';

const QrSandboxSimulator = lazy(() =>
  import('./QrSandboxSimulator').then((m) => ({ default: m.QrSandboxSimulator }))
);

export interface PosQuickBillPanelProps {
  state: KoshLedgerState;
  language: Language;
  focusTarget?: string;
  isPanOnlyCompany: boolean;
  scanInputRef: React.RefObject<HTMLInputElement | null>;
  skuSearch: string;
  onSkuSearchChange: (val: string) => void;
  onBarcodeOrEnterAdd: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onOpenCameraScan: () => void;
  onOpenLookupScan?: (() => void) | undefined;
  lookupItem?: InventoryItem | null | undefined;
  onClearLookup?: (() => void) | undefined;
  onAdjustLookupStock?: ((itemId: string) => void) | undefined;
  scanFeedback: { type: 'added' | 'error'; text: string } | null;
  unknownBarcode?: string | null;
  onQuickAddUnknownBarcode?: (code: string) => void;
  filteredSkus: InventoryItem[];
  onAddItemToCart: (itemId: string) => void;
  cart: CreateInvoiceLineInput[];
  onSetCart: (next: CreateInvoiceLineInput[]) => void;
  cartTotals: {
    taxableAmount: number;
    nonTaxableAmount: number;
    vatAmount: number;
    totalAmount: number;
  } | null;
  customers: Party[];
  partyId: string;
  onSetPartyId: (id: string) => void;
  paymentMode: TaxInvoice['paymentMode'];
  onSetPaymentMode: (mode: TaxInvoice['paymentMode']) => void;
  paymentChannel: PaymentChannel;
  onSetPaymentChannel: (ch: PaymentChannel) => void;
  paymentReferenceId: string;
  onSetPaymentReferenceId: (ref: string) => void;
  godowns?: GodownDefinition[];
  dispatchGodownId?: string;
  onSetDispatchGodownId?: (id: string) => void;
  showPosQrModal: boolean;
  onSetShowPosQrModal: (open: boolean) => void;
  lastPostedInvoice: TaxInvoice | null;
  onOpenReceipt: (inv: TaxInvoice) => void;
  onRepeatLastBill: () => void;
  onOpenZReport: () => void;
  posError: string;
  posCreditWarning: string;
  splitBreakdown?: SplitPaymentBreakdown;
  onSetSplitBreakdown?: (next: SplitPaymentBreakdown) => void;
  onSavePosQuickGrid?: (config: PosQuickGridConfig) => void;
  onSavePosHotkeys?: ((config: PosHotkeyConfig) => void) | undefined;
  onAddParty?: ((party: Omit<Party, 'id'>) => Party) | undefined;
  onParkCurrentCart?: () => void;
  onResumeParkedCart?: (cart: ParkedPosCart) => void;
  onDiscardParkedCart?: (cartId: string) => void;
  readOnlyAuditor?: boolean;
  onCheckout: () => void;
  onOverrideCheckout: () => void;
}

export function PosQuickBillPanel({
  state,
  language,
  focusTarget,
  isPanOnlyCompany,
  scanInputRef,
  skuSearch,
  onSkuSearchChange,
  onBarcodeOrEnterAdd,
  onOpenCameraScan,
  onOpenLookupScan,
  lookupItem,
  onClearLookup,
  onAdjustLookupStock,
  scanFeedback,
  unknownBarcode,
  onQuickAddUnknownBarcode,
  filteredSkus,
  onAddItemToCart,
  cart,
  onSetCart,
  cartTotals,
  customers,
  partyId,
  onSetPartyId,
  paymentMode,
  onSetPaymentMode,
  paymentChannel,
  onSetPaymentChannel,
  paymentReferenceId,
  onSetPaymentReferenceId,
  godowns = [],
  dispatchGodownId = '',
  onSetDispatchGodownId,
  showPosQrModal,
  onSetShowPosQrModal,
  lastPostedInvoice,
  onOpenReceipt,
  onRepeatLastBill,
  onOpenZReport,
  posError,
  posCreditWarning,
  splitBreakdown,
  onSetSplitBreakdown,
  onSavePosQuickGrid,
  onSavePosHotkeys,
  onAddParty,
  onParkCurrentCart,
  onResumeParkedCart,
  onDiscardParkedCart,
  readOnlyAuditor = false,
  onCheckout,
  onOverrideCheckout,
}: PosQuickBillPanelProps) {
  const hasLastBill = Boolean(lastPostedInvoice ?? state.invoices[0]);
  const selectedParty = customers.find((c) => c.id === partyId) ?? null;
  const modeProfile = getBusinessModeProfile(state.company.businessMode);
  const [showQrSandbox, setShowQrSandbox] = useState(false);
  const [copiedLastLink, setCopiedLastLink] = useState(false);
  const [quickAddCustomerOpen, setQuickAddCustomerOpen] = useState(false);

  const lastBillParty = lastPostedInvoice
    ? state.parties.find((p) => p.id === lastPostedInvoice.partyId)
    : undefined;
  const lastBillShareUrl = lastPostedInvoice
    ? buildSignedBillSummaryUrl(state.company, lastPostedInvoice)
    : '';
  const lastBillWaHref = lastPostedInvoice
    ? buildWhatsAppShareUrl(
        lastBillParty?.phone,
        buildInvoiceShareMessage(state, lastPostedInvoice, language, {
          billSummaryUrl: lastBillShareUrl,
        })
      )
    : '';

  const splitTotal = splitBreakdown
    ? fromPaisa(
        toPaisa(splitBreakdown.cash) +
          toPaisa(splitBreakdown.bankQr) +
          toPaisa(splitBreakdown.udharo)
      )
    : 0;
  const splitDelta = cartTotals
    ? fromPaisa(toPaisa(cartTotals.totalAmount) - toPaisa(splitTotal))
    : 0;

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-surface-panel border border-border-hairline rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink-primary">
                {tx(language, 'Scan Barcode or Tap Product for POS Bill', 'बारकोड स्क्यान वा सामान छानेर POS बिल बनाउनुहोस्')}
              </h2>
              <p className="text-xs text-ink-muted">
                {tx(
                  language,
                  isPanOnlyCompany
                    ? 'Shortcuts: F2 / / scan · Enter add · F8 / Ctrl+Enter bill · PAN-only 0% VAT mode active.'
                    : 'Shortcuts: F2 / / scan · Enter add · F8 / Ctrl+Enter bill · Enforces FEFO & 13% VAT.',
                  isPanOnlyCompany
                    ? 'सर्टकट: F2 स्क्यान · Enter थप्नु · F8 बिल · पान-मात्र ०% भ्याट सक्रिय।'
                    : 'सर्टकट: F2 स्क्यान · Enter थप्नु · F8 बिल · FEFO र १३% भ्याट लागू हुन्छ।'
                )}
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <ScanBarcode
                className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none z-10"
                aria-hidden="true"
              />
              <TextField
                ref={scanInputRef}
                id="pos-barcode-search"
                label={tx(language, 'Scan barcode or filter POS items', 'बारकोड स्क्यान वा सामान खोज्नुहोस्')}
                hideLabel
                data-kosh-search="true"
                type="text"
                inputMode="search"
                value={skuSearch}
                onChange={(e) => onSkuSearchChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === '/' && !skuSearch) {
                    e.preventDefault();
                    return;
                  }
                  onBarcodeOrEnterAdd(e);
                }}
                placeholder={tx(language, 'Scan barcode / SKU + Enter...', 'बारकोड / SKU स्क्यान + Enter...')}
                className="min-h-10 pl-9 pr-11 py-2 text-xs"
              />
              <button
                type="button"
                onClick={onOpenCameraScan}
                aria-label={tx(language, 'Scan with camera', 'क्यामेराले स्क्यान गर्नुहोस्')}
                className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-8 h-8 rounded-md text-ink-secondary hover:bg-surface-muted hover:text-ink-primary transition-colors duration-(--duration-fast)"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            {onOpenLookupScan && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={onOpenLookupScan}
                className="shrink-0"
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Lookup', 'जाँच')}
              </Button>
            )}
          </div>

          {lookupItem && (
            <div className="p-3.5 rounded-md border border-border-strong bg-surface-muted/60 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-ink-muted">
                    {lookupItem.sku}
                    {lookupItem.barcode ? ` · ${lookupItem.barcode}` : ''}
                    {lookupItem.rackLocation ? ` · ${tx(language, 'Rack', 'र्‍याक')} ${lookupItem.rackLocation}` : ''}
                  </p>
                  <p className="text-sm font-semibold text-ink-primary mt-0.5">{lookupItem.name}</p>
                </div>
                {onClearLookup && (
                  <button
                    type="button"
                    onClick={onClearLookup}
                    aria-label={tx(language, 'Dismiss lookup', 'बन्द गर्नुहोस्')}
                    className="inline-flex items-center justify-center w-7 h-7 rounded text-ink-muted hover:text-ink-primary hover:bg-surface-panel"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-border-hairline font-mono tabular-nums">
                <div>
                  <p className="text-ink-muted font-sans">{tx(language, 'Retail Rate', 'खुद्रा दर')}</p>
                  <p className="font-semibold text-ink-primary">{formatNpr(lookupItem.sellingPrice, true, language)}</p>
                </div>
                <div>
                  <p className="text-ink-muted font-sans">{tx(language, 'In Stock', 'मौज्दात')}</p>
                  <p className={`font-semibold ${lookupItem.stockQty <= lookupItem.reorderLevel ? 'text-status-caution' : 'text-ink-primary'}`}>
                    {lookupItem.stockQty} {lookupItem.unit}
                  </p>
                </div>
                <div>
                  <p className="text-ink-muted font-sans">{tx(language, 'Avg Cost', 'औसत लागत')}</p>
                  <p className="text-ink-primary">{formatNpr(lookupItem.weightedAvgCost, true, language)}</p>
                </div>
                <div>
                  <p className="text-ink-muted font-sans">{tx(language, 'Tax', 'कर')}</p>
                  <p className="text-ink-primary">
                    {isPanOnlyCompany ? 'PAN 0%' : lookupItem.isVatExempt ? tx(language, 'Exempt', 'छुट') : '13% VAT'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  type="button"
                  size="xs"
                  variant="primary"
                  disabled={lookupItem.stockQty <= 0}
                  onClick={() => onAddItemToCart(lookupItem.id)}
                >
                  <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Add to Bill', 'बिलमा थप्नुहोस्')}
                </Button>
                {onAdjustLookupStock && (
                  <Button
                    type="button"
                    size="xs"
                    variant="secondary"
                    onClick={() => onAdjustLookupStock(lookupItem.id)}
                  >
                    {tx(language, 'Verify Stock-In', 'स्टक-इन मिलान')}
                  </Button>
                )}
              </div>
            </div>
          )}

          {scanFeedback && (
            <div
              className={`px-3 py-2 rounded text-xs border flex flex-wrap items-center justify-between gap-2 ${
                scanFeedback.type === 'added'
                  ? 'bg-status-positive-soft border-status-positive-border text-status-positive'
                  : 'bg-status-critical-soft border-status-critical-border text-status-critical'
              }`}
            >
              <span>{scanFeedback.text}</span>
              {unknownBarcode && onQuickAddUnknownBarcode && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => onQuickAddUnknownBarcode(unknownBarcode)}
                >
                  {tx(language, 'Add This Product', 'यो सामान थप्नुहोस्')}
                </Button>
              )}
            </div>
          )}

          <PosQuickGridPanel
            state={state}
            language={language}
            selectedParty={selectedParty}
            dispatchGodownId={dispatchGodownId}
            readOnlyAuditor={readOnlyAuditor}
            hasCartItems={cart.length > 0}
            onAddItemToCart={onAddItemToCart}
            onSavePosQuickGrid={onSavePosQuickGrid}
            onParkCurrentCart={onParkCurrentCart}
            onResumeParkedCart={onResumeParkedCart}
            onDiscardParkedCart={onDiscardParkedCart}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredSkus.map((item) => {
              const isLow = item.stockQty <= item.reorderLevel;
              const effectiveRate = resolveItemPriceForParty(item, selectedParty, item.unit);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onAddItemToCart(item.id)}
                  disabled={item.stockQty <= 0}
                  className="text-left p-3.5 border border-border-hairline rounded-md hover:border-teal-600 dark:hover:border-teal-500 hover:bg-teal-50/30 dark:hover:bg-teal-950/30 disabled:opacity-50 transition-colors duration-(--duration-fast)"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-xs text-ink-muted">
                      {item.sku}
                      {item.barcode ? ` · ${item.barcode}` : ''}
                      {modeProfile.features.emphasizeRackLocation && item.rackLocation ? ` · ${item.rackLocation}` : ''}
                    </span>
                    <span className={`font-mono text-xs font-medium ${isLow ? 'text-status-caution' : 'text-ink-secondary'}`}>
                      {item.stockQty} {item.unit}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-semibold text-ink-primary line-clamp-1">{item.name}</p>
                  {modeProfile.features.emphasizeGenericSalt && item.genericName && (
                    <p className="text-xs text-teal-800 dark:text-teal-300 line-clamp-1">{item.genericName}</p>
                  )}
                  <div className="mt-1.5 flex items-center justify-between text-xs">
                    <span className="font-mono tabular-nums font-medium text-teal-800 dark:text-teal-300">
                      {formatNpr(effectiveRate, true, language)} / {item.unit}
                    </span>
                    <span className="text-xs text-ink-muted">
                      {item.altUnit
                        ? `1 ${item.altUnit} = ${item.conversionFactor} ${item.unit}`
                        : isPanOnlyCompany
                          ? tx(language, 'PAN (0% VAT)', 'पान (०% भ्याट)')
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
          className={`lg:col-span-5 bg-surface-panel border border-border-hairline rounded-lg p-5 space-y-4 ${focusTarget === 'pos-cart-card' ? 'kosh-focus-highlight' : ''}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-hairline pb-3">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-ink-primary">
                {tx(language, 'POS Counter Cart', 'POS काउन्टर कार्ट')}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {hasLastBill && (
                <Button
                  size="xs"
                  variant="subtle"
                  onClick={onRepeatLastBill}
                  title={tx(language, 'Load items from last invoice into cart', 'अघिल्लो बिलका सामान कार्टमा लोड गर्नुहोस्')}
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  {tx(language, 'Repeat Last', 'अघिल्लो')}
                </Button>
              )}
              <Button size="xs" variant="secondary" onClick={onOpenZReport}>
                <Printer className="w-3 h-3" aria-hidden="true" />
                {tx(language, 'Z-Report', 'Z-रिपोर्ट')}
              </Button>
              {lastPostedInvoice && (
                <Button size="xs" variant="ghost" onClick={() => onOpenReceipt(lastPostedInvoice)}>
                  <Printer className="w-3 h-3 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                  {tx(language, 'Receipt', 'रसिद')}
                </Button>
              )}
              {cart.length > 0 && (
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => onSetCart([])}
                  className="text-ink-muted hover:text-rose-700 dark:hover:text-rose-400"
                >
                  {tx(language, 'Clear', 'खाली गर्नुहोस्')}
                </Button>
              )}
            </div>
          </div>

          {posError && (
            <div className="p-2.5 text-xs text-status-critical bg-status-critical-soft border border-status-critical-border rounded">
              {posError}
            </div>
          )}
          {posCreditWarning && (
            <div className="p-3 text-xs text-amber-950 dark:text-amber-200 bg-status-caution-soft border border-amber-300 dark:border-amber-800 rounded space-y-2">
              <p className="font-semibold">{tx(language, 'Credit Limit Exceeded', 'उधारो सीमा नाघ्यो')}</p>
              <p>{posCreditWarning}</p>
              <Button size="xs" variant="danger" onClick={onOverrideCheckout}>
                {tx(language, 'Override Credit Limit & Bill', 'सीमा नाघेर पनि बिल काट्नुहोस्')}
              </Button>
            </div>
          )}

          <PosHotkeysBar
            language={language}
            savedHotkeys={state.company.posHotkeys}
            paymentMode={paymentMode}
            hasCartItems={cart.length > 0}
            onFocusLookup={() => {
              scanInputRef.current?.focus();
              scanInputRef.current?.select();
            }}
            onQtyStep={(delta) => {
              if (cart.length === 0) return;
              const idx = cart.length - 1;
              const nextQty = cart[idx]!.quantity + delta;
              if (nextQty < 1) {
                onSetCart(cart.filter((_, i) => i !== idx));
              } else {
                const next = [...cart];
                next[idx] = { ...next[idx]!, quantity: nextQty };
                onSetCart(next);
              }
            }}
            onSelectPaymentMode={onSetPaymentMode}
            onParkCart={onParkCurrentCart}
            onSaveHotkeys={onSavePosHotkeys}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="pos-party" className="text-xs font-medium text-ink-secondary">
                  {tx(language, 'Customer', 'ग्राहक')}
                </label>
                {onAddParty && !readOnlyAuditor && (
                  <button
                    type="button"
                    onClick={() => setQuickAddCustomerOpen(true)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    <UserPlus className="w-3 h-3" aria-hidden="true" />
                    {tx(language, 'New', 'नयाँ')}
                  </button>
                )}
              </div>
              <SelectField
                id="pos-party"
                label={tx(language, 'Customer', 'ग्राहक')}
                hideLabel
                value={partyId}
                onChange={(e) => onSetPartyId(e.target.value)}
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </SelectField>
            </div>
            <SelectField
              id="pos-mode"
              label={tx(language, 'Payment Mode', 'भुक्तानी माध्यम')}
              value={paymentMode}
              onChange={(e) => onSetPaymentMode(e.target.value as TaxInvoice['paymentMode'])}
            >
              <option value="CASH">{tx(language, 'Cash', 'नगद')}</option>
              <option value="BANK_QR">{tx(language, 'QR / Wallet / Bank', 'QR / वालेट / बैंक')}</option>
              <option value="UDHARO_CREDIT">{tx(language, 'Udharo Credit', 'उधारो')}</option>
              <option value="SPLIT">{tx(language, 'Split Tender (Cash+QR+Udharo)', 'मिश्रित भुक्तानी')}</option>
            </SelectField>
          </div>

          {godowns.length > 1 && onSetDispatchGodownId && (
            <SelectField
              id="pos-godown"
              label={tx(language, 'Dispatch Godown / Store', 'सामान निकासा गोदाम / पसल')}
              value={dispatchGodownId}
              onChange={(e) => onSetDispatchGodownId(e.target.value)}
            >
              {godowns.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </SelectField>
          )}

          {isPanOnlyCompany && (
            <div className="px-3 py-1.5 text-xs bg-status-caution-soft border border-status-caution-border rounded text-status-caution">
              {tx(language, 'PAN-Only Mode: 0% VAT · prints as ORIGINAL PAN INVOICE', 'पान-मात्र मोड: ०% भ्याट लाग्नेछ')}
            </div>
          )}

          {(paymentMode === 'BANK_QR' || paymentMode === 'SPLIT') && (
            <div className="p-2.5 bg-surface-muted border border-border-hairline rounded-md space-y-2">
              {paymentMode === 'SPLIT' && splitBreakdown && onSetSplitBreakdown && (
                <div className="grid grid-cols-3 gap-2 pb-1 border-b border-border-hairline">
                  <TextField
                    id="pos-split-cash"
                    type="number"
                    min="0"
                    step="0.01"
                    label={tx(language, 'Cash (NPR)', 'नगद (रु)')}
                    value={splitBreakdown.cash}
                    onChange={(e) =>
                      onSetSplitBreakdown({
                        ...splitBreakdown,
                        cash: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="min-h-9 px-2 py-1 text-xs font-mono tabular-nums"
                  />
                  <TextField
                    id="pos-split-qr"
                    type="number"
                    min="0"
                    step="0.01"
                    label={tx(language, 'Bank / QR (NPR)', 'बैंक / QR (रु)')}
                    value={splitBreakdown.bankQr}
                    onChange={(e) =>
                      onSetSplitBreakdown({
                        ...splitBreakdown,
                        bankQr: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="min-h-9 px-2 py-1 text-xs font-mono tabular-nums"
                  />
                  <TextField
                    id="pos-split-credit"
                    type="number"
                    min="0"
                    step="0.01"
                    label={tx(language, 'Udharo (NPR)', 'उधारो (रु)')}
                    value={splitBreakdown.udharo}
                    onChange={(e) =>
                      onSetSplitBreakdown({
                        ...splitBreakdown,
                        udharo: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="min-h-9 px-2 py-1 text-xs font-mono tabular-nums"
                  />
                  {cartTotals && Math.abs(splitDelta) > 0.01 && (
                    <p className="col-span-3 text-xs text-status-caution font-mono">
                      {tx(language, 'Split remaining to match total:', 'मिलाउन बाँकी रकम:')}{' '}
                      {formatNpr(splitDelta, true, language)}
                    </p>
                  )}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <SelectField
                  id="pos-channel"
                  label={tx(language, 'Sub-Channel', 'भुक्तानी च्यानल')}
                  value={paymentChannel}
                  onChange={(e) => onSetPaymentChannel(e.target.value as PaymentChannel)}
                >
                  {PAYMENT_CHANNELS.filter((c) => c.settlementAccountCode === '1020').map((c) => (
                    <option key={c.code} value={c.code}>
                      {language === 'ne' ? c.labelNe : c.labelEn}
                    </option>
                  ))}
                </SelectField>
                <TextField
                  id="pos-prn"
                  type="text"
                  label={tx(language, 'PRN / Txn ID', 'PRN / कारोबार नं.')}
                  value={paymentReferenceId}
                  onChange={(e) => onSetPaymentReferenceId(e.target.value)}
                  placeholder={getPaymentChannelMeta(paymentChannel).referencePlaceholder || 'Ref ID'}
                  className="font-mono"
                />
              </div>
              {(state.company.merchantQrImages?.[paymentChannel as MerchantQrChannel] ||
                state.company.merchantEmvCoPayloads?.[paymentChannel as MerchantQrChannel]) && (
                <Button
                  size="sm"
                  variant="subtle"
                  onClick={() => onSetShowPosQrModal(true)}
                  className="w-full"
                >
                  <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Show Merchant QR to Customer', 'ग्राहकलाई मर्चेन्ट QR देखाउनुहोस्')}
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setShowQrSandbox(true)}
                className="w-full"
              >
                <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Simulate QR (Sandbox)', 'QR सिमुलेसन (स्यान्डबक्स)')}
              </Button>
              {state.company.useWalletClearingAccount && isDigitalWalletQrChannel(paymentChannel) && (
                <p className="text-xs text-ink-muted">
                  {tx(
                    language,
                    'Posts to Wallet Clearing (GL 1025) until settled in Bank & QR Recon.',
                    'बैंक तथा QR मिलान नहुँदासम्म वालेट क्लियरिङ (GL 1025) मा राखिन्छ।'
                  )}
                </p>
              )}
            </div>
          )}

          {cart.length === 0 ? (
            <div className="py-8 text-center text-xs text-ink-muted border border-dashed border-border-hairline rounded-md">
              {tx(
                language,
                'Scan a barcode or select products from the left to build an IRD POS Tax Invoice.',
                'छिटो IRD POS कर बीजक बनाउन बारकोड स्क्यान गर्नुहोस् वा बायाँबाट सामान छान्नुहोस्।'
              )}
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto divide-y divide-border-hairline">
              {cart.map((line, idx) => {
                const invItem = state.inventory.find((i) => i.id === line.itemId);
                const factor =
                  invItem?.altUnit && invItem.conversionFactor && line.unit === invItem.altUnit
                    ? invItem.conversionFactor
                    : 1;
                const overStock = invItem ? line.quantity * factor > invItem.stockQty : false;
                return (
                  <div key={line.itemCode} className="pt-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink-primary truncate">{line.description}</p>
                      <p className="text-xs text-ink-muted font-mono">
                        {formatNpr(line.unitPrice, false, language)} / {line.unit}
                        {overStock && invItem ? (
                          <span className="ml-1.5 text-status-critical font-sans font-medium">
                            · {tx(language, `Max ${invItem.stockQty} ${invItem.unit}`, `अधिकतम ${invItem.stockQty} ${invItem.unit}`)}
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {invItem?.altUnit && invItem.conversionFactor && (
                        <SelectField
                          id={`pos-unit-${line.itemCode}`}
                          label={`Unit for ${line.description}`}
                          hideLabel
                          data-compact-select="true"
                          value={line.unit}
                          onChange={(e) => {
                            const nextUnit = e.target.value;
                            const nextPrice = resolveItemPriceForParty(invItem, selectedParty, nextUnit);
                            const next = [...cart];
                            next[idx] = { ...line, unit: nextUnit, unitPrice: nextPrice };
                            onSetCart(next);
                          }}
                          className="min-h-8 h-8 pl-2 pr-7 py-1 text-xs"
                        >
                          <option value={invItem.unit}>{invItem.unit}</option>
                          <option value={invItem.altUnit}>{invItem.altUnit}</option>
                        </SelectField>
                      )}
                      <TextField
                        id={`pos-qty-${line.itemCode}`}
                        label={`Quantity for ${line.description}`}
                        hideLabel
                        wrapperClassName="w-16"
                        type="number"
                        min="1"
                        value={line.quantity}
                        onChange={(e) => {
                          const parsed = parseStrictAmount(e.target.value, { allowEmpty: false, maxDecimals: 4 });
                          if (!parsed.ok || parsed.value < 1) return;
                          const next = [...cart];
                          next[idx] = { ...line, quantity: parsed.value };
                          onSetCart(next);
                        }}
                        className="min-h-8 h-8 px-2 py-1 text-xs font-mono tabular-nums text-right"
                      />
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => onSetCart(cart.filter((_, i) => i !== idx))}
                        aria-label={`Remove ${line.description}`}
                        className="w-8 h-8 p-0 text-ink-muted hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {cartTotals && (
            <div className="border-t border-border-hairline pt-3 space-y-1 text-xs">
              <div className="flex justify-between text-ink-secondary">
                <span>
                  {isPanOnlyCompany
                    ? tx(language, 'Subtotal', 'उपजम्मा')
                    : tx(language, 'Taxable + Exempt', 'करयोग्य + करछुट')}
                </span>
                <span className="font-mono tabular-nums">
                  {formatNpr(cartTotals.taxableAmount + cartTotals.nonTaxableAmount, true, language)}
                </span>
              </div>
              <div className="flex justify-between text-ink-secondary">
                <span>
                  {isPanOnlyCompany
                    ? tx(language, 'VAT (N/A — PAN Bill)', 'भ्याट (लाग्दैन — पान)')
                    : tx(language, '13% VAT', '१३% भ्याट')}
                </span>
                <span className="font-mono tabular-nums">{formatNpr(cartTotals.vatAmount, true, language)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-ink-primary border-t border-border-hairline pt-1.5">
                <span>{tx(language, 'POS Net Total', 'कुल जम्मा')}</span>
                <span className="font-mono tabular-nums">{formatNpr(cartTotals.totalAmount, true, language)}</span>
              </div>
            </div>
          )}

          <Button
            size="sm"
            variant="primary"
            onClick={onCheckout}
            disabled={cart.length === 0 || (paymentMode === 'SPLIT' && Math.abs(splitDelta) > 0.01)}
            className="w-full"
          >
            {tx(language, 'Complete POS Bill (F8)', 'POS बिल पूरा गर्नुहोस् (F8)')}
          </Button>

          {lastPostedInvoice && (
            <div className="p-2.5 rounded-md border border-status-positive-border bg-status-positive-soft flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono font-semibold text-status-positive">
                {lastPostedInvoice.billNo} · {formatNpr(lastPostedInvoice.totalAmount, true, language)}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <a
                  href={lastBillWaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-400 dark:border-emerald-700 bg-surface-panel text-emerald-800 dark:text-emerald-300 font-medium hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                >
                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  WhatsApp
                </a>
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  onClick={() => {
                    if (navigator.clipboard?.writeText) {
                      void navigator.clipboard.writeText(lastBillShareUrl);
                      setCopiedLastLink(true);
                      window.setTimeout(() => setCopiedLastLink(false), 2500);
                    }
                  }}
                >
                  {copiedLastLink ? (
                    <Check className="w-3 h-3 text-status-positive" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3 h-3" aria-hidden="true" />
                  )}
                  {copiedLastLink
                    ? tx(language, 'Copied', 'कपी भयो')
                    : tx(language, 'Copy Link', 'लिङ्क कपी')}
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>

      <Modal
        open={showPosQrModal}
        onClose={() => onSetShowPosQrModal(false)}
        labelledBy="pos-qr-modal-title"
        title={`${language === 'ne' ? getPaymentChannelMeta(paymentChannel).labelNe : getPaymentChannelMeta(paymentChannel).labelEn} — ${tx(language, 'Scan to Pay', 'स्क्यान गरी भुक्तानी')}`}
        maxWidthClass="max-w-sm"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <DynamicPaymentQr
            baseEmvCoPayload={state.company.merchantEmvCoPayloads?.[paymentChannel as MerchantQrChannel]}
            staticQrImageUrl={state.company.merchantQrImages?.[paymentChannel as MerchantQrChannel]}
            amountNpr={cartTotals?.totalAmount}
            referenceLabel={paymentReferenceId.trim() || state.company.panVatNo}
            alt={`${paymentChannel} merchant QR`}
            language={language}
          />
          <div className="text-xs text-ink-secondary space-y-1">
            <p className="font-semibold text-ink-primary">{state.company.legalName}</p>
            {cartTotals && (
              <p className="font-mono text-base font-bold text-emerald-800 dark:text-emerald-300">
                {formatNpr(cartTotals.totalAmount, true, language)}
              </p>
            )}
            <p className="text-xs text-ink-muted">
              {tx(
                language,
                'Record PRN/Txn ID after payment. Status stays Pending Match until reconciled via CSV.',
                'भुक्तानीपछि PRN/कारोबार नं. प्रविष्ट गर्नुहोस्। CSV मिलान नभएसम्म स्थानीय दर्ता रहन्छ।'
              )}
            </p>
          </div>
        </div>
      </Modal>

      {onAddParty && (
        <QuickCreatePartyModal
          open={quickAddCustomerOpen}
          onClose={() => setQuickAddCustomerOpen(false)}
          language={language}
          defaultRole="CUSTOMER"
          onCreateParty={onAddParty}
          onCreated={(created) => onSetPartyId(created.id)}
        />
      )}

      {showQrSandbox && (
        <Suspense fallback={null}>
          <QrSandboxSimulator
            open={showQrSandbox}
            onClose={() => setShowQrSandbox(false)}
            language={language}
            initialChannel={paymentChannel}
            amountNpr={cartTotals?.totalAmount ?? 0}
            merchantPan={state.company.panVatNo}
            onApply={({ channel, referenceId }) => {
              onSetPaymentChannel(channel);
              onSetPaymentReferenceId(referenceId);
            }}
          />
        </Suspense>
      )}
    </>
  );
}
