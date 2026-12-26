import assert from 'node:assert/strict';
import test from 'node:test';
import { amountToWordsNpr } from './amountInWords';
import { matchStatementRowsToLedger, parseBankStatementCsv, parseCsvMatrix } from './bankCsvImport';
import { parseAndBuildBulkPartyImport, parseAndBuildBulkSkuImport } from './csvImport';
import { computeTrialBalance } from './doubleEntry';
import { buildExcelWorkbookXml, buildIrdFilingPackWorkbook, escapeCsvCell, withUtf8Bom } from './excelExport';
import { closeFiscalYearAndRollover, previewFiscalYearClose } from './fiscalClosingEngine';
import { addInventorySku, addParty, issueTaxInvoice, verifyAuditChain } from './irdEngine';
import {
  cancelPurchaseOrder,
  convertGrnToPurchaseBill,
  createPurchaseOrder,
  receiveGrnForPo,
} from './procurementEngine';
import { createInitialKoshState } from '../test-fixtures/seedData';

test('amountToWordsNpr formats English and Nepali Lakh/Crore amounts and paisa accurately', () => {
  assert.equal(amountToWordsNpr(0, 'en'), 'NPR Zero Only');
  assert.equal(amountToWordsNpr(125450.75, 'en'), 'NPR One Lakh Twenty Five Thousand Four Hundred Fifty and Seventy Five Paisa Only');
  assert.equal(amountToWordsNpr(20000000, 'en'), 'NPR Two Crore Only');
  assert.equal(amountToWordsNpr(-15, 'en'), 'Minus NPR Fifteen Only');
  assert.equal(amountToWordsNpr(Number.NaN, 'en'), 'NPR Zero Only');
  assert.match(amountToWordsNpr(100000, 'ne'), /एक लाख/);
  assert.match(amountToWordsNpr(Number.NaN, 'ne'), /शून्य/);
});

test('bankCsvImport parses quoted RFC-4180 CSVs, calculates MDR splits, and matches invoices', () => {
  const matrix = parseCsvMatrix('Date,Description,Amount\n"2026-12-17","Payment, ""Shop A""",1,130.00\n');
  assert.equal(matrix.length, 2);
  assert.equal(matrix[1][1], 'Payment, "Shop A"');

  const csv = [
    'Date,Reference,Description,Gross,MDR,Net',
    '2026-12-17,PRN-990011,"QR Settlement, Customer",1130.00,11.30,1118.70',
    '2026-12-17,PRN-990012,Invalid Row,abc,0,0',
  ].join('\n');
  const parsed = parseBankStatementCsv(csv, 'FONEPAY', '2026-12-17');
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].grossAmount, 1130);
  assert.equal(parsed.rows[0].mdrFee, 11.3);
  assert.equal(parsed.rows[0].netAmount, 1118.7);

  let state = createInitialKoshState();
  const party = state.parties[0];
  const invRes = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: party.id,
    paymentMode: 'BANK_QR',
    paymentReferenceId: 'PRN-990011',
    lines: [{ itemCode: 'TEA-1', unit: 'Pack', description: 'Tea', quantity: 1, unitPrice: 1000, isVatExempt: false }],
  });
  state = invRes.state;
  const matched = matchStatementRowsToLedger(parsed.rows, state);
  assert.equal(matched[0].status, 'AUTO_MATCHED');
  assert.equal(matched[0].matchedDocNo, invRes.invoice.billNo);
  assert.equal(matched[0].prnExactMatch, true);
});

test('csvImport bulk imports valid SKUs and parties while skipping malformed and duplicate rows', () => {
  const base = createInitialKoshState();
  const skuCsv = [
    'sku,name,unit,sellingPrice,isVatExempt,reorderLevel,initialQty,initialCost',
    'TEST-SKU-1,Himalayan Coffee,Pack,350,false,10,5,200',
    'BAD-PRICE,Zero Price Item,Pcs,0,false,5,0,0',
  ].join('\n');
  const skuRes = parseAndBuildBulkSkuImport(base, skuCsv, '2026-12-17T08:00:00Z');
  assert.equal(skuRes.importedCount, 1);
  assert.equal(skuRes.skippedRows.length, 1);
  assert.ok(skuRes.state.inventory.some((i) => i.sku === 'TEST-SKU-1'));

  const partyCsv = [
    'name,panVatNo,role,phone,address,creditLimitNpr',
    'Annapurna Mart,611223344,CUSTOMER,9800000001,Pokhara,25000',
    'Bad PAN Vendor,12345,SUPPLIER,9800000002,Lalitpur,0',
    'Annapurna Mart,611223344,CUSTOMER,9800000001,Pokhara,25000',
  ].join('\n');
  const partyRes = parseAndBuildBulkPartyImport(skuRes.state, partyCsv, '2026-12-17T08:00:00Z');
  assert.equal(partyRes.importedCount, 1);
  assert.equal(partyRes.skippedRows.length, 2);
});

