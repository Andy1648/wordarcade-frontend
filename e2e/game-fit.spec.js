// e2e/game-fit.spec.js — dec12 overnight fit sweep (Andy, on Word Bomb at 1920x743: "PMO" — the prompt, the typed word and the
// HITS badge ran into each other). The same class, hunted in LONGSHOT, CHAIN, FUSE and WORD RACE at the PC, Chromebook and phone
// sizes: each mode is played with 15+ letter words to its results, and at every step support/fitProblems.js finds no text on
// text, no text under a badge / button / box, nothing off the window, nothing cut by its own box, nothing under 12px.
// What it caught on dec12: RACE's long word ran under the streak badge on a phone; the quest banner's second line ran off the
// ribbon; LONGSHOT's six results rows scrolled with the sixth cut in half at 1366x625 / 1280x650; CHAIN's FEW LEFT line was
// cut by the board at 1366x768. SHOTS=<dir> saves a picture of every step.
import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { fitProblems } from './support/fitProblems.js';
import { oddballOverlaps } from './support/oddballOverlaps.js';
import OB_DECK from '../src/oddball/deck.js';
import { menuReady, revealMode } from './support/menu.js';

const OUT = process.env.SHOTS || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const SIZES = [[1366, 768], [1920, 743], [1920, 1080], [1440, 900], [1366, 625], [1280, 650], [390, 844]];
const ACCEPT = readFileSync(new URL('../src/solo/words.accept.txt', import.meta.url), 'utf8').split(/\s+/).filter((w) => /^[a-z]+$/.test(w));
const LONG = ACCEPT.filter((w) => w.length >= 15).sort((a, b) => b.length - a.length);
const ME = 'e2e-player';

