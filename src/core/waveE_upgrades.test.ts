import assert from 'node:assert/strict';
import test from 'node:test';
import qrcodeGenerator from 'qrcode-generator';
import {
  autoDetectBankCsvConfig,
  matchStatementRowsToLedger,
  parseBankStatementCsv,
  postMatchedBankReconBatch,
} from './bankCsvImport';
import {
  buildSignedBillSummaryUrl,
  decodeAndVerifyBillSummaryToken,
  extractBillSummaryTokenFromLocation,
} from './billSummaryLink';
import { computeAccountLedger, computePartyBalances, computeTrialBalance } from './doubleEntry';
import { postManualJournal } from './fiscalClosingEngine';
import {
  addGodown,
  addInventorySku,
  addParty,
  cancelStockTransferVoucher,
  computeBranchStockSummary,
  createFreshBusinessLedger,
  dispatchStockTransferVoucher,
  getGodownList,
  getItemGodownStockMap,
  issueTaxInvoice,
  receiveStockTransferVoucher,
} from './irdEngine';
import {
  buildAccountLedgerBinaryPdf,
  buildFullGeneralLedgerBinaryPdf,
  buildTransferVoucherBinaryPdf,
  buildTrialBalanceBinaryPdf,
  normalizePdfAscii,
} from './pdfWriter';
import {
  cycleTileTone,
  DEFAULT_POS_QUICK_GRID_CONFIG,
  extractQuickGridCategories,
  pinQuickTile,
  reorderQuickTile,
  resolveQuickGridItems,
  unpinQuickTile,
  updateQuickTileMeta,
} from './posQuickGrid';
import { decodeQrFromImageData } from './qrDecoder';
import { buildInvoiceShareMessage, buildWhatsAppShareUrl } from './shareTemplates';

function createBaseWorkspace() {
  let state = createFreshBusinessLedger({
    legalName: 'Himalayan Mart Pvt. Ltd.',
    panVatNo: '601234567',
    operatorName: 'Aarav Shrestha',
    phone: '9841223344',
    address: 'New Road, Kathmandu',
    activeDateAd: '2026-08-10',
  });

  const cust = addParty(state, {
    name: 'Sagarmatha Traders',
    role: 'CUSTOMER',
    panVatNo: '301122334',
    phone: '9851001122',
    address: 'Patan',
    creditLimitNpr: 150_000,
    isVatRegistered: true,
  });
  state = cust.state;

  const sku1 = addInventorySku(state, {
    sku: 'CHIYA-1',
    barcode: '8901234567892',
    name: 'Ilam Orthodox Tea 500g',
    unit: 'Pkt',
    reorderLevel: 5,
    sellingPrice: 500,
    isVatExempt: false,
    initialQty: 50,
    initialCost: 300,
    customFields: { category: 'Beverages' },
  });
  state = sku1.state;

  const sku2 = addInventorySku(state, {
    sku: 'RICE-5',
    barcode: '8909876543210',
    name: 'Thakali Jeera Masino 5kg',
    unit: 'Bag',
    reorderLevel: 10,
    sellingPrice: 900,
    isVatExempt: true,
    initialQty: 30,
    initialCost: 650,
    customFields: { category: 'Grains' },
  });
  state = sku2.state;

  return {
    state,
    customerId: cust.party.id,
    teaId: sku1.item.id,
    riceId: sku2.item.id,
  };
}