test('fiscalClosingEngine previews, closes FY with pinned taxRulePack, and keeps TB balanced', () => {
  const state = createInitialKoshState();
  const preview = previewFiscalYearClose(state);
  assert.equal(preview.canClose, true);
  assert.equal(preview.trialBalanceBalanced, true);

  const closed = closeFiscalYearAndRollover(state, {
    allowPendingCbms: true,
    timestampIso: '2026-12-17T18:00:00Z',
  });
  assert.equal(closed.state.company.fiscalYear, preview.nextFiscalYear);
  assert.ok(closed.closedRecord.appliedTaxRulePack);
  assert.equal(closed.closedRecord.appliedTaxRulePack?.trustLevel, 'VERIFIED_BUILTIN');

  const tb = computeTrialBalance(closed.state.accounts, closed.state.journalEntries);
  assert.equal(tb.isBalanced, true);
  assert.equal(verifyAuditChain(closed.state.auditLogs).valid, true);
});

test('procurementEngine handles PO -> partial GRN -> full GRN -> purchase bill conversion and cancel guard', () => {
  let state = createInitialKoshState();
  const supRes = addParty(state, {
    name: 'Everest Wholesale',
    panVatNo: '622334455',
    isVatRegistered: true,
    role: 'SUPPLIER',
    phone: '01-5550000',
    address: 'Kathmandu',
    creditLimitNpr: 0,
  });
  state = supRes.state;
  const skuRes = addInventorySku(state, {
    sku: 'PO-ITEM-1',
    name: 'Basmati Rice 25kg',
    unit: 'Bag',
    sellingPrice: 3200,
    isVatExempt: false,
    reorderLevel: 5,
    initialQty: 0,
    initialCost: 2600,
  });
  state = skuRes.state;

  const poRes = createPurchaseOrder(state, {
    dateAd: '2026-12-17',
    partyId: supRes.party.id,
    lines: [
      {
        itemId: skuRes.item.id,
        sku: skuRes.item.sku,
        description: skuRes.item.name,
        unit: skuRes.item.unit,
        orderedQty: 10,
        unitCost: 2600,
        isVatApplicable: true,
      },
    ],
  });
  state = poRes.state;
  const lineId = poRes.po.lines[0].id;

  const grn1 = receiveGrnForPo(state, {
    poId: poRes.po.id,
    dateAd: '2026-12-17',
    quantitiesByLineId: { [lineId]: 4 },
  });
  state = grn1.state;
  assert.equal(grn1.po.status, 'PARTIAL_GRN');
  assert.throws(() => cancelPurchaseOrder(state, poRes.po.id));

  const grn2 = receiveGrnForPo(state, {
    poId: poRes.po.id,
    dateAd: '2026-12-17',
    quantitiesByLineId: { [lineId]: 6 },
  });
  state = grn2.state;
  assert.equal(grn2.po.status, 'RECEIVED');

  const bill1 = convertGrnToPurchaseBill(state, {
    grnId: grn1.grn.id,
    dateAd: '2026-12-17',
    supplierInvoiceNo: 'SUP-001',
    hasVatInvoice: true,
    tdsCategory: 'NONE',
    paymentStatus: 'PAYABLE',
  });
  state = bill1.state;
  const bill2 = convertGrnToPurchaseBill(state, {
    grnId: grn2.grn.id,
    dateAd: '2026-12-17',
    supplierInvoiceNo: 'SUP-002',
    hasVatInvoice: true,
    tdsCategory: 'NONE',
    paymentStatus: 'PAYABLE',
  });
  state = bill2.state;
  const updatedPo = state.purchaseOrders?.find((p) => p.id === poRes.po.id);
  assert.equal(updatedPo?.status, 'BILLED');
  assert.equal(computeTrialBalance(state.accounts, state.journalEntries).isBalanced, true);
});

test('excelExport neutralizes formula injection, escapes XML, and prepends UTF-8 BOM', () => {
  const safeCsv = escapeCsvCell('=CMD("calc")');
  assert.ok(safeCsv.startsWith('"\'=') || safeCsv.startsWith("'=CMD"));
  const bommed = withUtf8Bom('a,b');
  assert.equal(bommed.charCodeAt(0), 0xfeff);

  const xml = buildExcelWorkbookXml([
    {
      name: 'Bad/Name:Here*123456789012345678901234567890',
      headers: ['Party', 'Amount'],
      rows: [['=HYPERLINK("http://evil")', 1234.5]],
    },
  ]);
  assert.match(xml, /ss:Type="Number">1234\.5</);
  assert.doesNotMatch(xml, />=HYPERLINK/);
  assert.match(xml, /&apos;=HYPERLINK/);

  const state = createInitialKoshState();
  const pack = buildIrdFilingPackWorkbook(state);
  assert.match(pack, /Summary &amp; Maskebari/);
  assert.match(pack, /Trial Balance/);
  assert.match(pack, /Annex 13/);
});
