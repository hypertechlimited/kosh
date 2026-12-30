import React, { useState } from 'react';
import { Landmark, PackagePlus, Trash2, UserPlus, X } from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import { calculateTdsBreakdown, NEPAL_TDS_RULES } from '../../core/doubleEntry';
import { tx } from '../../core/i18n';
import type { getGodownList } from '../../core/irdEngine';
import type { KoshQrPayload } from '../../core/koshQr';
import { parseStrictAmount } from '../../core/money';
import type { Account, InventoryItem, Language, Party, TdsCategoryCode } from '../../core/types';
import { QuickCreatePartyModal } from '../shared/QuickCreatePartyModal';
import { QuickCreateSkuModal, type QuickSkuInput } from '../shared/QuickCreateSkuModal';
import { Button, DualDateField, Modal, SelectField, TextField } from '../ui';

export interface PurchaseDraftLine {
  itemId: string;
  expenseAccountCode: string;
  qty: string;
  baseAmount: string;
  batchNo: string;
  isVatApplicable: boolean;
}

export interface PurchaseBillModalProps {
  open: boolean;
  onClose: () => void;
  language: Language;
  multiLineMode: boolean;
  onToggleMultiLineMode: () => void;
  onOpenScan: () => void;
  formError: string;
  scannedBill: KoshQrPayload | null;
  scanNotice: string;
  onClearScan: () => void;
  suppliers: Party[];
  partyId: string;
  onChangePartyId: (v: string) => void;
  supplierInvoiceNo: string;
  onChangeSupplierInvoiceNo: (v: string) => void;
  inventory: InventoryItem[];
  expenseAccounts: Account[];
  godowns: ReturnType<typeof getGodownList>;
  purchaseLines: PurchaseDraftLine[];
  onChangePurchaseLines: React.Dispatch<React.SetStateAction<PurchaseDraftLine[]>>;
  inventoryItemId: string;
  onSelectInventoryItem: (itemId: string) => void;
  inventoryQty: string;
  onChangeInventoryQty: (v: string) => void;
  purchaseUnit: string;
  onChangePurchaseUnit: (v: string) => void;
  selectedRestockSku: InventoryItem | undefined;
  expenseAccountCode: string;
  onChangeExpenseAccountCode: (v: string) => void;
  purchaseGodownId: string;
  onChangePurchaseGodownId: (v: string) => void;
  landedCostAmount: string;
  onChangeLandedCostAmount: (v: string) => void;
  landedCostAccountCode: '1010' | '1020';
  onChangeLandedCostAccountCode: (v: '1010' | '1020') => void;
  batchNo: string;
  onChangeBatchNo: (v: string) => void;
  expiryDateAd: string;
  onChangeExpiryDateAd: (v: string) => void;
  dateAd: string;
  onChangeDateAd: (v: string) => void;
  baseAmount: string;
  onChangeBaseAmount: (v: string) => void;
  tdsCategory: TdsCategoryCode | 'NONE';
  onChangeTdsCategory: (v: TdsCategoryCode | 'NONE') => void;
  hasVatInvoice: boolean;
  onChangeHasVatInvoice: (v: boolean) => void;
  paymentMethod: 'PAYABLE' | 'CASH' | 'BANK';
  onChangePaymentMethod: (v: 'PAYABLE' | 'CASH' | 'BANK') => void;
  liveBreakdown: ReturnType<typeof calculateTdsBreakdown> | null;
  onAddParty?: ((party: Omit<Party, 'id'>) => Party) | undefined;
  onAddSku?: ((input: QuickSkuInput) => InventoryItem) | undefined;
  onSubmit: (e: React.FormEvent) => void;
}

