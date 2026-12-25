import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeBarcodeFromImageData,
  decodeBarcodeScanline,
  encodeCode128BForTest,
  encodeEan13ForTest,
  verifyEanChecksum,
} from './barcodeDecoder';

function stretchBits(bits: Uint8Array, scale: number): Uint8Array {
  const out = new Uint8Array(bits.length * scale);
  for (let i = 0; i < bits.length; i++) {
    for (let k = 0; k < scale; k++) out[i * scale + k] = bits[i];
  }
  return out;
}

function makeImageFromBits(bits: Uint8Array, height = 20): { data: Uint8ClampedArray; width: number; height: number } {
  const width = bits.length;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const lum = bits[x] === 1 ? 20 : 240;
      const idx = (y * width + x) * 4;
      data[idx] = lum;
      data[idx + 1] = lum;
      data[idx + 2] = lum;
      data[idx + 3] = 255;
    }
  }
  return { data, width, height };
}

test('verifyEanChecksum validates EAN-13, UPC-A, and EAN-8 checksums', () => {
  assert.equal(verifyEanChecksum('8901234567890'), true);
  assert.equal(verifyEanChecksum('8901234567891'), false);
  assert.equal(verifyEanChecksum('4006381333931'), true);
  assert.equal(verifyEanChecksum('036000291452'), true);
  assert.equal(verifyEanChecksum('96385074'), true);
  assert.equal(verifyEanChecksum('96385075'), false);
});

test('decodeBarcodeScanline decodes EAN-13 forward and reversed', () => {
  const encoded = stretchBits(encodeEan13ForTest('4006381333931'), 3);
  const res = decodeBarcodeScanline(encoded);
  assert.deepEqual(res, { value: '4006381333931', format: 'EAN_13' });

  const reversed = Uint8Array.from(encoded).reverse();
  const resRev = decodeBarcodeScanline(reversed);
  assert.deepEqual(resRev, { value: '4006381333931', format: 'EAN_13' });
});

test('decodeBarcodeScanline normalizes 0-prefixed EAN-13 as UPC-A', () => {
  const encoded = stretchBits(encodeEan13ForTest('0036000291452'), 2);
  const res = decodeBarcodeScanline(encoded);
  assert.deepEqual(res, { value: '036000291452', format: 'UPC_A' });
});

test('decodeBarcodeScanline rejects corrupted EAN-13 checksum', () => {
  const encoded = encodeEan13ForTest('4006381333931');
  // Flip middle bars to break parity/checksum
  encoded[encoded.length - 10] ^= 1;
  assert.equal(decodeBarcodeScanline(stretchBits(encoded, 2)), null);
});

test('decodeBarcodeFromImageData decodes Code 128 SKU from RGBA frame', () => {
  const encoded = stretchBits(encodeCode128BForTest('SKU-1042'), 2);
  const img = makeImageFromBits(encoded, 24);
  const res = decodeBarcodeFromImageData(img);
  assert.deepEqual(res, { value: 'SKU-1042', format: 'CODE_128' });
});

test('decodeBarcodeFromImageData returns null on blank/low-contrast frame', () => {
  const width = 120;
  const height = 16;
  const data = new Uint8ClampedArray(width * height * 4).fill(210);
  assert.equal(decodeBarcodeFromImageData({ data, width, height }), null);
});