const seed = (page) => page.addInitScript(() => {
  for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
  localStorage.setItem('taw.chain.runs', '9'); localStorage.setItem('taw.fuse.runs', '9');
  window.__TAW_NO_CONTRACTS = true;
});
// ---- SAT RUSH + the LANGUAGE RUSHES (dec12, round 4): the study page, a word in play, the answer and the results, dealt the
// LONGEST cards on purpose. The learning memory is seeded so every other word sat on a recent study deck, so the deck dealt is
// exactly the five longest definitions / words (the french-rush-longest trick). Fill: on a wide PC the page is not a 1366
// column in the middle of the window.
const RUSH_SIZES = [[1920, 743], [1920, 1080], [1366, 625], [1280, 650]];
const RUSHES = [
  { id: 'fr', slug: 'french-rush', dir: 'frenchRush', key: 'wa_frenchrush_lexicon' },
  { id: 'es', slug: 'spanish-rush', dir: 'spanishRush', key: 'wa_spanishrush_lexicon' },
  { id: 'it', slug: 'italian-rush', dir: 'italianRush', key: 'wa_italianrush_lexicon' },
  { id: 'la', slug: 'latin-rush', dir: 'latinRush', key: 'wa_latinrush_lexicon' },
  { id: 'zh', slug: 'chinese-rush', dir: 'chineseRush', key: 'wa_chineserush_lexicon' },
];
const rushWords = (dir) => JSON.parse(readFileSync(new URL(`../src/data/${dir}/words.json`, import.meta.url), 'utf8'));
const deckLexicon = (words, deck) => {
  const keep = new Set(deck);
  return JSON.stringify({ v: 1, session: 1000, mode: 'briefing', lastBriefed: [words.map((r) => r.word).filter((w) => !keep.has(w))], records: {} });
};
const seedRush = (page, key, lex) => page.addInitScript(([k, v]) => {
  if (sessionStorage.getItem('rush-seeded')) return;
  localStorage.setItem(k, v);
  sessionStorage.setItem('rush-seeded', '1');
  for (const s of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(s, '1');
  window.__TAW_NO_CONTRACTS = true;
}, [key, lex]);
const rushFills = async (page, tag) => {
  const m = await page.evaluate(() => {
    const el = document.querySelector('.sr-respage') || document.querySelector('.sr-brief-page') || document.querySelector('.sr-stage');
    return el ? el.getBoundingClientRect().width / innerWidth : 0;
  });
  expect.soft(m, `${tag}: the page takes ${Math.round(m * 100)}% of the width`).toBeGreaterThanOrEqual(0.6);
};
// the HUD strip's cells are cut on a slant (clip-path), so the sound and exit cells' BOXES overlap where no ink does; the REWARD
// numeral's line box runs past the poster frame while its glyph sits inside it (checked by eye at every size)
const RUSH_SKIP = ['.sr-hud-sound', '.sr-mult'];
const SAT_WORDS = rushWords('satRush');
const SAT_DECK = (() => {
  const hard = SAT_WORDS.filter((r) => Number(r.tier) >= 3);
  const byGloss = [...hard].sort((a, b) => b.gloss.length - a.gloss.length).slice(0, 3);
  const byWord = [...hard].filter((r) => !byGloss.includes(r)).sort((a, b) => b.word.length - a.word.length).slice(0, 2);
  return [...byGloss, ...byWord];
})();
const ctxOf = (loc, sel) => loc.evaluate((el, q) => { const i = el.querySelector(q); return el.textContent.replace(i ? i.textContent : '', '').replace(/\s+/g, ' ').trim(); }, sel);

for (const [w, h] of RUSH_SIZES) {
  const sz = `${w}x${h}`;
  test(`SAT RUSH ${sz}: the longest definitions and words — study, play, results fit`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: w, height: h });
    await installBackendMock(page);
    await seedRush(page, 'wa_satrush_lexicon', deckLexicon(SAT_WORDS, SAT_DECK.map((r) => r.word)));
    await page.goto('/?satRush=1&portal=1');
    await (await revealMode(page, 'sat-rush')).click();
    await page.getByRole('button', { name: /BRIEFING/ }).click();
    await page.locator('.sr-setup').waitFor();
    await page.locator('.sr-setup-opt', { hasText: /HARD/ }).first().click();
    await page.locator('.sr-setup-opt', { hasText: /^5$/ }).first().click();
    await page.locator('.sr-setup .sr-btn').click();
    await page.locator('.sr-brief-page').waitFor();
    await snap(page, `sat-${sz}-study`, '.sr-app', RUSH_SKIP);
    if (w >= 1700) await rushFills(page, `sat-${sz}-study`);
    const briefed = [];
    for (const c of await page.locator('.sr-brief-card').all()) {
      const s = c.locator('.sr-brief-sentence');
      briefed.push({ word: (await s.locator('.sr-brief-fill').innerText()).trim().toLowerCase(), context: await ctxOf(s, '.sr-brief-fill') });
    }
    await page.getByRole('button', { name: 'Start the run' }).click();
    await page.locator('.sr-slots').waitFor({ timeout: 15000 });
    let last = '';
    for (let k = 0; k < briefed.length; k++) {
      await expect.poll(async () => (await page.locator('.sr-sentence').isVisible().catch(() => false)) && (await ctxOf(page.locator('.sr-sentence'), '.sr-blank')) !== last, { timeout: 40000 }).toBe(true);
      last = await ctxOf(page.locator('.sr-sentence'), '.sr-blank');
      const t = briefed.find((b) => b.context === last);
      if (k === 0) { // every clue out: the definition, the aliases, the first letters
        await page.waitForTimeout(9000);
        await snap(page, `sat-${sz}-play`, '.sr-app', RUSH_SKIP);
        if (w >= 1700) await rushFills(page, `sat-${sz}-play`);
      }
      if (k === briefed.length - 1) break; // the last one is fingered wrong until the lives run out: the case file prints its definition
      await page.keyboard.type(t.word, { delay: 10 });
    }
    const res = page.locator('.sr-respage');
    for (let i = 0; i < 20 && !(await res.isVisible()); i++) {
      await page.evaluate((words) => {
        const ctx = (document.querySelector('.sr-sentence')?.textContent || '').replace(/\s+/g, ' ');
        const right = words.find((b) => ctx.includes(b.context.slice(0, 24)))?.word;
        const b = [...document.querySelectorAll('.sr-suspect-btn:not([disabled])')].find((x) => (x.getAttribute('aria-label') || '').replace(/^\d+: /, '') !== right);
        if (b) b.click();
      }, briefed);
      await page.waitForTimeout(1500);
    }
    await res.waitFor({ timeout: 60000 });
    await snap(page, `sat-${sz}-results`, '.sr-app', RUSH_SKIP);
    // the whole results page is on the screen: nothing of the case under the fold
    const over = await page.evaluate(() => Math.round(document.querySelector('.sr-respage').getBoundingClientRect().bottom - innerHeight));
    expect.soft(over, `sat-${sz}-results: the page runs ${over}px below the window`).toBeLessThanOrEqual(1);
    if (w >= 1700) await rushFills(page, `sat-${sz}-results`);
  });

  for (const L of RUSHES) {
    test(`${L.id.toUpperCase()} RUSH ${sz}: the longest cards — study, play, answer, results fit`, async ({ page }) => {
      test.setTimeout(150_000);
      const WORDS = rushWords(L.dir);
      const deck = WORDS.filter((r) => !r.guessable && Number(r.tier) <= 4 && Number(r.ap || 1) <= 2).sort((a, b) => (b.gloss.length * 2 + b.word.length + (b.contextEn || '').length) - (a.gloss.length * 2 + a.word.length + (a.contextEn || '').length)).slice(0, 5).map((r) => r.word);
      await page.setViewportSize({ width: w, height: h });
      await installBackendMock(page);
      await seedRush(page, L.key, deckLexicon(WORDS, deck));
      await page.goto(`/${L.slug}`);
      await page.locator('.fr-cover-actions .fr-go').click();
      await page.locator('.sr-modecard').first().click();
      await page.locator('.sr-setup').waitFor();
      await page.locator('.sr-setup-row.duo [role="radio"]').nth(1).click(); // no timer
      await page.locator('.sr-setup-opt', { hasText: /^5$/ }).click();
      await page.locator('.fr-setup-foot .fr-go').click();
      await page.locator('.sr-brief-page').waitFor();
      await snap(page, `${L.id}-${sz}-study`, 'body', RUSH_SKIP);
      if (w >= 1700) await rushFills(page, `${L.id}-${sz}-study`);
      await page.locator('.sr-brief-actions .sr-btn').click();
      for (let i = 0; i < 12; i++) {
        const over = page.locator('.sr-respage');
        const gloss = page.locator('.sr-field--gloss.in .sr-gloss');
        await expect(over.or(gloss)).toBeVisible({ timeout: 15000 });
        if (await over.isVisible()) break;
        if (i === 0) {
          await snap(page, `${L.id}-${sz}-play`, 'body', RUSH_SKIP);
          if (w >= 1700) await rushFills(page, `${L.id}-${sz}-play`);
        }
        const text = (await gloss.innerText()).trim();
        const row = WORDS.find((r) => r.gloss === text);
        // THE ONE-SECOND LOOP (dec21): only a miss stops on the card — the first word is missed on purpose (its card
        // is the fullest: meaning + example), every other one is right and moves straight on
        await page.evaluate(([word, miss]) => {
          const b = [...document.querySelectorAll('.sr-suspect-btn:not(:disabled)')].find((x) => ((x.getAttribute('aria-label') || '').replace(/^\d+: /, '') === word) !== miss);
          if (b) b.click();
        }, [row.word, i === 0]);
        if (i === 0) {
          await page.locator('.sr-reencode').waitFor();
          await snap(page, `${L.id}-${sz}-answer`, 'body', RUSH_SKIP);
          await page.locator('.sr-reencode .sr-continue').click();
        } else {
          // the coin shop (every 5 answers) waits for a buy or a skip in NO TIMER
          const skip = page.getByTestId('fr-shop-skip');
          await skip.waitFor({ timeout: 1200 }).then(() => skip.click()).catch(() => {});
          await expect(page.locator('.sr-suspect.picked')).toHaveCount(0, { timeout: 5000 });
        }
      }
      await page.locator('.sr-respage').waitFor();
      await snap(page, `${L.id}-${sz}-results`, 'body', RUSH_SKIP);
      if (w >= 1700) await rushFills(page, `${L.id}-${sz}-results`);
    });
  }
}

