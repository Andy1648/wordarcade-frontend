// node --test — the chromatic-stack check (dec14): Shade runs +0.1em per character over Bungee by design; a fallback
// Bungee breaks that and the extrude steps aside.
import test from 'node:test';
import assert from 'node:assert/strict';
import { shadeMismatch, hasFace } from './shadeCheck.js';

test('real Bungee + Shade are in register; a fallback is not', () => {
  // measured: WORD = 305.7 (Bungee) vs 345.7 (Shade) at 100px
  assert.equal(shadeMismatch(305.7, 345.7, 4), false);
  assert.equal(shadeMismatch(332, 345.7, 4), true); // Verdana Bold under the faces
  assert.equal(shadeMismatch(270, 345.7, 4), true); // a narrow sans-serif
  assert.equal(shadeMismatch(0, 345.7, 4), false); // nothing measured: leave it alone
});

test('the Outline face is there only when both generic fallbacks measure the same', () => {
  const real = () => 300; // the face renders: the fallback never shows
  const missing = (font) => (font.includes('monospace') ? 360 : 280); // each fallback has its own advances
  assert.equal(hasFace(real, 'Bungee Outline'), true);
  assert.equal(hasFace(missing, 'Bungee Outline'), false);
});
