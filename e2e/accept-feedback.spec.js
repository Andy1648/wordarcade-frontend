// e2e/accept-feedback.spec.js — dec25 addictiveness audit #2: every accepted action answers at once.
//  CHAIN / FUSE: EVERY accepted word starts a sound (the juice accept tick — the event-sounds chime is default OFF, so
//  ~2 of 3 words were silent) and pops "+N XP" on the field (one pooled node, replayed — never a node per word).
//  LONGSHOT: FIRE starts a sound within the same beat (the thump; the boom is the default-off event set) — it was 0 sounds
//  in the first 0.9 s.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { readFileSync } from 'node:fs';

// every oscillator / buffer start, stamped (the audit's own probe)
const probe = () => {
  window.__starts = [];
  const P = window.AudioScheduledSourceNode && window.AudioScheduledSourceNode.prototype;
  if (!P) return;
  const start = P.start;
  P.start = function (...a) {
    window.__starts.push(performance.now());
    return start.apply(this, a);
  };
};
const startsSince = (page, t0) => page.evaluate((t) => window.__starts.filter((x) => x >= t).length, t0);
const COMMON = readFileSync(new URL('../src/solo/words.common.txt', import.meta.url), 'utf8').split(/\s+/).filter((w) => /^[a-z]+$/.test(w));
// FUSE deals fragments the 627-word COMMON list can't fill (22 easy-tier ones have < 3, e.g. "act", "eve"; the harder
// tiers hundreds): fall back to the game's own accept list (words.accept.txt is part of the shipped accept set), which
// holds >= 5 words for every pool fragment.
const ACCEPT = readFileSync(new URL('../src/solo/words.accept.txt', import.meta.url), 'utf8').split(/\s+/).filter((w) => /^[a-z]+$/.test(w));
const fuseWord = (frag, used) => {
  const ok = (w) => w.length >= 4 && w.includes(frag) && !used.has(w);
  return COMMON.find(ok) || ACCEPT.filter(ok).sort((a, b) => a.length - b.length)[0];
};
const now = (page) => page.evaluate(() => performance.now());

const WORDS = {
  a: ['apple', 'animal', 'answer', 'about', 'after'], b: ['banana', 'basket', 'better', 'bridge', 'butter'], c: ['candle', 'carpet', 'castle', 'circle', 'cotton'],
  d: ['dragon', 'dinner', 'doctor', 'desert', 'dollar'], e: ['engine', 'energy', 'eleven', 'escape', 'empire'], f: ['forest', 'finger', 'flower', 'friend', 'future'],
  g: ['garden', 'guitar', 'golden', 'ground', 'gentle'], h: ['hammer', 'honest', 'heaven', 'hollow', 'harbor'], i: ['island', 'insect', 'inside', 'indoor', 'itself'],
  j: ['jacket', 'jungle', 'jelly', 'journey', 'jigsaw'], k: ['kitten', 'kitchen', 'kettle', 'keeper', 'kidney'], l: ['ladder', 'lemon', 'little', 'letter', 'lizard'],
  m: ['market', 'mirror', 'monkey', 'mother', 'muffin'], n: ['number', 'needle', 'napkin', 'nature', 'nickel'], o: ['orange', 'ocean', 'office', 'onion', 'outside'],
  p: ['pencil', 'pepper', 'planet', 'pocket', 'puzzle'], q: ['queen', 'quiet', 'quick', 'quilt', 'quarter'], r: ['rabbit', 'river', 'rocket', 'ribbon', 'ruler'],
  s: ['sister', 'summer', 'silver', 'spider', 'saddle'], t: ['tiger', 'turtle', 'temple', 'ticket', 'tunnel'], u: ['umbrella', 'uncle', 'under', 'unicorn', 'upset'],
  v: ['velvet', 'valley', 'violin', 'vessel', 'visitor'], w: ['window', 'winter', 'wallet', 'wonder', 'walnut'], x: ['xylophone'], y: ['yellow', 'yogurt', 'yonder', 'young', 'yearly'],
  z: ['zebra', 'zipper', 'zigzag', 'zombie', 'zodiac'],
};