const snap = async (page, tag, rootSel, skip = []) => {
  await page.waitForTimeout(500);
  // the entrances (rows rising, a count-up) finish first: a mid-flight frame is not the layout
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity), null, { timeout: 4000 }).catch(() => {});
  if (OUT) await page.screenshot({ path: `${OUT}/${tag}.png` });
  expect.soft(await page.evaluate(fitProblems, { rootSel, skip }), tag).toEqual([]);
  // the quest banner: its words stay on the ribbon's band, clear of the edges and the folded tails
  const off = await page.evaluate(() => {
    const n = document.querySelector('.rp-nudge.has-art');
    const t = n && n.querySelector('.rp-nudge-t');
    if (!t || !n.offsetParent) return null;
    const r = document.createRange();
    r.selectNodeContents(t);
    const a = r.getBoundingClientRect();
    const b = n.getBoundingClientRect();
    return a.top < b.top + 6 || a.bottom > b.bottom - 6 || a.left < b.left + 22 ? `${Math.round(a.top - b.top)} / ${Math.round(b.bottom - a.bottom)} / ${Math.round(a.left - b.left)}` : null;
  });
  expect(off, `${tag}: the quest banner's words run off its band (top / bottom / left room)`).toBeNull();
};

// THE PC FILL (dec12, Andy: "fill the space"): on a wide window the board is the screen, not a 1366 board in the middle of it
const fills = async (page, sel, tag) => {
  const m = await page.evaluate((q) => { const r = document.querySelector(`${q}:not(.is-loadstate)`).getBoundingClientRect(); return { w: r.width / innerWidth, h: r.height / innerHeight }; }, sel);
  expect(m.w, `${tag}: the board takes ${Math.round(m.w * 100)}% of the width`).toBeGreaterThanOrEqual(0.8);
};

