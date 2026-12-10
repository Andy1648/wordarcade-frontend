// name.test.js — the mode's old names never reach a player again (dec10 rename: ODDBALL -> LONGSHOT; before it MINER).
// Three nets: every string the code builds outside React, the pages crawlers read, and a scan of the source for the old
// word in capitals outside a comment. e2e/oddball.spec.js "old name" reads the real screens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GAMES } from '../gameData.js';
import { MODE_NAME, MODE_NAME_CARD, MODE_PATH, MODE_PATHS } from './name.js';
import { dailyShareText, endlessShareText, shareLink, TIERS } from './engine.js';
import { versusShareText } from './versusState.js';
import { renderRequest } from '../../api/daily-answers.js';
import { PAGE_METAS, withPageMeta, renderSitemap } from '../../vite.config.js';

const OLD = /odd\s*ball|\bminer\b/i;
const clean = (what, text) => assert.doesNotMatch(text, OLD, what);

test('the card, the tiers and every share text carry the one name', () => {
  const card = GAMES.find((g) => g.id === 'oddball'); // the id stays: the wire and saved progress use it
  assert.equal(card.name, MODE_NAME);
  assert.equal(MODE_NAME_CARD.replace('\n', ''), MODE_NAME);
  for (const g of GAMES) clean(g.id, [g.name, g.cardName, g.description, g.badgeText].join(' '));
  for (const t of TIERS) clean(t.id, t.name);
  const top = TIERS.find((t) => t.id === 'oddball');
  const shares = [
    dailyShareText({ dayNumber: 345, rows: [{ points: 100, tier: top }], total: 100, streak: 3 }),
    endlessShareText({ total: 900, answers: 12, bestTier: top }),
    versusShareText({ m: 4120, place: 1, count: 4 }),
  ];
  for (const s of shares) {
    clean('share', s);
    assert.ok(s.includes(MODE_NAME) && s.endsWith(`https://typeaword.com${MODE_PATH}?s=share`), s);
  }
  assert.equal(shareLink('http://localhost:5173/'), `http://localhost:5173${MODE_PATH}?s=share`);
});

test('link cards, the sitemap and the answers pages name the new mode and its address', async () => {
  const shell = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  for (const path of [MODE_PATH, '/oddball', '/miner', '/daily']) {
    const meta = PAGE_METAS.find((m) => m.path === path);
    assert.ok(meta, `${path} has its own link card`);
    const html = withPageMeta(shell, meta);
    clean(path, html);
    assert.ok(html.includes(`<link rel="canonical" href="https://typeaword.com${MODE_PATH}" />`), path);
    assert.ok(html.includes(`<title>${MODE_NAME} `), path);
  }
  const map = renderSitemap('2026-12-10');
  assert.ok(map.includes(`<loc>https://typeaword.com${MODE_PATH}</loc>`));
  clean('sitemap', map);
  const dataJson = JSON.parse(readFileSync(new URL('../dailyBlitz/data.json', import.meta.url), 'utf8'));
  const page = await renderRequest({ path: '/daily/answers', nowMs: Date.UTC(2026, 9, 24, 15), tallies: async () => null, dataJson });
  assert.ok(page.body.includes(`href="${MODE_PATH}">PLAY TODAY'S ${MODE_NAME}`));
  clean('answers page', page.body);
});

test('every old address still opens the game', () => {
  for (const p of ['/longshot', '/longshot/play', '/oddball', '/oddball/play', '/miner', '/miner/play', '/daily', '/daily/play']) {
    assert.ok(MODE_PATHS.includes(p), p);
  }
});

test('no source file spells the old name outside a comment', () => {
  const root = new URL('..', import.meta.url);
  const hits = [];
  for (const rel of readdirSync(root, { recursive: true })) {
    if (!/\.jsx?$/.test(rel) || /\.test\.jsx?$/.test(rel)) continue;
    const code = readFileSync(new URL(join(rel).replace(/\\/g, '/'), root), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
    // Identifiers (ODDBALL_VIEW, OddballGame) and ids ('oddball') are internal and stay.
    for (const m of code.matchAll(/\bODDBALL\b|\bOddball\b(?!\.css)|\bMINER\b/g)) hits.push(`${rel}: ${code.slice(Math.max(0, m.index - 40), m.index + 20).trim()}`);
  }
  assert.deepEqual(hits, []);
});