function renderQrToImageData(
  payload: string,
  options?: { ec?: 'L' | 'M' | 'Q' | 'H'; scale?: number; quietModules?: number; angleDeg?: number }
): { width: number; height: number; data: Uint8ClampedArray } {
  const qr = qrcodeGenerator(0, options?.ec ?? 'M');
  qr.addData(payload);
  qr.make();
  const count = qr.getModuleCount();
  const quiet = options?.quietModules ?? 4;
  const scale = options?.scale ?? 5;
  const totalMods = count + quiet * 2;
  const size = totalMods * scale;
  const data = new Uint8ClampedArray(size * size * 4);
  data.fill(255);

  const angleRad = ((options?.angleDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const cx = size / 2;
  const cy = size / 2;

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const dx = px - cx;
      const dy = py - cy;
      const sx = dx * cos + dy * sin + cx;
      const sy = -dx * sin + dy * cos + cy;
      const modC = Math.floor(sx / scale) - quiet;
      const modR = Math.floor(sy / scale) - quiet;
      const isDark = modR >= 0 && modR < count && modC >= 0 && modC < count && qr.isDark(modR, modC);
      const lum = isDark ? 12 : 248;
      const off = (py * size + px) * 4;
      data[off] = lum;
      data[off + 1] = lum;
      data[off + 2] = lum;
      data[off + 3] = 255;
    }
  }

  return { width: size, height: size, data };
}

test('Feature 1: POS quick grid pinning, reordering, hotkeys, branch availability & split-tender checkout', () => {
  const { state, customerId, teaId, riceId } = createBaseWorkspace();

  let cfg = pinQuickTile(DEFAULT_POS_QUICK_GRID_CONFIG, teaId, {
    category: 'Beverages',
    tone: 'emerald',
    hotkeyIndex: 1,
  });
  cfg = pinQuickTile(cfg, riceId, {
    category: 'Grains',
    tone: 'amber',
    hotkeyIndex: 2,
  });
  assert.equal(cfg.tiles.length, 2);

  cfg = reorderQuickTile(cfg, riceId, 'UP');
  assert.equal(cfg.tiles[0]?.itemId, riceId);
  assert.equal(cfg.tiles[0]?.pinnedOrder, 1);

  cfg = updateQuickTileMeta(cfg, riceId, { tone: cycleTileTone('amber') });
  assert.equal(cfg.tiles[0]?.tone, 'indigo');

  const withGrid = { ...state, company: { ...state.company, posQuickGrid: cfg } };
  const cats = extractQuickGridCategories(cfg, withGrid.inventory);
  assert.ok(cats.includes('Beverages'));
  assert.ok(cats.includes('Grains'));

  const resolvedAll = resolveQuickGridItems(withGrid);
  assert.equal(resolvedAll.length, 2);
  assert.equal(resolvedAll[0]?.hotkeyIndex, 2);
  assert.equal(resolvedAll[1]?.hotkeyIndex, 1);

  const filtered = resolveQuickGridItems(withGrid, { category: 'Beverages' });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0]?.itemId, teaId);

  const removed = unpinQuickTile(cfg, riceId);
  assert.equal(removed.tiles.length, 1);
  assert.equal(removed.tiles[0]?.itemId, teaId);

  // Split-tender invoice: total = 2 * 500 + 13% VAT = 1130 -> cash 500, bankQr 400, udharo 230
  const splitSale = issueTaxInvoice(withGrid, {
    dateAd: '2026-08-10',
    partyId: customerId,
    paymentMode: 'SPLIT',
    paymentChannel: 'FONEPAY_QR',
    paymentReferenceId: 'FP-SPLIT-01',
    splitBreakdown: { cash: 500, bankQr: 400, udharo: 230 },
    lines: [
      {
        itemId: teaId,
        itemCode: 'CHIYA-1',
        description: 'Ilam Orthodox Tea 500g',
        unit: 'Pkt',
        quantity: 2,
        unitPrice: 500,
        isVatExempt: false,
      },
    ],
  });

  assert.equal(splitSale.invoice.paymentMode, 'SPLIT');
  assert.equal(splitSale.invoice.totalAmount, 1130);
  const tb = computeTrialBalance(splitSale.state.accounts, splitSale.state.journalEntries);
  assert.equal(tb.isBalanced, true);
});

