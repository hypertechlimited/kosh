import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Plus, RotateCcw, Trash2, X, Landmark, Printer, Download, Upload } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { calculateTdsBreakdown, NEPAL_TDS_RULES, roundPaisa } from '../core/doubleEntry';
import { downloadTextFile } from '../core/excelExport';
import { getGodownList } from '../core/irdEngine';
import type { PurchaseBillLineInput } from '../core/ird/purchasesAndParties';
import { calculateNepalSalaryTds2083, getDefaultTaxRulePack, SalaryTdsInput } from '../core/nepalTaxSuite';
import { tx } from '../core/i18n';
import { fromPaisa, parseStrictAmount, toPaisa } from '../core/money';
import { GuideTopicId } from '../core/navigation';
import type { CreatePoLineInput } from '../core/procurementEngine';
import { isReadOnlyRole, StaffRole } from '../core/security';
import { KoshLedgerState, Language, PayrollRecord, PurchaseBill, TaxSlabScheme, TdsCategoryCode } from '../core/types';
import { runPreFilingChecks } from '../core/ird/preFilingChecks';
import { parseKoshQrPayload, type KoshQrPayload } from '../core/koshQr';
import { HowItWorksLink } from './HowItWorksLink';
import { PreFilingBadge } from './compliance/PreFilingBadge';
import { Button, DataTable, DualDateField, Modal, SegmentedTabs, Skeleton, StatusLabel } from './ui';
import { ScanModal } from './ScanModal';
import { PurchaseDebitNoteModal } from './purchases/PurchaseDebitNoteModal';
import { TdsChallanPanel } from './purchases/TdsChallanPanel';

