import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Plus, RotateCcw } from 'lucide-react';
import { formatBsDisplay, formatNpr, resolveActiveDateAd } from '../core/bikramSambat';
import { calculateTdsBreakdown, roundPaisa } from '../core/doubleEntry';
import { getGodownList } from '../core/irdEngine';
import type { PurchaseBillLineInput } from '../core/ird/purchasesAndParties';
import { type SalaryTdsInput } from '../core/nepalTaxSuite';
import { tx } from '../core/i18n';
import { fromPaisa, parseStrictAmount, toPaisa } from '../core/money';
import { GuideTopicId } from '../core/navigation';
import type { CreatePoLineInput } from '../core/procurementEngine';
import { isReadOnlyRole, StaffRole } from '../core/security';
import { InventoryItem, KoshLedgerState, Language, Party, PayrollRecord, PurchaseBill, TdsCategoryCode } from '../core/types';
import type { QuickSkuInput } from './shared/QuickCreateSkuModal';
import { runPreFilingChecks } from '../core/ird/preFilingChecks';
import { parseKoshQrPayload, type KoshQrPayload } from '../core/koshQr';
import { HowItWorksLink } from './HowItWorksLink';
import { PreFilingBadge } from './compliance/PreFilingBadge';
import { Button, DataTable, SegmentedTabs, Skeleton, StatusLabel } from './ui';
import { ScanModal } from './ScanModal';
import { PurchaseBillModal } from './purchases/PurchaseBillModal';
import { PurchaseDebitNoteModal } from './purchases/PurchaseDebitNoteModal';
import { TdsChallanPanel } from './purchases/TdsChallanPanel';

const PayslipModal = lazy(() =>
  import('./purchases/PayslipModal').then((m) => ({ default: m.PayslipModal }))
);
const PurchaseOrdersPanel = lazy(() =>
  import('./purchases/PurchaseOrdersPanel').then((m) => ({ default: m.PurchaseOrdersPanel }))
);
const PayrollTdsPanel = lazy(() =>
  import('./purchases/PayrollTdsPanel').then((m) => ({ default: m.PayrollTdsPanel }))
);

export interface PurchasePrefill {
  itemId: string;
  qty: number;
  supplierId?: string;
  estimatedUnitCost?: number;
  nonce: number;
}

interface PurchasesTdsViewProps {
  state: KoshLedgerState;
  language?: Language;
  requestedSubTab?: string;
  focusTarget?: string;
  prefillPurchase?: PurchasePrefill | null;
  onPrefillConsumed?: () => void;
  onOpenGuide?: (topic: GuideTopicId) => void;
  onRecordPurchase: (input: {
    dateAd: string;
    partyId: string;
    supplierInvoiceNo: string;
    expenseAccountCode: string;
    baseAmount: number;
    hasVatInvoice: boolean;
    tdsCategory: TdsCategoryCode | 'NONE';
    paymentStatus: 'PAID' | 'PAYABLE';
    paymentMethod?: 'CASH' | 'BANK' | 'PAYABLE';
    landedCostAccountCode?: '1010' | '1020';
    godownId?: string;
    lines?: PurchaseBillLineInput[];
    inventoryItemId?: string;
    inventoryQty?: number;
    purchaseUnit?: string;
    landedCostAmount?: number;
    batchNo?: string;
    expiryDateAd?: string;
  }) => void;
  onIssueDebitNote: (input: {
    originalPurchaseId: string;
    dateAd: string;
    returnBaseAmount: number;
    inventoryQtyReturned?: number;
    godownId?: string;
    reasonDetail: string;
  }) => void;
  onDepositTds: (purchaseId: string) => void;
  onDepositPayrollStatutory?: (input: {
    payrollId: string;
    depositType: 'SALARY_TDS' | 'SSF_PF' | 'BOTH';
    challanNo?: string;
  }) => void;
  onPostPayroll: (
    input: SalaryTdsInput & {
      dateAd: string;
      employeeName: string;
      panNo?: string;
    }
  ) => void;
  onCreatePo?: (input: {
    dateAd: string;
    expectedDateAd?: string;
    partyId: string;
    lines: CreatePoLineInput[];
    note?: string;
  }) => void;
  onReceiveGrn?: (input: {
    poId: string;
    dateAd: string;
    quantitiesByLineId: Record<string, number>;
    note?: string;
  }) => void;
  onConvertGrn?: (input: {
    grnId: string;
    dateAd: string;
    supplierInvoiceNo: string;
    hasVatInvoice: boolean;
    tdsCategory: TdsCategoryCode | 'NONE';
    paymentStatus: 'PAID_CASH' | 'PAID_BANK' | 'PAYABLE';
    godownId?: string;
    landedCostAmount?: number;
  }) => void;
  onCancelPo?: (poId: string) => void;
  onApplyTaxRulePack?: (rawJson: string) => void;
  onAddParty?: (party: Omit<Party, 'id'>) => Party;
  onAddSku?: (input: QuickSkuInput) => InventoryItem;
  activeStaffRole?: StaffRole | null;
}

type PurchasesSubTab = 'purchases' | 'orders' | 'challan' | 'payroll';