test('Feature 2: Pure-TS PDF-1.4 binary exporter generates valid multi-page TB, Ledger & GL PDFs', () => {
  let { state, customerId, teaId } = createBaseWorkspace();
  for (let i = 0; i < 45; i += 1) {
    const sale = issueTaxInvoice(state, {
      dateAd: '2026-08-10',
      partyId: customerId,
      paymentMode: 'CASH',
      lines: [
        {
          itemId: teaId,
          itemCode: 'CHIYA-1',
          description: `Tea batch sale #${i + 1}`,
          unit: 'Pkt',
          quantity: 1,
          unitPrice: 500,
          isVatExempt: false,
        },
      ],
    });
    state = sale.state;
  }

  assert.equal(normalizePdfAscii('२०८३–०४–२५ · रु १,१३०'), '2083-04-25 | 1,130');

  const tb = computeTrialBalance(state.accounts, state.journalEntries);
  const tbPdf = buildTrialBalanceBinaryPdf({
    company: state.company,
    language: 'ne',
    scopeLabel: 'FY 2083/84',
    voucherCount: state.journalEntries.length,
    rows: tb.rows,
    totalDebit: tb.totalDebit,
    totalCredit: tb.totalCredit,
    isBalanced: tb.isBalanced,
    dateAd: '2026-08-10',
    options: { languageMode: 'bilingual', includeZeroBalance: false, compactRows: true, showAuditFooter: true },
  });
  const tbText = Buffer.from(tbPdf).toString('latin1');
  assert.ok(tbText.startsWith('%PDF-1.4'));
  assert.ok(tbText.trimEnd().endsWith('%%EOF'));
  assert.ok(tbText.includes('Trial Balance Statement'));
  assert.ok(tbText.includes('Page 1 of'));

  const cashAcc = state.accounts.find((a) => a.code === '1010');
  assert.ok(cashAcc);
  const cashLedger = computeAccountLedger('1010', state.accounts, state.journalEntries);
  const accPdf = buildAccountLedgerBinaryPdf({
    company: state.company,
    language: 'en',
    account: cashAcc,
    scopeLabel: 'FY 2083/84',
    openingBalance: cashLedger.openingBalance,
    rows: cashLedger.rows.map((r) => ({
      dateBs: r.dateBs,
      voucherNo: r.voucherNo,
      narration: r.narration,
      debit: r.debit,
      credit: r.credit,
      runningBalance: r.runningBalance,
    })),
    totalDebit: cashLedger.totalDebit,
    totalCredit: cashLedger.totalCredit,
    dateAd: '2026-08-10',
  });
  const accText = Buffer.from(accPdf).toString('latin1');
  assert.ok(accText.startsWith('%PDF-1.4'));
  assert.ok(accText.includes('Page 2 of')); // 46+ lines trigger clean pagination

  const fullGlPdf = buildFullGeneralLedgerBinaryPdf({
    company: state.company,
    language: 'en',
    scopeLabel: 'FY 2083/84',
    accounts: state.accounts,
    journalEntries: state.journalEntries,
  });
  const fullGlText = Buffer.from(fullGlPdf).toString('latin1');
  assert.ok(fullGlText.startsWith('%PDF-1.4'));
  assert.ok(fullGlText.includes('Complete General Ledger Book'));
});

