import { closeFiscalYearAndRollover, postManualJournal, PostManualJournalInput } from '../core/fiscalClosingEngine';
import { tx } from '../core/i18n';
import {
  createCustomAccount,
  issuePurchaseDebitNote,
  markTdsDeposited,
  recordPurchaseWithTds,
} from '../core/irdEngine';
import type { PurchaseBillLineInput } from '../core/ird/purchasesAndParties';
import {
  addFixedAsset,
  applyTaxRulePack,
  depositPayrollStatutory,
  disposeFixedAsset,
  postPayrollRecord,
  runSchedule2Depreciation,
  SalaryTdsInput,
  validateAndParseTaxRulePack,
  verifyTaxRulePackVectors,
} from '../core/nepalTaxSuite';
import {
  cancelPurchaseOrder,
  convertGrnToPurchaseBill,
  createPurchaseOrder,
  type CreatePoLineInput,
  receiveGrnForPo,
} from '../core/procurementEngine';
import {
  installSignedPackInLedger,
  pinPublisherKeyInLedger,
  removeCustomBankParserInLedger,
  removeSignedPackInLedger,
  revokePublisherKeyInLedger,
  saveCustomBankParserInLedger,
  togglePluginInLedger,
} from '../core/plugins/harness';
import type { VerifyPluginPackResult } from '../core/plugins/signedPacks';
import type { CustomBankParserSpec } from '../core/plugins/types';
import type { RestrictedAction } from '../core/security';
import { Account, TaxAssetPool, TdsCategoryCode } from '../core/types';
import { assertHookMutable, type LedgerActionDeps } from './types';

