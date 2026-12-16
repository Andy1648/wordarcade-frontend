// The 404 ROLLBACK NET: no address the app ever shipped can be answered 404 — checked through the routing table AND
// the real handler. (The build runs the same check against the built dist/_routes.json + sitemap.) Plus the kill switch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { everShippedRoutes, checkShippedRoutes, functionRuns, routeRuleMatches, FROZEN } from './everShipped.js';
import { routesFor } from './pagesRoutes.js';
import { knownExactPaths } from './knownPath.js';
import { onRequest, REAL_404 } from '../../functions/[[path]].js';

const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(d, e.name)) : [e.name]));
const ROUTES = routesFor([...walk('public'), 'index.html', 'app.js', 'app.css', 'sw.js'], knownExactPaths());

test('every route the app ever shipped stays reachable (routing table + real handler, GET and HEAD)', async () => {
  const sitemapLocs = ['https://typeaword.com/', 'https://typeaword.com/longshot', 'https://typeaword.com/privacy/', 'https://typeaword.com/daily/345'];
  assert.deepEqual(await checkShippedRoutes({ routes: ROUTES, onRequest, sitemapLocs }), []);
});

test('the fixture really covers the history: legacy, daily, rushes, rooms, slashes, query links', () => {
  const all = everShippedRoutes();
  for (const r of ['/run', '/miner/', '/oddball/play', '/daily/296', '/daily/answers/', '/latin-rush', '/room/ABCD/', '/word-bomb/', '/?join=ABCD', '/x#y', '/race/play'])
    assert.ok(all.includes(r), r);
  assert.ok(FROZEN.length >= 40);
});

test('the net catches a breakage: a handler or table that 404s a real route fails the check', async () => {
  const always404 = async () => new Response('', { status: 404 });
  const bad = await checkShippedRoutes({ routes: { version: 1, include: ['/*'], exclude: [] }, onRequest: always404 });
  assert.ok(bad.includes('GET /run') && bad.includes('GET /room/ABCD') && bad.includes('HEAD /'), bad.slice(0, 5).join());
  // a table that forgot the known pages still passes ONLY because the handler knows them — drop a page from both and it fails
  const forgetful = async ({ request }) => new Response('', { status: new URL(request.url).pathname.startsWith('/miner') ? 404 : 200 });
  assert.deepEqual(await checkShippedRoutes({ routes: { version: 1, include: ['/*'], exclude: [] }, onRequest: forgetful }),
    ['GET /miner', 'HEAD /miner', 'GET /miner/', 'HEAD /miner/', 'GET /miner/play', 'HEAD /miner/play', 'GET /miner/play/', 'HEAD /miner/play/']);
});

test('the matcher follows Pages: * spans slashes, exclude beats include', () => {
  assert.ok(routeRuleMatches('/*.png', '/a/b/c.png'));
  assert.ok(!routeRuleMatches('/word-bomb', '/word-bomb/'));
  assert.ok(!functionRuns({ include: ['/*'], exclude: ['/room/*'] }, '/room/X'));
  assert.ok(functionRuns({ include: ['/*'], exclude: ['/room/*'] }, '/nope'));
});

test('KILL SWITCH: REAL_404 is on, and TAW_REAL_404=off passes every request through untouched', async () => {
  assert.equal(REAL_404, true);
  const next = async () => new Response('shell', { status: 200 });
  const req = new Request('https://typeaword.com/nope-xyz');
  assert.equal((await onRequest({ request: req, next, env: {} })).status, 404);
  for (const off of ['off', 'OFF']) assert.equal((await onRequest({ request: req, next, env: { TAW_REAL_404: off } })).status, 200);
  assert.equal((await onRequest({ request: req, next })).status, 404); // no env at all still works
});