test('Feature 3: Multi-branch Stock Transfer Vouchers handle in-transit isolation, shrinkage GL, cancellation & PDF', () => {
  let { state, teaId } = createBaseWorkspace();
  const pokhara = addGodown(state, { name: 'Pokhara Branch', code: 'PKR', kind: 'RETAIL_STORE' });
  state = pokhara.state;
  const godowns = getGodownList(state);
  const mainId = godowns[0]?.id ?? 'MAIN';

  // Dispatch 10 units in-transit from Main to Pokhara
  const disp = dispatchStockTransferVoucher(state, {
    dateAd: '2026-08-10',
    fromGodownId: mainId,
    toGodownId: pokhara.godown.id,
    vehicleNo: 'BA 2 KHA 4421',
    driverName: 'Bikash Gurung',
    lines: [{ itemId: teaId, qty: 10 }],
  });
  state = disp.state;
  assert.equal(disp.voucher.status, 'IN_TRANSIT');
  assert.match(disp.voucher.transferNo, /^STV-/);

  const teaMid = state.inventory.find((i) => i.id === teaId);
  assert.ok(teaMid);
  assert.equal(teaMid.stockQty, 50); // total inventory unchanged while in transit
  const mapMid = getItemGodownStockMap(teaMid, godowns);
  assert.equal(mapMid[mainId], 40);
  assert.equal(mapMid['__TRANSIT__'], 10);
  assert.equal(mapMid[pokhara.godown.id], 0);

  const branchSummaryMid = computeBranchStockSummary(state);
  const pkrRow = branchSummaryMid.find((b) => b.godownId === pokhara.godown.id);
  assert.equal(pkrRow?.inTransitInboundUnits, 10);

  // Receive 8 good + 2 damaged/short -> posts DR 5060 / CR 1300 for 2 * 300 = 600
  const lineId = disp.voucher.lines[0]?.id ?? '';
  const rcv = receiveStockTransferVoucher(state, {
    voucherId: disp.voucher.id,
    dateAd: '2026-08-11',
    lines: [{ lineId, receivedQty: 8, damagedShortQty: 2 }],
    receiveNote: '2 packets water damaged',
  });
  state = rcv.state;
  assert.equal(rcv.voucher.status, 'PARTIAL_RECEIVED');
  assert.equal(rcv.shrinkageValue, 600);
  assert.ok(rcv.voucher.varianceVoucherNo);

  const teaAfter = state.inventory.find((i) => i.id === teaId);
  assert.equal(teaAfter?.stockQty, 48);
  const mapAfter = getItemGodownStockMap(teaAfter!, godowns);
  assert.equal(mapAfter[mainId], 40);
  assert.equal(mapAfter[pokhara.godown.id], 8);
  assert.equal(mapAfter['__TRANSIT__'] ?? 0, 0);

  const tb = computeTrialBalance(state.accounts, state.journalEntries);
  assert.equal(tb.isBalanced, true);

  // Test second dispatch + cancel restores exact source stock
  const disp2 = dispatchStockTransferVoucher(state, {
    dateAd: '2026-08-11',
    fromGodownId: mainId,
    toGodownId: pokhara.godown.id,
    lines: [{ itemId: teaId, qty: 5 }],
  });
  const cancelled = cancelStockTransferVoucher(disp2.state, {
    voucherId: disp2.voucher.id,
    dateAd: '2026-08-11',
    reason: 'Wrong destination branch',
  });
  assert.equal(cancelled.voucher.status, 'CANCELLED');
  const teaRestored = cancelled.state.inventory.find((i) => i.id === teaId)!;
  assert.equal(getItemGodownStockMap(teaRestored, godowns)[mainId], 40);

  const stvPdf = buildTransferVoucherBinaryPdf({ company: state.company, voucher: rcv.voucher });
  const stvText = Buffer.from(stvPdf).toString('latin1');
  assert.ok(stvText.startsWith('%PDF-1.4'));
  assert.ok(stvText.includes(disp.voucher.transferNo));
});

