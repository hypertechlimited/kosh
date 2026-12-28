import { adToBs, getNepalFiscalYearFromBs, resolveActiveDateAd } from './bikramSambat';
import { DEFAULT_NEPAL_ACCOUNTS } from './doubleEntry';
import type { KoshLedgerState } from './types';

/**
 * Creates a strictly blank, zero-seed Kosh workspace state.
 * Contains only Nepal's standard Chart of Accounts — no demo company,
 * no fake invoices, no fake purchases, no fake parties, and no fake stock.
 */
export function createEmptyKoshState(activeDateAd?: string): KoshLedgerState {
  const dateAd = resolveActiveDateAd(activeDateAd);
  const bs = adToBs(dateAd);
  const fiscalYear = getNepalFiscalYearFromBs(bs.formatted);

  return {
    version: 3,
    company: {
      legalName: '',
      tradeName: '',
      panVatNo: '',
      address: '',
      phone: '',
      fiscalYear,
      fiscalYearMode: 'AUTO',
      activeDateAd: dateAd,
      irdAuthorizationRef: 'IRD-CBMS-LOCAL',
      operatorName: '',
      terminalId: '',
      taxSlabScheme: 'FY_2083_84_UNIFIED',
      isVatRegistered: true,
      businessMode: 'ALL',
      blockOverCreditLimit: false,
    },
    accounts: DEFAULT_NEPAL_ACCOUNTS.map((a) => ({ ...a })),
    parties: [],
    inventory: [],
    stockMovements: [],
    invoices: [],
    quotations: [],
    challans: [],
    gatePasses: [],
    vehicleEntries: [],
    creditNotes: [],
    purchases: [],
    debitNotes: [],
    udharoSettlements: [],
    fixedAssets: [],
    payrollRecords: [],
    bankReconEntries: [],
    journalEntries: [],
    closedFiscalYears: [],
    auditLogs: [],
    nextInvoiceSeqByFy: { [fiscalYear]: 1 },
    nextQuotationSeqByFy: { [fiscalYear]: 1 },
    nextChallanSeqByFy: { [fiscalYear]: 1 },
    nextGatePassSeqByFy: { [fiscalYear]: 1 },
    nextVehicleEntrySeqByFy: { [fiscalYear]: 1 },
    nextCreditNoteSeqByFy: { [fiscalYear]: 1 },
    nextDebitNoteSeqByFy: { [fiscalYear]: 1 },
    nextVoucherSeqByFy: { [fiscalYear]: 1 },
  };
}

/**
 * True when a workspace has not yet completed Business & Owner registration.
 */
export function isLedgerUnregistered(state: Readonly<KoshLedgerState>): boolean {
  const legalName = state.company?.legalName?.trim() ?? '';
  const pan = state.company?.panVatNo?.trim() ?? '';
  return !legalName || !/^\d{9}$/.test(pan);
}
