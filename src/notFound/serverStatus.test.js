// THE REAL 404 (dec13): the host sends 404 for exactly the addresses the client draws NOT FOUND for, and the routing
// table keeps the function off every real page + every file. Runs the actual Pages Function handler with a fake next().
import test from 'node:test';
import assert from 'node:assert/strict';
import { notFoundStatus, knownExactPaths, shouldShowNotFound } from './knownPath.js';
import { routesFor } from './pagesRoutes.js';
import { onRequest } from '../../functions/[[path]].js';

const u = (s) => new URL(s, 'https://typeaword.com');
const shell = () => new Response('<!doctype html><div id="root"></div>', { status: 200, headers: { 'content-type': 'text/html' } });
const run = async (path, method = 'GET', res = shell) => onRequest({ request: new Request(u(path), { method }), next: async () => res() });

const LIVE = [
  '/', '/word-bomb/', '/category-blitz/', '/longshot', '/sat-rush/', '/chain/', '/fuse/', '/privacy/', '/terms/',
  '/daily/answers', '/daily/345', '/daily', '/daily/', '/miner', '/miner/', '/oddball', '/run', '/run/play',
  '/room/ABCD', '/room/abcd/', '/french-rush', '/spanish-rush', '/italian-rush', '/latin-rush', '/chinese-rush',
  '/word-bomb/play', '/sat-rush/play', '/longshot/play', '/race/play', '/WORD-BOMB',
  '/?join=ABCD', '/anything?join=ABCD', '/nope?utm_source=reddit', '/nope#x',
];
test('every live address stays 200 (sitemap pages, rooms, rushes, daily, retired modes, ?join links)', async () => {
  for (const p of LIVE) {
    const r = await run(p);
    assert.equal(r.status, 200, p);
  }
});

test('an unknown page is a real 404 with the same app shell, never cached', async () => {
  for (const p of ['/nope-xyz', '/word-bomb/nonsense', '/room', '/room/a/b', '/daily/x/y', '/german-rush']) {
    const r = await run(p);
    assert.equal(r.status, 404, p);
    assert.match(await r.text(), /id="root"/, `${p} still sends the shell (the app draws NOT FOUND)`);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.headers.get('content-type'), 'text/html');
  }
  assert.equal((await run('/nope-xyz', 'HEAD')).status, 404);
});

test('files, /api, POSTs and non-200 answers pass through untouched', async () => {
  assert.equal((await run('/missing.webp')).status, 200);
  assert.equal((await run('/api/whatever')).status, 200);
  assert.equal((await run('/nope-xyz', 'POST')).status, 200);
  assert.equal((await run('/nope-xyz', 'GET', () => new Response('', { status: 308, headers: { location: '/x/' } }))).status, 308);
});

test('server and client agree: 404 exactly where the client draws NOT FOUND', () => {
  for (const p of [...LIVE, '/nope-xyz', '/word-bomb/nonsense', '/german-rush', '/room/a/b']) {
    const url = u(p);
    const client = shouldShowNotFound({ pathname: url.pathname, search: url.search, hash: url.hash });
    assert.equal(notFoundStatus('GET', url, 200) === 404, client, p);
  }
});

test('_routes.json: the function never runs on a file or a known page, but still runs for /daily/<n> and /api', () => {
  const r = routesFor(['index.html', 'a.webp', 'b.JS', 'sitemap.xml', 'f.woff2'], knownExactPaths());
  assert.deepEqual(r.include, ['/*']);
  for (const x of ['/*.webp', '/*.js', '/*.xml', '/*.woff2', '/', '/word-bomb', '/word-bomb/', '/room/*', '/french-rush', '/miner/'])
    assert.ok(r.exclude.includes(x), x);
  for (const x of ['/daily/answers', '/daily/*', '/api/*', '/*']) assert.ok(!r.exclude.includes(x), x);
  assert.ok(r.include.length + r.exclude.length <= 100);
  assert.throws(() => routesFor(Array.from({ length: 120 }, (_, i) => `f.e${i}`), knownExactPaths()), /100/);
});