export function usePurchaseComplianceActions(deps: LedgerActionDeps) {
  const {
    state,
    language,
    activeDateAd,
    activeActorName,
    activeStaffRole,
    roleMatrix,
    commitState,
    withActiveActor,
    restoreCompanyOperator,
    runWithDaybookGuard,
  } = deps;

  const actorName = activeActorName ?? state.company.operatorName;

  const assertAction = (action: RestrictedAction) => assertHookMutable(activeStaffRole, language, action, roleMatrix);

  const handleRecordPurchase = (input: {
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
  }) => {
    assertAction('PURCHASES_TDS');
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
    assertAction('PURCHASES_TDS');
    const res = createPurchaseOrder(state, { ...input, actor: actorName });
    commitState(res.state, tx(language, `Created PO ${res.po.poNo}`, `खरिद अर्डर ${res.po.poNo} तयार भयो`));
  };

  const handleReceiveGrn = (input: {
    poId: string;
    dateAd: string;
    quantitiesByLineId: Record<string, number>;
    note?: string;
  }) => {
    assertAction('PURCHASES_TDS');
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
    godownId?: string;
    landedCostAmount?: number;
  }) => {
    assertAction('PURCHASES_TDS');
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
    assertAction('PURCHASES_TDS');
    const poNo = (state.purchaseOrders ?? []).find((p) => p.id === poId)?.poNo ?? 'PO';
    const next = cancelPurchaseOrder(state, poId, actorName);
    commitState(next, tx(language, `Cancelled PO ${poNo}`, `खरिद अर्डर ${poNo} रद्द भयो`));
  };

  const handleIssueDebitNote = (input: {
    originalPurchaseId: string;
    dateAd: string;
    returnBaseAmount: number;
    inventoryQtyReturned?: number;
    godownId?: string;
    reasonDetail: string;
  }) => {
    assertAction('PURCHASES_TDS');
    const res = issuePurchaseDebitNote(state, input);
    commitState(res.state, `Issued Debit Note ${res.debitNote.debitNoteNo}`);
  };

  const handleDepositTds = (purchaseId: string) => {
    assertAction('PURCHASES_TDS');
    const next = markTdsDeposited(state, purchaseId, activeDateAd);
    commitState(next, 'Recorded TDS deposit to IRD');
  };

  const handleDepositPayrollStatutory = (input: {
    payrollId: string;
    depositType: 'SALARY_TDS' | 'SSF_PF' | 'BOTH';
    challanNo?: string;
  }) => {
    assertAction('PURCHASES_TDS');
    const res = depositPayrollStatutory(state, { ...input, dateAd: activeDateAd });
    commitState(res.state, `Deposited payroll statutory NPR ${res.depositedAmount.toFixed(2)}`);
  };

  const handlePostPayroll = (
    input: SalaryTdsInput & { dateAd: string; employeeName: string; panNo?: string }
  ) => {
    assertAction('PURCHASES_TDS');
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
    assertAction('REPORTS_VIEW');
    const res = addFixedAsset(state, input);
    commitState(res.state, `Capitalized ${res.asset.assetCode} (${res.asset.name})`);
  };

  const handleRunDepreciation = () => {
    assertAction('REPORTS_VIEW');
    const res = runSchedule2Depreciation(state, activeDateAd);
    commitState(res.state, `Posted Schedule 2 Depreciation NPR ${res.totalDepreciation.toFixed(2)}`);
  };

  const handleDisposeFixedAsset = (input: {
    assetId: string;
    disposalProceeds: number;
    paymentMethod: 'CASH' | 'BANK_QR';
    reasonDetail: string;
  }) => {
    assertAction('REPORTS_VIEW');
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
    assertAction('REPORTS_VIEW');
    const res = createCustomAccount(state, input);
    commitState(res.state, `Created GL Account ${res.account.code} — ${res.account.name}`);
  };

  const handlePostManualJournal = (input: PostManualJournalInput) => {
    assertAction('REPORTS_VIEW');
    runWithDaybookGuard(input.dateAd, 'Post Manual Journal', (base) => {
      const res = postManualJournal(base, input);
      return {
        next: res.state,
        toastMsg: `Posted Manual Journal ${res.journal.voucherNo}`,
      };
    });
  };

  const handleCloseFiscalYear = (allowPendingCbms: boolean) => {
    assertAction('CLOSE_DAYBOOK');
    const res = closeFiscalYearAndRollover(state, { allowPendingCbms });
    commitState(
      res.state,
      `Closed FY ${res.closedRecord.fiscalYear} and rolled over into FY ${res.closedRecord.nextFiscalYear}`
    );
  };

  const handleApplyTaxRulePack = (rawJson: string) => {
    assertAction('MANAGE_SECURITY');
    const parsed = validateAndParseTaxRulePack(rawJson);
    if (!parsed.valid || !parsed.pack) {
      throw new Error(
        parsed.error ||
          tx(language, 'Invalid Nepal Tax Rule Pack JSON.', 'अमान्य कर नियम प्याक JSON।')
      );
    }
    const vectorCheck = verifyTaxRulePackVectors(parsed.pack);
    if (!vectorCheck.valid) {
      throw new Error(
        vectorCheck.error ||
          tx(
            language,
            'Tax Rule Pack failed its own worked-example verification checks.',
            'कर नियम प्याकको आफ्नै गणना परीक्षण असफल भयो।'
          )
      );
    }
    const next = applyTaxRulePack(withActiveActor(state), parsed.pack);
    commitState(
      restoreCompanyOperator(next, state),
      tx(
        language,
        `Applied custom Tax Rule Pack: ${parsed.pack.title} (FY ${parsed.pack.effectiveFy})`,
        `नयाँ कर नियम प्याक लागू भयो: ${parsed.pack.title} (आ.व. ${parsed.pack.effectiveFy})`
      )
    );
  };

  const handleTogglePlugin = (pluginId: string, enabled: boolean) => {
    assertAction('MANAGE_SECURITY');
    const next = togglePluginInLedger(withActiveActor(state), pluginId, enabled, actorName);
    commitState(
      restoreCompanyOperator(next, state),
      tx(
        language,
        `${enabled ? 'Enabled' : 'Disabled'} plugin "${pluginId}".`,
        `प्लग "${pluginId}" ${enabled ? 'सक्रिय' : 'बन्द'} गरियो।`
      )
    );
  };

  const handleSaveCustomBankParser = (spec: CustomBankParserSpec) => {
    assertAction('BANK_RECON');
    const next = saveCustomBankParserInLedger(withActiveActor(state), spec, actorName);
    commitState(
      restoreCompanyOperator(next, state),
      tx(
        language,
        `Saved bank parser "${spec.name}" — now selectable in Bank Recon.`,
        `बैंक पार्सर "${spec.name}" सुरक्षित भयो — अब बैंक मिलानमा उपलब्ध छ।`
      )
    );
  };

  const handleRemoveCustomBankParser = (parserId: string) => {
    assertAction('BANK_RECON');
    const next = removeCustomBankParserInLedger(withActiveActor(state), parserId, actorName);
    commitState(
      restoreCompanyOperator(next, state),
      tx(
        language,
        `Removed custom bank parser "${parserId}".`,
        `कस्टम बैंक पार्सर "${parserId}" हटाइयो।`
      )
    );
  };

  const handleInstallSignedPack = (verified: VerifyPluginPackResult) => {
    assertAction('MANAGE_SECURITY');
    const next = installSignedPackInLedger(withActiveActor(state), verified, actorName);
    const title = verified.envelope?.manifest.name ?? 'pack';
    commitState(
      restoreCompanyOperator(next, state),
      tx(language, `Installed signed pack "${title}".`, `हस्ताक्षरित प्याक "${title}" स्थापना भयो।`)
    );
  };

  const handleRemoveSignedPack = (packId: string) => {
    assertAction('MANAGE_SECURITY');
    const next = removeSignedPackInLedger(withActiveActor(state), packId, actorName);
    commitState(
      restoreCompanyOperator(next, state),
      tx(language, `Removed signed pack "${packId}".`, `हस्ताक्षरित प्याक "${packId}" हटाइयो।`)
    );
  };

  const handlePinPublisherKey = (input: { keyId: string; label: string; publicKeySpkiBase64: string }) => {
    assertAction('MANAGE_SECURITY');
    const next = pinPublisherKeyInLedger(withActiveActor(state), input, actorName);
    commitState(
      restoreCompanyOperator(next, state),
      tx(language, `Pinned publisher key "${input.keyId}".`, `पब्लिसर कुञ्जी "${input.keyId}" पिन गरियो।`)
    );
  };

  const handleRevokePublisherKey = (keyId: string) => {
    assertAction('MANAGE_SECURITY');
    const next = revokePublisherKeyInLedger(withActiveActor(state), keyId, actorName);
    commitState(
      restoreCompanyOperator(next, state),
      tx(language, `Revoked publisher key "${keyId}".`, `पब्लिसर कुञ्जी "${keyId}" हटाइयो।`)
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
    handleApplyTaxRulePack,
    handleTogglePlugin,
    handleSaveCustomBankParser,
    handleRemoveCustomBankParser,
    handleInstallSignedPack,
    handleRemoveSignedPack,
    handlePinPublisherKey,
    handleRevokePublisherKey,
  };
}
