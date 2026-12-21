import { findClosedDaybookConflict } from '../core/automationEngine';
import {
  enqueueCbmsDocument,
  loadCbmsQueue,
  resolveCbmsEndpointUrl,
  saveCbmsQueue,
  transmitCbmsQueue,
  validateCbmsPayload,
} from '../core/cbmsQueue';
import { parseAndBuildBulkSkuImport } from '../core/csvImport';
import { tx } from '../core/i18n';
import {
  addInventorySku,
  applyCbmsAcks,
  buildCbmsPayload,
  cancelQuotation,
  convertQuotationToInvoice,
  CreateInvoiceLineInput,
  createQuotation,
  issueCreditNote,
  issueTaxInvoice,
  postStockAdjustment,
  recordInvoicePrint,
} from '../core/irdEngine';
import { validateCbmsEndpointUrl } from '../core/security';
import { CreditNote, PaymentChannel, SplitPaymentBreakdown, TaxInvoice } from '../core/types';
import type { LedgerActionDeps } from './types';

export function useSalesActions(deps: LedgerActionDeps) {
  const {
    state,
    language,
    activeWorkspaceId,
    isOnline,
    commitState,
    setNotice,
    withActiveActor,
    restoreCompanyOperator,
    runWithDaybookGuard,
  } = deps;

  const handleCreateInvoice = (input: {
    dateAd: string;
    partyId: string;
    paymentMode: TaxInvoice['paymentMode'];
    paymentChannel?: PaymentChannel;
    paymentReferenceId?: string;
    splitBreakdown?: SplitPaymentBreakdown;
    lines: CreateInvoiceLineInput[];
    allowCreditLimitOverride?: boolean;
  }): TaxInvoice | void => {
    const closedRecord = findClosedDaybookConflict(state, input.dateAd);
    if (closedRecord) {
      runWithDaybookGuard(input.dateAd, 'Issue Tax Invoice', (base) => {
        const res = issueTaxInvoice(withActiveActor(base), { ...input, isOnline });
        return {
          next: restoreCompanyOperator(res.state, base),
          toastMsg: `Posted ${res.invoice.billNo} (${res.invoice.cbmsStatus === 'SYNCED' ? 'CBMS Synced' : 'Queued Offline'})`,
        };
      });
      return;
    }
    const res = issueTaxInvoice(withActiveActor(state), { ...input, isOnline });
    commitState(
      restoreCompanyOperator(res.state, state),
      `Posted ${res.invoice.billNo} (${res.invoice.cbmsStatus === 'SYNCED' ? 'CBMS Synced' : 'Queued Offline'})`
    );
    return res.invoice;
  };

  const handleAddSku = (input: {
    sku: string;
    barcode?: string;
    name: string;
    unit: string;
    altUnit?: string;
    conversionFactor?: number;
    reorderLevel: number;
    sellingPrice: number;
    isVatExempt: boolean;
    initialCost?: number;
    initialQty?: number;
  }) => {
    const res = addInventorySku(state, input);
    commitState(
      res.state,
      tx(language, `Added SKU ${res.item.sku} (${res.item.name})`, `नयाँ सामान थपियो: ${res.item.sku} (${res.item.name})`)
    );
  };

  const handleBulkImportSkus = (csvText: string) => {
    const res = parseAndBuildBulkSkuImport(state, csvText);
    if (res.importedCount > 0) {
      commitState(
        res.state,
        tx(language, `Imported ${res.importedCount} SKU(s) via CSV`, `CSV बाट ${res.importedCount} सामान थपियो`)
      );
    }
    return { importedCount: res.importedCount, skippedRows: res.skippedRows };
  };

  const handlePostStockAdjustment = (input: {
    itemId: string;
    direction: 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT';
    qty: number;
    dateAd: string;
    reasonDetail: string;
    batchNo?: string;
    unitCostOverride?: number;
  }) => {
    runWithDaybookGuard(input.dateAd, 'Stock Adjustment', (base) => {
      const res = postStockAdjustment(withActiveActor(base), input);
      return {
        next: restoreCompanyOperator(res.state, base),
        toastMsg: tx(
          language,
          `Posted stock adjustment (NPR ${res.adjustmentValue.toFixed(2)})`,
          `स्टक समायोजन पोस्ट भयो (रु. ${res.adjustmentValue.toFixed(2)})`
        ),
      };
    });
  };

  const handleCreateQuotation = (input: {
    dateAd: string;
    validUntilAd?: string;
    partyId: string;
    lines: CreateInvoiceLineInput[];
    note?: string;
  }) => {
    const res = createQuotation(state, input);
    commitState(
      res.state,
      tx(language, `Created Quotation ${res.quotation.quotationNo}`, `कोटेशन ${res.quotation.quotationNo} तयार भयो`)
    );
  };

  const handleConvertQuotation = (input: {
    quotationId: string;
    paymentMode: TaxInvoice['paymentMode'];
    allowCreditLimitOverride?: boolean;
  }) => {
    const res = convertQuotationToInvoice(state, {
      ...input,
      isOnline,
      terminalId: state.company.terminalId,
    });
    commitState(
      res.state,
      tx(
        language,
        `Converted ${res.quotation.quotationNo} into ${res.invoice.billNo}`,
        `${res.quotation.quotationNo} बाट कर बीजक ${res.invoice.billNo} जारी भयो`
      )
    );
  };

  const handleCancelQuotation = (quotationId: string) => {
    const res = cancelQuotation(state, quotationId);
    commitState(
      res.state,
      tx(language, `Cancelled Quotation ${res.quotation.quotationNo}`, `कोटेशन ${res.quotation.quotationNo} रद्द गरियो`)
    );
  };

  const handleIssueCreditNote = (input: {
    originalInvoiceId: string;
    dateAd: string;
    reasonCode: CreditNote['reasonCode'];
    reasonDetail: string;
    returnQuantities?: Record<string, number>;
  }) => {
    runWithDaybookGuard(input.dateAd, 'Issue Credit Note', (base) => {
      const res = issueCreditNote(base, { ...input, isOnline });
      return {
        next: res.state,
        toastMsg: tx(
          language,
          `Issued Credit Note ${res.creditNote.creditNoteNo}`,
          `क्रेडिट नोट ${res.creditNote.creditNoteNo} जारी भयो`
        ),
      };
    });
  };

  const handlePrintInvoice = (invoiceId: string): TaxInvoice => {
    const res = recordInvoicePrint(state, invoiceId);
    commitState(res.state);
    return res.invoice;
  };

  const handleSyncCbms = async () => {
    const nowIso = new Date().toISOString();
    const pendingInvoices = state.invoices.filter((i) => i.cbmsStatus === 'PENDING_SYNC');
    const pendingCreditNotes = state.creditNotes.filter((c) => c.cbmsStatus === 'PENDING_SYNC');

    if (pendingInvoices.length + pendingCreditNotes.length === 0) {
      const msg = tx(language, 'No documents awaiting IRD CBMS sync.', 'IRD CBMS सिंकका लागि कुनै बिल छैन।');
      setNotice(msg);
      window.setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 3500);
      return;
    }

    let queue = loadCbmsQueue(window.localStorage, activeWorkspaceId);
    let enqueuedCount = 0;
    const invalid: string[] = [];
    for (const invoice of pendingInvoices) {
      const cbmsPayload = buildCbmsPayload(state, { type: 'INVOICE', invoice });
      const errors = validateCbmsPayload(cbmsPayload);
      if (errors.length > 0) {
        invalid.push(`${invoice.billNo}: ${errors[0]}`);
        continue;
      }
      queue = enqueueCbmsDocument(queue, {
        docType: 'INVOICE',
        docNo: invoice.billNo,
        enqueuedAtIso: nowIso,
        attempts: 0,
        payload: cbmsPayload,
      }).queue;
      enqueuedCount += 1;
    }
    for (const creditNote of pendingCreditNotes) {
      const cbmsPayload = buildCbmsPayload(state, { type: 'CREDIT_NOTE', creditNote });
      const errors = validateCbmsPayload(cbmsPayload);
      if (errors.length > 0) {
        invalid.push(`${creditNote.creditNoteNo}: ${errors[0]}`);
        continue;
      }
      queue = enqueueCbmsDocument(queue, {
        docType: 'CREDIT_NOTE',
        docNo: creditNote.creditNoteNo,
        enqueuedAtIso: nowIso,
        attempts: 0,
        payload: cbmsPayload,
      }).queue;
      enqueuedCount += 1;
    }
    saveCbmsQueue(window.localStorage, queue, activeWorkspaceId);

    const endpoint = state.company.cbmsApiUrl?.trim();
    if (!endpoint) {
      const msg = tx(
        language,
        `Queued ${enqueuedCount} document(s) for IRD CBMS — offline mode; documents stay PENDING until an endpoint is configured.`,
        `${enqueuedCount} बिल IRD CBMS कतारमा राखियो — अफलाइन मोड; सर्भर कनेक्सन मिलेपछि पठाइनेछ।`
      );
      setNotice(invalid.length > 0 ? `${msg} ${invalid.length} rejected: ${invalid[0]}` : msg);
      window.setTimeout(() => setNotice((curr) => (curr?.startsWith(msg) ? null : curr)), 5000);
      return;
    }

    const endpointCheck = validateCbmsEndpointUrl(endpoint);
    if (!endpointCheck.ok) {
      const msg = tx(
        language,
        `Blocked CBMS sync: ${endpointCheck.error}`,
        `CBMS सिंक रोकियो: ${endpointCheck.error}`
      );
      setNotice(msg);
      window.setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 5000);
      return;
    }

    try {
      const report = await transmitCbmsQueue(queue, async (item) => {
        const targetUrl = resolveCbmsEndpointUrl(endpointCheck.url, item.docType);
        const response = await fetch(targetUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(state.company.cbmsToken ? { Authorization: `Bearer ${state.company.cbmsToken}` } : {}),
          },
          body: JSON.stringify(item.payload),
        });
        if (!response.ok) {
          throw new Error(`CBMS endpoint returned HTTP ${response.status}`);
        }
        const data: unknown = await response.json().catch(() => null);
        const ackId =
          typeof data === 'object' && data !== null
            ? ((data as Record<string, unknown>).ack_id ?? (data as Record<string, unknown>).ackId)
            : undefined;
        if (typeof ackId !== 'string' || !ackId) {
          throw new Error('CBMS endpoint returned no acknowledgement id.');
        }
        return { ok: true, ackId };
      });
      saveCbmsQueue(window.localStorage, report.queue, activeWorkspaceId);

      if (report.acks.length > 0) {
        const res = applyCbmsAcks(state, report.acks, nowIso);
        commitState(
          res.state,
          tx(language, `Transmitted ${res.appliedCount} document(s) to IRD CBMS.`, `${res.appliedCount} बिल IRD CBMS मा पठाइयो।`)
        );
      }
      const rejectedCount = report.rejected.length + invalid.length;
      if (rejectedCount > 0) {
        const first = report.rejected[0]?.errors[0] ?? invalid[0];
        const msg = tx(
          language,
          `${rejectedCount} document(s) failed CBMS validation: ${first}`,
          `${rejectedCount} बिल CBMS जाँचमा असफल: ${first}`
        );
        setNotice(msg);
        window.setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 5000);
      }
    } catch (error) {
      const msg = tx(
        language,
        `CBMS transmission failed; documents remain queued. ${error instanceof Error ? error.message : String(error)}`,
        `CBMS पठाउन असफल; बिलहरू कतारमै छन्। ${error instanceof Error ? error.message : String(error)}`
      );
      setNotice(msg);
      window.setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 5000);
    }
  };

  return {
    handleCreateInvoice,
    handleAddSku,
    handleBulkImportSkus,
    handlePostStockAdjustment,
    handleCreateQuotation,
    handleConvertQuotation,
    handleCancelQuotation,
    handleIssueCreditNote,
    handlePrintInvoice,
    handleSyncCbms,
  };
}
