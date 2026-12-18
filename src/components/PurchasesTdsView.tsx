import React, { useEffect, useMemo, useState } from 'react';
import { Plus, CheckCircle2, RotateCcw, X, Landmark } from 'lucide-react';
import { formatBsDisplay, formatNpr } from '../core/bikramSambat';
import { calculateTdsBreakdown, NEPAL_TDS_RULES, roundPaisa } from '../core/doubleEntry';
import { calculateNepalSalaryTds2083, SalaryTdsInput } from '../core/nepalTaxSuite';
import { GuideTopicId } from '../core/navigation';
import { KoshLedgerState, Language, PurchaseBill, TaxSlabScheme, TdsCategoryCode } from '../core/types';
import { HowItWorksLink } from './HowItWorksLink';

interface PurchasesTdsViewProps {
  state: KoshLedgerState;
  language?: Language;
  requestedSubTab?: string;
  focusTarget?: string;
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
}

type PurchasesSubTab = 'purchases' | 'challan' | 'payroll';

function mapPurchasesSubTab(req?: string): PurchasesSubTab {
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
}) => {
  const [subTab, setSubTab] = useState<PurchasesSubTab>(mapPurchasesSubTab(requestedSubTab));
  useEffect(() => {
    if (requestedSubTab) {
      setSubTab(mapPurchasesSubTab(requestedSubTab));
    }
  }, [requestedSubTab]);
  const [showModal, setShowModal] = useState(false);
  const [challanRef, setChallanRef] = useState('');
  const [challanError, setChallanError] = useState('');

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

  const liveSalary = useMemo(
    () =>
      calculateNepalSalaryTds2083({
        annualGrossSalary: Number(annualGross) || 0,
        isMarriedCouple: isCouple,
        isSsfEnrolled: isSsf,
        isFemaleResident: isFemale,
        annualRetirementContribution: Number(annualRet) || 0,
        annualLifeInsurancePremium: Number(annualLifeIns) || 0,
        annualHealthInsurancePremium: Number(annualHealthIns) || 0,
        taxSlabScheme,
      }),
    [annualGross, isCouple, isSsf, isFemale, annualRet, annualLifeIns, annualHealthIns, taxSlabScheme]
  );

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
      setFormError('Enter a positive restock quantity for the selected inventory SKU.');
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
        landedCostAmount: inventoryItemId ? Number(landedCostAmount) || 0 : undefined,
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
    try {
      onIssueDebitNote({
        originalPurchaseId: dnTarget.id,
        dateAd: activeDateAd,
        returnBaseAmount: Number(dnBaseAmount) || 0,
        inventoryQtyReturned: dnTarget.inventoryItemId ? Number(dnQtyReturned) || 0 : undefined,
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
    try {
      onPostPayroll({
        dateAd: activeDateAd,
        employeeName: empName,
        panNo: empPan,
        annualGrossSalary: Number(annualGross) || 0,
        isMarriedCouple: isCouple,
        isSsfEnrolled: isSsf,
        isFemaleResident: isFemale,
        annualRetirementContribution: Number(annualRet) || 0,
        annualLifeInsurancePremium: Number(annualLifeIns) || 0,
        annualHealthInsurancePremium: Number(annualHealthIns) || 0,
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
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-md w-fit">
          <button
            type="button"
            aria-pressed={subTab === 'purchases'}
            onClick={() => setSubTab('purchases')}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              subTab === 'purchases' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Purchases & Bills
          </button>
          <button
            type="button"
            aria-pressed={subTab === 'challan'}
            onClick={() => setSubTab('challan')}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              subTab === 'challan' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            TDS & SSF Challan ({totalPendingChallanItems})
          </button>
          <button
            type="button"
            aria-pressed={subTab === 'payroll'}
            onClick={() => setSubTab('payroll')}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              subTab === 'payroll' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Payroll & Salary TDS
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {onOpenGuide && (
            <HowItWorksLink
              topic={subTab === 'payroll' ? 'payroll_assets' : 'purchases'}
              language={language}
              onOpenGuide={onOpenGuide}
            />
          )}
          {subTab === 'purchases' && (
            <button
              type="button"
              onClick={() => {
                setFormError('');
                setShowModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap w-fit"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Record Purchase / TDS
            </button>
          )}
        </div>
      </div>

      {subTab === 'purchases' && (
        <>
          <section
            id="purchase-entry-card"
            className={`bg-white border border-slate-200 rounded-lg overflow-hidden ${focusTarget === 'purchase-entry-card' ? 'kosh-focus-highlight' : ''}`}
          >
            {/* Mobile View */}
            <div className="md:hidden divide-y divide-slate-100">
              {state.purchases.map((p) => {
                const remainingBase = p.baseAmount - (p.returnedAmount ?? 0);
                return (
                  <div key={p.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono font-semibold text-slate-900">{p.billRefNo}</p>
                        <p className="text-slate-500 font-mono text-[11px]">
                          Inv: {p.supplierInvoiceNo} · {formatBsDisplay(p.dateBs)}
                        </p>
                      </div>
                      <p className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                        {formatNpr(p.netPayable)}
                      </p>
                    </div>
                    <p className="font-medium text-slate-800 truncate">{p.supplierName}</p>
                    {p.landedCostAmount && p.landedCostAmount > 0 && (
                      <p className="text-[11px] text-teal-800 font-mono">
                        + Landed Freight {formatNpr(p.landedCostAmount)} capitalized
                      </p>
                    )}
                    <div className="flex items-center justify-between text-slate-600 pt-1">
                      <span>
                        Base {formatNpr(p.baseAmount, false)} · TDS {p.tdsAmount > 0 ? formatNpr(p.tdsAmount, false) : '0.00'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {remainingBase > 0 && (
                          <button
                            type="button"
                            onClick={() => openDebitNoteModal(p)}
                            className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                          >
                            Debit Note
                          </button>
                        )}
                        {p.tdsAmount > 0 && !p.tdsDeposited && (
                          <button
                            type="button"
                            onClick={() => onDepositTds(p.id)}
                            className="px-2 py-1 text-[11px] font-medium text-teal-800 bg-white border border-teal-200 rounded hover:bg-teal-50"
                          >
                            Deposit TDS
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Ref / Supplier Bill</th>
                    <th className="py-3 px-4">Date (BS)</th>
                    <th className="py-3 px-4">Supplier & PAN</th>
                    <th className="py-3 px-4 text-right">Base + VAT</th>
                    <th className="py-3 px-4 text-right">TDS Withheld</th>
                    <th className="py-3 px-4 text-right">Net Payable</th>
                    <th className="py-3 px-4">TDS & Return Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {state.purchases.map((p) => {
                    const remainingBase = p.baseAmount - (p.returnedAmount ?? 0);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-mono font-medium text-slate-900">{p.billRefNo}</div>
                          <div className="text-[11px] text-slate-500 font-mono">Inv: {p.supplierInvoiceNo}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          {formatBsDisplay(p.dateBs)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{p.supplierName}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            PAN {p.supplierPan || 'N/A'}
                            {p.landedCostAmount ? ` · Landed +${formatNpr(p.landedCostAmount, false)}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          <div>{formatNpr(p.baseAmount, false)}</div>
                          <div className="text-[11px] text-slate-400">VAT: {formatNpr(p.vatAmount, false)}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          {p.tdsAmount > 0 ? (
                            <>
                              <div className="font-medium text-amber-800">{formatNpr(p.tdsAmount, false)}</div>
                              <div className="text-[11px] text-slate-500">{p.tdsRatePercent}%</div>
                            </>
                          ) : (
                            <span className="text-slate-400">0.00</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatNpr(p.netPayable, false)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            {p.tdsAmount === 0 ? (
                              <span className="text-slate-500">No TDS</span>
                            ) : p.tdsDeposited ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                Deposited
                              </span>
                            ) : (
                              <>
                                <span className="text-amber-700 font-medium">
                                  Due {formatBsDisplay(p.tdsDueDateBs)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onDepositTds(p.id)}
                                  className="px-2 py-1 text-[11px] font-medium text-teal-800 bg-white border border-teal-200 rounded hover:bg-teal-50"
                                >
                                  Deposit
                                </button>
                              </>
                            )}
                            {remainingBase > 0 && (
                              <button
                                type="button"
                                onClick={() => openDebitNoteModal(p)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                              >
                                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                Debit Note
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {state.debitNotes && state.debitNotes.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">Issued Purchase Debit Notes (Supplier Returns)</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                      <th className="py-2.5 px-4">Debit Note No</th>
                      <th className="py-2.5 px-4">Original Bill</th>
                      <th className="py-2.5 px-4">Date (BS)</th>
                      <th className="py-2.5 px-4">Supplier & Reason</th>
                      <th className="py-2.5 px-4 text-right">Returned Total (NPR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {state.debitNotes.map((dn) => (
                      <tr key={dn.id}>
                        <td className="py-2.5 px-4 font-mono font-medium text-teal-800">{dn.debitNoteNo}</td>
                        <td className="py-2.5 px-4 font-mono text-slate-700">{dn.originalBillRefNo}</td>
                        <td className="py-2.5 px-4 text-slate-600">{formatBsDisplay(dn.dateBs)}</td>
                        <td className="py-2.5 px-4 text-slate-700">
                          <span className="font-medium text-slate-900">{dn.supplierName}</span> — {dn.reasonDetail}
                          {dn.reversedTdsAmount ? (
                            <span className="block text-[11px] text-emerald-700 font-mono">
                              Reversed undeposited TDS: {formatNpr(dn.reversedTdsAmount)}
                            </span>
                          ) : null}
                          {dn.tdsCreditAdjustmentNote ? (
                            <span className="block text-[11px] text-amber-700">{dn.tdsCreditAdjustmentNote}</span>
                          ) : null}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                          -{formatNpr(dn.totalAmount, false)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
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
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs font-medium text-slate-500">Pending Vendor/Rent TDS (GL 2200)</p>
              <p className="mt-1.5 text-xl font-semibold text-amber-700 font-mono tabular-nums">
                {formatNpr(statutorySummary.vendorTds)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs font-medium text-slate-500">Pending Salary TDS (Heading 11112)</p>
              <p className="mt-1.5 text-xl font-semibold text-amber-700 font-mono tabular-nums">
                {formatNpr(statutorySummary.salaryTds)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs font-medium text-slate-500">Pending SSF / EPF Payable (GL 2300)</p>
              <p className="mt-1.5 text-xl font-semibold text-slate-900 font-mono tabular-nums">
                {formatNpr(statutorySummary.ssfPayable)}
              </p>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-teal-700" aria-hidden="true" />
                  IRD e-TDS & SSF Challan Remittance Desk
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Deposit withheld taxes by the 25th of next BS month to clear GL 2200 / GL 2300 against Bank (GL 1020).
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="challan-ref-input" className="text-slate-600 whitespace-nowrap">
                  Bank / e-TDS Voucher Ref:
                </label>
                <input
                  id="challan-ref-input"
                  type="text"
                  value={challanRef}
                  onChange={(e) => setChallanRef(e.target.value)}
                  placeholder="Optional Challan No"
                  className="px-2.5 py-1.5 border border-slate-300 rounded font-mono w-44"
                />
              </div>
            </div>

            {challanError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">{challanError}</div>
            )}

            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold text-slate-800 mb-2">
                  1. Pending Vendor / Service / Rent TDS ({pendingVendorTdsBills.length})
                </h3>
                {pendingVendorTdsBills.length === 0 ? (
                  <p className="text-xs text-slate-500 p-3 bg-slate-50 rounded border border-slate-200">
                    All vendor & rent TDS withholdings are deposited.
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-md">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                          <th className="py-2 px-3">Ref No</th>
                          <th className="py-2 px-3">Supplier & PAN</th>
                          <th className="py-2 px-3">Due By (BS)</th>
                          <th className="py-2 px-3 text-right">Remaining TDS</th>
                          <th className="py-2 px-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pendingVendorTdsBills.map((p) => {
                          const remTds = roundPaisa(p.tdsAmount - (p.tdsReversedAmount ?? 0));
                          return (
                            <tr key={p.id}>
                              <td className="py-2 px-3 font-mono font-medium text-slate-900">{p.billRefNo}</td>
                              <td className="py-2 px-3">{p.supplierName} ({p.supplierPan || 'N/A'})</td>
                              <td className="py-2 px-3 text-amber-800 font-mono">{formatBsDisplay(p.tdsDueDateBs)}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">{formatNpr(remTds, false)}</td>
                              <td className="py-2 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => onDepositTds(p.id)}
                                  className="px-3 py-1 text-xs font-medium text-white bg-teal-700 rounded hover:bg-teal-800"
                                >
                                  Deposit Vendor TDS
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-800 mb-2">
                  2. Pending Salary TDS (11112) & SSF/PF Remittances ({pendingPayrollStatutory.length})
                </h3>
                {pendingPayrollStatutory.length === 0 ? (
                  <p className="text-xs text-slate-500 p-3 bg-slate-50 rounded border border-slate-200">
                    All posted payroll Salary TDS and SSF/PF liabilities are remitted.
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-md">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                          <th className="py-2 px-3">Payroll No</th>
                          <th className="py-2 px-3">Employee</th>
                          <th className="py-2 px-3 text-right">Salary TDS</th>
                          <th className="py-2 px-3 text-right">SSF / PF (31%)</th>
                          <th className="py-2 px-3 text-right">Remit Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pendingPayrollStatutory.map((pr) => {
                          const ssfTotal = roundPaisa(pr.monthlyRetirementEmployee + pr.monthlyRetirementEmployer);
                          const hasTds = !pr.tdsDeposited && pr.monthlySalaryTds > 0;
                          const hasSsf = !pr.ssfDeposited && ssfTotal > 0;
                          return (
                            <tr key={pr.id}>
                              <td className="py-2 px-3 font-mono font-medium text-slate-900">{pr.payrollNo}</td>
                              <td className="py-2 px-3">{pr.employeeName} · {formatBsDisplay(pr.dateBs)}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums">
                                {hasTds ? formatNpr(pr.monthlySalaryTds, false) : <span className="text-emerald-700">Paid</span>}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums">
                                {hasSsf ? formatNpr(ssfTotal, false) : <span className="text-emerald-700">Paid</span>}
                              </td>
                              <td className="py-2 px-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {hasTds && (
                                    <button
                                      type="button"
                                      onClick={() => handleDepositPayroll(pr.id, 'SALARY_TDS')}
                                      className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-white border border-teal-200 rounded hover:bg-teal-50"
                                    >
                                      Deposit TDS
                                    </button>
                                  )}
                                  {hasSsf && (
                                    <button
                                      type="button"
                                      onClick={() => handleDepositPayroll(pr.id, 'SSF_PF')}
                                      className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                                    >
                                      Remit SSF
                                    </button>
                                  )}
                                  {hasTds && hasSsf && (
                                    <button
                                      type="button"
                                      onClick={() => handleDepositPayroll(pr.id, 'BOTH')}
                                      className="px-2.5 py-1 text-[11px] font-medium text-white bg-teal-700 rounded hover:bg-teal-800"
                                    >
                                      Deposit Both
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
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
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">FY {state.company.fiscalYear} Payroll & Salary TDS</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Supports Finance Act 2083/84 Unified Schedule (10L/15L/25L/40L) & 2082/83 Classic slabs (1% SST waived for SSF, 10% female rebate).
              </p>
            </div>

            {payrollError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">{payrollError}</div>
            )}

            <form onSubmit={handleSubmitPayroll} className="space-y-3 text-xs">
              <div>
                <label htmlFor="pay-scheme" className="block font-medium text-slate-700 mb-1">Statutory Tax Slab Schedule</label>
                <select
                  id="pay-scheme"
                  value={taxSlabScheme}
                  onChange={(e) => setTaxSlabScheme(e.target.value as TaxSlabScheme)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="FY_2083_84_UNIFIED">FY 2083/84 Unified Schedule (10L / 15L / 25L / 40L · 1%–29%)</option>
                  <option value="FY_2082_83_CLASSIC">FY 2082/83 Classic Schedule (5L Single / 6L Couple · 1%–39%)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pay-emp" className="block font-medium text-slate-700 mb-1">Employee Name</label>
                  <input id="pay-emp" type="text" value={empName} onChange={(e) => setEmpName(e.target.value)} placeholder="Sita Sharma" className="w-full px-3 py-2 border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label htmlFor="pay-pan" className="block font-medium text-slate-700 mb-1">Personal PAN</label>
                  <input id="pay-pan" type="text" maxLength={9} value={empPan} onChange={(e) => setEmpPan(e.target.value)} placeholder="108492014" className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pay-gross" className="block font-medium text-slate-700 mb-1">Annual Gross Salary</label>
                  <input id="pay-gross" type="number" min="0" value={annualGross} onChange={(e) => setAnnualGross(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono" />
                </div>
                <div>
                  <label htmlFor="pay-ret" className="block font-medium text-slate-700 mb-1">Annual SSF / EPF / CIT</label>
                  <input id="pay-ret" type="number" min="0" value={annualRet} onChange={(e) => setAnnualRet(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pay-life" className="block font-medium text-slate-700 mb-1">Life Insurance (Max 40k)</label>
                  <input id="pay-life" type="number" min="0" value={annualLifeIns} onChange={(e) => setAnnualLifeIns(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono" />
                </div>
                <div>
                  <label htmlFor="pay-health" className="block font-medium text-slate-700 mb-1">Health Insurance (Max 20k)</label>
                  <input id="pay-health" type="number" min="0" value={annualHealthIns} onChange={(e) => setAnnualHealthIns(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono" />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1 text-slate-700">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={isSsf} onChange={(e) => setIsSsf(e.target.checked)} />
                  Enrolled in SSF (Waives 1% SST)
                </label>
                {taxSlabScheme === 'FY_2082_83_CLASSIC' && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={isCouple} onChange={(e) => setIsCouple(e.target.checked)} />
                    Couple Slab (6L)
                  </label>
                )}
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={isFemale} onChange={(e) => setIsFemale(e.target.checked)} />
                  Resident Female (-10% Rebate)
                </label>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
                <div className="flex justify-between text-slate-600">
                  <span>Assessable Taxable Income</span>
                  <span className="font-mono tabular-nums">{formatNpr(liveSalary.taxableIncome)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Annual Tax (Net of Female Rebate)</span>
                  <span className="font-mono tabular-nums">{formatNpr(liveSalary.netAnnualTax)}</span>
                </div>
                <div className="flex justify-between text-amber-800">
                  <span>Monthly Salary TDS (GL 2200)</span>
                  <span className="font-mono tabular-nums">{formatNpr(liveSalary.monthlySalaryTds)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Monthly SSF/PF Deduction (Employee + Employer)</span>
                  <span className="font-mono tabular-nums">
                    {formatNpr(liveSalary.monthlyRetirementEmployee + liveSalary.monthlyRetirementEmployer)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-slate-900 border-t border-slate-200 pt-1.5">
                  <span>Monthly Net Salary Payout (GL 1020)</span>
                  <span className="font-mono tabular-nums text-teal-800">{formatNpr(liveSalary.monthlyNetPay)}</span>
                </div>
              </div>

              <button type="submit" className="w-full py-2.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800">
                Post Monthly Payroll Voucher
              </button>
            </form>
          </section>

          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">Posted Payroll & Salary TDS Register</h3>
              {pendingPayrollStatutory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSubTab('challan')}
                  className="text-xs font-medium text-teal-700 hover:underline"
                >
                  Open TDS/SSF Challan ({pendingPayrollStatutory.length}) →
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="py-2.5 px-4">Payroll No</th>
                    <th className="py-2.5 px-4">Date (BS)</th>
                    <th className="py-2.5 px-4">Employee</th>
                    <th className="py-2.5 px-4 text-right">Monthly Gross</th>
                    <th className="py-2.5 px-4 text-right">Salary TDS</th>
                    <th className="py-2.5 px-4 text-right">Net Paid</th>
                    <th className="py-2.5 px-4">Statutory Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(state.payrollRecords ?? []).map((pr) => (
                    <tr key={pr.id}>
                      <td className="py-2.5 px-4 font-mono font-medium text-slate-900">{pr.payrollNo}</td>
                      <td className="py-2.5 px-4 text-slate-600">{formatBsDisplay(pr.dateBs)}</td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{pr.employeeName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {pr.isSsfEnrolled ? 'SSF 31%' : 'Standard'} · PAN {pr.panNo || 'N/A'}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNpr(pr.monthlyGross, false)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-800">{formatNpr(pr.monthlySalaryTds, false)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">{formatNpr(pr.monthlyNetPay, false)}</td>
                      <td className="py-2.5 px-4 text-[11px] whitespace-nowrap">
                        <span className={pr.tdsDeposited ? 'text-emerald-700' : 'text-amber-700 font-medium'}>
                          TDS: {pr.tdsDeposited ? 'Paid' : 'Due'}
                        </span>
                        {' · '}
                        <span className={pr.ssfDeposited ? 'text-emerald-700' : 'text-amber-700 font-medium'}>
                          SSF: {pr.ssfDeposited ? 'Paid' : 'Due'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Record Purchase Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-labelledby="new-purchase-title">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="new-purchase-title" className="text-base font-semibold text-slate-900">
                Record Purchase / Expense & TDS
              </h3>
              <button type="button" onClick={() => setShowModal(false)} aria-label="Close purchase modal" className="p-1 text-slate-500 hover:text-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">{formError}</div>
            )}

            <form onSubmit={handleSubmitPurchase} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pur-supplier" className="block text-xs font-medium text-slate-700 mb-1">Supplier / Vendor</label>
                  <select id="pur-supplier" value={partyId} onChange={(e) => setPartyId(e.target.value)} className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md">
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="pur-billno" className="block text-xs font-medium text-slate-700 mb-1">Supplier Invoice No</label>
                  <input id="pur-billno" type="text" value={supplierInvoiceNo} onChange={(e) => setSupplierInvoiceNo(e.target.value)} placeholder="e.g. RENT-POUSH-83" className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md font-mono" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pur-sku" className="block text-xs font-medium text-slate-700 mb-1">Inventory Stock Restock (Optional)</label>
                  <select
                    id="pur-sku"
                    value={inventoryItemId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setInventoryItemId(nextId);
                      const skuObj = state.inventory.find((i) => i.id === nextId);
                      setPurchaseUnit(skuObj?.unit ?? '');
                    }}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="">Expense / Non-Inventory Bill</option>
                    {state.inventory.map((item) => (
                      <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>
                    ))}
                  </select>
                </div>
                {inventoryItemId ? (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="pur-qty" className="block text-xs font-medium text-slate-700 mb-1">Restock Qty</label>
                      <input id="pur-qty" type="number" min="1" step="1" value={inventoryQty} onChange={(e) => setInventoryQty(e.target.value)} className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md font-mono" />
                    </div>
                    <div>
                      <label htmlFor="pur-unit" className="block text-xs font-medium text-slate-700 mb-1">Unit</label>
                      <select id="pur-unit" value={purchaseUnit} onChange={(e) => setPurchaseUnit(e.target.value)} className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md">
                        {selectedRestockSku && <option value={selectedRestockSku.unit}>{selectedRestockSku.unit}</option>}
                        {selectedRestockSku?.altUnit && (
                          <option value={selectedRestockSku.altUnit}>{selectedRestockSku.altUnit}</option>
                        )}
                      </select>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label htmlFor="pur-expense" className="block text-xs font-medium text-slate-700 mb-1">Expense / Purchase Head</label>
                    <select id="pur-expense" value={expenseAccountCode} onChange={(e) => setExpenseAccountCode(e.target.value)} className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md">
                      {expenseAccounts.map((acc) => (
                        <option key={acc.code} value={acc.code}>{acc.code} · {acc.name}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {inventoryItemId && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <div>
                    <label htmlFor="pur-landed" className="block text-[11px] font-medium text-slate-700 mb-1">Landed Freight (NPR)</label>
                    <input id="pur-landed" type="number" min="0" step="0.01" value={landedCostAmount} onChange={(e) => setLandedCostAmount(e.target.value)} className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono" />
                  </div>
                  <div>
                    <label htmlFor="pur-batch" className="block text-[11px] font-medium text-slate-700 mb-1">Batch / Lot No</label>
                    <input id="pur-batch" type="text" value={batchNo} onChange={(e) => setBatchNo(e.target.value)} placeholder="LOT-83" className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono" />
                  </div>
                  <div>
                    <label htmlFor="pur-exp" className="block text-[11px] font-medium text-slate-700 mb-1">Expiry (AD)</label>
                    <input id="pur-exp" type="date" value={expiryDateAd} onChange={(e) => setExpiryDateAd(e.target.value)} className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono" />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pur-date" className="block text-xs font-medium text-slate-700 mb-1">Bill Date (AD)</label>
                  <input id="pur-date" type="date" value={dateAd} onChange={(e) => setDateAd(e.target.value)} className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md font-mono" />
                </div>
                <div>
                  <label htmlFor="pur-amount" className="block text-xs font-medium text-slate-700 mb-1">Base Amount (Excl. VAT)</label>
                  <input id="pur-amount" type="number" min="1" step="0.01" value={baseAmount} onChange={(e) => setBaseAmount(e.target.value)} className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md font-mono" />
                </div>
              </div>

              <div>
                <label htmlFor="pur-tds" className="block text-xs font-medium text-slate-700 mb-1">Nepal TDS Category</label>
                <select id="pur-tds" value={tdsCategory} onChange={(e) => setTdsCategory(e.target.value as TdsCategoryCode | 'NONE')} className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md">
                  <option value="NONE">No TDS Applicable (0%)</option>
                  {Object.values(NEPAL_TDS_RULES).map((rule) => (
                    <option key={rule.code} value={rule.code}>{rule.label}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={hasVatInvoice} onChange={(e) => setHasVatInvoice(e.target.checked)} />
                  Supplier issued 13% VAT Tax Invoice
                </label>

                <select aria-label="Payment status" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value as 'PAID' | 'PAYABLE')} className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md">
                  <option value="PAYABLE">Credit (Payable)</option>
                  <option value="PAID">Paid via Bank</option>
                </select>
              </div>

              {liveBreakdown && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Gross Bill (Base + 13% Input VAT)</span>
                    <span className="font-mono tabular-nums">{formatNpr(liveBreakdown.grossAmount)}</span>
                  </div>
                  <div className="flex justify-between text-amber-800">
                    <span>TDS Deduction ({liveBreakdown.tdsRatePercent}% on Base)</span>
                    <span className="font-mono tabular-nums">-{formatNpr(liveBreakdown.tdsAmount)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-slate-900 border-t border-slate-200 pt-1">
                    <span>Net Payable to Supplier</span>
                    <span className="font-mono tabular-nums">{formatNpr(liveBreakdown.netPayable)}</span>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md">Cancel</button>
                <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800">Post Purchase & TDS</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Purchase Debit Note Modal */}
      {dnTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-labelledby="dn-modal-title">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="dn-modal-title" className="text-base font-semibold text-slate-900">
                Issue Purchase Debit Note ({dnTarget.billRefNo})
              </h3>
              <button type="button" onClick={() => setDnTarget(null)} aria-label="Close debit note dialog" className="p-1 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Returns goods/expense to <span className="font-medium text-slate-900">{dnTarget.supplierName}</span> and reverses proportional Input VAT & Annex 13 totals.
            </p>
            {dnError && (
              <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded">{dnError}</div>
            )}
            <form onSubmit={handleSubmitDebitNote} className="space-y-3 text-xs">
              <div>
                <label htmlFor="dn-base" className="block font-medium text-slate-700 mb-1">
                  Return Base Amount (Max {formatNpr(dnTarget.baseAmount - (dnTarget.returnedAmount ?? 0))})
                </label>
                <input id="dn-base" type="number" step="0.01" value={dnBaseAmount} onChange={(e) => setDnBaseAmount(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono" />
              </div>
              {dnTarget.inventoryItemId && (
                <div>
                  <label htmlFor="dn-qty" className="block font-medium text-slate-700 mb-1">Inventory Base Qty Returned</label>
                  <input id="dn-qty" type="number" step="0.01" value={dnQtyReturned} onChange={(e) => setDnQtyReturned(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono" />
                </div>
              )}
              <div>
                <label htmlFor="dn-reason" className="block font-medium text-slate-700 mb-1">Return Reason</label>
                <input id="dn-reason" type="text" value={dnReason} onChange={(e) => setDnReason(e.target.value)} placeholder="e.g. Defective batch returned to supplier" className="w-full px-3 py-2 border border-slate-300 rounded-md" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setDnTarget(null)} className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-md">Cancel</button>
                <button type="submit" className="px-4 py-2 font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800">Issue Debit Note</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
