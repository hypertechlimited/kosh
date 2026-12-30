import { parseAndBuildBulkPartyImport } from '../core/csvImport';
import { recordCrmFollowUp, resolveCrmFollowUp, type RecordCrmFollowUpInput } from '../core/crmEngine';
import { tx } from '../core/i18n';
import { addParty, settleUdharo, updateCompanyProfile, updateParty } from '../core/irdEngine';
import { reconcileCashDrawer, recordBankRecon } from '../core/nepalTaxSuite';
import {
  applyAdvanceDeposit,
  bouncePdcCheque,
  clearPdcCheque,
  depositPdcCheque,
  inspectEmvCoQr,
  recordAdvanceDeposit,
  recordPdcCheque,
  validateMerchantQrDataUrl,
} from '../core/paymentsEngine';
import type { RestrictedAction } from '../core/security';
import { BankReconEntry, MerchantQrChannel, Party, PaymentChannel, UdharoSettlement } from '../core/types';
import { assertHookMutable, type LedgerActionDeps } from './types';

export function useUdharoPaymentActions(deps: LedgerActionDeps) {
  const {
    state,
    language,
    activeStaffRole,
    roleMatrix,
    commitState,
    withActiveActor,
    restoreCompanyOperator,
    runWithDaybookGuard,
  } = deps;

  const assertMutable = () => assertHookMutable(activeStaffRole, language, undefined, roleMatrix);
  const assertAction = (action: RestrictedAction) => assertHookMutable(activeStaffRole, language, action, roleMatrix);

  const handleAddParty = (party: Omit<Party, 'id'>): Party => {
    assertMutable();
    const res = addParty(state, party);
    commitState(res.state, tx(language, `Added party ${res.party.name}`, `पार्टी थपियो: ${res.party.name}`));
    return res.party;
  };

  const handleUpdateParty = (partyId: string, updates: Partial<Omit<Party, 'id'>>) => {
    assertMutable();
    const res = updateParty(state, partyId, updates);
    commitState(res.state, tx(language, `Updated party ${res.party.name}`, `पार्टी अपडेट भयो: ${res.party.name}`));
  };

  const handleBulkImportParties = (csvText: string) => {
    assertMutable();
    const res = parseAndBuildBulkPartyImport(state, csvText);
    if (res.importedCount > 0) {
      commitState(
        res.state,
        tx(language, `Imported ${res.importedCount} party contact(s) via CSV`, `CSV बाट ${res.importedCount} पार्टी थपियो`)
      );
    }
    return { importedCount: res.importedCount, skippedRows: res.skippedRows };
  };

  const handleSettleUdharo = (input: {
    dateAd: string;
    partyId: string;
    direction: UdharoSettlement['direction'];
    amount: number;
    method: UdharoSettlement['method'];
    paymentChannel?: PaymentChannel;
    referenceId?: string;
    referenceNote: string;
  }) => {
    assertMutable();
    runWithDaybookGuard(input.dateAd, 'Settle Udharo', (base) => {
      const res = settleUdharo(withActiveActor(base), input);
      return {
        next: restoreCompanyOperator(res.state, base),
        toastMsg: `Posted ${res.settlement.receiptNo}`,
      };
    });
  };

  const handleRecordPdc = (input: {
    chequeNo: string;
    bankName: string;
    partyId: string;
    direction: 'RECEIVED' | 'ISSUED';
    issueDateAd: string;
    maturityDateAd: string;
    amount: number;
    linkedRef?: string;
    note?: string;
  }) => {
    assertMutable();
    runWithDaybookGuard(input.issueDateAd, 'Record PDC Cheque', (base) => {
      const res = recordPdcCheque(base, input);
      return {
        next: res.state,
        toastMsg: tx(language, `Recorded PDC #${res.pdc.chequeNo}`, `PDC #${res.pdc.chequeNo} दर्ता भयो`),
      };
    });
  };

  const handleDepositPdc = (pdcId: string, dateAd: string) => {
    assertMutable();
    const res = depositPdcCheque(state, pdcId, dateAd);
    commitState(res.state, tx(language, `PDC #${res.pdc.chequeNo} marked deposited`, `PDC #${res.pdc.chequeNo} जम्मा भयो`));
  };

  const handleClearPdc = (pdcId: string, dateAd: string) => {
    assertMutable();
    runWithDaybookGuard(dateAd, 'Clear PDC Cheque', (base) => {
      const res = clearPdcCheque(base, pdcId, dateAd);
      return {
        next: res.state,
        toastMsg: tx(language, `Cleared PDC #${res.pdc.chequeNo}`, `PDC #${res.pdc.chequeNo} क्लियर भयो`),
      };
    });
  };

  const handleBouncePdc = (pdcId: string, dateAd: string, penaltyNpr: number, reason: string) => {
    assertMutable();
    runWithDaybookGuard(dateAd, 'Bounce PDC Cheque', (base) => {
      const res = bouncePdcCheque(base, pdcId, dateAd, { penaltyNpr, reason });
      return {
        next: res.state,
        toastMsg: tx(language, `Recorded bounce for PDC #${res.pdc.chequeNo}`, `PDC #${res.pdc.chequeNo} बाउन्स दर्ता भयो`),
      };
    });
  };

  const handleRecordAdvance = (input: {
    dateAd: string;
    partyId: string;
    direction: 'CUSTOMER_ADVANCE' | 'SUPPLIER_ADVANCE';
    amount: number;
    channel: PaymentChannel;
    referenceId?: string;
    note?: string;
  }) => {
    assertMutable();
    runWithDaybookGuard(input.dateAd, 'Record Advance Deposit', (base) => {
      const res = recordAdvanceDeposit(base, input);
      return {
        next: res.state,
        toastMsg: tx(language, `Recorded advance ${res.advance.advanceNo}`, `पेस्की ${res.advance.advanceNo} दर्ता भयो`),
      };
    });
  };

  const handleApplyAdvance = (input: {
    advanceId: string;
    dateAd: string;
    applyAmount: number;
    linkedRef?: string;
  }) => {
    assertMutable();
    runWithDaybookGuard(input.dateAd, 'Apply Advance Deposit', (base) => {
      const res = applyAdvanceDeposit(base, input);
      return {
        next: res.state,
        toastMsg: tx(language, `Applied ${res.advance.advanceNo}`, `पेस्की ${res.advance.advanceNo} समायोजन भयो`),
      };
    });
  };

  const handleSaveMerchantQr = (channel: MerchantQrChannel, dataUrl: string | null) => {
    assertAction('EDIT_COMPANY');
    if (dataUrl) {
      const check = validateMerchantQrDataUrl(dataUrl);
      if (!check.ok) {
        throw new Error(check.error || 'Invalid QR image.');
      }
    }
    const existing = { ...(state.company.merchantQrImages ?? {}) };
    if (dataUrl) {
      existing[channel] = dataUrl;
    } else {
      delete existing[channel];
    }
    const next = updateCompanyProfile(state, { merchantQrImages: existing });
    commitState(
      next,
      dataUrl
        ? tx(language, `Saved merchant QR for ${channel}`, `${channel} को QR सुरक्षित भयो`)
        : tx(language, `Removed merchant QR for ${channel}`, `${channel} को QR हटाइयो`)
    );
  };

  const handleSaveMerchantEmvCo = (channel: MerchantQrChannel, payload: string | null) => {
    assertAction('EDIT_COMPANY');
    const clean = payload?.trim() ?? '';
    if (clean) {
      const check = inspectEmvCoQr(clean);
      if (!check.validFormat || !check.crcValid || !check.isNpr) {
        throw new Error(
          check.error ||
            (!check.crcValid
              ? 'EMVCo payload failed CRC16 checksum.'
              : !check.isNpr
                ? 'EMVCo payload currency must be NPR (524).'
                : 'Invalid EMVCo payload.')
        );
      }
    }
    const existing = { ...(state.company.merchantEmvCoPayloads ?? {}) };
    if (clean) {
      existing[channel] = clean;
    } else {
      delete existing[channel];
    }
    const next = updateCompanyProfile(state, { merchantEmvCoPayloads: existing });
    commitState(
      next,
      clean
        ? tx(language, `Saved dynamic EMVCo payload for ${channel}`, `${channel} को डायनामिक EMVCo सुरक्षित भयो`)
        : tx(language, `Cleared dynamic EMVCo payload for ${channel}`, `${channel} को EMVCo हटाइयो`)
    );
  };

  const handleRecordBankRecon = (input: {
    dateAd: string;
    channel: BankReconEntry['channel'];
    referenceId: string;
    grossSettlement: number;
    mdrFee: number;
    linkedDocNo?: string;
    settleFromClearingAccount?: boolean;
  }) => {
    assertAction('BANK_RECON');
    const res = recordBankRecon(state, input);
    commitState(res.state, `Reconciled ${res.reconEntry.referenceId}`);
  };

  const handleReconcileCashDrawer = (input: {
    dateAd: string;
    physicalCashCount: number;
    depositToBankAmount?: number;
    note?: string;
  }) => {
    assertAction('CLOSE_DAYBOOK');
    const res = reconcileCashDrawer(state, input);
    commitState(
      res.state,
      `Posted Cash Drawer Recon ${res.voucherNo} (Closing Cash NPR ${res.closingCashInHand.toFixed(2)})`
    );
  };

  const handleRecordCrmFollowUp = (input: RecordCrmFollowUpInput) => {
    assertMutable();
    const res = recordCrmFollowUp(withActiveActor(state), input);
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(language, `Logged ${res.entry.channel} follow-up for ${res.entry.partyName}`, `${res.entry.partyName} सँगको फलो-अप दर्ता भयो`)
    );
  };

  const handleResolveCrmFollowUp = (followUpId: string) => {
    assertMutable();
    const next = resolveCrmFollowUp(state, followUpId, state.company.operatorName);
    commitState(next, tx(language, 'Marked follow-up resolved', 'फलो-अप पूरा भएको चिन्ह लगाइयो'));
  };

  return {
    handleAddParty,
    handleUpdateParty,
    handleBulkImportParties,
    handleSettleUdharo,
    handleRecordPdc,
    handleDepositPdc,
    handleClearPdc,
    handleBouncePdc,
    handleRecordAdvance,
    handleApplyAdvance,
    handleSaveMerchantQr,
    handleSaveMerchantEmvCo,
    handleRecordBankRecon,
    handleReconcileCashDrawer,
    handleRecordCrmFollowUp,
    handleResolveCrmFollowUp,
  };
}
