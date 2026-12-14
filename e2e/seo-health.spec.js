// SEO HEALTH (dec13): every page the built sitemap lists is a real page with its own title + description, a
// canonical that is itself a 200 (never a redirect), an OG image that loads, valid JSON-LD and exactly one <h1> in the
// HTML the server sends (before any JS). The old mode names never appear. Read-only: GETs against the local preview.
// /daily/<n> pages are Cloudflare functions (not served by vite preview) — their rules are unit-tested in answers.test.js.
import { test, expect } from '@playwright/test';

const SITE = 'https://typeaword.com';
const local = (u) => u.replace(SITE, '');
const pick = (h, re) => (h.match(re) || [])[1];

test('the sitemap lists live pages only, and each one is a clean, unique landing page', async ({ request }) => {
  const sm = await (await request.get('/sitemap.xml')).text();
  const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  expect(locs.length).toBeGreaterThan(6);
  for (const dead of ['/miner', '/oddball', '/daily/']) expect(locs.some((u) => u.endsWith(dead) || u.endsWith(`${dead}/`)), dead).toBe(false);
  const pages = locs.filter((u) => !/\/daily\//.test(u));
  for (const want of ['/', '/word-bomb/', '/category-blitz/', '/longshot', '/sat-rush/', '/chain/', '/fuse/', '/privacy/', '/terms/'])
    expect(pages.map(local), want).toContain(want);
  const titles = new Map(), descs = new Map(), images = new Set();
  for (const u of pages) {
    const r = await request.get(local(u), { maxRedirects: 0 });
    expect(r.status(), `${u} answers 200, not a redirect`).toBe(200);
    const h = await r.text();
    const title = pick(h, /<title>([^<]*)<\/title>/);
    const desc = pick(h, /<meta name="description" content="([^"]*)"/);
    const canonical = pick(h, /<link rel="canonical" href="([^"]*)"/);
    expect(title, `${u} title`).toBeTruthy();
    expect(desc && desc.length, `${u} description length`).toBeGreaterThan(50);
    expect(desc.length, `${u} description ≤ 160 (search snippets cut the rest): ${desc}`).toBeLessThanOrEqual(160);
    expect(canonical, `${u} canonical is the page itself`).toBe(u);
    expect((h.match(/<h1[\s>]/g) || []).length, `${u} has exactly one h1`).toBe(1);
    for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) expect(() => JSON.parse(m[1]), `${u} JSON-LD`).not.toThrow();
    expect(h, `${u} never names a retired mode`).not.toMatch(/oddball|\bminer\b/i);
    expect(titles.has(title), `${u} title also used by ${titles.get(title)}`).toBe(false);
    expect(descs.has(desc), `${u} description also used by ${descs.get(desc)}`).toBe(false);
    titles.set(title, u); descs.set(desc, u);
    const og = pick(h, /<meta property="og:image" content="([^"]*)"/);
    if (!/\/(privacy|terms)\//.test(u)) { expect(og, `${u} og:image`).toBeTruthy(); images.add(og); }
  }
  for (const img of images) {
    const r = await request.get(local(img));
    expect(r.status(), img).toBe(200);
    expect(r.headers()['content-type'], img).toMatch(/^image\//);
  }
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toMatch(/Sitemap: https:\/\/typeaword\.com\/sitemap\.xml/);
  expect(robots).not.toMatch(/Disallow:\s*\/\s*$/m);
});

test('the home page structured data names every mode, LONGSHOT included', async ({ request }) => {
  const h = await (await request.get('/')).text();
  const ld = JSON.parse(pick(h, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/));
  const games = ld['@graph'].filter((n) => n['@type'] === 'VideoGame').map((n) => n.name);
  for (const g of ['Word Bomb', 'Category Blitz', 'LONGSHOT', 'SAT Rush', 'Chain', 'Fuse']) expect(games).toContain(g);
});
