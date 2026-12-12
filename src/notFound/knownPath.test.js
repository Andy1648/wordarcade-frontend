// knownPath.test.js — every route the app or the host serves stays known (never the NOT FOUND view); typos are not.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
import { isKnownAppPath } from './knownPath.js';
import { PLAY_PATHS, APP_PATHS, MENU_PATHS, ROUTE_PATHS } from '../router.js';

test('every router path is known, with or without a trailing slash, any case', () => {
  for (const p of [...PLAY_PATHS, ...APP_PATHS, ...MENU_PATHS, ...ROUTE_PATHS]) {
    assert.ok(isKnownAppPath(p), p);
    if (p !== '/') assert.ok(isKnownAppPath(`${p}/`), `${p}/`);
    assert.ok(isKnownAppPath(p.toUpperCase()), p.toUpperCase());
  }
});

test('every static page in public/ is known', () => {
  for (const d of readdirSync('public', { withFileTypes: true })) {
    if (d.isDirectory() && existsSync(`public/${d.name}/index.html`)) assert.ok(isKnownAppPath(`/${d.name}`), d.name);
  }
});

test('rooms, language rushes, daily pages and the share links are known', () => {
  for (const p of ['/room/ABCDE', '/room/abcde/', '/french-rush', '/spanish-rush/', '/latin-rush', '/chinese-rush', '/italian-rush',
    '/daily/answers', '/daily/12', '/longshot', '/longshot/play', '/miner/play', '/daily', '/race/play', '/index.html', '/privacy', '/terms']) {
    assert.ok(isKnownAppPath(p), p);
  }
});

test('typos and dead links are not', () => {
  for (const p of ['/asdf', '/word-bom', '/chain/plays', '/room', '/room/ABC/x', '/german-rush', '/daily/abc', '/sat-rush/play/x', '/shop', '/favicon.ic']) {
    assert.equal(isKnownAppPath(p), false, p);
  }
});

// EVERY URL WE HAND OUT OR GET SENT BACK TO (dec12 audit: src/, api/, functions/, public/, vercel.json, the backend) —
// none may land on NOT FOUND. [url, why]
import { shouldShowNotFound } from './knownPath.js';
import { inviteLink, dailyLink, satRushLink, chainLink, fuseLink, modeShareLink } from '../share/links.js';
import { shareLink as longshotShare } from '../oddball/engine.js';
import { shareLink as dailyShare } from '../dailyBlitz/engine.js';
import { buildChallengeUrl } from '../race/challenge.js';

const O = 'https://typeaword.com';
const HANDED_OUT = [
  [`${O}/?paid=1`, 'Stripe success_url (api/_lib/pay.js)'],
  [`${O}/?paid=0`, 'Stripe cancel_url'],
  [inviteLink('QX7ZP', O), 'room invite'],
  [inviteLink('A&B=C', O), 'room invite, encoded code'],
  [`${O}/?join=ABCDE`, 'LONGSHOT lobby invite'],
  [`${O}/?ref=share`, 'generic share'],
  [dailyLink(O), 'old daily share'],
  [satRushLink(O), 'SAT share'], [chainLink(O), 'CHAIN share'], [fuseLink(O), 'FUSE share'],
  [modeShareLink('word-bomb', O), 'WB share'], [modeShareLink('category-blitz', O), 'Blitz share'], [modeShareLink('unknown', O), 'fallback share'],
  [longshotShare(O), 'LONGSHOT daily share'], [dailyShare(O), 'retired DAILY BLITZ share'],
  [buildChallengeUrl({ vs: 'Xavi', t: 41200, n: 25 }, O), 'WORD RACE challenge'],
  [`${O}/french-rush?class=K7P2QX`, 'class room link'], [`${O}/latin-rush`, 'language rush'],
  [`${O}/sat-rush/play?mode=lineup&level=hard&n=20`, 'teacher link (CaseSetup)'],
  [`${O}/daily/answers`, 'SEO answers'], [`${O}/daily/295`, 'SEO answers day'],
  [`${O}/privacy`, 'legal'], [`${O}/terms`, 'legal'], [`${O}/category-blitz/`, 'landing link'],
  [`${O}/?cg=1`, 'CrazyGames entry'], [`${O}/?portal=1`, 'portal'], [`${O}/?powers=1`, 'powers lab'],
  [`${O}/`, 'manifest start_url'],
  [`${O}/?utm_source=reddit&utm_medium=post`, 'utm post'], [`${O}/word-bomb/play?utm_source=ig`, 'utm deep link'],
  [`${O}/miner`, 'old MINER'], [`${O}/miner/play`, 'old MINER'], [`${O}/oddball`, 'old ODDBALL'], [`${O}/oddball/play`, 'old ODDBALL'],
  [`${O}/daily`, 'old DAILY BLITZ'], [`${O}/daily/play`, 'old DAILY BLITZ'], [`${O}/daily-blitz`, 'how posts name it'],
  [`${O}/run`, 'retired /run'], [`${O}/longshot/play`, 'LONGSHOT play'],
  [`${O}/some-typo?ref=share`, 'fail-safe: any query boots the App'], [`${O}/some-typo#top`, 'fail-safe: any hash'],
];

test('nothing we hand out or get sent back to shows NOT FOUND', () => {
  for (const [url, why] of HANDED_OUT) {
    const u = new URL(url);
    assert.equal(shouldShowNotFound(u), false, `${url} (${why})`);
  }
});

test('the sitemap and the landing pages link only to known paths', () => {
  const xml = readFileSync('public/sitemap.xml', 'utf8');
  for (const [, loc] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) assert.ok(isKnownAppPath(new URL(loc).pathname), loc);
  for (const d of readdirSync('public', { withFileTypes: true })) {
    const f = `public/${d.name}/index.html`;
    if (!d.isDirectory() || !existsSync(f)) continue;
    for (const [, href] of readFileSync(f, 'utf8').matchAll(/href="(\/[^"#?]*)"/g)) {
      if (/\.[a-z0-9]+$/i.test(href)) continue; // a file
      assert.ok(isKnownAppPath(href), `${f} → ${href}`);
    }
  }
});

test('a bare unknown path with no query or hash is the only NOT FOUND', () => {
  assert.equal(shouldShowNotFound({ pathname: '/asdf', search: '', hash: '' }), true);
  assert.equal(shouldShowNotFound({ pathname: '/asdf', search: '?', hash: '' }), true);
  assert.equal(shouldShowNotFound({ pathname: '/asdf', search: '?x=1', hash: '' }), false);
});
