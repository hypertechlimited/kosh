import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildChallanShareText,
  buildDocumentFilename,
  buildGatePassShareText,
  buildInvoiceRichShareText,
} from './invoiceExport';
import {
  encodeEscPosTextReceipt,
  getCopyLabels,
  getPrintPageSpec,
  sanitizePrintFileTitle,
} from './printEngine';
import { createInitialKoshState } from '../test-fixtures/seedData';

test('printEngine resolves exact @page geometry for all 5 formats including 2-up A5 on A4', () => {
  assert.match(getPrintPageSpec('a4').pageCss, /A4 portrait/);
  assert.match(getPrintPageSpec('a5').pageCss, /A5 portrait/);
  assert.match(getPrintPageSpec('a5-2up').pageCss, /A4 landscape/);
  assert.match(getPrintPageSpec('80mm').pageCss, /80mm auto/);
  assert.match(getPrintPageSpec('58mm').pageCss, /58mm auto/);
});

test('getCopyLabels enforces Rule 17 original/duplicate/triplicate labeling', () => {
  const one = getCopyLabels(1, 'TAX INVOICE');
  assert.equal(one.length, 1);
  assert.equal(one[0].title, 'TAX INVOICE');

  const two = getCopyLabels(2, 'TAX INVOICE');
  assert.equal(two.length, 2);
  assert.equal(two[1].title, 'COPY OF ORIGINAL');

  const three = getCopyLabels(3, 'TAX INVOICE');
  assert.equal(three.length, 3);
  assert.equal(three[2].title, 'COPY OF ORIGINAL - 2');
});

test('sanitizePrintFileTitle and buildDocumentFilename strip unsafe filename characters', () => {
  assert.equal(sanitizePrintFileTitle('TI-2083/84-0001: Acme Traders'), 'TI-2083-84-0001-_Acme_Traders');
  assert.equal(buildDocumentFilename('TI-2083/84-0001', 'Acme Traders', 'pdf'), 'TI-2083-84-0001_Acme_Traders.pdf');
  assert.equal(buildDocumentFilename('DC-2083/84-0002', 'Patan Depot', 'png'), 'DC-2083-84-0002_Patan_Depot.png');
});

test('encodeEscPosTextReceipt wraps receipt lines with ESC @ init and GS V partial cut', () => {
  const bytes = encodeEscPosTextReceipt(['KOSH MART', 'TOTAL: NPR 1,130.00']);
  assert.equal(bytes[0], 0x1b);
  assert.equal(bytes[1], 0x40);
  assert.equal(bytes[bytes.length - 4], 0x1d);
  assert.equal(bytes[bytes.length - 3], 0x56);
});

test('share text builders include challan, gate pass, and vehicle references cleanly', () => {
  const state = createInitialKoshState();
  const inv = {
    ...state.invoices[0],
    challanNo: 'DC-2083/84-0001',
    gatePassNo: 'GP-2083/84-0001',
    deliveryInfo: { vehicleNo: 'BA 2 CHA 1234', driverName: 'Ram' },
  };
  const invText = buildInvoiceRichShareText(state.company, inv, 'en');
  assert.match(invText, /Challan: DC-2083\/84-0001/);
  assert.match(invText, /Gate Pass: GP-2083\/84-0001/);
  assert.match(invText, /Vehicle: BA 2 CHA 1234/);

  const dcText = buildChallanShareText(state.company, {
    id: 'dc_1',
    challanNo: 'DC-2083/84-0001',
    fiscalYear: '2083/84',
    dateAd: '2026-12-17',
    dateBs: '2083-09-02',
    purpose: 'SALES_DISPATCH',
    partyName: 'Acme Pvt. Ltd.',
    lines: [{ id: 'l1', itemCode: 'A1', description: 'Item', unit: 'Pcs', quantity: 2 }],
    totalEstimatedValue: 1000,
    deliveryInfo: { vehicleNo: 'BA 2 CHA 1234', driverName: 'Ram' },
    status: 'DISPATCHED',
    issuedBy: 'Admin',
    createdAtIso: '2026-12-17T00:00:00Z',
  });
  assert.match(dcText, /Delivery Challan: DC-2083\/84-0001/);
  assert.match(dcText, /Vehicle: BA 2 CHA 1234/);

  const gpText = buildGatePassShareText(state.company, {
    id: 'gp_1',
    gatePassNo: 'GP-2083/84-0001',
    fiscalYear: '2083/84',
    dateAd: '2026-12-17',
    dateBs: '2083-09-02',
    purpose: 'SALES_DISPATCH',
    returnable: true,
    partyName: 'Acme Pvt. Ltd.',
    destination: 'Pokhara',
    lines: [{ id: 'l1', itemCode: 'A1', description: 'Item', unit: 'Pcs', quantity: 2 }],
    authorizedBy: 'Admin',
    status: 'ISSUED',
    createdAtIso: '2026-12-17T00:00:00Z',
  });
  assert.match(gpText, /Gate Pass: GP-2083\/84-0001/);
  assert.match(gpText, /Type: Returnable/);
});
