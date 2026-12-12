// knownPath.test.js — every route the app or the host serves stays known (never the NOT FOUND view); typos are not.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync } from 'node:fs';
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