for (const [w, h] of SIZES) {
  const sz = `${w}x${h}`;
  for (const mode of ['chain', 'fuse']) {
    test(`${mode.toUpperCase()} ${sz}: 15+ letter words, play and run-over fit`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: w, height: h });
      await installBackendMock(page);
      await seed(page);
      await page.goto(`/?${mode}=1&portal=1&soloms=9000`);
      await page.locator('.solo-root:not(.is-loadstate)').waitFor({ state: 'visible', timeout: 30000 });
      const input = page.locator('.solo-root input').first();
      const used = new Set();
      const pick = async () => {
        const ph = (await input.getAttribute('placeholder', { timeout: 3000 }).catch(() => '')) || '';
        const need = (/"([^"]+)"/.exec(ph) || [])[1]?.toLowerCase();
        if (!need) return null;
        const ok = (x) => !used.has(x) && (mode === 'chain' ? x.startsWith(need) : x.includes(need));
        return LONG.find(ok) || ACCEPT.find((x) => x.length > 6 && ok(x));
      };
      for (let i = 0; i < 5; i++) {
        const word = await pick();
        if (!word) break;
        used.add(word);
        // a slow machine can run the clock out between two words: the run-over card is the next step anyway
        const typed = await input.fill(word, { timeout: 3000 }).then(() => input.press('Enter', { timeout: 3000 })).then(() => true, () => false);
        if (!typed) break;
        await page.waitForTimeout(450);
      }
      const next = await page.locator('.solo-deathcard').isVisible() ? null : await pick();
      if (next) await input.fill(next, { timeout: 3000 }).catch(() => {});
      await snap(page, `${mode}-${sz}-play`, '.solo-root', w < 900 ? ['.solo-hero-cap'] : []);
      if (w >= 1700) await fills(page, '.solo-root', `${mode}-${sz}`);
      await input.fill('', { timeout: 3000 }).catch(() => {});
      await page.locator('.solo-deathcard').waitFor({ state: 'visible', timeout: 40000 });
      await snap(page, `${mode}-${sz}-over`, '.solo-root');
    });
  }

  test(`WORD RACE ${sz}: a 22-letter word, a 9 streak and the results fit`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    const mock = await installBackendMock(page);
    await seed(page);
    await page.goto('/?portal=1');
    await menuReady(page);
    const words = LONG.slice(0, 12);
    const racers = [{ id: ME, name: 'YOU' }, { id: 'b1', name: 'MAXIMUMOVERDRIVE', isBot: true }, { id: 'b2', name: 'QUINTESSENTIALLY', isBot: true }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-race', hostId: ME, difficultyKey: 'chill', players: racers.map((r, i) => ({ ...r, isHost: i === 0 })) } });
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-race' } });
    await page.waitForTimeout(80);
    const now = Date.now();
    mock.pushToClient({ type: 'race_start', payload: { seed: 7, variant: 'words', words, target: words.length, capMs: 60000, racers, serverNow: now, goAt: now + 50 } });
    mock.pushToClient({ type: 'race_go', payload: { serverNow: now, goAt: now + 50, endsAt: now + 60000 } });
    await page.locator('.wr-root[data-race-status="racing"]').waitFor({ timeout: 15000 });
    const input = page.locator('.wr-input');
    for (let i = 0; i < 9; i++) await input.pressSequentially(words[i], { delay: 2 });
    await input.pressSequentially(words[9].slice(0, 9), { delay: 2 });
    await snap(page, `race-${sz}-play`, '.wr-root');
    if (w >= 1700) await fills(page, '.wr-root', `race-${sz}`);
    mock.pushToClient({ type: 'race_over', payload: { winnerId: 'b1', reason: 'finish', standings: [
      { id: 'b1', name: 'MAXIMUMOVERDRIVE', place: 1, words: 12, isBot: true },
      { id: 'b2', name: 'QUINTESSENTIALLY', place: 2, words: 11, isBot: true },
      { id: ME, name: 'YOU', place: 3, words: 4 }] } });
    await page.waitForTimeout(2500);
    await snap(page, `race-${sz}-over`, 'body');
  });

  test(`LONGSHOT ${sz}: ask, refused, landed and the six results fit`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await installBackendMock(page);
    await seed(page);
    await page.goto('/longshot');
    const root = page.getByTestId('oddball');
    const input = page.getByTestId('oddball-input');
    const go = page.getByTestId('oddball-go');
    await page.getByRole('button', { name: /^PLAY/ }).click();
    await input.waitFor();
    await input.fill('extraterrestrialness');
    await snap(page, `longshot-${sz}-ask`, '.ob-root');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    await snap(page, `longshot-${sz}-refused`, '.ob-root');
    await input.fill('');
    await go.click(); // SKIP
    await page.getByTestId('oddball-reveal').waitFor({ timeout: 15000 });
    await snap(page, `longshot-${sz}-landed`, '.ob-root');
    for (let i = 1; i < 6; i += 1) {
      await page.waitForTimeout(550);
      await go.click();
      await input.waitFor();
      await go.click();
      await page.getByTestId('oddball-reveal').waitFor({ timeout: 15000 });
    }
    await page.waitForTimeout(550);
    await go.click();
    await root.and(page.locator('[data-phase="results"]')).waitFor({ timeout: 15000 });
    await snap(page, `longshot-${sz}-results`, '.ob-root');
  });
}

