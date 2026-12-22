import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Plus, RotateCcw, X, Landmark, Printer, Download, Upload } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { calculateTdsBreakdown, NEPAL_TDS_RULES, roundPaisa } from '../core/doubleEntry';
import { downloadTextFile } from '../core/excelExport';
import { calculateNepalSalaryTds2083, getDefaultTaxRulePack, SalaryTdsInput } from '../core/nepalTaxSuite';
import { tx } from '../core/i18n';
import { parseStrictAmount } from '../core/money';
import { GuideTopicId } from '../core/navigation';
import type { CreatePoLineInput } from '../core/procurementEngine';
import { isReadOnlyRole, StaffRole } from '../core/security';
import { KoshLedgerState, Language, PayrollRecord, PurchaseBill, TaxSlabScheme, TdsCategoryCode } from '../core/types';
import { parseKoshQrPayload, type KoshQrPayload } from '../core/koshQr';
import { HowItWorksLink } from './HowItWorksLink';
import { Button, DataTable, Modal, SegmentedTabs, Skeleton, StatusLabel } from './ui';
import { ScanModal } from './ScanModal';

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
  const [hasVatInvoice, setHasVatInvoice] = useState(false);
  const [tdsCategory, setTdsCategory] = useState<TdsCategoryCode | 'NONE'>('RENT_10');
  const [paymentStatus, setPaymentStatus] = useState<'PAID' | 'PAYABLE'>('PAYABLE');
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

  const liveBreakdown = useMemo(() => {
    const val = Number(baseAmount);
    if (!val || val <= 0) return null;
    try {
      return calculateTdsBreakdown({ baseAmount: val, hasVatInvoice, tdsCategory });
    } catch {
      return null;
    }
  }, [baseAmount, hasVatInvoice, tdsCategory]);

  const parseSalaryFields = () => {
    const gross = parseStrictAmount(annualGross, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const ret = parseStrictAmount(annualRet, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const life = parseStrictAmount(annualLifeIns, { allowEmpty: true, emptyValue: 0, allowZero: true });
    const health = parseStrictAmount(annualHealthIns, { allowEmpty: true, emptyValue: 0, allowZero: true });
    return { gross, ret, life, health };
  };

  const liveSalary = useMemo(() => {
    const { gross, ret, life, health } = parseSalaryFields();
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
    const parsedLanded = inventoryItemId
      ? parseStrictAmount(landedCostAmount, { allowEmpty: true, emptyValue: 0, allowZero: true })
      : null;
    if (parsedLanded && !parsedLanded.ok) {
      setFormError(tx(language, `Landed cost: ${parsedLanded.error}`, `ढुवानी/अन्य लागत: ${parsedLanded.error}`));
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
        paymentStatus,
        inventoryItemId: inventoryItemId || undefined,
        inventoryQty: inventoryItemId ? qtyNum : undefined,
        purchaseUnit: inventoryItemId ? purchaseUnit || selectedRestockSku?.unit : undefined,
        landedCostAmount: parsedLanded ? parsedLanded.value : undefined,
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
      setFormError(err instanceof Error ? err.message : 'Unable to record bill.');
    }
  };

  const openDebitNoteModal = (p: PurchaseBill) => {
    const remaining = Math.max(0, p.baseAmount - (p.returnedAmount ?? 0));
    setDnTarget(p);
    setDnBaseAmount(String(remaining));
    setDnQtyReturned(p.inventoryQty ? String(p.inventoryQty) : '');
    setDnReason('');
    setDnError('');
  };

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
    try {
      onIssueDebitNote({
        originalPurchaseId: dnTarget.id,
        dateAd: activeDateAd,
        returnBaseAmount: parsedDnBase.value,
        inventoryQtyReturned: parsedDnQty ? parsedDnQty.value : undefined,
        reasonDetail: dnReason,
      });
      setDnTarget(null);
    } catch (err) {
      setDnError(err instanceof Error ? err.message : 'Unable to issue Debit Note.');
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
    <div className="space-y-6">
      {/* Sub-navigation + Action */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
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

        <div className="flex flex-wrap items-center gap-3">
          {onOpenGuide && (
            <HowItWorksLink
              topic={subTab === 'payroll' ? 'payroll_assets' : 'purchases'}
              language={language}
              onOpenGuide={onOpenGuide}
            />
          )}
          {subTab === 'purchases' && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setFormError('');
                setShowModal(true);
              }}
              className="whitespace-nowrap w-fit"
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
                        <div className="font-mono font-medium text-slate-900 dark:text-slate-100">{p.billRefNo}</div>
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
                    cell: (p) => {
                      const remainingBase = p.baseAmount - (p.returnedAmount ?? 0);
                      return (
                        <div className="flex flex-wrap items-center gap-2 whitespace-nowrap">
                          {p.tdsAmount === 0 ? (
                            <StatusLabel tone="neutral" showIcon={false}>
                              {tx(language, 'No TDS', 'TDS छैन')}
                            </StatusLabel>
                          ) : p.tdsDeposited ? (
                            <StatusLabel tone="positive">
                              {tx(language, 'Deposited', 'दाखिला भयो')}
                            </StatusLabel>
                          ) : (
                            <>
                              <StatusLabel tone="caution">
                                {tx(language, 'Due', 'म्याद')} {formatBsDisplay(p.tdsDueDateBs, language)}
                              </StatusLabel>
                              <Button
                                size="xs"
                                variant="subtle"
                                onClick={() => onDepositTds(p.id)}
                              >
                                {tx(language, 'Deposit', 'दाखिला')}
                              </Button>
                            </>
                          )}
                          {remainingBase > 0 && (
                            <Button
                              size="xs"
                              variant="secondary"
                              onClick={() => openDebitNoteModal(p)}
                            >
                              <RotateCcw className="w-3 h-3" aria-hidden="true" />
                              {tx(language, 'Debit Note', 'डेबिट नोट')}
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
        <div
          id="tds-deposit-card"
          className={`space-y-6 ${focusTarget === 'tds-deposit-card' ? 'kosh-focus-highlight rounded-lg' : ''}`}
        >
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {tx(language, 'Pending Vendor/Rent TDS (GL 2200)', 'बाँकी आपूर्तिकर्ता/भाडा TDS (GL 2200)')}
              </p>
              <p className="mt-1.5 text-xl font-semibold text-amber-700 dark:text-amber-400 font-mono tabular-nums">
                {formatNpr(statutorySummary.vendorTds, true, language)}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {tx(language, 'Pending Salary TDS (Heading 11112)', 'बाँकी पारिश्रमिक TDS (शीर्षक ११११२)')}
              </p>
              <p className="mt-1.5 text-xl font-semibold text-amber-700 dark:text-amber-400 font-mono tabular-nums">
                {formatNpr(statutorySummary.salaryTds, true, language)}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {tx(language, 'Pending SSF / EPF Payable (GL 2300)', 'बाँकी SSF / सञ्चय कोष (GL 2300)')}
              </p>
              <p className="mt-1.5 text-xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                {formatNpr(statutorySummary.ssfPayable, true, language)}
              </p>
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                  {tx(language, 'IRD e-TDS & SSF Challan Remittance Desk', 'IRD e-TDS र SSF दाखिला डेस्क')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tx(
                    language,
                    'Deposit withheld taxes by the 25th of next BS month to clear GL 2200 / GL 2300 against Bank (GL 1020).',
                    'बैंक (GL 1020) बाट अर्को महिनाको २५ गते भित्र कट्टा कर दाखिला गरी GL 2200 / 2300 फर्स्योट गर्नुहोस्।'
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="challan-ref-input" className="text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  {tx(language, 'Bank / e-TDS Voucher Ref:', 'बैंक / e-TDS भौचर नं:')}
                </label>
                <input
                  id="challan-ref-input"
                  type="text"
                  value={challanRef}
                  onChange={(e) => setChallanRef(e.target.value)}
                  placeholder={tx(language, 'Optional Challan No', 'ऐच्छिक भौचर नं')}
                  className="px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono w-44"
                />
              </div>
            </div>

            {challanError && (
              <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded">{challanError}</div>
            )}

            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
                  {tx(language, '1. Pending Vendor / Service / Rent TDS', '१. बाँकी सेवा / आपूर्तिकर्ता / घरभाडा TDS')} ({pendingVendorTdsBills.length})
                </h3>
                {pendingVendorTdsBills.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 p-3 bg-slate-50 dark:bg-slate-950 rounded border border-slate-200 dark:border-slate-800">
                    {tx(language, 'All vendor & rent TDS withholdings are deposited.', 'सबै सेवा तथा घरभाडा TDS दाखिला भइसकेको छ।')}
                  </p>
                ) : (
                  <div className="md:border md:border-slate-200 dark:md:border-slate-800 md:rounded-md md:overflow-hidden">
                    <DataTable
                      size="xs"
                      rows={pendingVendorTdsBills}
                      rowKey={(p) => p.id}
                      caption={tx(language, 'Pending vendor TDS bills', 'बाँकी सेवा तथा आपूर्तिकर्ता TDS बिल')}
                      columns={[
                        {
                          key: 'ref',
                          primary: true,
                          header: tx(language, 'Ref No', 'सन्दर्भ नं'),
                          cell: (p) => <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{p.billRefNo}</span>,
                        },
                        {
                          key: 'supplier',
                          header: tx(language, 'Supplier & PAN', 'आपूर्तिकर्ता र प्यान'),
                          cell: (p) => `${p.supplierName} (${p.supplierPan || 'N/A'})`,
                        },
                        {
                          key: 'due',
                          header: tx(language, 'Due By (BS)', 'अन्तिम म्याद (वि.सं.)'),
                          cell: (p) => (
                            <span className="text-amber-800 dark:text-amber-400 font-mono">{formatBsDisplay(p.tdsDueDateBs, language)}</span>
                          ),
                        },
                        {
                          key: 'remaining',
                          header: tx(language, 'Remaining TDS', 'बाँकी TDS'),
                          align: 'right',
                          numeric: true,
                          cell: (p) => (
                            <span className="font-semibold">
                              {formatNpr(roundPaisa(p.tdsAmount - (p.tdsReversedAmount ?? 0)), false, language)}
                            </span>
                          ),
                        },
                        {
                          key: 'action',
                          header: tx(language, 'Action', 'कार्य'),
                          align: 'right',
                          cell: (p) => (
                            <Button
                              size="xs"
                              variant="primary"
                              onClick={() => onDepositTds(p.id)}
                            >
                              {tx(language, 'Deposit Vendor TDS', 'TDS दाखिला गर्नुहोस्')}
                            </Button>
                          ),
                        },
                      ]}
                    />
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
                  {tx(language, '2. Pending Salary TDS (11112) & SSF/PF Remittances', '२. बाँकी पारिश्रमिक TDS (११११२) र SSF/PF दाखिला')} ({pendingPayrollStatutory.length})
                </h3>
                {pendingPayrollStatutory.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 p-3 bg-slate-50 dark:bg-slate-950 rounded border border-slate-200 dark:border-slate-800">
                    {tx(language, 'All posted payroll Salary TDS and SSF/PF liabilities are remitted.', 'सबै पारिश्रमिक TDS र SSF/PF दायित्व दाखिला भइसकेको छ।')}
                  </p>
                ) : (
                  <div className="md:border md:border-slate-200 dark:md:border-slate-800 md:rounded-md md:overflow-hidden">
                    <DataTable
                      size="xs"
                      rows={pendingPayrollStatutory}
                      rowKey={(pr) => pr.id}
                      caption={tx(language, 'Pending salary TDS and SSF remittances', 'बाँकी पारिश्रमिक TDS र SSF/PF दाखिला')}
                      columns={[
                        {
                          key: 'payrollNo',
                          primary: true,
                          header: tx(language, 'Payroll No', 'तलब नं'),
                          cell: (pr) => <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{pr.payrollNo}</span>,
                        },
                        {
                          key: 'employee',
                          header: tx(language, 'Employee', 'कर्मचारी'),
                          cell: (pr) => `${pr.employeeName} · ${formatBsDisplay(pr.dateBs, language)}`,
                        },
                        {
                          key: 'tds',
                          header: tx(language, 'Salary TDS', 'तलब कर'),
                          align: 'right',
                          numeric: true,
                          cell: (pr) => {
                            const hasTds = !pr.tdsDeposited && pr.monthlySalaryTds > 0;
                            return hasTds ? (
                              formatNpr(pr.monthlySalaryTds, false, language)
                            ) : (
                              <span className="text-emerald-700 dark:text-emerald-400">{tx(language, 'Paid', 'भुक्तान')}</span>
                            );
                          },
                        },
                        {
                          key: 'ssf',
                          header: tx(language, 'SSF / PF (31%)', 'SSF / PF (३१%)'),
                          align: 'right',
                          numeric: true,
                          cell: (pr) => {
                            const ssfTotal = roundPaisa(pr.monthlyRetirementEmployee + pr.monthlyRetirementEmployer);
                            const hasSsf = !pr.ssfDeposited && ssfTotal > 0;
                            return hasSsf ? (
                              formatNpr(ssfTotal, false, language)
                            ) : (
                              <span className="text-emerald-700 dark:text-emerald-400">{tx(language, 'Paid', 'भुक्तान')}</span>
                            );
                          },
                        },
                        {
                          key: 'action',
                          header: tx(language, 'Remit Action', 'दाखिला कार्य'),
                          align: 'right',
                          cell: (pr) => {
                            const ssfTotal = roundPaisa(pr.monthlyRetirementEmployee + pr.monthlyRetirementEmployer);
                            const hasTds = !pr.tdsDeposited && pr.monthlySalaryTds > 0;
                            const hasSsf = !pr.ssfDeposited && ssfTotal > 0;
                            return (
                              <div className="inline-flex flex-wrap justify-end items-center gap-1.5 whitespace-nowrap">
                                {hasTds && (
                                  <Button
                                    size="xs"
                                    variant="subtle"
                                    onClick={() => handleDepositPayroll(pr.id, 'SALARY_TDS')}
                                  >
                                    {tx(language, 'Deposit TDS', 'TDS दाखिला')}
                                  </Button>
                                )}
                                {hasSsf && (
                                  <Button
                                    size="xs"
                                    variant="secondary"
                                    onClick={() => handleDepositPayroll(pr.id, 'SSF_PF')}
                                  >
                                    {tx(language, 'Remit SSF', 'SSF दाखिला')}
                                  </Button>
                                )}
                                {hasTds && hasSsf && (
                                  <Button
                                    size="xs"
                                    variant="primary"
                                    onClick={() => handleDepositPayroll(pr.id, 'BOTH')}
                                  >
                                    {tx(language, 'Deposit Both', 'दुवै दाखिला')}
                                  </Button>
                                )}
                              </div>
                            );
                          },
                        },
                      ]}
                    />
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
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
                <StatusLabel tone={state.taxRulePack ? 'positive' : 'neutral'} showIcon={false}>
                  {state.taxRulePack ? state.taxRulePack.packId : 'BUILT-IN'}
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
        maxWidthClass="max-w-lg"
      >
        <div className="flex justify-end -mt-2">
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
                  <div>
                    <label htmlFor="pur-exp" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {tx(language, 'Expiry (AD)', 'म्याद मिति (AD)')}
                    </label>
                    <input id="pur-exp" type="date" value={expiryDateAd} onChange={(e) => setExpiryDateAd(e.target.value)} className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded font-mono" />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pur-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Bill Date (AD)', 'बिल मिति (AD)')}
                  </label>
                  <input id="pur-date" type="date" value={dateAd} onChange={(e) => setDateAd(e.target.value)} className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono" />
                </div>
                <div>
                  <label htmlFor="pur-amount" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Base Amount (Excl. VAT)', 'आधार रकम (भ्याट बाहेक)')}
                  </label>
                  <input id="pur-amount" type="number" min="1" step="0.01" value={baseAmount} onChange={(e) => setBaseAmount(e.target.value)} className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono" />
                </div>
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

                <select aria-label="Payment status" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value as 'PAID' | 'PAYABLE')} className="px-3 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md">
                  <option value="PAYABLE">{tx(language, 'Credit (Payable)', 'उधारो (तिर्न बाँकी)')}</option>
                  <option value="PAID">{tx(language, 'Paid via Bank', 'बैंक मार्फत भुक्तान')}</option>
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
      <Modal
        open={!!dnTarget}
        onClose={() => setDnTarget(null)}
        labelledBy="dn-modal-title"
        title={
          <>
            {tx(language, 'Issue Purchase Debit Note', 'खरिद डेबिट नोट जारी')} ({dnTarget?.billRefNo})
          </>
        }
      >
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {tx(language, 'Returns goods/expense to', 'सामान वा खर्च फिर्ता:')} <span className="font-medium text-slate-900 dark:text-slate-100">{dnTarget?.supplierName}</span> — {tx(language, 'reverses proportional Input VAT & Annex 13 totals.', 'समानुपातिक खरिद भ्याट र अनुसूची १३ मिलान गर्छ।')}
        </p>
        {dnError && (
          <div className="p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded">{dnError}</div>
        )}
        <form onSubmit={handleSubmitDebitNote} className="space-y-3 text-xs">
              <div>
                <label htmlFor="dn-base" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Return Base Amount', 'फिर्ता आधार रकम')} ({tx(language, 'Max', 'अधिकतम')} {formatNpr((dnTarget?.baseAmount ?? 0) - (dnTarget?.returnedAmount ?? 0), true, language)})
                </label>
                <input id="dn-base" type="number" step="0.01" value={dnBaseAmount} onChange={(e) => setDnBaseAmount(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono" />
              </div>
              {dnTarget?.inventoryItemId && (
                <div>
                  <label htmlFor="dn-qty" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tx(language, 'Inventory Base Qty Returned', 'फिर्ता हुने स्टक परिमाण')}
                  </label>
                  <input id="dn-qty" type="number" step="0.01" value={dnQtyReturned} onChange={(e) => setDnQtyReturned(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md font-mono" />
                </div>
              )}
              <div>
                <label htmlFor="dn-reason" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tx(language, 'Return Reason', 'फिर्ता कारण')}
                </label>
                <input id="dn-reason" type="text" value={dnReason} onChange={(e) => setDnReason(e.target.value)} placeholder={tx(language, 'e.g. Defective batch returned to supplier', 'जस्तै बिग्रिएको सामान साहुलाई फिर्ता')} className="w-full px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button size="sm" variant="secondary" onClick={() => setDnTarget(null)}>
                  {tx(language, 'Cancel', 'रद्द गर्नुहोस्')}
                </Button>
                <Button type="submit" size="sm" variant="primary">
                  {tx(language, 'Issue Debit Note', 'डेबिट नोट जारी गर्नुहोस्')}
                </Button>
              </div>
            </form>
      </Modal>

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