test('CHAIN: every accepted word sounds and pops +N XP, on one pooled node', async ({ page }) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await installBackendMock(page);
  await page.addInitScript(probe);
  await page.addInitScript(() => localStorage.setItem('taw.seenMenu', '1'));
  await page.goto('/?chain=1&portal=1&season2=1');
  await page.locator('.solo-root:not(.is-loadstate)').waitFor({ state: 'visible' });
  const input = page.locator('.solo-input');
  const used = new Set();
  const shots = [];
  for (let i = 0; i < 5; i++) {
    const letter = (await input.getAttribute('placeholder')).match(/"(.)"/)[1].toLowerCase();
    const word = WORDS[letter].find((w) => !used.has(w));
    used.add(word);
    await input.click();
    await page.keyboard.type(word);
    const t0 = await now(page);
    await page.keyboard.press('Enter');
    await expect(input).toHaveValue('', { timeout: 3000 }); // accepted (a reject keeps the input)
    await page.waitForTimeout(120);
    const pop = await page.evaluate(() => {
      const el = [...document.querySelectorAll('.solo-xp-pop')];
      return { nodes: el.length, text: el[0] && el[0].textContent, running: el[0] ? el[0].getAnimations().length : 0 };
    });
    const s = await startsSince(page, t0);
    shots.push(`${word}: ${s} starts, pop "${pop.text}"`);
    expect(s, `word ${i + 1} (${word}) made no sound - ${shots.join(' | ')}`).toBeGreaterThan(0);
    expect(pop.nodes, 'one pooled pop node').toBe(1);
    expect(pop.text, `word ${i + 1} popped no +N XP`).toMatch(/^\+[\d.,KMB]+ XP$/);
    expect(pop.running, 'the pop is animating').toBe(1);
    if (process.env.SWEEP_SHOTS && i === 3) await page.screenshot({ path: `${process.env.SWEEP_SHOTS}/chain-pop.png` });
  }
  console.log(`CHAIN accept feedback: ${shots.join(' | ')}`);
});

test('FUSE: every accepted word sounds and pops +N XP', async ({ page }) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await installBackendMock(page);
  await page.addInitScript(probe);
  await page.addInitScript(() => localStorage.setItem('taw.seenMenu', '1'));
  await page.goto('/?fuse=1&portal=1&season2=1');
  await page.locator('.solo-root:not(.is-loadstate)').waitFor({ state: 'visible' });
  const input = page.locator('.solo-input');
  const shots = [];
  const used = new Set();
  for (let i = 0; i < 3; i++) {
    const frag = (await input.getAttribute('placeholder')).match(/"([^"]+)"/)[1].toLowerCase();
    const word = fuseWord(frag, used);
    expect(word, `a word for "${frag}"`).toBeTruthy();
    used.add(word);
    await input.click();
    await page.keyboard.type(word);
    const t0 = await now(page);
    await page.keyboard.press('Enter');
    await expect(input).toHaveValue('', { timeout: 3000 });
    await page.waitForTimeout(120);
    const text = await page.locator('.solo-xp-pop').textContent();
    const s = await startsSince(page, t0);
    shots.push(`${word}: ${s} starts, pop "${text}"`);
    expect(s, `word ${i + 1} made no sound - ${shots.join(' | ')}`).toBeGreaterThan(0);
    expect(text, `word ${i + 1} popped no +N XP`).toMatch(/^\+[\d.,KMB]+ XP$/);
    if (process.env.SWEEP_SHOTS && i === 1) await page.screenshot({ path: `${process.env.SWEEP_SHOTS}/fuse-pop.png` });
  }
  console.log(`FUSE accept feedback: ${shots.join(' | ')}`);
});

test('LONGSHOT: FIRE sounds the same beat you submit', async ({ page }) => {
  test.setTimeout(90000);
  const { dailyLists, dayNumberFor } = await import('../src/oddball/engine.js');
  const { listSlug } = await import('../src/oddball/slug.js');
  const DAY = '2026-12-11';
  await installBackendMock(page);
  await page.addInitScript(probe);
  await page.clock.install({ time: new Date(`${DAY}T12:00:00`) });
  await page.clock.resume();
  await page.goto('/longshot');
  const root = page.getByTestId('oddball');
  await expect(root).toHaveAttribute('data-phase', 'title', { timeout: 20000 });
  await page.getByRole('button', { name: /^PLAY/ }).click();
  await expect(root).toHaveAttribute('data-phase', 'play');
  await expect(page.getByTestId('oddball-ask')).not.toHaveText('…');
  const L = JSON.parse(readFileSync(new URL(`../src/oddball/lists/${listSlug(dailyLists(dayNumberFor(DAY))[0])}.json`, import.meta.url), 'utf8'));
  await page.getByTestId('oddball-input').fill(L.d[0]);
  // FIRE inside the page and count the starts in the next 60 ms (one beat) — before: 0 in 0.9 s
  const s = await page.evaluate(() => new Promise((done) => {
    const t0 = performance.now();
    document.querySelector('[data-testid="oddball-go"]').click();
    setTimeout(() => done(window.__starts.filter((x) => x >= t0 && x <= t0 + 60).length), 80);
  }));
  await expect(root).toHaveAttribute('data-phase', 'fly');
  if (process.env.SWEEP_SHOTS) await page.screenshot({ path: `${process.env.SWEEP_SHOTS}/longshot-fire.png` });
  console.log(`LONGSHOT fire: ${s} sound starts in the first 60 ms`);
  expect(s, 'FIRE made no sound in its first beat').toBeGreaterThan(0);
});
