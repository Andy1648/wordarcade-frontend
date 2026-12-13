// e2e/a11y-announce-modes.spec.js — the screen-reader announcer beyond Word Bomb / Blitz (dec12): CHAIN, FUSE, WORD RACE,
// SAT RUSH, a language rush and LONGSHOT each speak their start, an accept / reject + why, lives / the clock, and the end +
// score — all through the ONE pooled polite live node (a11y/announce.js), which typing never writes to.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, revealMode } from './support/menu.js';
import { RUSH_LANGS, re } from './support/rushMenu.js';
import { dailyLists, dayNumberFor } from '../src/oddball/engine.js';
import { listSlug } from '../src/oddball/slug.js';

const ME = 'e2e-player';
const ACCEPT = readFileSync(new URL('../src/solo/words.accept.txt', import.meta.url), 'utf8').split(/\s+/).filter(Boolean);
const COMMON = readFileSync(new URL('../src/solo/words.common.txt', import.meta.url), 'utf8').split(/\r?\n/).filter(Boolean);

// every line the live node takes, in order (the node is created on the first announcement)
const record = (page) => page.addInitScript(() => {
  window.__said = [];
  window.__writesWhileTyping = 0;
  const hook = () => {
    const n = document.querySelector('[data-announcer]');
    if (!n) { requestAnimationFrame(hook); return; }
    if (n.textContent) window.__said.push(n.textContent);
    new MutationObserver(() => {
      if (n.textContent) window.__said.push(n.textContent);
      if (window.__typing) window.__writesWhileTyping += 1;
    }).observe(n, { childList: true, characterData: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook); else hook();
});
const said = (page) => page.evaluate(() => window.__said.join(' | '));
const hears = (page, re2, timeout = 8000) => expect.poll(() => said(page), { timeout }).toMatch(re2);
const nodes = (page) => page.evaluate(() => document.querySelectorAll('[data-announcer]').length);
const typeQuietly = async (page, loc, text) => {
  await page.evaluate(() => { window.__typing = true; });
  await loc.pressSequentially(text, { delay: 30 });
  await page.evaluate(() => { window.__typing = false; });
};
const base = async (page) => {
  await page.route('**/umami.is/**', (r) => r.abort());
  await page.addInitScript(() => {
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight', 'taw.intro.seen']) localStorage.setItem(k, '1');
    localStorage.setItem('taw.reveal', 'all');
    localStorage.setItem('taw.xp', JSON.stringify({ lv: 100, into: 0 }));
  });
  await record(page);
};
async function enterSolo(page, id, ms) {
  await installBackendMock(page);
  await page.goto(`/?portal=1&soloms=${ms}`);
  await menuReady(page);
  await page.waitForTimeout(400);
  await (await revealMode(page, id)).click({ force: true });
  await page.locator('.mode-dialog-shell').waitFor({ state: 'visible' });
  await page.locator('.mode-dialog-btn-create').click();
  await page.locator('.solo-root:not(.is-loadstate)').waitFor({ state: 'visible' });
}

test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1366, height: 768 }); await base(page); });

test('CHAIN speaks the rule + letter, an accepted link, a reject + why, the red-zone clock and the end + score', async ({ page }) => {
  await enterSolo(page, 'chain', 5000);
  await hears(page, /CHAIN\. Each word starts with the last letter/);
  await hears(page, /Next word starts with [A-Z]\./);
  const letter = (await said(page)).match(/Next word starts with ([A-Z])\./)[1].toLowerCase();
  const word = COMMON.find((w) => w.length >= 5 && w.length <= 7 && /^[a-z]+$/.test(w) && w[0] === letter);
  const input = page.locator('.solo-root input').first();
  await typeQuietly(page, input, word);
  expect(await page.evaluate(() => window.__writesWhileTyping), 'no write per keystroke').toBe(0);
  await page.keyboard.press('Enter');
  await hears(page, new RegExp(`${word} accepted\\.`));
  await hears(page, /Next word starts with [A-Z]\./);
  await input.fill('zzqxv');
  await page.keyboard.press('Enter');
  await hears(page, /Rejected: /);
  await hears(page, /Clock running out\./, 10000);
  await hears(page, /Run over\. 1 link, score \d+\./, 10000);
  expect(await nodes(page)).toBe(1);
});

