import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adToBs,
  getFiscalYearEndBsDate,
  getNepalFiscalYearFromBs,
  getTodayAdIso,
  resolveActiveDateAd,
  resolveActiveDateBs,
  bsToAd,
} from './bikramSambat';

test('getTodayAdIso formats local calendar date without UTC drift', () => {
  const localMidnight = new Date(2026, 0, 5, 0, 15, 0); // Jan 5, 2026 00:15 local
  assert.equal(getTodayAdIso(localMidnight), '2026-01-05');
});

test('resolveActiveDateAd prefers valid configured date and falls back to local clock', () => {
  const fixedNow = new Date(2027, 6, 17, 9, 0, 0); // 2027-07-17
  assert.equal(resolveActiveDateAd('2026-08-10', fixedNow), '2026-08-10');
  assert.equal(resolveActiveDateAd(undefined, fixedNow), '2027-07-17');
  assert.equal(resolveActiveDateAd('', fixedNow), '2027-07-17');
  assert.equal(resolveActiveDateAd('not-a-date', fixedNow), '2027-07-17');
  assert.equal(resolveActiveDateAd('1990-01-01', fixedNow), '2027-07-17');
});

test('resolveActiveDateBs handles Ashadh 31 to Shrawan 1 fiscal year rollover accurately', () => {
  const fyEndBs = getFiscalYearEndBsDate('2082/83');
  assert.ok(fyEndBs.startsWith('2083-03-'));
  const fyEndAd = bsToAd(fyEndBs);
  assert.equal(resolveActiveDateBs(fyEndAd), fyEndBs);
  assert.equal(getNepalFiscalYearFromBs(resolveActiveDateBs(fyEndAd)), '2082/83');

  const shrawan1Bs = '2083-04-01';
  const shrawan1Ad = bsToAd(shrawan1Bs);
  assert.equal(resolveActiveDateBs(shrawan1Ad), shrawan1Bs);
  assert.equal(adToBs(shrawan1Ad).formatted, shrawan1Bs);
  assert.equal(getNepalFiscalYearFromBs(resolveActiveDateBs(shrawan1Ad)), '2083/84');
});