export const PurchaseBillModal: React.FC<PurchaseBillModalProps> = ({
  open,
  onClose,
  language,
  multiLineMode,
  onToggleMultiLineMode,
  onOpenScan,
  formError,
  scannedBill,
  scanNotice,
  onClearScan,
  suppliers,
  partyId,
  onChangePartyId,
  supplierInvoiceNo,
  onChangeSupplierInvoiceNo,
  inventory,
  expenseAccounts,
  godowns,
  purchaseLines,
  onChangePurchaseLines,
  inventoryItemId,
  onSelectInventoryItem,
  inventoryQty,
  onChangeInventoryQty,
  purchaseUnit,
  onChangePurchaseUnit,
  selectedRestockSku,
  expenseAccountCode,
  onChangeExpenseAccountCode,
  purchaseGodownId,
  onChangePurchaseGodownId,
  landedCostAmount,
  onChangeLandedCostAmount,
  landedCostAccountCode,
  onChangeLandedCostAccountCode,
  batchNo,
  onChangeBatchNo,
  expiryDateAd,
  onChangeExpiryDateAd,
  dateAd,
  onChangeDateAd,
  baseAmount,
  onChangeBaseAmount,
  tdsCategory,
  onChangeTdsCategory,
  hasVatInvoice,
  onChangeHasVatInvoice,
  paymentMethod,
  onChangePaymentMethod,
  liveBreakdown,
  onAddParty,
  onAddSku,
  onSubmit,
}) => {
  const [quickVendorOpen, setQuickVendorOpen] = useState(false);
  const [quickSkuLineIdx, setQuickSkuLineIdx] = useState<number | 'single' | null>(null);
  const parsedLanded = parseStrictAmount(landedCostAmount, {
    allowEmpty: true,
    emptyValue: 0,
    allowZero: true,
  });
  const hasLandedCost = parsedLanded.ok && parsedLanded.value > 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="new-purchase-title"
      title={tx(language, 'Record Purchase / Expense & TDS', 'खरिद / खर्च र TDS दर्ता गर्नुहोस्')}
      maxWidthClass={multiLineMode ? 'max-w-3xl' : 'max-w-lg'}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 -mt-2">
        <Button
          type="button"
          size="xs"
          variant={multiLineMode ? 'primary' : 'secondary'}
          onClick={onToggleMultiLineMode}
        >
          {multiLineMode
            ? tx(language, 'Switch to Single-line', 'एकल-लाइन मोडमा जानुहोस्')
            : tx(language, 'Expand Multi-line Bill', 'बहु-लाइन बिल खोल्नुहोस्')}
        </Button>
        <Button size="sm" variant="subtle" onClick={onOpenScan}>
          <Landmark className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'Scan Kosh QR', 'कोश QR स्क्यान')}
        </Button>
      </div>

      {formError && (
        <div className="p-2.5 text-xs text-status-critical bg-status-critical-soft border border-status-critical-border rounded">
          {formError}
        </div>
      )}

      {scannedBill && (
        <div className="p-2.5 text-xs text-ink-primary bg-surface-muted border border-border-strong rounded space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">
              {tx(language, 'Scanned Kosh bill', 'स्क्यान गरिएको कोश बिल')}: {scannedBill.bill}
            </span>
            <button
              type="button"
              onClick={onClearScan}
              className="text-ink-secondary hover:text-ink-primary"
              aria-label={tx(language, 'Clear scanned bill', 'स्क्यान गरिएको बिल मेटाउनुहोस्')}
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <p className="text-ink-secondary">
            {scannedBill.seller || tx(language, 'Unknown seller', 'अज्ञात विक्रेता')}
            {scannedBill.pan ? ` · PAN ${scannedBill.pan}` : ''}
          </p>
          <p className="tabular-nums text-ink-secondary">
            {tx(language, 'Taxable', 'करयोग्य')} NPR {scannedBill.taxable.toFixed(2)} · VAT NPR{' '}
            {scannedBill.vat.toFixed(2)} · {tx(language, 'Total', 'जम्मा')} NPR {scannedBill.total.toFixed(2)}
          </p>
          {scanNotice ? <p className="text-status-ok">{scanNotice}</p> : null}
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="pur-supplier" className="text-xs font-medium text-ink-secondary">
                {tx(language, 'Supplier / Vendor', 'आपूर्तिकर्ता / साहु')}
              </label>
              {onAddParty && (
                <button
                  type="button"
                  onClick={() => setQuickVendorOpen(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  <UserPlus className="w-3 h-3" aria-hidden="true" />
                  {tx(language, 'New Vendor', 'नयाँ साहु')}
                </button>
              )}
            </div>
            <SelectField
              id="pur-supplier"
              label={tx(language, 'Supplier / Vendor', 'आपूर्तिकर्ता / साहु')}
              hideLabel
              value={partyId}
              onChange={(e) => onChangePartyId(e.target.value)}
            >
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </SelectField>
          </div>
          <TextField
            id="pur-billno"
            type="text"
            label={tx(language, 'Supplier Invoice No', 'आपूर्तिकर्ता बिल नं')}
            value={supplierInvoiceNo}
            onChange={(e) => onChangeSupplierInvoiceNo(e.target.value)}
            placeholder="e.g. RENT-POUSH-83"
            className="font-mono"
          />
        </div>

        {multiLineMode ? (
          <div className="space-y-2.5 border border-border-hairline rounded-md p-3 bg-surface-muted">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-ink-secondary">
              <span>{tx(language, 'Bill Line Items (SKU or Expense)', 'बिल लाइन विवरण (सामान वा खर्च)')}</span>
              <div className="flex items-center gap-3">
                {onAddSku && (
                  <button
                    type="button"
                    onClick={() => setQuickSkuLineIdx(0)}
                    className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:underline font-medium"
                  >
                    <PackagePlus className="w-3 h-3" aria-hidden="true" />
                    {tx(language, 'New SKU', 'नयाँ सामान')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onChangePurchaseLines((prev) => [
                      ...prev,
                      {
                        itemId: '',
                        expenseAccountCode: '5020',
                        qty: '1',
                        baseAmount: '0',
                        batchNo: '',
                        isVatApplicable: true,
                      },
                    ])
                  }
                  className="text-emerald-700 dark:text-emerald-400 hover:underline font-medium"
                >
                  + {tx(language, 'Add line', 'लाइन थप्नुहोस्')}
                </button>
              </div>
            </div>
            {purchaseLines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center text-xs">
                <SelectField
                  id={`pur-line-sku-${idx}`}
                  label={tx(language, `Line ${idx + 1} SKU`, `लाइन ${idx + 1} SKU`)}
                  hideLabel
                  wrapperClassName="col-span-4"
                  value={line.itemId}
                  onChange={(e) =>
                    onChangePurchaseLines((prev) =>
                      prev.map((l, i) => (i === idx ? { ...l, itemId: e.target.value } : l))
                    )
                  }
                  className="text-xs px-2 py-1.5"
                >
                  <option value="">{tx(language, 'Expense Head', 'खर्च शीर्षक')}</option>
                  {inventory.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.sku} · {it.name}
                    </option>
                  ))}
                </SelectField>
                {line.itemId ? (
                  <TextField
                    id={`pur-line-qty-${idx}`}
                    label={tx(language, `Line ${idx + 1} quantity`, `लाइन ${idx + 1} परिमाण`)}
                    hideLabel
                    wrapperClassName="col-span-2"
                    type="number"
                    min="0.01"
                    step="any"
                    value={line.qty}
                    onChange={(e) =>
                      onChangePurchaseLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, qty: e.target.value } : l))
                      )
                    }
                    placeholder={tx(language, 'Qty', 'परिमाण')}
                    className="font-mono text-right text-xs px-2 py-1.5"
                  />
                ) : (
                  <SelectField
                    id={`pur-line-exp-${idx}`}
                    label={tx(language, `Line ${idx + 1} expense account`, `लाइन ${idx + 1} खर्च खाता`)}
                    hideLabel
                    wrapperClassName="col-span-2"
                    value={line.expenseAccountCode}
                    onChange={(e) =>
                      onChangePurchaseLines((prev) =>
                        prev.map((l, i) =>
                          i === idx ? { ...l, expenseAccountCode: e.target.value } : l
                        )
                      )
                    }
                    className="text-xs px-2 py-1.5"
                  >
                    {expenseAccounts.map((acc) => (
                      <option key={acc.code} value={acc.code}>
                        {acc.code}
                      </option>
                    ))}
                  </SelectField>
                )}
                <TextField
                  id={`pur-line-amt-${idx}`}
                  label={tx(language, `Line ${idx + 1} amount`, `लाइन ${idx + 1} रकम`)}
                  hideLabel
                  wrapperClassName="col-span-3"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={line.baseAmount}
                  onChange={(e) =>
                    onChangePurchaseLines((prev) =>
                      prev.map((l, i) => (i === idx ? { ...l, baseAmount: e.target.value } : l))
                    )
                  }
                  placeholder={tx(language, 'Amount', 'रकम')}
                  className="font-mono text-right text-xs px-2 py-1.5"
                />
                <label className="col-span-2 inline-flex items-center gap-1 text-ink-secondary whitespace-nowrap">
                  <input
                    type="checkbox"
                    disabled={!hasVatInvoice}
                    checked={hasVatInvoice && line.isVatApplicable}
                    onChange={(e) =>
                      onChangePurchaseLines((prev) =>
                        prev.map((l, i) =>
                          i === idx ? { ...l, isVatApplicable: e.target.checked } : l
                        )
                      )
                    }
                  />
                  {tx(language, 'VAT', 'भ्याट')}
                </label>
                <button
                  type="button"
                  disabled={purchaseLines.length === 1}
                  onClick={() => onChangePurchaseLines((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label={tx(language, 'Remove line', 'लाइन हटाउनुहोस्')}
                  className="col-span-1 flex justify-center text-status-critical disabled:opacity-30"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            ))}
            {purchaseLines.some((l) => Boolean(l.itemId)) && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border-hairline">
                {godowns.length > 1 && (
                  <SelectField
                    id="pur-ml-godown"
                    label={tx(language, 'Destination Godown', 'प्राप्त हुने गोदाम')}
                    value={purchaseGodownId}
                    onChange={(e) => onChangePurchaseGodownId(e.target.value)}
                  >
                    {godowns.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </SelectField>
                )}
                <TextField
                  id="pur-ml-landed"
                  type="number"
                  min="0"
                  step="0.01"
                  label={tx(language, 'Landed Freight (NPR)', 'ढुवानी खर्च (रु.)')}
                  value={landedCostAmount}
                  onChange={(e) => onChangeLandedCostAmount(e.target.value)}
                  className="font-mono"
                />
                {hasLandedCost && (
                  <SelectField
                    id="pur-ml-landed-acc"
                    label={tx(language, 'Freight Paid From', 'ढुवानी भुक्तान खाता')}
                    value={landedCostAccountCode}
                    onChange={(e) => onChangeLandedCostAccountCode(e.target.value as '1010' | '1020')}
                  >
                    <option value="1020">{tx(language, 'Bank (GL 1020)', 'बैंक (GL 1020)')}</option>
                    <option value="1010">{tx(language, 'Cash (GL 1010)', 'नगद (GL 1010)')}</option>
                  </SelectField>
                )}
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="pur-sku" className="text-xs font-medium text-ink-secondary">
                    {tx(language, 'Inventory Stock Restock (Optional)', 'स्टक सामान थप (ऐच्छिक)')}
                  </label>
                  {onAddSku && (
                    <button
                      type="button"
                      onClick={() => setQuickSkuLineIdx('single')}
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      <PackagePlus className="w-3 h-3" aria-hidden="true" />
                      {tx(language, 'New SKU', 'नयाँ सामान')}
                    </button>
                  )}
                </div>
                <SelectField
                  id="pur-sku"
                  label={tx(language, 'Inventory Stock Restock (Optional)', 'स्टक सामान थप (ऐच्छिक)')}
                  hideLabel
                  value={inventoryItemId}
                  onChange={(e) => onSelectInventoryItem(e.target.value)}
                >
                  <option value="">{tx(language, 'Expense / Non-Inventory Bill', 'सामान्य खर्च / गैर-स्टक बिल')}</option>
                  {inventory.map((item) => (
                    <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>
                  ))}
                </SelectField>
              </div>
              {inventoryItemId ? (
                <div className="grid grid-cols-2 gap-2">
                  <TextField
                    id="pur-qty"
                    type="number"
                    min="1"
                    step="1"
                    label={tx(language, 'Restock Qty', 'थप परिमाण')}
                    value={inventoryQty}
                    onChange={(e) => onChangeInventoryQty(e.target.value)}
                    className="font-mono"
                  />
                  <SelectField
                    id="pur-unit"
                    label={tx(language, 'Unit', 'इकाइ')}
                    value={purchaseUnit}
                    onChange={(e) => onChangePurchaseUnit(e.target.value)}
                  >
                    {selectedRestockSku && <option value={selectedRestockSku.unit}>{selectedRestockSku.unit}</option>}
                    {selectedRestockSku?.altUnit && (
                      <option value={selectedRestockSku.altUnit}>{selectedRestockSku.altUnit}</option>
                    )}
                  </SelectField>
                </div>
              ) : (
                <SelectField
                  id="pur-expense"
                  label={tx(language, 'Expense / Purchase Head', 'खर्च / खरिद शीर्षक')}
                  value={expenseAccountCode}
                  onChange={(e) => onChangeExpenseAccountCode(e.target.value)}
                >
                  {expenseAccounts.map((acc) => (
                    <option key={acc.code} value={acc.code}>{acc.code} · {acc.name}</option>
                  ))}
                </SelectField>
              )}
            </div>

            {inventoryItemId && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-surface-muted border border-border-hairline rounded-md">
                <TextField
                  id="pur-landed"
                  type="number"
                  min="0"
                  step="0.01"
                  label={tx(language, 'Landed Freight (NPR)', 'ढुवानी खर्च (रु.)')}
                  value={landedCostAmount}
                  onChange={(e) => onChangeLandedCostAmount(e.target.value)}
                  className="font-mono"
                />
                <TextField
                  id="pur-batch"
                  type="text"
                  label={tx(language, 'Batch / Lot No', 'ब्याच / लट नं')}
                  value={batchNo}
                  onChange={(e) => onChangeBatchNo(e.target.value)}
                  placeholder="LOT-83"
                  className="font-mono"
                />
                <div className="sm:col-span-2">
                  <DualDateField
                    id="pur-exp"
                    label={tx(language, 'Expiry Date (Optional)', 'म्याद मिति (ऐच्छिक)')}
                    value={expiryDateAd}
                    onChange={onChangeExpiryDateAd}
                    language={language}
                    allowEmpty
                    compact
                  />
                </div>
                {godowns.length > 1 && (
                  <SelectField
                    id="pur-godown"
                    label={tx(language, 'Destination Godown', 'प्राप्त हुने गोदाम')}
                    value={purchaseGodownId}
                    onChange={(e) => onChangePurchaseGodownId(e.target.value)}
                  >
                    {godowns.map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </SelectField>
                )}
                {hasLandedCost && (
                  <SelectField
                    id="pur-landed-acc"
                    label={tx(language, 'Freight Paid From', 'ढुवानी भुक्तान खाता')}
                    value={landedCostAccountCode}
                    onChange={(e) => onChangeLandedCostAccountCode(e.target.value as '1010' | '1020')}
                  >
                    <option value="1020">{tx(language, 'Bank (GL 1020)', 'बैंक (GL 1020)')}</option>
                    <option value="1010">{tx(language, 'Cash (GL 1010)', 'नगद (GL 1010)')}</option>
                  </SelectField>
                )}
              </div>
            )}
          </>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <DualDateField
              id="pur-date"
              label={tx(language, 'Bill Date', 'बिल मिति')}
              value={dateAd}
              onChange={onChangeDateAd}
              language={language}
              compact
            />
          </div>
          {!multiLineMode && (
            <TextField
              id="pur-amount"
              type="number"
              min="1"
              step="0.01"
              label={tx(language, 'Base Amount (Excl. VAT)', 'आधार रकम (भ्याट बाहेक)')}
              value={baseAmount}
              onChange={(e) => onChangeBaseAmount(e.target.value)}
              className="font-mono"
            />
          )}
        </div>

        <SelectField
          id="pur-tds"
          label={tx(language, 'Nepal TDS Category', 'नेपाल TDS वर्ग')}
          value={tdsCategory}
          onChange={(e) => onChangeTdsCategory(e.target.value as TdsCategoryCode | 'NONE')}
        >
          <option value="NONE">{tx(language, 'No TDS Applicable (0%)', 'TDS नलाग्ने (०%)')}</option>
          {Object.values(NEPAL_TDS_RULES).map((rule) => (
            <option key={rule.code} value={rule.code}>{rule.label}</option>
          ))}
        </SelectField>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer pb-2">
            <input type="checkbox" checked={hasVatInvoice} onChange={(e) => onChangeHasVatInvoice(e.target.checked)} />
            {tx(language, 'Supplier issued 13% VAT Tax Invoice', 'आपूर्तिकर्ताले १३% भ्याट बिल दिएको छ')}
          </label>

          <div className="min-w-48">
            <SelectField
              id="pur-payment-method"
              label={tx(language, 'Payment method', 'भुक्तानी विधि')}
              value={paymentMethod}
              onChange={(e) => onChangePaymentMethod(e.target.value as 'PAYABLE' | 'CASH' | 'BANK')}
            >
              <option value="PAYABLE">{tx(language, 'Credit (Payable)', 'उधारो (तिर्न बाँकी)')}</option>
              <option value="CASH">{tx(language, 'Paid via Cash (GL 1010)', 'नगद भुक्तान (GL 1010)')}</option>
              <option value="BANK">{tx(language, 'Paid via Bank (GL 1020)', 'बैंक मार्फत भुक्तान (GL 1020)')}</option>
            </SelectField>
          </div>
        </div>

        {liveBreakdown && (
          <div className="p-3 bg-surface-muted border border-border-hairline rounded-md space-y-1 text-xs">
            <div className="flex justify-between text-ink-secondary">
              <span>{tx(language, 'Gross Bill (Base + 13% Input VAT)', 'कुल बिल (आधार + १३% खरिद भ्याट)')}</span>
              <span className="font-mono tabular-nums">{formatNpr(liveBreakdown.grossAmount, true, language)}</span>
            </div>
            <div className="flex justify-between text-status-caution">
              <span>{tx(language, `TDS Deduction (${liveBreakdown.tdsRatePercent}% on Base)`, `TDS कट्टी (${liveBreakdown.tdsRatePercent}%)`)}</span>
              <span className="font-mono tabular-nums">-{formatNpr(liveBreakdown.tdsAmount, true, language)}</span>
            </div>
            <div className="flex justify-between font-semibold text-ink-primary border-t border-border-hairline pt-1">
              <span>{tx(language, 'Net Payable to Supplier', 'आपूर्तिकर्तालाई तिर्नुपर्ने खुद')}</span>
              <span className="font-mono tabular-nums">{formatNpr(liveBreakdown.netPayable, true, language)}</span>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button size="sm" variant="secondary" onClick={onClose}>
            {tx(language, 'Cancel', 'रद्द गर्नुहोस्')}
          </Button>
          <Button type="submit" size="sm" variant="primary">
            {tx(language, 'Post Purchase & TDS', 'खरिद र TDS पोस्ट गर्नुहोस्')}
          </Button>
        </div>
      </form>

      {onAddParty && (
        <QuickCreatePartyModal
          open={quickVendorOpen}
          onClose={() => setQuickVendorOpen(false)}
          language={language}
          defaultRole="SUPPLIER"
          initialName={scannedBill?.seller ?? ''}
          initialPanVatNo={scannedBill?.pan ?? ''}
          onCreateParty={onAddParty}
          onCreated={(created) => onChangePartyId(created.id)}
        />
      )}

      {onAddSku && (
        <QuickCreateSkuModal
          open={quickSkuLineIdx !== null}
          onClose={() => setQuickSkuLineIdx(null)}
          language={language}
          suggestedSku={`SKU-${String(inventory.length + 1).padStart(3, '0')}`}
          initialName={scannedBill?.item?.name ?? ''}
          onCreateSku={onAddSku}
          onCreated={(created) => {
            if (quickSkuLineIdx === 'single') {
              onSelectInventoryItem(created.id);
            } else if (typeof quickSkuLineIdx === 'number') {
              onChangePurchaseLines((prev) =>
                prev.map((l, i) => (i === quickSkuLineIdx ? { ...l, itemId: created.id } : l))
              );
            }
          }}
        />
      )}
    </Modal>
  );
};