test('FUSE speaks the letters, a reject + why, a word, the burning fuse and the end (FUSE has one life)', async ({ page }) => {
  await enterSolo(page, 'fuse', 2500);
  await hears(page, /FUSE\. Type a word that contains/);
  await hears(page, /Letters: [A-Z](?: [A-Z])*\./);
  const frag = (await said(page)).match(/Letters: ([A-Z](?: [A-Z])*)\./)[1].replace(/ /g, '').toLowerCase();
  const word = ACCEPT.find((w) => w.length >= 5 && w.length <= 8 && /^[a-z]+$/.test(w) && w.includes(frag) && COMMON.includes(w))
    || ACCEPT.find((w) => w.length >= 5 && w.length <= 9 && /^[a-z]+$/.test(w) && w.includes(frag));
  const input = page.locator('.solo-root input').first();
  await input.fill('zzqxv');
  await page.keyboard.press('Enter');
  await hears(page, /Rejected: /);
  await input.fill(word);
  await page.keyboard.press('Enter');
  await hears(page, new RegExp(`${word} accepted\\.`));
  await hears(page, /Fuse running out\./, 12000);
  await hears(page, /Run over\. 1 word\./, 20000);
  expect(await nodes(page)).toBe(1);
});

test('WORD RACE speaks the start, GO letters, a word, a reject + why, the last 10 s and the placing', async ({ page }) => {
  const mock = await installBackendMock(page);
  await page.goto('/?portal=1');
  await menuReady(page);
  const racers = [{ id: ME, name: 'YOU' }, { id: 'b1', name: 'BOT', isBot: true }];
  mock.pushToClient({ type: 'room_update', payload: { code: 'RACE1', gameType: 'word-race', hostId: ME, difficultyKey: 'chill', players: racers.map((r, i) => ({ ...r, isHost: i === 0 })) } });
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-race' } });
  const now = Date.now();
  mock.pushToClient({ type: 'race_start', payload: { seed: 7, variant: 'fragments', fragments: ['ing', 'ter', 'ous'], target: 3, capMs: 13000, racers, serverNow: now, goAt: now + 50 } });
  mock.pushToClient({ type: 'race_go', payload: { serverNow: now, goAt: now + 50, endsAt: now + 13000 } });
  await page.locator('.wr-root[data-race-status="racing"]').waitFor({ state: 'visible' });
  await hears(page, /Word race\. First to 3 answers wins\./);
  await hears(page, /Letters: I N G\./);
  mock.pushToClient({ type: 'race_word_result', payload: { accepted: false, word: 'zzing', reason: 'not_a_word', index: 0 } });
  await hears(page, /Rejected: /);
  mock.pushToClient({ type: 'race_word_result', payload: { accepted: true, word: 'singing', index: 0 } });
  mock.pushToClient({ type: 'race_progress', payload: { racerId: ME, index: 1, word: 'singing' } });
  await hears(page, /singing accepted\./);
  await hears(page, /Letters: T E R\./);
  await hears(page, /10 seconds left\./, 8000);
  mock.pushToClient({ type: 'race_over', payload: { winnerId: 'b1', reason: 'finish', standings: [{ id: 'b1', name: 'BOT', isBot: true, words: 3, place: 1 }, { id: ME, name: 'YOU', words: 1, place: 2 }] } });
  await hears(page, /Race over\. You placed 2nd of 2\. 1 of 3\./);
  expect(await nodes(page)).toBe(1);
});