test('Feature 4: Bank CSV auto-detection, custom mapping & 3-way matching (Invoice + Udharo + Journal)', () => {
  let { state, customerId, teaId } = createBaseWorkspace();

  // 1) Bank QR Invoice to match (PRN FP-QR-771)
  const qrSale = issueTaxInvoice(state, {
    dateAd: '2026-08-10',
    partyId: customerId,
    paymentMode: 'BANK_QR',
    paymentChannel: 'FONEPAY_QR',
    paymentReferenceId: 'FP-QR-771',
    lines: [
      {
        itemId: teaId,
        itemCode: 'CHIYA-1',
        description: 'Ilam Orthodox Tea 500g',
        unit: 'Pkt',
        quantity: 2,
        unitPrice: 500,
        isVatExempt: false,
      },
    ],
  });
  state = qrSale.state;

  // 2) Two Udharo invoices totaling Rs 2,500 (1500 + 1000) so lump-sum 2,500 deposit settles Udharo party balance
  const udharoSale1 = issueTaxInvoice(state, {
    dateAd: '2026-08-10',
    partyId: customerId,
    paymentMode: 'UDHARO_CREDIT',
    lines: [
      {
        itemId: teaId,
        itemCode: 'CHIYA-1',
        description: 'Ilam Orthodox Tea 500g',
        unit: 'Pkt',
        quantity: 3,
        unitPrice: 500,
        isVatExempt: true,
      },
    ],
  });
  state = udharoSale1.state;

  const udharoSale2 = issueTaxInvoice(state, {
    dateAd: '2026-08-10',
    partyId: customerId,
    paymentMode: 'UDHARO_CREDIT',
    lines: [
      {
        itemId: teaId,
        itemCode: 'CHIYA-1',
        description: 'Ilam Orthodox Tea 500g',
        unit: 'Pkt',
        quantity: 2,
        unitPrice: 500,
        isVatExempt: true,
      },
    ],
  });
  state = udharoSale2.state;

  // 3) Manual journal entry depositing Rs 5,000 capital into Bank GL 1020
  const mj = postManualJournal(state, {
    dateAd: '2026-08-10',
    narration: 'Owner capital deposit to Siddhartha Bank',
    lines: [
      { accountCode: '1020', debit: 5000, credit: 0 },
      { accountCode: '3010', debit: 0, credit: 5000 },
    ],
  });
  state = mj.state;

  // 4) Check Siddhartha Bank preset auto-detection + custom column mapping + 3-way match
  const siddharthaCsv = [
    'Tran Date,Ref Code,Narration Info,Deposit Amount,Withdrawal Amount',
    `2026-08-10,FP-QR-771,Siddhartha QR deposit,1130.00,0`,
    `2026-08-10,SBL-UDH-99,NEFT from Sagarmatha Traders,2500.00,0`,
    `2026-08-10,${mj.journal.voucherNo},Capital deposit ${mj.journal.voucherNo},5000.00,0`,
  ].join('\n');

  const detected = autoDetectBankCsvConfig(siddharthaCsv);
  assert.equal(detected.preset, 'SIDDHARTHA');

  const parsed = parseBankStatementCsv(siddharthaCsv, detected.preset, '2026-08-10', {
    columnMapping: {
      dateColumn: 'Tran Date',
      referenceColumn: 'Ref Code',
      descriptionColumn: 'Narration Info',
      creditColumn: 'Deposit Amount',
      debitColumn: 'Withdrawal Amount',
    },
  });
  assert.equal(parsed.rows.length, 3);

  const matched = matchStatementRowsToLedger(parsed.rows, state);
  assert.equal(matched[0]?.matchTargetType, 'INVOICE');
  assert.equal(matched[0]?.status, 'AUTO_MATCHED');
  assert.equal(matched[1]?.matchTargetType, 'UDHARO_PARTY');
  assert.equal(matched[1]?.matchedPartyId, customerId);
  assert.equal(matched[2]?.matchTargetType, 'JOURNAL_ENTRY');
  assert.equal(matched[2]?.matchedJournalVoucherNo, mj.journal.voucherNo);

  const posted = postMatchedBankReconBatch(
    state,
    matched.map((m) => ({
      dateAd: m.row.dateAd,
      channel: m.row.channel,
      referenceId: m.row.referenceId,
      grossSettlement: m.row.grossAmount,
      mdrFee: m.suggestedMdrFee,
      ...(m.matchedDocNo ? { linkedDocNo: m.matchedDocNo } : {}),
      matchTargetType: m.matchTargetType,
      ...(m.matchedPartyId ? { matchedPartyId: m.matchedPartyId } : {}),
      ...(m.matchedJournalVoucherNo ? { matchedJournalVoucherNo: m.matchedJournalVoucherNo } : {}),
    }))
  );
  assert.equal(posted.postedCount, 3);
  assert.equal(posted.verifiedInvoiceCount, 1);
  assert.equal(posted.autoSettledUdharoCount, 1);

  const updatedBal = computePartyBalances(
    posted.state.parties,
    posted.state.invoices,
    posted.state.creditNotes,
    posted.state.purchases,
    posted.state.udharoSettlements,
    posted.state.debitNotes,
    posted.state.pdcCheques ?? [],
    posted.state.advances ?? []
  ).find((b) => b.party.id === customerId);
  assert.equal(updatedBal?.receivableBalance ?? -1, 0);
});