// LONGSHOT ROOM at PC sizes (dec12 fit sweep, round 5): eight players with the longest names, the longest prompt and the longest
// answers, at every step of a room — the lobby, the question, the flight, the landing and the end card. Nothing on top of
// anything, nothing cut, nothing tiny. The room's frames come from the backend mock (the wire itself: oddball-room-live.spec.js).
const OB_PROMPT = Object.entries(OB_DECK.asks).sort((a, b) => b[1].length - a[1].length)[0][0];
const OB_NAMES = ['ANNA', 'MAXIMILIANOVSKI', 'CHRISTOPHERSONN', 'BARTHOLOMEWWWW', 'GWENDOLYNNNNNNN', 'ALEXANDRIAAAAAA', 'FITZWILLIAMMMMM', 'WOLFGANGAMADEUS'];
const OB_HEROES = ['riot', 'hype', 'glitch', 'riot', 'hype', 'glitch', 'riot', 'hype'];
const OB_ANSWERS = ['Democratic Republic of the Congo', 'Saint Vincent and the Grenadines', 'Bosnia and Herzegovina', 'Trinidad and Tobago', 'Papua New Guinea', 'Central African Republic', 'Antigua and Barbuda', null];
const OB_SIZES = [[1920, 743], [1920, 1080], [1366, 625], [1280, 650]];
for (const [w, h] of OB_SIZES) {
  const sz = `${w}x${h}`;
  test(`LONGSHOT ROOM ${sz}: eight players, long names, long answers — lobby, ask, flight, landing, end fit`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    const mock = await installBackendMock(page);
    await seed(page);
    await page.addInitScript(() => { localStorage.setItem('wa_playername', 'ANNA'); localStorage.setItem('taw.reveal', 'all'); });
    const push = (type, payload) => mock.pushToClient({ type, payload });
    const players = OB_NAMES.map((name, i) => ({ id: i ? `p${i}` : ME, name, hero: OB_HEROES[i] }));
    const clear = async (tag) => {
      await snap(page, `longshot-room-${sz}-${tag}`, '.ob-root');
      expect(await page.evaluate(oddballOverlaps), tag).toEqual([]);
    };
    await page.goto('/longshot');
    await page.getByTestId('oddball').waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: /^ROOM/ }).click();
    await page.locator('.browser-title').waitFor();
    push('room_created', { code: 'ABCDE' });
    push('room_update', { code: 'ABCDE', gameType: 'oddball', hostId: ME, isPublic: false, players });
    await page.getByTestId('oddball-lobby').waitFor({ timeout: 15000 });
    await clear('lobby');

    push('game_started', { gameType: 'oddball', players });
    const now = Date.now();
    push('odd_start', { serverNow: now, goAt: now, of: 6, players: players.map((p) => ({ ...p, m: 0, rows: [] })) });
    await page.getByTestId('oddball-room').waitFor({ timeout: 15000 });
    push('odd_round', { round: 1, of: 6, prompt: OB_PROMPT, ask: OB_DECK.asks[OB_PROMPT], startsAt: Date.now(), endsAt: Date.now() + 20000, serverNow: Date.now() });
    await page.locator('[data-testid=oddball-room][data-phase=play]').waitFor({ timeout: 15000 });
    await page.getByTestId('oddball-input').fill('Saint Vincent and the Grenadines');
    await clear('ask');
    push('odd_launch', { round: 1, shots: players.map((p, i) => ({ id: p.id, answer: OB_ANSWERS[i], points: OB_ANSWERS[i] ? 40 + i * 7 : 0, gain: OB_ANSWERS[i] ? 400 + i * 70 : 0 })) });
    await page.locator('[data-testid=oddball-room][data-phase=fly]').waitFor({ timeout: 15000 });
    await page.waitForTimeout(1200);
    await clear('flight');
    push('odd_land', { round: 1, over: false, deep: 'Saint Vincent and the Grenadines', nextInMs: 20000, players: players.map((p, i) => ({ id: p.id, m: 400 + i * 70 })) });
    await page.getByTestId('oddball-reveal').waitFor({ timeout: 20000 });
    await clear('landed');

    const rows = (i) => Array.from({ length: 6 }, (_, r) => ({ prompt: OB_PROMPT, answer: OB_ANSWERS[(i + r) % 7], gain: 300 + r * 50 + i }));
    push('odd_over', { winnerIds: ['p7'], reason: 'done', standings: players.map((p, i) => ({ ...p, m: 9000 - i * 700, rows: rows(i) })) });
    await page.getByTestId('oddball-room-over').waitFor({ timeout: 15000 });
    await clear('over');
  });
}