function mapPurchasesSubTab(req?: string): PurchasesSubTab {
  if (req === 'orders' || req === 'po' || req === 'grn') return 'orders';
  if (req === 'challan') return 'challan';
  if (req === 'payroll') return 'payroll';
  return 'purchases';
}

export const PurchasesTdsView: React.FC<PurchasesTdsViewProps> = ({
  state,
  language = 'en',
  requestedSubTab,
  focusTarget,
  prefillPurchase,
  onPrefillConsumed,
  onOpenGuide,
  onRecordPurchase,
  onIssueDebitNote,
  onDepositTds,
  onDepositPayrollStatutory,
  onPostPayroll,
  onCreatePo,
  onReceiveGrn,
  onConvertGrn,
  onCancelPo,
  onApplyTaxRulePack,
  onAddParty,
  onAddSku,
  activeStaffRole,
}) => {
  const readOnlyAuditor = isReadOnlyRole(activeStaffRole);
  const [subTab, setSubTab] = useState<PurchasesSubTab>(mapPurchasesSubTab(requestedSubTab));
  useEffect(() => {
    if (requestedSubTab) {
      setSubTab(mapPurchasesSubTab(requestedSubTab));
    }
  }, [requestedSubTab]);
  const hasPoHandlers = Boolean(onCreatePo && onReceiveGrn && onConvertGrn && onCancelPo);
  useEffect(() => {
    if (!prefillPurchase) return;
    if (hasPoHandlers) {
      setSubTab('orders');
    } else {
      setInventoryItemId(prefillPurchase.itemId);
      setInventoryQty(String(Math.max(1, prefillPurchase.qty)));
      if (prefillPurchase.supplierId) setPartyId(prefillPurchase.supplierId);
      setSubTab('purchases');
      setShowModal(true);
      onPrefillConsumed?.();
    }
  }, [prefillPurchase, hasPoHandlers, onPrefillConsumed]);
  const [showModal, setShowModal] = useState(false);
  const [challanRef, setChallanRef] = useState('');
  const [challanError, setChallanError] = useState('');
  const [payslipRecord, setPayslipRecord] = useState<PayrollRecord | null>(null);

  const suppliers = useMemo(
    () => state.parties.filter((p) => p.role === 'SUPPLIER' || p.role === 'BOTH'),
    [state.parties]
  );
  const preFilingIssuesByPurchase = useMemo(
    () => runPreFilingChecks(state).issuesByPurchaseId,
    [state]
  );
  const expenseAccounts = useMemo(
    () => state.accounts.filter((a) => a.type === 'EXPENSE'),
    [state.accounts]
  );

  // Purchase form state
  const activeDateAd = resolveActiveDateAd(state.company.activeDateAd);
  const [partyId, setPartyId] = useState(suppliers[0]?.id ?? '');
  const [dateAd, setDateAd] = useState(activeDateAd);
  useEffect(() => {
    setDateAd(activeDateAd);
  }, [activeDateAd]);
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [expenseAccountCode, setExpenseAccountCode] = useState('5020');
  const [inventoryItemId, setInventoryItemId] = useState('');
  const [inventoryQty, setInventoryQty] = useState('10');
  const [purchaseUnit, setPurchaseUnit] = useState('');
  const [landedCostAmount, setLandedCostAmount] = useState('0');
  const [batchNo, setBatchNo] = useState('');
  const [expiryDateAd, setExpiryDateAd] = useState('');
  const [baseAmount, setBaseAmount] = useState('50000');
  const godowns = useMemo(() => getGodownList(state), [state]);
  const [purchaseGodownId, setPurchaseGodownId] = useState(godowns[0]?.id ?? '');
  const [landedCostAccountCode, setLandedCostAccountCode] = useState<'1010' | '1020'>('1020');
  const [hasVatInvoice, setHasVatInvoice] = useState(false);
  const [tdsCategory, setTdsCategory] = useState<TdsCategoryCode | 'NONE'>('RENT_10');
  const [paymentMethod, setPaymentMethod] = useState<'PAYABLE' | 'CASH' | 'BANK'>('PAYABLE');
  const [multiLineMode, setMultiLineMode] = useState(false);
  const [purchaseLines, setPurchaseLines] = useState<
    Array<{
      itemId: string;
      expenseAccountCode: string;
      qty: string;
      baseAmount: string;
      batchNo: string;
      isVatApplicable: boolean;
    }>
  >([
    {
      itemId: '',
      expenseAccountCode: '5020',
      qty: '1',
      baseAmount: '1000',
      batchNo: '',
      isVatApplicable: true,
    },
  ]);
  const [formError, setFormError] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [scannedBill, setScannedBill] = useState<KoshQrPayload | null>(null);
  const [scanNotice, setScanNotice] = useState('');

  const handleKoshQrScan = (rawValue: string) => {
    setScanOpen(false);
    const payload = parseKoshQrPayload(rawValue);
    if (!payload) {
      setScanNotice('');
      setScannedBill(null);
      setFormError(
        tx(
          language,
          'Scanned code is not a Kosh bill QR. Scan the QR printed on a Kosh sales bill.',
          'स्क्यान गरिएको कोड कोश बिल QR होइन। कोश बिक्री बिलको QR स्क्यान गर्नुहोस्।'
        )
      );
      return;
    }

    setFormError('');
    setScannedBill(payload);
    setSupplierInvoiceNo(payload.bill);
    setDateAd(payload.dateAd);
    setBaseAmount(String(payload.taxable));
    setHasVatInvoice(true);

    let notice = tx(
      language,
      `Kosh bill prefilled: ${payload.seller || 'Unknown seller'} · ${payload.bill} · Total NPR ${payload.total.toFixed(2)} (VAT ${payload.vat.toFixed(2)}).`,
      `कोश बिल भरियो: ${payload.seller || 'अज्ञात विक्रेता'} · ${payload.bill} · जम्मा रु ${payload.total.toFixed(2)} (भ्याट ${payload.vat.toFixed(2)})।`
    );

    const supplierMatch = payload.pan
      ? state.parties.find((p) => p.panVatNo && p.panVatNo.trim() === payload.pan.trim())
      : undefined;
    if (supplierMatch) {
      setPartyId(supplierMatch.id);
      notice = tx(
        language,
        `Supplier matched by PAN: ${supplierMatch.name}.`,
        `प्यानअनुसार आपूर्तिकर्ता मिल्यो: ${supplierMatch.name}।`
      );
    } else if (payload.pan || payload.seller) {
      notice += ' ' + tx(
        language,
        `No supplier with PAN ${payload.pan || payload.seller} — select or add the supplier party, then save.`,
        `प्यान ${payload.pan || payload.seller} भएको आपूर्तिकर्ता भेटिएन — आपूर्तिकर्ता छान्नुहोस् वा थप्नुहोस्, अनि सेभ गर्नुहोस्।`
      );
    }

    if (payload.item) {
      const itemMatch = state.inventory.find(
        (i) =>
          (payload.item!.sku && i.sku.trim().toLowerCase() === payload.item!.sku!.trim().toLowerCase()) ||
          i.name.trim().toLowerCase() === payload.item!.name.trim().toLowerCase()
      );
      if (itemMatch) {
        setInventoryItemId(itemMatch.id);
        setInventoryQty(String(payload.item.qty));
        setScanNotice(notice);
        return;
      }
      notice += ' ' + tx(
        language,
        `Item "${payload.item.name}" is not in your inventory — pick the matching SKU to restock, or add it first.`,
        `सामान "${payload.item.name}" तपाईंको स्टकमा छैन — मिल्ने SKU छान्नुहोस् वा पहिले थप्नुहोस्।`
      );
    }

    setScanNotice(notice);
  };

  // Debit Note modal state
  const [dnTarget, setDnTarget] = useState<PurchaseBill | null>(null);
  const [dnBaseAmount, setDnBaseAmount] = useState('');
  const [dnQtyReturned, setDnQtyReturned] = useState('');
  const [dnGodownId, setDnGodownId] = useState('');
  const [dnReason, setDnReason] = useState('');
  const [dnError, setDnError] = useState('');

  const selectedRestockSku = state.inventory.find((i) => i.id === inventoryItemId);

  const effectiveBaseAmount = useMemo(() => {
    if (!multiLineMode) {
      const parsed = parseStrictAmount(baseAmount, { allowEmpty: true, emptyValue: 0, allowZero: true });
      return parsed.ok ? parsed.value : 0;
    }
    const totalPaisa = purchaseLines.reduce((sum, l) => {
      const parsed = parseStrictAmount(l.baseAmount, { allowEmpty: true, emptyValue: 0, allowZero: true });
      return sum + (parsed.ok ? toPaisa(parsed.value, 'Purchase line base') : 0);
    }, 0);
    return fromPaisa(totalPaisa);
  }, [multiLineMode, baseAmount, purchaseLines]);

  const liveBreakdown = useMemo(() => {
    if (!effectiveBaseAmount || effectiveBaseAmount <= 0) return null;
    try {
      return calculateTdsBreakdown({ baseAmount: effectiveBaseAmount, hasVatInvoice, tdsCategory });
    } catch {
      return null;
    }
  }, [effectiveBaseAmount, hasVatInvoice, tdsCategory]);

  const pendingVendorTdsBills = useMemo(
    () =>
      state.purchases.filter(
        (p) => !p.tdsDeposited && roundPaisa(p.tdsAmount - (p.tdsReversedAmount ?? 0)) > 0
      ),
    [state.purchases]
  );

  const pendingPayrollStatutory = useMemo(
    () =>
      (state.payrollRecords ?? []).filter((pr) => {
        const hasPendingTds = !pr.tdsDeposited && pr.monthlySalaryTds > 0;
        const ssfTotal = roundPaisa(pr.monthlyRetirementEmployee + pr.monthlyRetirementEmployer);
        const hasPendingSsf = !pr.ssfDeposited && ssfTotal > 0;
        return hasPendingTds || hasPendingSsf;
      }),
    [state.payrollRecords]
  );

  const statutorySummary = useMemo(() => {
    const vendorTds = pendingVendorTdsBills.reduce(
      (s, p) => roundPaisa(s + Math.max(0, p.tdsAmount - (p.tdsReversedAmount ?? 0))),
      0
    );
    const salaryTds = (state.payrollRecords ?? [])
      .filter((p) => !p.tdsDeposited && p.monthlySalaryTds > 0)
      .reduce((s, p) => roundPaisa(s + p.monthlySalaryTds), 0);
    const ssfPayable = (state.payrollRecords ?? [])
      .filter((p) => !p.ssfDeposited)
      .reduce(
        (s, p) => roundPaisa(s + p.monthlyRetirementEmployee + p.monthlyRetirementEmployer),
        0
      );
    return { vendorTds, salaryTds, ssfPayable };
  }, [pendingVendorTdsBills, state.payrollRecords]);

  const handleSubmitPurchase = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const resolvedPaymentStatus: 'PAID' | 'PAYABLE' =
      paymentMethod === 'PAYABLE' ? 'PAYABLE' : 'PAID';
    const parsedLanded = parseStrictAmount(landedCostAmount, {
      allowEmpty: true,
      emptyValue: 0,
      allowZero: true,
    });
    if (!parsedLanded.ok) {
      setFormError(
        tx(language, `Landed cost: ${parsedLanded.error}`, `ढुवानी/अन्य लागत: ${parsedLanded.error}`)
      );
      return;
    }

    if (multiLineMode) {
      if (purchaseLines.length === 0) {
        setFormError(tx(language, 'Add at least one purchase line.', 'कम्तीमा एक खरिद लाइन थप्नुहोस्।'));
        return;
      }
      const normalizedLines: PurchaseBillLineInput[] = [];
      let sumBase = 0;
      for (let idx = 0; idx < purchaseLines.length; idx += 1) {
        const line = purchaseLines[idx];
        const parsedAmt = parseStrictAmount(line.baseAmount, { allowZero: false });
        if (!parsedAmt.ok) {
          setFormError(
            tx(
              language,
              `Line ${idx + 1} base amount: ${parsedAmt.error}`,
              `लाइन ${idx + 1} रकम: ${parsedAmt.error}`
            )
          );
          return;
        }
        const inv = line.itemId ? state.inventory.find((i) => i.id === line.itemId) : undefined;
        let lineQty: number | undefined;
        if (inv) {
          const parsedQty = parseStrictAmount(line.qty, { allowZero: false, maxDecimals: 4 });
          if (!parsedQty.ok) {
            setFormError(
              tx(
                language,
                `Line ${idx + 1} quantity: ${parsedQty.error}`,
                `लाइन ${idx + 1} परिमाण: ${parsedQty.error}`
              )
            );
            return;
          }
          lineQty = parsedQty.value;
        }
        sumBase += parsedAmt.value;
        normalizedLines.push({
          itemId: inv?.id,
          sku: inv?.sku,
          description: inv?.name,
          unit: inv?.unit,
          qty: lineQty,
          baseAmount: parsedAmt.value,
          expenseAccountCode: inv ? '1300' : line.expenseAccountCode || '5020',
          batchNo: inv && line.batchNo.trim() ? line.batchNo.trim() : undefined,
          godownId: inv && purchaseGodownId ? purchaseGodownId : undefined,
          isVatApplicable: hasVatInvoice ? line.isVatApplicable : false,
        });
      }
      const hasInvLine = normalizedLines.some((l) => Boolean(l.itemId));
      try {
        onRecordPurchase({
          dateAd,
          partyId,
          supplierInvoiceNo,
          expenseAccountCode: hasInvLine ? '1300' : normalizedLines[0]?.expenseAccountCode ?? '5020',
          baseAmount: roundPaisa(sumBase),
          hasVatInvoice,
          tdsCategory,
          paymentStatus: resolvedPaymentStatus,
          paymentMethod,
          godownId: hasInvLine && purchaseGodownId ? purchaseGodownId : undefined,
          landedCostAmount: hasInvLine && parsedLanded.value > 0 ? parsedLanded.value : undefined,
          landedCostAccountCode: hasInvLine && parsedLanded.value > 0 ? landedCostAccountCode : undefined,
          lines: normalizedLines,
        });
        setSupplierInvoiceNo('');
        setLandedCostAmount('0');
        setPurchaseLines([
          {
            itemId: '',
            expenseAccountCode: '5020',
            qty: '1',
            baseAmount: '1000',
            batchNo: '',
            isVatApplicable: true,
          },
        ]);
        setMultiLineMode(false);
        setShowModal(false);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : tx(language, 'Unable to record bill.', 'बिल दर्ता गर्न सकिएन।'));
      }
      return;
    }

    const parsedBase = parseStrictAmount(baseAmount, { allowZero: false });
    if (!parsedBase.ok) {
      setFormError(tx(language, `Base amount: ${parsedBase.error}`, `आधार रकम: ${parsedBase.error}`));
      return;
    }
    const parsedQty = inventoryItemId
      ? parseStrictAmount(inventoryQty, { allowZero: false, maxDecimals: 4 })
      : null;
    if (parsedQty && !parsedQty.ok) {
      setFormError(
        tx(
          language,
          'Enter a positive restock quantity for the selected inventory SKU.',
          'छानिएको सामानको लागि धनात्मक संख्या (परिमाण) राख्नुहोस्।'
        )
      );
      return;
    }
    try {
      onRecordPurchase({
        dateAd,
        partyId,
        supplierInvoiceNo,
        expenseAccountCode: inventoryItemId ? '1300' : expenseAccountCode,
        baseAmount: parsedBase.value,
        hasVatInvoice,
        tdsCategory,
        paymentStatus: resolvedPaymentStatus,
        paymentMethod,
        godownId: inventoryItemId && purchaseGodownId ? purchaseGodownId : undefined,
        inventoryItemId: inventoryItemId || undefined,
        inventoryQty: parsedQty && parsedQty.ok ? parsedQty.value : undefined,
        purchaseUnit: inventoryItemId ? purchaseUnit || selectedRestockSku?.unit : undefined,
        landedCostAmount: inventoryItemId ? parsedLanded.value : undefined,
        landedCostAccountCode: inventoryItemId && parsedLanded.value > 0 ? landedCostAccountCode : undefined,
        batchNo: inventoryItemId && batchNo.trim() ? batchNo.trim() : undefined,
        expiryDateAd: inventoryItemId && expiryDateAd ? expiryDateAd : undefined,
      });
      setSupplierInvoiceNo('');
      setInventoryItemId('');
      setLandedCostAmount('0');
      setBatchNo('');
      setExpiryDateAd('');
      setShowModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : tx(language, 'Unable to record bill.', 'बिल दर्ता गर्न सकिएन।'));
    }
  };

  const openDebitNoteModal = (p: PurchaseBill) => {
    const remaining = Math.max(0, roundPaisa(p.baseAmount - (p.returnedAmount ?? 0)));
    const remainingQty = p.inventoryQty
      ? Math.max(0, roundPaisa(p.inventoryQty - (p.inventoryQtyReturned ?? 0)))
      : 0;
    setDnTarget(p);
    setDnBaseAmount(String(remaining));
    setDnQtyReturned(p.inventoryQty ? String(remainingQty) : '');
    setDnGodownId(p.godownId ?? godowns[0]?.id ?? '');
    setDnReason('');
    setDnError('');
  };

  const dnMaxReturnQty = dnTarget?.inventoryQty
    ? Math.max(0, roundPaisa(dnTarget.inventoryQty - (dnTarget.inventoryQtyReturned ?? 0)))
    : 0;

  const handleSubmitDebitNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dnTarget) return;
    setDnError('');
    const parsedDnBase = parseStrictAmount(dnBaseAmount, { allowZero: false });
    if (!parsedDnBase.ok) {
      setDnError(tx(language, `Return base amount: ${parsedDnBase.error}`, `फिर्ता आधार रकम: ${parsedDnBase.error}`));
      return;
    }
    const parsedDnQty = dnTarget.inventoryItemId
      ? parseStrictAmount(dnQtyReturned, { allowZero: false, maxDecimals: 4 })
      : null;
    if (parsedDnQty && !parsedDnQty.ok) {
      setDnError(tx(language, `Return quantity: ${parsedDnQty.error}`, `फिर्ता परिमाण: ${parsedDnQty.error}`));
      return;
    }
    if (parsedDnQty && parsedDnQty.value > dnMaxReturnQty + 0.0001) {
      setDnError(
        tx(
          language,
          `Return quantity exceeds remaining returnable qty (${dnMaxReturnQty}).`,
          `फिर्ता परिमाण बाँकी फिर्ता योग्य परिमाण (${dnMaxReturnQty}) भन्दा बढी हुन सक्दैन।`
        )
      );
      return;
    }
    try {
      onIssueDebitNote({
        originalPurchaseId: dnTarget.id,
        dateAd: activeDateAd,
        returnBaseAmount: parsedDnBase.value,
        inventoryQtyReturned: parsedDnQty ? parsedDnQty.value : undefined,
        godownId: dnTarget.inventoryItemId && dnGodownId ? dnGodownId : undefined,
        reasonDetail: dnReason,
      });
      setDnTarget(null);
    } catch (err) {
      setDnError(err instanceof Error ? err.message : tx(language, 'Unable to issue Debit Note.', 'डेबिट नोट जारी गर्न सकिएन।'));
    }
  };

  const handleDepositPayroll = (
    payrollId: string,
    depositType: 'SALARY_TDS' | 'SSF_PF' | 'BOTH'
  ) => {
    if (!onDepositPayrollStatutory) return;
    setChallanError('');
    try {
      onDepositPayrollStatutory({
        payrollId,
        depositType,
        challanNo: challanRef.trim() || undefined,
      });
      setChallanRef('');
    } catch (err) {
      setChallanError(err instanceof Error ? err.message : 'Failed to post statutory deposit.');
    }
  };

  const totalPendingChallanItems =
    pendingVendorTdsBills.length + pendingPayrollStatutory.length;

  return (
    <div className="space-y-4">
      {/* Sub-navigation + Action */}
      <div className="space-y-3">
        <SegmentedTabs
          value={subTab}
          onChange={setSubTab}
          ariaLabel={tx(language, 'Purchases and TDS sections', 'खरिद र TDS खण्डहरू')}
          items={[
            { id: 'purchases', label: tx(language, 'Purchases & Bills', 'खरिद तथा बिलहरू') },
            ...(onCreatePo && onReceiveGrn && onConvertGrn && onCancelPo
              ? [
                  {
                    id: 'orders' as const,
                    label: `${tx(language, 'PO & GRN', 'खरिद अर्डर र GRN')} (${(state.purchaseOrders ?? []).length})`,
                  },
                ]
              : []),
            {
              id: 'challan',
              label: `${tx(language, 'TDS & SSF Challan', 'TDS र SSF भौचर')} (${totalPendingChallanItems})`,
            },
            { id: 'payroll', label: tx(language, 'Payroll & Salary TDS', 'तलब र पारिश्रमिक कर') },
          ]}
        />

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            {onOpenGuide && (
              <HowItWorksLink
                topic={subTab === 'payroll' ? 'payroll_assets' : 'purchases'}
                language={language}
                onOpenGuide={onOpenGuide}
              />
            )}
          </div>
          {subTab === 'purchases' && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setFormError('');
                setShowModal(true);
              }}
              className="whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Record Purchase / TDS', 'खरिद / TDS दर्ता गर्नुहोस्')}
            </Button>
          )}
        </div>
      </div>

      {subTab === 'orders' && onCreatePo && onReceiveGrn && onConvertGrn && onCancelPo && (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <PurchaseOrdersPanel
            state={state}
            language={language}
            onCreatePo={onCreatePo}
            onReceiveGrn={onReceiveGrn}
            onConvertGrn={onConvertGrn}
            onCancelPo={onCancelPo}
            onAddParty={onAddParty}
            prefillOrder={prefillPurchase}
            onPrefillConsumed={onPrefillConsumed}
          />
        </Suspense>
      )}

      {subTab === 'purchases' && (
        <>
          <section
            id="purchase-entry-card"
            className={`bg-surface-panel border border-border-hairline rounded-lg overflow-hidden ${focusTarget === 'purchase-entry-card' ? 'kosh-focus-highlight' : ''}`}
          >
            <div className="p-3 md:p-0">
              <DataTable
                rows={state.purchases}
                rowKey={(p) => p.id}
                caption={tx(language, 'Purchase bills and TDS register', 'खरिद बिल र TDS दर्ता')}
                emptyTitle={tx(language, 'No purchase bills recorded yet.', 'अहिलेसम्म कुनै खरिद बिल दर्ता भएको छैन।')}
                columns={[
                  {
                    key: 'ref',
                    primary: true,
                    header: tx(language, 'Ref / Supplier Bill', 'सन्दर्भ / साहुको बिल'),
                    cell: (p) => (
                      <div>
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          <span className="font-mono font-medium text-ink-primary whitespace-nowrap">{p.billRefNo}</span>
                          <PreFilingBadge issues={preFilingIssuesByPurchase[p.id]} language={language} />
                        </div>
                        <div className="text-xs text-ink-muted font-mono">
                          {tx(language, 'Inv:', 'बिल:')} {p.supplierInvoiceNo}
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: 'date',
                    header: tx(language, 'Date (BS)', 'मिति (वि.सं.)'),
                    muted: true,
                    cell: (p) => <span className="whitespace-nowrap">{formatBsDisplay(p.dateBs, language)}</span>,
                  },
                  {
                    key: 'supplier',
                    header: tx(language, 'Supplier & PAN', 'आपूर्तिकर्ता र प्यान'),
                    cell: (p) => (
                      <div>
                        <div className="font-medium text-ink-primary">{p.supplierName}</div>
                        <div className="text-xs text-ink-muted font-mono">
                          {tx(language, 'PAN', 'प्यान')} {p.supplierPan || 'N/A'}
                          {p.paymentMethod && p.paymentMethod !== 'PAYABLE'
                            ? ` · ${p.paymentMethod === 'CASH' ? tx(language, 'Cash', 'नगद') : tx(language, 'Bank', 'बैंक')}`
                            : ''}
                          {p.godownId && godowns.length > 1
                            ? ` · ${godowns.find((g) => g.id === p.godownId)?.name ?? p.godownId}`
                            : ''}
                          {p.landedCostAmount ? ` · ${tx(language, 'Landed', 'ढुवानी')} +${formatNpr(p.landedCostAmount, false, language)}` : ''}
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: 'baseVat',
                    header: tx(language, 'Base + VAT', 'आधार + भ्याट'),
                    align: 'right',
                    numeric: true,
                    cell: (p) => (
                      <div className="whitespace-nowrap">
                        <div>{formatNpr(p.baseAmount, false, language)}</div>
                        <div className="text-xs text-ink-muted">
                          {tx(language, 'VAT:', 'भ्याट:')} {formatNpr(p.vatAmount, false, language)}
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: 'tds',
                    header: tx(language, 'TDS Withheld', 'कट्टा TDS'),
                    align: 'right',
                    numeric: true,
                    cell: (p) =>
                      p.tdsAmount > 0 ? (
                        <div className="whitespace-nowrap">
                          <div className="font-medium text-amber-800 dark:text-amber-400">{formatNpr(p.tdsAmount, false, language)}</div>
                          <div className="text-xs text-ink-muted">{p.tdsRatePercent}%</div>
                        </div>
                      ) : (
                        <span className="text-ink-muted">0.00</span>
                      ),
                  },
                  {
                    key: 'net',
                    header: tx(language, 'Net Payable', 'तिर्नुपर्ने खुद'),
                    align: 'right',
                    numeric: true,
                    cell: (p) => (
                      <span className="font-semibold text-ink-primary whitespace-nowrap">
                        {formatNpr(p.netPayable, false, language)}
                      </span>
                    ),
                  },
                  {
                    key: 'actions',
                    header: tx(language, 'TDS & Return Actions', 'TDS र फिर्ता कार्य'),
                    align: 'right',
                    cell: (p) => {
                      const remainingBase = p.baseAmount - (p.returnedAmount ?? 0);
                      return (
                        <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                          {p.tdsAmount === 0 ? (
                            <span className="text-xs text-ink-muted px-1">
                              {tx(language, 'No TDS', 'TDS छैन')}
                            </span>
                          ) : p.tdsDeposited ? (
                            <StatusLabel tone="positive" showIcon={false} transitionKey="DEPOSITED">
                              {tx(language, 'Deposited', 'दाखिला')}
                            </StatusLabel>
                          ) : (
                            <Button
                              size="xs"
                              variant="subtle"
                              onClick={() => onDepositTds(p.id)}
                              title={`${tx(language, 'Due', 'म्याद')} ${formatBsDisplay(p.tdsDueDateBs, language)}`}
                            >
                              {tx(language, 'Deposit TDS', 'TDS दाखिला')}
                            </Button>
                          )}
                          {remainingBase > 0 && (
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() => openDebitNoteModal(p)}
                              title={tx(language, 'Purchase Return / Debit Note', 'डेबिट नोट जारी गर्नुहोस्')}
                              className="px-2"
                            >
                              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                              <span className="hidden xl:inline">{tx(language, 'Return', 'फिर्ता')}</span>
                            </Button>
                          )}
                        </div>
                      );
                    },
                  },
                ]}
              />
            </div>
          </section>

          {state.debitNotes && state.debitNotes.length > 0 && (
            <section className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-border-hairline">
                <h3 className="text-sm font-semibold text-ink-primary">
                  {tx(language, 'Issued Purchase Debit Notes (Supplier Returns)', 'जारी गरिएका खरिद डेबिट नोट (फिर्ता)')}
                </h3>
              </div>
              <div className="p-3 md:p-0">
                <DataTable
                  rows={state.debitNotes}
                  rowKey={(dn) => dn.id}
                  caption={tx(language, 'Issued purchase debit notes', 'जारी गरिएका खरिद डेबिट नोट')}
                  columns={[
                    {
                      key: 'debitNoteNo',
                      primary: true,
                      header: tx(language, 'Debit Note No', 'डेबिट नोट नं'),
                      cell: (dn) => <span className="font-mono font-medium text-teal-800 dark:text-teal-400">{dn.debitNoteNo}</span>,
                    },
                    {
                      key: 'original',
                      header: tx(language, 'Original Bill', 'मूल बिल'),
                      cell: (dn) => <span className="font-mono text-ink-secondary">{dn.originalBillRefNo}</span>,
                    },
                    {
                      key: 'date',
                      header: tx(language, 'Date (BS)', 'मिति (वि.सं.)'),
                      muted: true,
                      cell: (dn) => formatBsDisplay(dn.dateBs, language),
                    },
                    {
                      key: 'reason',
                      header: tx(language, 'Supplier & Reason', 'आपूर्तिकर्ता र कारण'),
                      cell: (dn) => (
                        <div className="text-ink-secondary">
                          <span className="font-medium text-ink-primary">{dn.supplierName}</span> — {dn.reasonDetail}
                          {dn.reversedTdsAmount ? (
                            <span className="block text-xs text-status-positive font-mono">
                              Reversed undeposited TDS: {formatNpr(dn.reversedTdsAmount, true, language)}
                            </span>
                          ) : null}
                          {dn.tdsCreditAdjustmentNote ? (
                            <span className="block text-xs text-status-caution">{dn.tdsCreditAdjustmentNote}</span>
                          ) : null}
                        </div>
                      ),
                    },
                    {
                      key: 'total',
                      header: tx(language, 'Returned Total (NPR)', 'फिर्ता जम्मा (रु.)'),
                      align: 'right',
                      numeric: true,
                      cell: (dn) => (
                        <span className="font-medium text-ink-primary">-{formatNpr(dn.totalAmount, false, language)}</span>
                      ),
                    },
                  ]}
                />
              </div>
            </section>
          )}
        </>
      )}

      {/* TDS & SSF Deposit Challan Tab */}
      {subTab === 'challan' && (
        <TdsChallanPanel
          language={language}
          focusTarget={focusTarget}
          statutorySummary={statutorySummary}
          challanRef={challanRef}
          onChangeChallanRef={setChallanRef}
          challanError={challanError}
          pendingVendorTdsBills={pendingVendorTdsBills}
          pendingPayrollStatutory={pendingPayrollStatutory}
          onDepositTds={onDepositTds}
          onDepositPayroll={handleDepositPayroll}
        />
      )}

      {/* Payroll & Salary TDS Tab */}
      {subTab === 'payroll' && (
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
          <PayrollTdsPanel
            state={state}
            language={language}
            activeDateAd={activeDateAd}
            focusTarget={focusTarget}
            readOnlyAuditor={readOnlyAuditor}
            pendingPayrollCount={pendingPayrollStatutory.length}
            onOpenChallan={() => setSubTab('challan')}
            onOpenPayslip={(pr) => setPayslipRecord(pr)}
            onPostPayroll={onPostPayroll}
            onApplyTaxRulePack={onApplyTaxRulePack}
          />
        </Suspense>
      )}

      <PurchaseBillModal
        open={showModal}
        onClose={() => setShowModal(false)}
        language={language}
        multiLineMode={multiLineMode}
        onToggleMultiLineMode={() => {
          setFormError('');
          setMultiLineMode((prev) => {
            const next = !prev;
            const parsedSingleBase = parseStrictAmount(baseAmount, {
              allowEmpty: true,
              emptyValue: 0,
              allowZero: true,
            });
            if (
              next &&
              purchaseLines.length === 1 &&
              (inventoryItemId || (parsedSingleBase.ok && parsedSingleBase.value > 0))
            ) {
              setPurchaseLines([
                {
                  itemId: inventoryItemId,
                  expenseAccountCode,
                  qty: inventoryQty || '1',
                  baseAmount: baseAmount || '0',
                  batchNo,
                  isVatApplicable: true,
                },
              ]);
            }
            return next;
          });
        }}
        onOpenScan={() => setScanOpen(true)}
        formError={formError}
        scannedBill={scannedBill}
        scanNotice={scanNotice}
        onClearScan={() => {
          setScannedBill(null);
          setScanNotice('');
        }}
        suppliers={suppliers}
        partyId={partyId}
        onChangePartyId={setPartyId}
        supplierInvoiceNo={supplierInvoiceNo}
        onChangeSupplierInvoiceNo={setSupplierInvoiceNo}
        inventory={state.inventory}
        expenseAccounts={expenseAccounts}
        godowns={godowns}
        purchaseLines={purchaseLines}
        onChangePurchaseLines={setPurchaseLines}
        inventoryItemId={inventoryItemId}
        onSelectInventoryItem={(nextId) => {
          setInventoryItemId(nextId);
          const skuObj = state.inventory.find((i) => i.id === nextId);
          setPurchaseUnit(skuObj?.unit ?? '');
        }}
        inventoryQty={inventoryQty}
        onChangeInventoryQty={setInventoryQty}
        purchaseUnit={purchaseUnit}
        onChangePurchaseUnit={setPurchaseUnit}
        selectedRestockSku={selectedRestockSku}
        expenseAccountCode={expenseAccountCode}
        onChangeExpenseAccountCode={setExpenseAccountCode}
        purchaseGodownId={purchaseGodownId}
        onChangePurchaseGodownId={setPurchaseGodownId}
        landedCostAmount={landedCostAmount}
        onChangeLandedCostAmount={setLandedCostAmount}
        landedCostAccountCode={landedCostAccountCode}
        onChangeLandedCostAccountCode={setLandedCostAccountCode}
        batchNo={batchNo}
        onChangeBatchNo={setBatchNo}
        expiryDateAd={expiryDateAd}
        onChangeExpiryDateAd={setExpiryDateAd}
        dateAd={dateAd}
        onChangeDateAd={setDateAd}
        baseAmount={baseAmount}
        onChangeBaseAmount={setBaseAmount}
        tdsCategory={tdsCategory}
        onChangeTdsCategory={setTdsCategory}
        hasVatInvoice={hasVatInvoice}
        onChangeHasVatInvoice={setHasVatInvoice}
        paymentMethod={paymentMethod}
        onChangePaymentMethod={setPaymentMethod}
        liveBreakdown={liveBreakdown}
        onAddParty={onAddParty}
        onAddSku={onAddSku}
        onSubmit={handleSubmitPurchase}
      />

      <ScanModal
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        onDetected={handleKoshQrScan}
        language={language}
        title={tx(language, 'Scan Kosh Bill QR', 'कोश बिल QR स्क्यान गर्नुहोस्')}
        hint={tx(
          language,
          'Point the camera at the QR printed on another Kosh user\'s sales bill. The purchase bill fields will be prefilled automatically.',
          'अर्को कोश प्रयोगकर्ताको बिक्री बिलमा छापिएको QR मा क्यामेरा तेर्साउनुहोस्। खरिद बिलका विवरणहरू स्वतः भरिनेछन्।'
        )}
      />

      {/* Purchase Debit Note Modal */}
      <PurchaseDebitNoteModal
        dnTarget={dnTarget}
        language={language}
        godowns={godowns}
        dnBaseAmount={dnBaseAmount}
        onChangeBaseAmount={setDnBaseAmount}
        dnQtyReturned={dnQtyReturned}
        onChangeQtyReturned={setDnQtyReturned}
        dnMaxReturnQty={dnMaxReturnQty}
        dnGodownId={dnGodownId}
        onChangeGodownId={setDnGodownId}
        dnReason={dnReason}
        onChangeReason={setDnReason}
        dnError={dnError}
        onClose={() => setDnTarget(null)}
        onSubmit={handleSubmitDebitNote}
      />

      {payslipRecord && (
        <Suspense fallback={null}>
          <PayslipModal
            record={payslipRecord}
            company={state.company}
            language={language}
            onClose={() => setPayslipRecord(null)}
          />
        </Suspense>
      )}
    </div>
  );
};