test('SAT RUSH speaks the word + its clues, a miss with the answer + meaning, and the lives left', async ({ page }) => {
  test.setTimeout(90_000);
  await installBackendMock(page);
  await page.goto('/sat-rush/play?stage=400');
  await page.locator('.sr-app').waitFor({ state: 'visible', timeout: 20000 });
  await hears(page, /SAT Rush\./, 10000);
  await hears(page, /New word, 10 left\. [a-z.]+, \d+ letters\./, 10000);
  await hears(page, /(Sentence|Meaning): /, 15000);
  await hears(page, /Missed\. The word was [a-z]+: /, 45000);
  await hears(page, /2 lives left\./, 10000);
  await expect.poll(async () => ((await said(page)).match(/New word, /g) || []).length, { timeout: 15000 }).toBeGreaterThan(1);
  expect(await nodes(page)).toBe(1);
});

test('FRENCH RUSH (self-paced) speaks the meaning, a correct answer, and a give-up with the answer', async ({ page }) => {
  const M = RUSH_LANGS.fr.menu;
  const WORDS = JSON.parse(readFileSync(new URL('../src/data/frenchRush/words.json', import.meta.url), 'utf8'));
  const fold = (s) => s.replace(/œ/g, 'oe').normalize('NFD').replace(/[̀-ͯ]/g, '');
  await installBackendMock(page);
  await page.goto('/french-rush?mode=lineup&level=easy&n=10&pace=self');
  await page.getByRole('button', { name: re(M.start) }).click();
  await hears(page, /FRENCH RUSH\./i, 10000);
  await hears(page, /New word, \d+ left\. .+, \d+ letters\. Meaning: /, 10000);
  const gloss = (await said(page)).match(/Meaning: (.+?)\.(?: \||$)/)[1];
  const row = WORDS.find((w) => String(w.gloss).trim().replace(/[.!?]$/, '') === gloss);
  expect(row, `a word for "${gloss}"`).toBeTruthy();
  // every letter but the last writes nothing; the last one completes the word, and its verdict is the event
  const answer = fold(row.word);
  await page.evaluate(() => { window.__typing = true; });
  await page.keyboard.type(answer.slice(0, -1), { delay: 40 });
  await page.evaluate(() => { window.__typing = false; });
  await page.keyboard.type(answer.slice(-1));
  expect(await page.evaluate(() => window.__writesWhileTyping), 'no write per keystroke').toBe(0);
  await hears(page, /Correct!/, 8000);
  await page.keyboard.press('Enter'); // CONTINUE
  await hears(page, /New word, 9 left\./, 8000);
  await page.keyboard.press('Escape'); // SHOW ANSWER
  await hears(page, /Missed\. The word was .+?: /, 8000);
  expect(await nodes(page)).toBe(1);
});

test('LONGSHOT speaks the prompt, a refused answer, the landing, the last seconds', async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install({ time: new Date('2026-12-11T12:00:00') });
  await page.clock.resume();
  await installBackendMock(page);
  await page.goto('/longshot');
  const root = page.getByTestId('oddball');
  await expect(root).toHaveAttribute('data-phase', 'title', { timeout: 20000 });
  await page.getByRole('button', { name: /^PLAY/ }).click();
  await hears(page, /LONGSHOT\. Today's 6\. Name what nobody else would\./);
  await expect(page.getByTestId('oddball-ask')).not.toHaveText('…');
  const ask = await page.getByTestId('oddball-ask').textContent();
  await hears(page, new RegExp(`${ask.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\d+ seconds\\.`));
  const input = page.getByTestId('oddball-input');
  await input.fill('zzqxv');
  await page.keyboard.press('Enter');
  await hears(page, /isn't on the list/);
  const L = JSON.parse(readFileSync(new URL(`../src/oddball/lists/${listSlug(dailyLists(dayNumberFor('2026-12-11'))[0])}.json`, import.meta.url), 'utf8'));
  await input.fill(L.d[0]);
  await page.keyboard.press('Enter');
  await expect(root).toHaveAttribute('data-phase', 'fly');
  await page.getByTestId('oddball-go').click(); // SKIP the flight
  await expect(page.getByTestId('oddball-reveal')).toBeVisible({ timeout: 15000 });
  await hears(page, /\d[\d,]* ?m\./);
  await page.waitForTimeout(700);
  await page.getByTestId('oddball-go').click(); // NEXT
  await hears(page, /\b5 seconds\./, 40000);
  expect(await nodes(page)).toBe(1);
});
