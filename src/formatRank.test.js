// node --test — formatRank (dec13 end-strip): a board rank is a PLACE, printed exactly — formatNum abbreviated #10,650 and the
// two rows under it to three identical "#10.7K"s on the end card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatRank, formatRankTag, formatNum } from './format.js';

test('a rank is exact and grouped, never abbreviated', () => {
  assert.equal(formatRank(1), '#1');
  assert.equal(formatRank(999), '#999');
  assert.equal(formatRank(9999), '#9,999');
  assert.equal(formatRank(10650), '#10,650');
  assert.equal(formatRank(10651), '#10,651');
  assert.notEqual(formatRank(10650), formatRank(10652)); // formatNum gives both "10.7K"
  assert.equal(formatNum(10650), formatNum(10652));
  assert.equal(formatRank(123456), '#123,456');
});

test('bad input never throws; a million and past is compact', () => {
  assert.equal(formatRank(0), '#?');
  assert.equal(formatRank(null), '#?');
  assert.equal(formatRank('12'), '#12');
  assert.equal(formatRank(12.7), '#12');
  assert.equal(formatRank(2_500_000), `#${formatNum(2_500_000)}`);
});

test('the menu sticker: never more than 4 characters, never rounded UP past the real place', () => {
  const cases = { 1: '#1', 999: '#999', 1000: '#1K', 1999: '#1K', 10650: '#10K', 99999: '#99K', 100000: '#0.1M', 2_560_000: '#2.5M', 99_000_000: '#99M' };
  for (const [n, want] of Object.entries(cases)) assert.equal(formatRankTag(Number(n)), want);
  for (const n of [1, 9, 99, 999, 1000, 9999, 10650, 99999, 100000, 999999, 5e6, 9_999_999, 1e7, 99e6]) assert.ok(formatRankTag(n).length <= 5 && formatRankTag(n).replace('.', '').length <= 4, formatRankTag(n));
  assert.equal(formatRankTag(0), '#?');
});
