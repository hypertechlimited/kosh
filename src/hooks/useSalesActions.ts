import { findClosedDaybookConflict } from '../core/automationEngine';
import { resolveActiveDateAd } from '../core/bikramSambat';
import {
  enqueueCbmsDocument,
  resolveCbmsEndpointUrl,
  transmitCbmsQueue,
  validateCbmsPayload,
} from '../core/cbmsQueue';
import { loadCbmsQueueFromDb, saveCbmsQueueToDb } from '../storage/koshStore';
import { checkCashierInvoiceGuardrails } from '../core/customization';
import { parseAndBuildBulkSkuImport } from '../core/csvImport';
import { tx } from '../core/i18n';
import { fromPaisa, toPaisa } from '../core/money';
import {
  addGodown,
  addInventorySku,
  applyCbmsAcks,
  buildCbmsPayload,
  cancelQuotation,
  cancelStockTransferVoucher,
  convertQuotationToInvoice,
  CreateInvoiceLineInput,
  createQuotation,
  dispatchStockTransferVoucher,
  issueCreditNote,
  issueTaxInvoice,
  postStockAdjustment,
  postBomAssembly,
  type PostBomAssemblyInput,
  receiveStockTransferVoucher,
  recordInvoicePrint,
  transferStockBetweenGodowns,
  type DispatchTransferVoucherInput,
  type ReceiveTransferVoucherInput,
} from '../core/irdEngine';
import {
  convertChallanToInvoice,
  issueChallanFromInvoice,
  issueDeliveryChallan,
  issueGatePass,
  logVehicleEntry,
  markVehicleExit,
  updateChallanStatus,
  updateChallanVcts,
  updateGatePassStatus,
  type CreateChallanInput,
  type CreateGatePassInput,
  type LogVehicleEntryInput,
} from '../core/dispatchEngine';
import { type RestrictedAction, validateCbmsEndpointUrl } from '../core/security';
import {
  CreditNote,
  DeliveryChallan,
  DeliveryInfo,
  GatePass,
  GodownKind,
  InventoryItem,
  PaymentChannel,
  PriceTier,
  SplitPaymentBreakdown,
  StockTransferVoucher,
  TaxInvoice,
  VctsMeta,
  VehicleEntry,
} from '../core/types';
import { assertHookMutable, type LedgerActionDeps } from './types';