test('Feature 5: Signed bill summary links verify offline, detect tampering, and format WhatsApp shares', () => {
  const { state, customerId, teaId } = createBaseWorkspace();
  const sale = issueTaxInvoice(state, {
    dateAd: '2026-08-10',
    partyId: customerId,
    paymentMode: 'CASH',
    lines: [
      {
        itemId: teaId,
        itemCode: 'CHIYA-1',
        description: 'Ilam Orthodox Tea 500g',
        unit: 'Pkt',
        quantity: 2,
        unitPrice: 500,
        isVatExempt: false,
      },
    ],
  });

  const url = buildSignedBillSummaryUrl(sale.state.company, sale.invoice, 'https://kosh.local/');
  assert.ok(url.includes('#bill='));

  const token = extractBillSummaryTokenFromLocation('#bill=' + url.split('#bill=')[1], '');
  assert.ok(token);

  const verified = decodeAndVerifyBillSummaryToken(url);
  assert.equal(verified.valid, true);
  assert.equal(verified.digestValid, true);
  assert.equal(verified.payload?.billNo, sale.invoice.billNo);
  assert.equal(verified.payload?.total, 1130);

  // Tamper payload total while keeping old digest
  const rawPayload = JSON.parse(Buffer.from(token.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  rawPayload.total = 99999;
  const tamperedToken = Buffer.from(JSON.stringify(rawPayload), 'utf8').toString('base64url');
  const tamperedRes = decodeAndVerifyBillSummaryToken(tamperedToken);
  assert.equal(tamperedRes.valid, false);
  assert.equal(tamperedRes.digestValid, false);

  const waText = buildInvoiceShareMessage(sale.state, sale.invoice, 'en', { billSummaryUrl: url });
  assert.ok(waText.includes(url));
  assert.ok(waText.includes(sale.invoice.billNo));

  const waNoPhone = buildWhatsAppShareUrl('', waText);
  assert.ok(waNoPhone.startsWith('https://wa.me/?text='));
  const waWithPhone = buildWhatsAppShareUrl('9851001122', waText);
  assert.ok(waWithPhone.startsWith('https://wa.me/9779851001122?text='));
});

test('Feature 6: Pure-TS ISO 18004 QR decoder decodes SKU and signed bill URL QR frames', () => {
  const payloads = [
    'CHIYA-1',
    'KOSH1|INV-2083/84-0001|601234567|1130.00',
    'HTTPS://KOSH.LOCAL/#BILL=ABC123',
  ];

  for (const payload of payloads) {
    const img = renderQrToImageData(payload, { ec: 'M', scale: 5, quietModules: 4 });
    const decoded = decodeQrFromImageData(img);
    assert.ok(decoded, `Expected QR decode success for "${payload}"`);
    assert.equal(decoded.value, payload);
  }

  // Also test mild camera skew / rotation resilience (3 degrees)
  const tilted = renderQrToImageData('KOSH-POS-SCAN-99', { ec: 'M', scale: 6, quietModules: 4, angleDeg: 3 });
  const decodedTilted = decodeQrFromImageData(tilted);
  assert.ok(decodedTilted);
  assert.equal(decodedTilted.value, 'KOSH-POS-SCAN-99');
});
