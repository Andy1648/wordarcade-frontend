import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyText } from './copyText.js';

test('copyText: the Clipboard API when it works', async () => {
  let got = null;
  Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (t) => { got = t; } } }, configurable: true, writable: true });
  assert.equal(await copyText('hi'), true);
  assert.equal(got, 'hi');
});

test('copyText: a denied Clipboard API and no document is a failure, never a fake success', async () => {
  Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async () => { throw new Error('denied'); } } }, configurable: true, writable: true });
  assert.equal(await copyText('hi'), false);
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true, writable: true });
  assert.equal(await copyText('hi'), false);
});