export function useSalesActions(deps: LedgerActionDeps) {
  const {
    state,
    language,
    activeWorkspaceId,
    activeStaffRole,
    roleMatrix,
    isOnline,
    commitState,
    setNotice,
    withActiveActor,
    restoreCompanyOperator,
    runWithDaybookGuard,
  } = deps;

  const assertMutable = () => assertHookMutable(activeStaffRole, language, undefined, roleMatrix);
  const assertAction = (action: RestrictedAction) => assertHookMutable(activeStaffRole, language, action, roleMatrix);

  const handleCreateInvoice = (input: {
    dateAd: string;
    partyId: string;
    customerAddress?: string;
    paymentMode: TaxInvoice['paymentMode'];
    paymentChannel?: PaymentChannel;
    paymentReferenceId?: string;
    splitBreakdown?: SplitPaymentBreakdown;
    lines: CreateInvoiceLineInput[];
    allowCreditLimitOverride?: boolean;
    salesman?: string;
    area?: string;
    projectTag?: string;
    isAbbreviatedTaxInvoice?: boolean;
    dispatchGodownId?: string;
    deliveryInfo?: DeliveryInfo;
    customFields?: Record<string, string>;
  }): TaxInvoice | void => {
    assertMutable();
    let grossPaisa = 0;
    let discountPaisa = 0;
    for (let i = 0; i < input.lines.length; i += 1) {
      const l = input.lines[i];
      if (!Number.isFinite(l.quantity) || l.quantity <= 0) {
        throw new Error(`Line ${i + 1}: quantity must be a positive finite number.`);
      }
      if (!Number.isFinite(l.unitPrice) || l.unitPrice < 0) {
        throw new Error(`Line ${i + 1}: unit price must be a non-negative finite number.`);
      }
      const lineDisc = l.discountAmount ?? 0;
      if (!Number.isFinite(lineDisc) || lineDisc < 0) {
        throw new Error(`Line ${i + 1}: discount amount must be a non-negative finite number.`);
      }
      grossPaisa += toPaisa(l.quantity * l.unitPrice, `Line ${i + 1} gross`);
      discountPaisa += toPaisa(lineDisc, `Line ${i + 1} discount`);
    }
    const grossAmount = fromPaisa(grossPaisa);
    const discountAmount = fromPaisa(discountPaisa);
    const guard = checkCashierInvoiceGuardrails({
      role: activeStaffRole,
      guardrails: state.company.staffGuardrails,
      activeDateAd: state.company.activeDateAd,
      invoiceDateAd: input.dateAd,
      grossAmount,
      discountAmount,
    });
    if (!guard.ok) {
      throw new Error(guard.error);
    }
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
    tierPrices?: Partial<Record<PriceTier, number>>;
    hsCode?: string;
    rackLocation?: string;
    genericName?: string;
    customFields?: Record<string, string>;
    godownId?: string;
  }): InventoryItem => {
    assertMutable();
    const res = addInventorySku(state, input);
    commitState(
      res.state,
      tx(language, `Added SKU ${res.item.sku} (${res.item.name})`, `नयाँ सामान थपियो: ${res.item.sku} (${res.item.name})`)
    );
    return res.item;
  };

  const handleBulkImportSkus = (csvText: string) => {
    assertMutable();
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
    godownId?: string;
  }) => {
    assertMutable();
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

  const handlePostBomAssembly = (input: Omit<PostBomAssemblyInput, 'timestampIso'>) => {
    assertMutable();
    runWithDaybookGuard(input.dateAd, 'BOM Assembly Build', (base) => {
      const res = postBomAssembly(withActiveActor(base), input);
      return {
        next: restoreCompanyOperator(res.state, base),
        toastMsg: tx(
          language,
          `Posted assembly ${res.assemblyRef} (NPR ${res.finishedTotalCostNpr.toFixed(2)})`,
          `उत्पादन ${res.assemblyRef} पोस्ट भयो (रु. ${res.finishedTotalCostNpr.toFixed(2)})`
        ),
      };
    });
  };

  const handleAddGodown = (input: {
    name: string;
    location?: string;
    code?: string;
    kind?: GodownKind;
    managerName?: string;
    phone?: string;
    capacityNote?: string;
  }) => {
    assertMutable();
    const res = addGodown(state, input);
    commitState(
      res.state,
      tx(language, `Added store/godown "${res.godown.name}"`, `नयाँ गोदाम थपियो: ${res.godown.name}`)
    );
  };

  const handleTransferGodown = (input: {
    itemId: string;
    fromGodownId: string;
    toGodownId: string;
    qty: number;
    dateAd: string;
    note?: string;
  }): string => {
    assertMutable();
    const res = transferStockBetweenGodowns(withActiveActor(state), input);
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(
        language,
        `Transferred stock (${res.transferRef}; total valuation unchanged)`,
        `गोदाम स्टक सारियो (${res.transferRef})`
      )
    );
    return res.transferRef;
  };

  const handleDispatchTransferVoucher = (
    input: DispatchTransferVoucherInput
  ): StockTransferVoucher => {
    assertMutable();
    const res = dispatchStockTransferVoucher(withActiveActor(state), input);
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(
        language,
        `${res.voucher.transferNo} (${res.voucher.status === 'RECEIVED' ? 'Instant Transfer' : 'Dispatched In-Transit'})`,
        `ट्रान्सफर भौचर ${res.voucher.transferNo} जारी भयो`
      )
    );
    return res.voucher;
  };

  const handleReceiveTransferVoucher = (
    input: ReceiveTransferVoucherInput
  ): StockTransferVoucher => {
    assertMutable();
    const res = receiveStockTransferVoucher(withActiveActor(state), input);
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(
        language,
        `Verified & received ${res.voucher.transferNo} (${res.voucher.status})`,
        `${res.voucher.transferNo} प्राप्त भई प्रमाणित भयो`
      )
    );
    return res.voucher;
  };

  const handleCancelTransferVoucher = (
    voucherId: string,
    reason?: string
  ): StockTransferVoucher => {
    assertMutable();
    const res = cancelStockTransferVoucher(withActiveActor(state), {
      voucherId,
      dateAd: resolveActiveDateAd(state.company.activeDateAd),
      reason,
    });
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(
        language,
        `Cancelled ${res.voucher.transferNo}; stock returned to source branch`,
        `${res.voucher.transferNo} रद्द भई स्टक स्रोत गोदाममा फर्कियो`
      )
    );
    return res.voucher;
  };

  const handleIssueChallan = (input: Omit<CreateChallanInput, 'actor' | 'timestampIso'>): DeliveryChallan => {
    assertAction('CHALLAN_MANAGE');
    const res = issueDeliveryChallan(withActiveActor(state), input);
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(language, `Issued Challan ${res.challan.challanNo}`, `चलानी ${res.challan.challanNo} जारी भयो`)
    );
    return res.challan;
  };

  const handleIssueChallanFromInvoice = (invoice: TaxInvoice): DeliveryChallan => {
    assertAction('CHALLAN_MANAGE');
    const res = issueChallanFromInvoice(withActiveActor(state), invoice);
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(language, `Issued Challan ${res.challan.challanNo} for ${invoice.billNo}`, `${invoice.billNo} को चलानी ${res.challan.challanNo} जारी भयो`)
    );
    return res.challan;
  };

  const handleUpdateChallanStatus = (input: {
    challanId: string;
    status: DeliveryChallan['status'];
    receivedByName?: string;
    receivedNote?: string;
  }) => {
    assertAction('CHALLAN_MANAGE');
    const res = updateChallanStatus(withActiveActor(state), input);
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(language, `Updated ${res.challan.challanNo} → ${res.challan.status}`, `${res.challan.challanNo} → ${res.challan.status}`)
    );
  };

  const handleIssueGatePass = (input: Omit<CreateGatePassInput, 'actor' | 'timestampIso'>): GatePass => {
    assertAction('GATEPASS_MANAGE');
    const res = issueGatePass(withActiveActor(state), input);
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(language, `Issued Gate Pass ${res.gatePass.gatePassNo}`, `गेटपास ${res.gatePass.gatePassNo} जारी भयो`)
    );
    return res.gatePass;
  };

  const handleUpdateGatePassStatus = (input: {
    gatePassId: string;
    status: GatePass['status'];
    securityRemark?: string;
    receivedBackBy?: string;
  }) => {
    assertAction('GATEPASS_MANAGE');
    const res = updateGatePassStatus(withActiveActor(state), input);
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(language, `Updated ${res.gatePass.gatePassNo} → ${res.gatePass.status}`, `${res.gatePass.gatePassNo} → ${res.gatePass.status}`)
    );
  };

  const handleLogVehicleEntry = (input: Omit<LogVehicleEntryInput, 'actor' | 'timestampIso'>): VehicleEntry => {
    assertAction('GATES_LOG');
    const res = logVehicleEntry(withActiveActor(state), input);
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(
        language,
        `Logged ${res.entry.direction} vehicle ${res.entry.vehicleNo} (${res.entry.entryNo})`,
        `सवारी दर्ता भयो: ${res.entry.vehicleNo} (${res.entry.entryNo})`
      )
    );
    return res.entry;
  };

  const handleMarkVehicleExit = (input: {
    vehicleEntryId: string;
    grossWeightKg?: number;
    tareWeightKg?: number;
    remarks?: string;
  }) => {
    assertAction('GATES_LOG');
    const res = markVehicleExit(withActiveActor(state), input);
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(
        language,
        `Marked ${res.entry.vehicleNo} exited (${res.entry.entryNo})`,
        `${res.entry.vehicleNo} बाहिरिएको दर्ता भयो (${res.entry.entryNo})`
      )
    );
  };

  const handleUpdateChallanVcts = (input: {
    challanId: string;
    vcts: Partial<VctsMeta>;
    vehicleNo?: string;
    driverName?: string;
    driverPhone?: string;
    transporterName?: string;
  }) => {
    assertAction('VCTS_MANAGE');
    const res = updateChallanVcts(withActiveActor(state), input);
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(
        language,
        `Updated VCTS for ${res.challan.challanNo} (${res.challan.vcts?.status ?? 'DRAFT'})`,
        `${res.challan.challanNo} को VCTS अपडेट भयो`
      )
    );
  };

  const handleConvertChallanToInvoice = (input: {
    challanId: string;
    paymentMode?: TaxInvoice['paymentMode'];
  }): TaxInvoice => {
    assertAction('CONVERT_CHALLAN');
    const res = convertChallanToInvoice(withActiveActor(state), {
      ...input,
      isOnline,
    });
    commitState(
      restoreCompanyOperator(res.state, state),
      tx(
        language,
        `Converted ${res.challan.challanNo} → Tax Invoice ${res.invoice.billNo}`,
        `${res.challan.challanNo} बाट कर बीजक ${res.invoice.billNo} जारी भयो`
      )
    );
    return res.invoice;
  };

  const handleCreateQuotation = (input: {
    dateAd: string;
    validUntilAd?: string;
    partyId: string;
    lines: CreateInvoiceLineInput[];
    note?: string;
  }) => {
    assertMutable();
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
    assertMutable();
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
    assertMutable();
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
    assertMutable();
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

    let queue = await loadCbmsQueueFromDb(activeWorkspaceId);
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
    await saveCbmsQueueToDb(activeWorkspaceId, queue);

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
      await saveCbmsQueueToDb(activeWorkspaceId, report.queue);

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
    handlePostBomAssembly,
    handleAddGodown,
    handleTransferGodown,
    handleDispatchTransferVoucher,
    handleReceiveTransferVoucher,
    handleCancelTransferVoucher,
    handleIssueChallan,
    handleIssueChallanFromInvoice,
    handleUpdateChallanStatus,
    handleIssueGatePass,
    handleUpdateGatePassStatus,
    handleLogVehicleEntry,
    handleMarkVehicleExit,
    handleUpdateChallanVcts,
    handleConvertChallanToInvoice,
    handleCreateQuotation,
    handleConvertQuotation,
    handleCancelQuotation,
    handleIssueCreditNote,
    handlePrintInvoice,
    handleSyncCbms,
  };
}
