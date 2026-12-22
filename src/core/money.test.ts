import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocatePaisaByWeights,
  formatPaisaDecimal,
  fromPaisa,
  mulQtyPricePaisa,
  mulRatePaisa,
  parseStrictAmount,
  roundNpr,
  toPaisa,
} from './money';
import {
  formatBsDisplay,
  formatFiscalYear,
  formatNpr,
  fromDevanagariDigits,
  toDevanagariDigits,
} from './bikramSambat';

test('toPaisa and roundNpr handle classic IEEE-754 float boundary edge cases', () => {
  assert.equal(toPaisa(1.005), 101);
  assert.equal(toPaisa(19.99), 1999);
  assert.equal(toPaisa(0.1 + 0.2), 30);
  assert.equal(roundNpr(0.1 + 0.2), 0.3);
  assert.equal(roundNpr(-0), 0);
  assert.equal(fromPaisa(12345), 123.45);
});

test('mulQtyPricePaisa and mulRatePaisa maintain exact integer paisa precision', () => {
  const netPaisa = mulQtyPricePaisa(3, 333.33);
  assert.equal(netPaisa, 99999);
  const vatPaisa = mulRatePaisa(netPaisa, 13);
  assert.equal(vatPaisa, 13000);
  assert.equal(formatPaisaDecimal(netPaisa + vatPaisa), '1129.99');
});

test('allocatePaisaByWeights splits indivisible totals with zero 1-paisa drift', () => {
  const split3 = allocatePaisaByWeights(100, [1, 1, 1]);
  assert.deepEqual(split3, [34, 33, 33]);
  assert.equal(split3.reduce((a, b) => a + b, 0), 100);

  const weighted = allocatePaisaByWeights(1000, [300, 700, 0]);
  assert.deepEqual(weighted, [300, 700, 0]);

  const negative = allocatePaisaByWeights(-100, [1, 1, 1]);
  assert.equal(negative.reduce((a, b) => a + b, 0), -100);
});

test('parseStrictAmount rejects malformed, negative, and over-precision input explicitly', () => {
  assert.deepEqual(parseStrictAmount('1,250.50'), { ok: true, value: 1250.5 });
  assert.deepEqual(parseStrictAmount('', { allowEmpty: true, emptyValue: 42 }), { ok: true, value: 42 });
  assert.equal(parseStrictAmount('', { label: 'Cash' }).ok, false);
  assert.equal(parseStrictAmount('abc').ok, false);
  assert.equal(parseStrictAmount('NaN').ok, false);
  assert.equal(parseStrictAmount('Infinity').ok, false);
  assert.equal(parseStrictAmount('-10').ok, false);
  assert.equal(parseStrictAmount('12.345').ok, false);
  assert.equal(parseStrictAmount('0', { allowZero: false }).ok, false);
  assert.deepEqual(parseStrictAmount('-10.25', { allowNegative: true }), { ok: true, value: -10.25 });
});

test('parseStrictAmount normalizes Devanagari numerals and formats रु in Nepali mode', () => {
  assert.deepEqual(parseStrictAmount('१,२५०.५०'), { ok: true, value: 1250.5 });
  assert.deepEqual(parseStrictAmount('०', { allowZero: true }), { ok: true, value: 0 });
  assert.equal(toDevanagariDigits('2083/84'), '२०८३/८४');
  assert.equal(fromDevanagariDigits('२०८३-०९-०२'), '2083-09-02');
  assert.equal(formatNpr(123456.78, true, 'en'), 'NPR 1,23,456.78');
  assert.equal(formatNpr(123456.78, true, 'ne'), 'रु १,२३,४५६.७८');
  assert.equal(formatNpr(-500, true, 'ne'), '-रु ५००.००');
  assert.equal(formatBsDisplay('2083-09-02', 'en'), '02 Poush 2083');
  assert.equal(formatBsDisplay('2083-09-02', 'ne'), '०२ पौष २०८३');
  assert.equal(formatFiscalYear('2083/84', 'ne'), '२०८३/८४');
});

