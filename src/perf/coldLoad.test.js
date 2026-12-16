// coldLoad.test.js — dec12 cold load on a Chromebook (4x CPU, Fast 3G). Each check is a thing that used to sit in the
// first seconds of a visit for no reason; see the PR / cold-load-audit.md for the before/after numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = join(SRC, '..');
const read = (p) => readFileSync(p, 'utf8');

test('the app-wide Google Fonts link carries no SAT-only face (Dela Gothic One is ~107 KB of CSS on its own)', () => {
  const html = read(join(ROOT, 'index.html'));
  const links = html.match(/https:\/\/fonts\.googleapis\.com\/css2\?[^"']+/g) || [];
  assert.ok(links.length >= 1, 'index.html still loads its Google Fonts');
  for (const href of links) {
    assert.ok(!/Dela\+Gothic/.test(href), `Dela Gothic One loads with SAT RUSH (satRush/satFonts.js), not index.html: ${href}`);
    assert.ok(!/Bangers/.test(href), `Bangers loads with SAT RUSH (satRush/satFonts.js), not index.html: ${href}`);
  }
  const sat = read(join(SRC, 'satRush/satFonts.js'));
  assert.match(sat, /Dela\+Gothic\+One/);
  assert.match(sat, /Bangers/);
  for (const f of ['satRush/SatRushGame.jsx', 'satRush/FrenchRushGame.jsx', 'satRush/class/ClassRoom.jsx']) {
    assert.match(read(join(SRC, f)), /satFonts\.js'/, `${f} pulls in the SAT faces`);
  }
});

test('the service-worker register script never blocks the boot shell (no sync <script> in <head>)', () => {
  const cfg = read(join(ROOT, 'vite.config.js'));
  // dec16: false - no registerSW.js at all; the app registers the worker (src/lib/swRegister.js) once a first visit settles
  assert.match(cfg, /injectRegister:\s*(false|'script-defer')/);
  if (/injectRegister:\s*false/.test(cfg)) assert.match(read(join(SRC, 'main.jsx')), /registerSwWhenSettled\(\)/, 'main.jsx registers the worker');
});

test('the rarity index (240 KB chunk) is not fetched at mount — it waits for load + idle', () => {
  for (const f of ['App.jsx', 'progress/useXpCapture.js']) {
    const s = read(join(SRC, f));
    assert.ok(!/\bloadRarityIndex\(\)/.test(s), `${f} warms the index with preloadRarityIndex(), not loadRarityIndex()`);
    assert.match(s, /preloadRarityIndex\(\)/);
  }
});

test('no AudioContext is constructed by getCtx before the page has had a user gesture', () => {
  // juice/audio.js imports extensionless modules node cannot resolve, so this reads the source: the userActivation
  // gate must come BEFORE the constructor in getCtx (a context made pre-gesture is born suspended and only costs time)
  const s = read(join(SRC, 'juice/audio.js'));
  const body = s.slice(s.indexOf('function getCtx()'), s.indexOf('function getCtx()') + 900);
  const gate = body.search(/userActivation[\s\S]{0,40}hasBeenActive\)\s*return null/);
  const make = body.indexOf('new AC()');
  assert.ok(gate > 0 && make > gate, 'getCtx returns null before a gesture, ahead of new AC()');
});

test('the one pre-gesture context (the first-key prime) is built after the load event, in an idle slot', () => {
  // dec16 perf/first-key-audio: primeAudioCtx builds the shared context BEFORE a gesture on purpose, so the first key
  // does not pay for it — but never during the boot (that was the dec12 cost). Its only caller is useMusicPlayer's
  // prime, which waits for 'load', then PRIME_DELAY_MS, then requestIdleCallback.
  const callers = ['hooks/useMusicPlayer.js', 'App.jsx', 'hooks/useSoundEffects.js', 'audio/audioCore.js']
    .filter((f) => /primeAudioCtx\(/.test(read(join(SRC, f))));
  assert.deepEqual(callers, ['hooks/useMusicPlayer.js']);
  const m = read(join(SRC, 'hooks/useMusicPlayer.js'));
  assert.match(m, /addEventListener\('load', start/);
  assert.match(m, /requestIdleCallback\(prime/);
  // and getCtx keeps a primed (suspended) context silent until a gesture: the gate is not only on construction
  const a = read(join(SRC, 'juice/audio.js'));
  const body = a.slice(a.indexOf('function getCtx()'), a.indexOf('function getCtx()') + 900);
  assert.ok(body.search(/hasBeenActive\)\s*return null/) < body.indexOf('if (!ctx)'), 'the gesture gate runs before the existing-context return');
});
