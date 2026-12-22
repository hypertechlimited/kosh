import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildKoshQrPayload,
  computeKoshQrDigest,
  parseKoshQrPayload,
  verifyKoshQrPayload,
} from './koshQr';

test('KOSH-QR-V1 remains backwards compatible and passes arithmetic verification', () => {
  const raw = buildKoshQrPayload({
    v: 1,
    pan: '601234567',
    seller: 'Himalaya Traders Pvt. Ltd.',
    bill: 'TI-2083/84-0001',
    dateAd: '2026-12-17',
    taxable: 1000,
    vat: 130,
    total: 1130,
  });
  assert.ok(raw.startsWith('KOSH-QR-V1;'));
  const parsed = parseKoshQrPayload(raw);
  assert.ok(parsed);
  assert.equal(parsed.v, 1);
  assert.equal(parsed.total, 1130);

  const verified = verifyKoshQrPayload(raw);
  assert.ok(verified);
  assert.equal(verified.arithmeticOk, true);
  assert.equal(verified.digestOk, null);
});

test('KOSH-QR-V2 encodes buyer PAN, BS date, line count, challan, vehicle, and SHA-256 digest', () => {
  const raw = buildKoshQrPayload({
    v: 2,
    pan: '601234567',
    buyerPan: '309876543',
    seller: 'Kosh Retail',
    bill: 'TI-2083/84-0042',
    dateAd: '2026-12-17',
    dateBs: '2083-09-02',
    docType: 'INV',
    taxable: 2000,
    vat: 260,
    exempt: 500,
    total: 2760,
    lineCount: 3,
    challanRef: 'DC-2083/84-0007',
    vehicleNo: 'BA 2 CHA 1234',
  });
  assert.ok(raw.startsWith('KOSH-QR-V2;'));

  const verified = verifyKoshQrPayload(raw);
  assert.ok(verified);
  assert.equal(verified.payload.v, 2);
  assert.equal(verified.payload.buyerPan, '309876543');
  assert.equal(verified.payload.dateBs, '2083-09-02');
  assert.equal(verified.payload.lineCount, 3);
  assert.equal(verified.payload.challanRef, 'DC-2083/84-0007');
  assert.equal(verified.payload.vehicleNo, 'BA 2 CHA 1234');
  assert.equal(verified.arithmeticOk, true);
  assert.equal(verified.digestOk, true);
  assert.equal(
    verified.payload.digest,
    computeKoshQrDigest({
      pan: '601234567',
      buyerPan: '309876543',
      bill: 'TI-2083/84-0042',
      dateAd: '2026-12-17',
      taxable: 2000,
      vat: 260,
      exempt: 500,
      total: 2760,
      docType: 'INV',
    })
  );
});

test('KOSH-QR-V2 flags tampered integrity digest', () => {
  const raw = buildKoshQrPayload({
    v: 2,
    pan: '601234567',
    seller: 'Kosh Retail',
    bill: 'TI-2083/84-0043',
    dateAd: '2026-12-17',
    taxable: 1000,
    vat: 130,
    total: 1130,
  });
  const tampered = raw.replace(/H=[0-9A-F]{8}/, 'H=DEADBEEF');
  const verified = verifyKoshQrPayload(tampered);
  assert.ok(verified);
  assert.equal(verified.arithmeticOk, true);
  assert.equal(verified.digestOk, false);
  assert.match(verified.summaryMessage, /Integrity mismatch/i);
});

test('KOSH-QR-V2 supports DC and GP dispatch docs with zero total', () => {
  const dcRaw = buildKoshQrPayload({
    v: 2,
    docType: 'DC',
    pan: '601234567',
    seller: 'Kosh Retail',
    bill: 'DC-2083/84-0001',
    dateAd: '2026-12-17',
    taxable: 0,
    vat: 0,
    total: 0,
    lineCount: 2,
    vehicleNo: 'BA 1 JA 9999',
  });
  const verifiedDc = verifyKoshQrPayload(dcRaw);
  assert.ok(verifiedDc);
  assert.equal(verifiedDc.payload.docType, 'DC');
  assert.equal(verifiedDc.arithmeticOk, true);
  assert.equal(verifiedDc.digestOk, true);

  const gpRaw = buildKoshQrPayload({
    v: 2,
    docType: 'GP',
    pan: '601234567',
    seller: 'Kosh Retail',
    bill: 'GP-2083/84-0001',
    dateAd: '2026-12-17',
    taxable: 0,
    vat: 0,
    total: 0,
  });
  const verifiedGp = verifyKoshQrPayload(gpRaw);
  assert.ok(verifiedGp);
  assert.equal(verifiedGp.payload.docType, 'GP');
  assert.equal(verifiedGp.digestOk, true);
});
