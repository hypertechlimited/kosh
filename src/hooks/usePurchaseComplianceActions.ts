import { closeFiscalYearAndRollover, postManualJournal, PostManualJournalInput } from '../core/fiscalClosingEngine';
import { tx } from '../core/i18n';
import {
  createCustomAccount,
  issuePurchaseDebitNote,
  markTdsDeposited,
  recordPurchaseWithTds,
} from '../core/irdEngine';
import {
  addFixedAsset,
  depositPayrollStatutory,
  disposeFixedAsset,
  postPayrollRecord,
  runSchedule2Depreciation,
  SalaryTdsInput,
} from '../core/nepalTaxSuite';
import {
  cancelPurchaseOrder,
  convertGrnToPurchaseBill,
  createPurchaseOrder,
  type CreatePoLineInput,
  receiveGrnForPo,
} from '../core/procurementEngine';
import { Account, TaxAssetPool, TdsCategoryCode } from '../core/types';
import type { LedgerActionDeps } from './types';

export function usePurchaseComplianceActions(deps: LedgerActionDeps) {
  const {
    state,
    language,
    activeDateAd,
    activeActorName,
    commitState,
    withActiveActor,
    restoreCompanyOperator,
    runWithDaybookGuard,
  } = deps;

  const actorName = activeActorName ?? state.company.operatorName;

  const handleRecordPurchase = (input: {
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
  }) => {
    runWithDaybookGuard(input.dateAd, 'Record Purchase', (base) => {
      const res = recordPurchaseWithTds(withActiveActor(base), input);
      return {
        next: restoreCompanyOperator(res.state, base),
        toastMsg: `Recorded ${res.purchase.billRefNo}`,
      };
    });
  };

  const handleCreatePo = (input: {
    dateAd: string;
    expectedDateAd?: string;
    partyId: string;
    lines: CreatePoLineInput[];
    note?: string;
  }) => {
    const res = createPurchaseOrder(state, { ...input, actor: actorName });
    commitState(res.state, tx(language, `Created PO ${res.po.poNo}`, `खरिद अर्डर ${res.po.poNo} तयार भयो`));
  };

  const handleReceiveGrn = (input: {
    poId: string;
    dateAd: string;
    quantitiesByLineId: Record<string, number>;
    note?: string;
  }) => {
    const res = receiveGrnForPo(state, { ...input, actor: actorName });
    commitState(res.state, tx(language, `Received GRN ${res.grn.grnNo}`, `सामान प्राप्त (${res.grn.grnNo})`));
  };

  const handleConvertGrn = (input: {
    grnId: string;
    dateAd: string;
    supplierInvoiceNo: string;
    hasVatInvoice: boolean;
    tdsCategory: TdsCategoryCode | 'NONE';
    paymentStatus: 'PAID_CASH' | 'PAID_BANK' | 'PAYABLE';
  }) => {
    runWithDaybookGuard(input.dateAd, 'Convert GRN to Purchase Bill', (base) => {
      const res = convertGrnToPurchaseBill(base, {
        ...input,
        actor: activeActorName ?? base.company.operatorName,
      });
      return {
        next: res.state,
        toastMsg: tx(
          language,
          `Converted GRN to Purchase Bill ${res.purchase.billRefNo}`,
          `GRN बाट खरिद बिल ${res.purchase.billRefNo} बन्यो`
        ),
      };
    });
  };

  const handleCancelPo = (poId: string) => {
    const poNo = (state.purchaseOrders ?? []).find((p) => p.id === poId)?.poNo ?? 'PO';
    const next = cancelPurchaseOrder(state, poId, actorName);
    commitState(next, tx(language, `Cancelled PO ${poNo}`, `खरिद अर्डर ${poNo} रद्द भयो`));
  };

  const handleIssueDebitNote = (input: {
    originalPurchaseId: string;
    dateAd: string;
    returnBaseAmount: number;
    inventoryQtyReturned?: number;
    reasonDetail: string;
  }) => {
    const res = issuePurchaseDebitNote(state, input);
    commitState(res.state, `Issued Debit Note ${res.debitNote.debitNoteNo}`);
  };

  const handleDepositTds = (purchaseId: string) => {
    const next = markTdsDeposited(state, purchaseId, activeDateAd);
    commitState(next, 'Recorded TDS deposit to IRD');
  };

  const handleDepositPayrollStatutory = (input: {
    payrollId: string;
    depositType: 'SALARY_TDS' | 'SSF_PF' | 'BOTH';
    challanNo?: string;
  }) => {
    const res = depositPayrollStatutory(state, { ...input, dateAd: activeDateAd });
    commitState(res.state, `Deposited payroll statutory NPR ${res.depositedAmount.toFixed(2)}`);
  };

  const handlePostPayroll = (
    input: SalaryTdsInput & { dateAd: string; employeeName: string; panNo?: string }
  ) => {
    const res = postPayrollRecord(state, input);
    commitState(res.state, `Posted ${res.payroll.payrollNo} for ${res.payroll.employeeName}`);
  };

  const handleAddFixedAsset = (input: {
    name: string;
    pool: TaxAssetPool;
    acquiredDateAd: string;
    costBasis: number;
    usefulLifeYears?: number;
  }) => {
    const res = addFixedAsset(state, input);
    commitState(res.state, `Capitalized ${res.asset.assetCode} (${res.asset.name})`);
  };

  const handleRunDepreciation = () => {
    const res = runSchedule2Depreciation(state, activeDateAd);
    commitState(res.state, `Posted Schedule 2 Depreciation NPR ${res.totalDepreciation.toFixed(2)}`);
  };

  const handleDisposeFixedAsset = (input: {
    assetId: string;
    disposalProceeds: number;
    paymentMethod: 'CASH' | 'BANK_QR';
    reasonDetail: string;
  }) => {
    const res = disposeFixedAsset(state, { ...input, dateAd: activeDateAd });
    commitState(
      res.state,
      `Disposed fixed asset (${res.gainOrLoss >= 0 ? 'Gain' : 'Loss'} NPR ${Math.abs(res.gainOrLoss).toFixed(2)})`
    );
  };

  const handleCreateCustomAccount = (input: {
    code: string;
    name: string;
    nameNe?: string;
    type: Account['type'];
  }) => {
    const res = createCustomAccount(state, input);
    commitState(res.state, `Created GL Account ${res.account.code} — ${res.account.name}`);
  };

  const handlePostManualJournal = (input: PostManualJournalInput) => {
    runWithDaybookGuard(input.dateAd, 'Post Manual Journal', (base) => {
      const res = postManualJournal(base, input);
      return {
        next: res.state,
        toastMsg: `Posted Manual Journal ${res.journal.voucherNo}`,
      };
    });
  };

  const handleCloseFiscalYear = (allowPendingCbms: boolean) => {
    const res = closeFiscalYearAndRollover(state, { allowPendingCbms });
    commitState(
      res.state,
      `Closed FY ${res.closedRecord.fiscalYear} and rolled over into FY ${res.closedRecord.nextFiscalYear}`
    );
  };

  return {
    handleRecordPurchase,
    handleCreatePo,
    handleReceiveGrn,
    handleConvertGrn,
    handleCancelPo,
    handleIssueDebitNote,
    handleDepositTds,
    handleDepositPayrollStatutory,
    handlePostPayroll,
    handleAddFixedAsset,
    handleRunDepreciation,
    handleDisposeFixedAsset,
    handleCreateCustomAccount,
    handlePostManualJournal,
    handleCloseFiscalYear,
  };
}