const PayslipModal = lazy(() =>
  import('./purchases/PayslipModal').then((m) => ({ default: m.PayslipModal }))
);
const PurchaseOrdersPanel = lazy(() =>
  import('./purchases/PurchaseOrdersPanel').then((m) => ({ default: m.PurchaseOrdersPanel }))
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
  activeStaffRole,
}) => {
  const readOnlyAuditor = isReadOnlyRole(activeStaffRole);
  const [rulePackMsg, setRulePackMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [subTab, setSubTab] = useState<PurchasesSubTab>(mapPurchasesSubTab(requestedSubTab));
  useEffect(() => {
    if (requestedSubTab) {
      setSubTab(mapPurchasesSubTab(requestedSubTab));
    }
  }, [requestedSubTab]);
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
  const activeDateAd = state.company.activeDateAd ?? '2026-12-17';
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

  // Payroll calculator state
  const [empName, setEmpName] = useState('');
  const [empPan, setEmpPan] = useState('');
  const [annualGross, setAnnualGross] = useState('840000');
  const [annualRet, setAnnualRet] = useState('186000');
  const [annualLifeIns, setAnnualLifeIns] = useState('25000');
  const [annualHealthIns, setAnnualHealthIns] = useState('0');
  const [isCouple, setIsCouple] = useState(false);
  const [isSsf, setIsSsf] = useState(true);
  const [isFemale, setIsFemale] = useState(false);
  const [taxSlabScheme, setTaxSlabScheme] = useState<TaxSlabScheme>(
    state.company.taxSlabScheme ?? 'FY_2083_84_UNIFIED'
  );
  useEffect(() => {
    if (state.company.taxSlabScheme) {
      setTaxSlabScheme(state.company.taxSlabScheme);
    }
  }, [state.company.taxSlabScheme]);
  const [payrollError, setPayrollError] = useState('');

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

  const parseSalaryFields = () => {
    const gross = parseStrictAmount(annualGross, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const ret = parseStrictAmount(annualRet, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const life = parseStrictAmount(annualLifeIns, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const health = parseStrictAmount(annualHealthIns, { allowEmpty: true, emptyValue: 0, allowZero: true });
    return { gross, ret, life, health };
  };

  const liveSalary = useMemo(() => {
    const gross = parseStrictAmount(annualGross, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const ret = parseStrictAmount(annualRet, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const life = parseStrictAmount(annualLifeIns, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const health = parseStrictAmount(annualHealthIns, { allowEmpty: true, emptyValue: 0, allowZero: true });
    return calculateNepalSalaryTds2083({
      annualGrossSalary: gross.ok ? gross.value : 0,
      isMarriedCouple: isCouple,
      isSsfEnrolled: isSsf,
      isFemaleResident: isFemale,
      annualRetirementContribution: ret.ok ? ret.value : 0,
      annualLifeInsurancePremium: life.ok ? life.value : 0,
      annualHealthInsurancePremium: health.ok ? health.value : 0,
      taxSlabScheme,
      rulePack: state.taxRulePack,
    });
  }, [annualGross, isCouple, isSsf, isFemale, annualRet, annualLifeIns, annualHealthIns, taxSlabScheme, state.taxRulePack]);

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

    const qtyNum = Number(inventoryQty);
    if (inventoryItemId && (!qtyNum || qtyNum <= 0)) {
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
        baseAmount: Number(baseAmount),
        hasVatInvoice,
        tdsCategory,
        paymentStatus: resolvedPaymentStatus,
        paymentMethod,
        godownId: inventoryItemId && purchaseGodownId ? purchaseGodownId : undefined,
        inventoryItemId: inventoryItemId || undefined,
        inventoryQty: inventoryItemId ? qtyNum : undefined,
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

  const handleSubmitPayroll = (e: React.FormEvent) => {
    e.preventDefault();
    setPayrollError('');
    const { gross, ret, life, health } = parseSalaryFields();
    if (!gross.ok || gross.value <= 0) {
      setPayrollError(tx(language, 'Enter a valid positive annual gross salary.', 'मान्य वार्षिक कुल तलब राख्नुहोस्।'));
      return;
    }
    if (!ret.ok || !life.ok || !health.ok) {
      setPayrollError(tx(language, 'Enter valid non-negative retirement and insurance amounts.', 'मान्य अवकाश कोष र बीमा रकम राख्नुहोस्।'));
      return;
    }
    try {
      onPostPayroll({
        dateAd: activeDateAd,
        employeeName: empName,
        panNo: empPan,
        annualGrossSalary: gross.value,
        isMarriedCouple: isCouple,
        isSsfEnrolled: isSsf,
        isFemaleResident: isFemale,
        annualRetirementContribution: ret.value,
        annualLifeInsurancePremium: life.value,
        annualHealthInsurancePremium: health.value,
        taxSlabScheme,
      });
      setEmpName('');
      setEmpPan('');
    } catch (err) {
      setPayrollError(err instanceof Error ? err.message : 'Failed to post payroll.');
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
          />
        </Suspense>
      )}

      {subTab === 'purchases' && (
        <>
          <section
            id="purchase-entry-card"
            className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden ${focusTarget === 'purchase-entry-card' ? 'kosh-focus-highlight' : ''}`}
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
                          <span className="font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">{p.billRefNo}</span>
                          <PreFilingBadge issues={preFilingIssuesByPurchase[p.id]} language={language} />
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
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
                        <div className="font-medium text-slate-900 dark:text-slate-100">{p.supplierName}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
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
                        <div className="text-xs text-slate-400 dark:text-slate-500">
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
                          <div className="text-xs text-slate-500 dark:text-slate-400">{p.tdsRatePercent}%</div>
                        </div>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500">0.00</span>
                      ),
                  },
                  {
                    key: 'net',
                    header: tx(language, 'Net Payable', 'तिर्नुपर्ने खुद'),
                    align: 'right',
                    numeric: true,
                    cell: (p) => (
                      <span className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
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
                            <span className="text-xs text-slate-400 dark:text-slate-500 px-1">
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
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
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
                      cell: (dn) => <span className="font-mono text-slate-700 dark:text-slate-300">{dn.originalBillRefNo}</span>,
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
                        <div className="text-slate-700 dark:text-slate-300">
                          <span className="font-medium text-slate-900 dark:text-slate-100">{dn.supplierName}</span> — {dn.reasonDetail}
                          {dn.reversedTdsAmount ? (
                            <span className="block text-xs text-emerald-700 dark:text-emerald-400 font-mono">
                              Reversed undeposited TDS: {formatNpr(dn.reversedTdsAmount, true, language)}
                            </span>
                          ) : null}
                          {dn.tdsCreditAdjustmentNote ? (
                            <span className="block text-xs text-amber-700 dark:text-amber-400">{dn.tdsCreditAdjustmentNote}</span>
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
                        <span className="font-medium text-slate-900 dark:text-slate-100">-{formatNpr(dn.totalAmount, false, language)}</span>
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
        <div
          id="payroll-engine-card"
          className={`grid grid-cols-1 lg:grid-cols-12 gap-6 items-start ${focusTarget === 'payroll-engine-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
        >
          <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {tx(language, `FY ${state.company.fiscalYear} Payroll & Salary TDS`, `आ.व. ${state.company.fiscalYear} तलब र आयकर`)}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tx(
                  language,
                  'Supports Finance Act 2083/84 Unified Schedule (10L/15L/25L/40L) & 2082/83 Classic slabs (1% SST waived for SSF, 10% female rebate).',
                  'आर्थिक ऐन २०८३/८४ एकीकृत स्ल्याब (१०–४० लाख) र २०८२/८३ स्ल्याब समर्थन गर्छ (SSF मा १% SST छुट, महिला १०% छुट)।'
                )}
              </p>
            </div>

            {payrollError && (
              <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded">{payrollError}</div>
            )}

            <form onSubmit={handleSubmitPayroll} className="space-y-3 text-xs">
              <div>
                <label htmlFor="pay-scheme" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Statutory Tax Slab Schedule', 'वैधानिक आयकर स्ल्याब तालिका')}
                </label>
                <select
                  id="pay-scheme"
                  value={taxSlabScheme}
                  onChange={(e) => setTaxSlabScheme(e.target.value as TaxSlabScheme)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                >
                  <option value="FY_2083_84_UNIFIED">
                    {tx(language, 'FY 2083/84 Unified Schedule (10L / 15L / 25L / 40L · 1%–29%)', 'आ.व. २०८३/८४ एकीकृत (१०लाख / १५लाख / २५लाख / ४०लाख · १%–२९%)')}
                  </option>
                  <option value="FY_2082_83_CLASSIC">
                    {tx(language, 'FY 2082/83 Classic Schedule (5L Single / 6L Couple · 1%–39%)', 'आ.व. २०८२/८३ पुरानो स्ल्याब (५लाख एकल / ६लाख दम्पती · १%–३९%)')}
                  </option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pay-emp" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Employee Name', 'कर्मचारीको नाम')}
                  </label>
                  <input id="pay-emp" type="text" value={empName} onChange={(e) => setEmpName(e.target.value)} placeholder="Sita Sharma" className="w-full px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md" />
                </div>
                <div>
                  <label htmlFor="pay-pan" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Personal PAN', 'व्यक्तिगत प्यान')}
                  </label>
                  <input id="pay-pan" type="text" maxLength={9} value={empPan} onChange={(e) => setEmpPan(e.target.value)} placeholder="108492014" className="w-full px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pay-gross" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Annual Gross Salary', 'वार्षिक कुल तलब')}
                  </label>
                  <input id="pay-gross" type="number" min="0" value={annualGross} onChange={(e) => setAnnualGross(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono" />
                </div>
                <div>
                  <label htmlFor="pay-ret" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Annual SSF / EPF / CIT', 'वार्षिक SSF / EPF / CIT')}
                  </label>
                  <input id="pay-ret" type="number" min="0" value={annualRet} onChange={(e) => setAnnualRet(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pay-life" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Life Insurance (Max 40k)', 'जीवन बीमा (अधिकतम ४० हजार)')}
                  </label>
                  <input id="pay-life" type="number" min="0" value={annualLifeIns} onChange={(e) => setAnnualLifeIns(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono" />
                </div>
                <div>
                  <label htmlFor="pay-health" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Health Insurance (Max 20k)', 'स्वास्थ्य बीमा (अधिकतम २० हजार)')}
                  </label>
                  <input id="pay-health" type="number" min="0" value={annualHealthIns} onChange={(e) => setAnnualHealthIns(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono" />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1 text-slate-700 dark:text-slate-300">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={isSsf} onChange={(e) => setIsSsf(e.target.checked)} />
                  {tx(language, 'Enrolled in SSF (Waives 1% SST)', 'SSF मा दर्ता (१% सामाजिक सुरक्षा कर छुट)')}
                </label>
                {taxSlabScheme === 'FY_2082_83_CLASSIC' && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={isCouple} onChange={(e) => setIsCouple(e.target.checked)} />
                    {tx(language, 'Couple Slab (6L)', 'दम्पती स्ल्याब (६ लाख)')}
                  </label>
                )}
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={isFemale} onChange={(e) => setIsFemale(e.target.checked)} />
                  {tx(language, 'Resident Female (-10% Rebate)', 'आवासीय महिला (-१०% कर छुट)')}
                </label>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md space-y-1.5">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>{tx(language, 'Assessable Taxable Income', 'करयोग्य वार्षिक आय')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(liveSalary.taxableIncome, true, language)}</span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>{tx(language, 'Annual Tax (Net of Female Rebate)', 'खुद वार्षिक आयकर')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(liveSalary.netAnnualTax, true, language)}</span>
                </div>
                <div className="flex justify-between text-amber-800 dark:text-amber-400">
                  <span>{tx(language, 'Monthly Salary TDS (GL 2200)', 'मासिक तलब कर TDS (GL 2200)')}</span>
                  <span className="font-mono tabular-nums">{formatNpr(liveSalary.monthlySalaryTds, true, language)}</span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>{tx(language, 'Monthly SSF/PF Deduction (Employee + Employer)', 'मासिक SSF/PF कट्टी (कर्मचारी + रोजगारदाता)')}</span>
                  <span className="font-mono tabular-nums">
                    {formatNpr(liveSalary.monthlyRetirementEmployee + liveSalary.monthlyRetirementEmployer, true, language)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-slate-900 dark:text-slate-100 border-t border-slate-200 dark:border-slate-800 pt-1.5">
                  <span>{tx(language, 'Monthly Net Salary Payout (GL 1020)', 'मासिक खुद भुक्तानी तलब (GL 1020)')}</span>
                  <span className="font-mono tabular-nums text-teal-800 dark:text-teal-400">{formatNpr(liveSalary.monthlyNetPay, true, language)}</span>
                </div>
              </div>

              <Button type="submit" size="sm" variant="primary" className="w-full" disabled={readOnlyAuditor}>
                {tx(language, 'Post Monthly Payroll Voucher', 'मासिक तलब भौचर पोस्ट गर्नुहोस्')}
              </Button>
            </form>

            {/* Versioned FY Tax Rule Pack JSON Override */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {tx(language, 'Versioned FY Tax Rule Pack', 'संस्करणकृत आ.व. कर नियम प्याक')}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    {state.taxRulePack
                      ? `${state.taxRulePack.title} (FY ${state.taxRulePack.effectiveFy})`
                      : tx(
                          language,
                          'Built-in Finance Act 2083/84 Unified Slabs',
                          'आन्तरिक आर्थिक ऐन २०८३/८४ स्ल्याब'
                        )}
                  </p>
                </div>
                <StatusLabel
                  tone={
                    state.taxRulePack
                      ? state.taxRulePack.trustLevel === 'VERIFIED_BUILTIN'
                        ? 'positive'
                        : 'caution'
                      : 'neutral'
                  }
                  showIcon={false}
                >
                  {state.taxRulePack
                    ? state.taxRulePack.trustLevel === 'VERIFIED_BUILTIN'
                      ? state.taxRulePack.packId
                      : `${state.taxRulePack.packId} · ${tx(language, 'CUSTOM', 'कस्टम')}`
                    : 'BUILT-IN'}
                </StatusLabel>
              </div>

              {rulePackMsg && (
                <div
                  className={`p-2 rounded border ${
                    rulePackMsg.ok
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200'
                  }`}
                >
                  {rulePackMsg.text}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  onClick={() => {
                    const pack = state.taxRulePack ?? getDefaultTaxRulePack(state.company.fiscalYear);
                    downloadTextFile(
                      `kosh-tax-rule-pack-${pack.effectiveFy.replace('/', '-')}.json`,
                      JSON.stringify(pack, null, 2),
                      'application/json;charset=utf-8;'
                    );
                  }}
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  {tx(language, 'Download Rule JSON', 'नियम JSON डाउनलोड')}
                </Button>

                {onApplyTaxRulePack && !readOnlyAuditor && (
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/60 rounded cursor-pointer hover:bg-teal-100 dark:hover:bg-teal-900/50">
                    <Upload className="w-3 h-3" aria-hidden="true" />
                    <span>{tx(language, 'Import Custom FY JSON', 'नयाँ आ.व. JSON आयात')}</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="sr-only"
                      onChange={async (e) => {
                        setRulePackMsg(null);
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          const raw = await file.text();
                          onApplyTaxRulePack(raw);
                          setRulePackMsg({
                            ok: true,
                            text: tx(
                              language,
                              `Loaded rule pack "${file.name}".`,
                              `कर नियम प्याक "${file.name}" लागू गरियो।`
                            ),
                          });
                        } catch (err) {
                          setRulePackMsg({
                            ok: false,
                            text:
                              err instanceof Error
                                ? err.message
                                : tx(language, 'Invalid Tax Rule Pack JSON.', 'अमान्य कर नियम JSON।'),
                          });
                        }
                      }}
                    />
                  </label>
                )}
              </div>
            </div>
          </section>

          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tx(language, 'Posted Payroll & Salary TDS Register', 'पोस्ट गरिएको तलब र कर दर्ता')}
              </h3>
              {pendingPayrollStatutory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSubTab('challan')}
                  className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
                >
                  {tx(language, 'Open TDS/SSF Challan', 'TDS/SSF दाखिला खोल्नुहोस्')} ({pendingPayrollStatutory.length}) →
                </button>
              )}
            </div>
            <div className="p-3 md:p-0">
              <DataTable
                rows={state.payrollRecords ?? []}
                rowKey={(pr) => pr.id}
                caption={tx(language, 'Posted payroll and salary TDS register', 'पोस्ट गरिएको तलब र कर दर्ता')}
                emptyTitle={tx(language, 'No payroll vouchers posted yet.', 'अहिलेसम्म कुनै तलब भौचर पोस्ट भएको छैन।')}
                columns={[
                  {
                    key: 'payrollNo',
                    primary: true,
                    header: tx(language, 'Payroll No', 'तलब नं'),
                    cell: (pr) => <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{pr.payrollNo}</span>,
                  },
                  {
                    key: 'date',
                    header: tx(language, 'Date (BS)', 'मिति (वि.सं.)'),
                    muted: true,
                    cell: (pr) => formatBsDisplay(pr.dateBs, language),
                  },
                  {
                    key: 'employee',
                    header: tx(language, 'Employee', 'कर्मचारी'),
                    cell: (pr) => (
                      <div>
                        <div className="font-medium text-slate-900 dark:text-slate-100">{pr.employeeName}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          {pr.isSsfEnrolled ? 'SSF 31%' : tx(language, 'Standard', 'सामान्य')} · {tx(language, 'PAN', 'प्यान')} {pr.panNo || 'N/A'}
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: 'gross',
                    header: tx(language, 'Monthly Gross', 'मासिक कुल'),
                    align: 'right',
                    numeric: true,
                    cell: (pr) => formatNpr(pr.monthlyGross, false, language),
                  },
                  {
                    key: 'tds',
                    header: tx(language, 'Salary TDS', 'तलब TDS'),
                    align: 'right',
                    numeric: true,
                    cell: (pr) => <span className="text-amber-800 dark:text-amber-400">{formatNpr(pr.monthlySalaryTds, false, language)}</span>,
                  },
                  {
                    key: 'net',
                    header: tx(language, 'Net Paid', 'खुद भुक्तान'),
                    align: 'right',
                    numeric: true,
                    cell: (pr) => <span className="font-semibold text-slate-900 dark:text-slate-100">{formatNpr(pr.monthlyNetPay, false, language)}</span>,
                  },
                  {
                    key: 'status',
                    header: tx(language, 'Statutory Status', 'दाखिला अवस्था'),
                    cell: (pr) => (
                      <div className="inline-flex items-center gap-2 whitespace-nowrap">
                        <StatusLabel tone={pr.tdsDeposited ? 'positive' : 'caution'} showIcon={false}>
                          TDS: {pr.tdsDeposited ? tx(language, 'Paid', 'दाखिला') : tx(language, 'Due', 'बाँकी')}
                        </StatusLabel>
                        <StatusLabel tone={pr.ssfDeposited ? 'positive' : 'caution'} showIcon={false}>
                          SSF: {pr.ssfDeposited ? tx(language, 'Paid', 'दाखिला') : tx(language, 'Due', 'बाँकी')}
                        </StatusLabel>
                      </div>
                    ),
                  },
                  {
                    key: 'payslip',
                    header: tx(language, 'Payslip', 'तलब पुर्जी'),
                    align: 'right',
                    cell: (pr) => (
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => setPayslipRecord(pr)}
                      >
                        <Printer className="w-3 h-3" aria-hidden="true" />
                        {tx(language, 'Payslip', 'पुर्जी')}
                      </Button>
                    ),
                  },
                ]}
              />
            </div>
          </section>
        </div>
      )}

      {/* Record Purchase Modal */}
      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        labelledBy="new-purchase-title"
        title={tx(language, 'Record Purchase / Expense & TDS', 'खरिद / खर्च र TDS दर्ता गर्नुहोस्')}
        maxWidthClass={multiLineMode ? 'max-w-3xl' : 'max-w-lg'}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 -mt-2">
          <Button
            type="button"
            size="xs"
            variant={multiLineMode ? 'primary' : 'secondary'}
            onClick={() => {
              setFormError('');
              setMultiLineMode((prev) => {
                const next = !prev;
                if (next && purchaseLines.length === 1 && (inventoryItemId || Number(baseAmount) > 0)) {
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
          >
            {multiLineMode
              ? tx(language, 'Switch to Single-line', 'एकल-लाइन मोडमा जानुहोस्')
              : tx(language, 'Expand Multi-line Bill', 'बहु-लाइन बिल खोल्नुहोस्')}
          </Button>
          <Button
            size="sm"
            variant="subtle"
            onClick={() => setScanOpen(true)}
          >
            <Landmark className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Scan Kosh QR', 'कोश QR स्क्यान')}
          </Button>
        </div>

            {formError && (
              <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded">{formError}</div>
            )}

            {scannedBill && (
              <div className="p-2.5 text-xs text-teal-900 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">
                    {tx(language, 'Scanned Kosh bill', 'स्क्यान गरिएको कोश बिल')}: {scannedBill.bill}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setScannedBill(null);
                      setScanNotice('');
                    }}
                    className="text-teal-700 dark:text-teal-300 hover:text-teal-900 dark:hover:text-teal-100"
                    aria-label={tx(language, 'Clear scanned bill', 'स्क्यान गरिएको बिल मेटाउनुहोस्')}
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
                <p>
                  {scannedBill.seller || tx(language, 'Unknown seller', 'अज्ञात विक्रेता')}
                  {scannedBill.pan ? ` · PAN ${scannedBill.pan}` : ''}
                </p>
                <p className="tabular-nums">
                  {tx(language, 'Taxable', 'करयोग्य')} NPR {scannedBill.taxable.toFixed(2)} · VAT NPR{' '}
                  {scannedBill.vat.toFixed(2)} · {tx(language, 'Total', 'जम्मा')} NPR {scannedBill.total.toFixed(2)}
                </p>
                {scanNotice ? <p className="text-teal-800 dark:text-teal-300">{scanNotice}</p> : null}
              </div>
            )}

            <form onSubmit={handleSubmitPurchase} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pur-supplier" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Supplier / Vendor', 'आपूर्तिकर्ता / साहु')}
                  </label>
                  <select id="pur-supplier" value={partyId} onChange={(e) => setPartyId(e.target.value)} className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md">
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="pur-billno" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Supplier Invoice No', 'आपूर्तिकर्ता बिल नं')}
                  </label>
                  <input id="pur-billno" type="text" value={supplierInvoiceNo} onChange={(e) => setSupplierInvoiceNo(e.target.value)} placeholder="e.g. RENT-POUSH-83" className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono" />
                </div>
              </div>

              {multiLineMode ? (
                <div className="space-y-2.5 border border-slate-200 dark:border-slate-700 rounded-md p-3 bg-slate-50/70 dark:bg-slate-800/40">
                  <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span>{tx(language, 'Bill Line Items (SKU or Expense)', 'बिल लाइन विवरण (सामान वा खर्च)')}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setPurchaseLines((prev) => [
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
                      className="text-teal-700 dark:text-teal-400 hover:underline font-medium"
                    >
                      + {tx(language, 'Add line', 'लाइन थप्नुहोस्')}
                    </button>
                  </div>
                  {purchaseLines.map((line, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center text-xs">
                      <select
                        aria-label={tx(language, `Line ${idx + 1} SKU`, `लाइन ${idx + 1} SKU`)}
                        value={line.itemId}
                        onChange={(e) =>
                          setPurchaseLines((prev) =>
                            prev.map((l, i) => (i === idx ? { ...l, itemId: e.target.value } : l))
                          )
                        }
                        className="col-span-4 px-2 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                      >
                        <option value="">{tx(language, 'Expense Head', 'खर्च शीर्षक')}</option>
                        {state.inventory.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.sku} · {it.name}
                          </option>
                        ))}
                      </select>
                      {line.itemId ? (
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          aria-label={tx(language, `Line ${idx + 1} quantity`, `लाइन ${idx + 1} परिमाण`)}
                          value={line.qty}
                          onChange={(e) =>
                            setPurchaseLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, qty: e.target.value } : l))
                            )
                          }
                          placeholder={tx(language, 'Qty', 'परिमाण')}
                          className="col-span-2 px-2 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono text-right"
                        />
                      ) : (
                        <select
                          aria-label={tx(language, `Line ${idx + 1} expense account`, `लाइन ${idx + 1} खर्च खाता`)}
                          value={line.expenseAccountCode}
                          onChange={(e) =>
                            setPurchaseLines((prev) =>
                              prev.map((l, i) =>
                                i === idx ? { ...l, expenseAccountCode: e.target.value } : l
                              )
                            )
                          }
                          className="col-span-2 px-2 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                        >
                          {expenseAccounts.map((acc) => (
                            <option key={acc.code} value={acc.code}>
                              {acc.code}
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        aria-label={tx(language, `Line ${idx + 1} amount`, `लाइन ${idx + 1} रकम`)}
                        value={line.baseAmount}
                        onChange={(e) =>
                          setPurchaseLines((prev) =>
                            prev.map((l, i) => (i === idx ? { ...l, baseAmount: e.target.value } : l))
                          )
                        }
                        placeholder={tx(language, 'Amount', 'रकम')}
                        className="col-span-3 px-2 py-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono text-right"
                      />
                      <label className="col-span-2 inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        <input
                          type="checkbox"
                          disabled={!hasVatInvoice}
                          checked={hasVatInvoice && line.isVatApplicable}
                          onChange={(e) =>
                            setPurchaseLines((prev) =>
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
                        onClick={() => setPurchaseLines((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label={tx(language, 'Remove line', 'लाइन हटाउनुहोस्')}
                        className="col-span-1 flex justify-center text-rose-600 dark:text-rose-400 disabled:opacity-30"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  {purchaseLines.some((l) => Boolean(l.itemId)) && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-700">
                      {godowns.length > 1 && (
                        <div>
                          <label htmlFor="pur-ml-godown" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            {tx(language, 'Destination Godown', 'प्राप्त हुने गोदाम')}
                          </label>
                          <select
                            id="pur-ml-godown"
                            value={purchaseGodownId}
                            onChange={(e) => setPurchaseGodownId(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                          >
                            {godowns.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <div>
                        <label htmlFor="pur-ml-landed" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {tx(language, 'Landed Freight (NPR)', 'ढुवानी खर्च (रु.)')}
                        </label>
                        <input
                          id="pur-ml-landed"
                          type="number"
                          min="0"
                          step="0.01"
                          value={landedCostAmount}
                          onChange={(e) => setLandedCostAmount(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono"
                        />
                      </div>
                      {Number(landedCostAmount) > 0 && (
                        <div>
                          <label htmlFor="pur-ml-landed-acc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            {tx(language, 'Freight Paid From', 'ढुवानी भुक्तान खाता')}
                          </label>
                          <select
                            id="pur-ml-landed-acc"
                            value={landedCostAccountCode}
                            onChange={(e) => setLandedCostAccountCode(e.target.value as '1010' | '1020')}
                            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded"
                          >
                            <option value="1020">{tx(language, 'Bank (GL 1020)', 'बैंक (GL 1020)')}</option>
                            <option value="1010">{tx(language, 'Cash (GL 1010)', 'नगद (GL 1010)')}</option>
                          </select>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="pur-sku" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {tx(language, 'Inventory Stock Restock (Optional)', 'स्टक सामान थप (ऐच्छिक)')}
                      </label>
                      <select
                        id="pur-sku"
                        value={inventoryItemId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setInventoryItemId(nextId);
                          const skuObj = state.inventory.find((i) => i.id === nextId);
                          setPurchaseUnit(skuObj?.unit ?? '');
                        }}
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                      >
                        <option value="">{tx(language, 'Expense / Non-Inventory Bill', 'सामान्य खर्च / गैर-स्टक बिल')}</option>
                        {state.inventory.map((item) => (
                          <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>
                        ))}
                      </select>
                    </div>
                    {inventoryItemId ? (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label htmlFor="pur-qty" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            {tx(language, 'Restock Qty', 'थप परिमाण')}
                          </label>
                          <input id="pur-qty" type="number" min="1" step="1" value={inventoryQty} onChange={(e) => setInventoryQty(e.target.value)} className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono" />
                        </div>
                        <div>
                          <label htmlFor="pur-unit" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            {tx(language, 'Unit', 'इकाइ')}
                          </label>
                          <select id="pur-unit" value={purchaseUnit} onChange={(e) => setPurchaseUnit(e.target.value)} className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md">
                            {selectedRestockSku && <option value={selectedRestockSku.unit}>{selectedRestockSku.unit}</option>}
                            {selectedRestockSku?.altUnit && (
                              <option value={selectedRestockSku.altUnit}>{selectedRestockSku.altUnit}</option>
                            )}
                          </select>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label htmlFor="pur-expense" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {tx(language, 'Expense / Purchase Head', 'खर्च / खरिद शीर्षक')}
                        </label>
                        <select id="pur-expense" value={expenseAccountCode} onChange={(e) => setExpenseAccountCode(e.target.value)} className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md">
                          {expenseAccounts.map((acc) => (
                            <option key={acc.code} value={acc.code}>{acc.code} · {acc.name}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {inventoryItemId && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md">
                      <div>
                        <label htmlFor="pur-landed" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {tx(language, 'Landed Freight (NPR)', 'ढुवानी खर्च (रु.)')}
                        </label>
                        <input id="pur-landed" type="number" min="0" step="0.01" value={landedCostAmount} onChange={(e) => setLandedCostAmount(e.target.value)} className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono" />
                      </div>
                      <div>
                        <label htmlFor="pur-batch" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {tx(language, 'Batch / Lot No', 'ब्याच / लट नं')}
                        </label>
                        <input id="pur-batch" type="text" value={batchNo} onChange={(e) => setBatchNo(e.target.value)} placeholder="LOT-83" className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono" />
                      </div>
                      <div className="sm:col-span-2">
                        <DualDateField
                          id="pur-exp"
                          label={tx(language, 'Expiry Date (Optional)', 'म्याद मिति (ऐच्छिक)')}
                          value={expiryDateAd}
                          onChange={setExpiryDateAd}
                          language={language}
                          allowEmpty
                          compact
                        />
                      </div>
                      {godowns.length > 1 && (
                        <div>
                          <label htmlFor="pur-godown" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            {tx(language, 'Destination Godown', 'प्राप्त हुने गोदाम')}
                          </label>
                          <select id="pur-godown" value={purchaseGodownId} onChange={(e) => setPurchaseGodownId(e.target.value)} className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded">
                            {godowns.map((g) => (
                              <option key={g.id} value={g.id}>{g.name}</option>
                            ))}
                          </select>
                        </div>
                      )}
                      {Number(landedCostAmount) > 0 && (
                        <div>
                          <label htmlFor="pur-landed-acc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            {tx(language, 'Freight Paid From', 'ढुवानी भुक्तान खाता')}
                          </label>
                          <select id="pur-landed-acc" value={landedCostAccountCode} onChange={(e) => setLandedCostAccountCode(e.target.value as '1010' | '1020')} className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded">
                            <option value="1020">{tx(language, 'Bank (GL 1020)', 'बैंक (GL 1020)')}</option>
                            <option value="1010">{tx(language, 'Cash (GL 1010)', 'नगद (GL 1010)')}</option>
                          </select>
                        </div>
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
                    onChange={setDateAd}
                    language={language}
                    compact
                  />
                </div>
                {!multiLineMode && (
                  <div>
                    <label htmlFor="pur-amount" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Base Amount (Excl. VAT)', 'आधार रकम (भ्याट बाहेक)')}
                    </label>
                    <input id="pur-amount" type="number" min="1" step="0.01" value={baseAmount} onChange={(e) => setBaseAmount(e.target.value)} className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono" />
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="pur-tds" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Nepal TDS Category', 'नेपाल TDS वर्ग')}
                </label>
                <select id="pur-tds" value={tdsCategory} onChange={(e) => setTdsCategory(e.target.value as TdsCategoryCode | 'NONE')} className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md">
                  <option value="NONE">{tx(language, 'No TDS Applicable (0%)', 'TDS नलाग्ने (०%)')}</option>
                  {Object.values(NEPAL_TDS_RULES).map((rule) => (
                    <option key={rule.code} value={rule.code}>{rule.label}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={hasVatInvoice} onChange={(e) => setHasVatInvoice(e.target.checked)} />
                  {tx(language, 'Supplier issued 13% VAT Tax Invoice', 'आपूर्तिकर्ताले १३% भ्याट बिल दिएको छ')}
                </label>

                <select
                  aria-label={tx(language, 'Payment method', 'भुक्तानी विधि')}
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as 'PAYABLE' | 'CASH' | 'BANK')}
                  className="px-3 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
                >
                  <option value="PAYABLE">{tx(language, 'Credit (Payable)', 'उधारो (तिर्न बाँकी)')}</option>
                  <option value="CASH">{tx(language, 'Paid via Cash (GL 1010)', 'नगद भुक्तान (GL 1010)')}</option>
                  <option value="BANK">{tx(language, 'Paid via Bank (GL 1020)', 'बैंक मार्फत भुक्तान (GL 1020)')}</option>
                </select>
              </div>

              {liveBreakdown && (
                <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md space-y-1 text-xs">
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>{tx(language, 'Gross Bill (Base + 13% Input VAT)', 'कुल बिल (आधार + १३% खरिद भ्याट)')}</span>
                    <span className="font-mono tabular-nums">{formatNpr(liveBreakdown.grossAmount, true, language)}</span>
                  </div>
                  <div className="flex justify-between text-amber-800 dark:text-amber-300">
                    <span>{tx(language, `TDS Deduction (${liveBreakdown.tdsRatePercent}% on Base)`, `TDS कट्टी (${liveBreakdown.tdsRatePercent}%)`)}</span>
                    <span className="font-mono tabular-nums">-{formatNpr(liveBreakdown.tdsAmount, true, language)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-slate-900 dark:text-slate-100 border-t border-slate-200 dark:border-slate-700 pt-1">
                    <span>{tx(language, 'Net Payable to Supplier', 'आपूर्तिकर्तालाई तिर्नुपर्ने खुद')}</span>
                    <span className="font-mono tabular-nums">{formatNpr(liveBreakdown.netPayable, true, language)}</span>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button size="sm" variant="secondary" onClick={() => setShowModal(false)}>
                  {tx(language, 'Cancel', 'रद्द गर्नुहोस्')}
                </Button>
                <Button type="submit" size="sm" variant="primary">
                  {tx(language, 'Post Purchase & TDS', 'खरिद र TDS पोस्ट गर्नुहोस्')}
                </Button>
              </div>
            </form>
      </Modal>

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
