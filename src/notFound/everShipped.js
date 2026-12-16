// everShipped.js — THE 404 ROLLBACK NET (dec13). Every address the app has ever shipped, FROZEN here as literals (from
// the git history of router.js, main.jsx, oddball/name.js, vercel.json and the sitemap), plus the live lists, so the
// real 404 (functions/[[path]].js) can never answer one of them with a 404 — even if a later change drops a path from
// router.js. checkShippedRoutes() runs at BUILD time against the built dist/_routes.json + the real handler
// (vite.config.js routesPlugin), so a breaking change fails CI and the deploy build. Never remove a line from FROZEN.
import { MENU_PATHS, PLAY_PATHS, APP_PATHS, ROUTE_PATHS, LANDING_MODES } from '../router.js';
import { MODE_PATHS } from '../oddball/name.js';

export const FROZEN = [
  '/', '/index.html',
  // the SEO landing pages + their deep links
  '/word-bomb', '/category-blitz', '/sat-rush', '/chain', '/fuse',
  '/word-bomb/play', '/category-blitz/play', '/sat-rush/play', '/chain/play', '/fuse/play', '/race/play',
  // LONGSHOT and every name it had (ODDBALL, MINER, DAILY BLITZ)
  '/longshot', '/longshot/play', '/oddball', '/oddball/play', '/miner', '/miner/play', '/daily', '/daily/play',
  '/daily-blitz',
  // server-rendered daily answers
  '/daily/answers', '/daily/1', '/daily/296', '/daily/345', '/daily/99999',
  // static pages
  '/privacy', '/terms',
  // the language rushes + SAT's sibling
  '/french-rush', '/spanish-rush', '/italian-rush', '/latin-rush', '/chinese-rush',
  // retired run modes and dev pages that old posts still carry
  '/run', '/run/play', '/spring-sandbox',
  // room invites (any code, any case)
  '/room/ABCD', '/room/abcd', '/room/Z9Z9Z9',
];

// Built on purpose: a query string or hash always boots the app (share / invite / payment / utm links).
const QUERY_LINKS = ['/?join=ABCD', '/nope?join=ABCD', '/whatever?utm_source=reddit', '/x#y', '/?portal=1&season2=1', '/?room=ABCD'];

/** Every shipped path, with its trailing-slash twin, plus the query/hash links and the sitemap's own pages. */
export function everShippedRoutes(sitemapLocs = []) {
  const live = ['/', ...MENU_PATHS, ...PLAY_PATHS, ...APP_PATHS, ...ROUTE_PATHS, ...MODE_PATHS, ...LANDING_MODES.map((m) => `/${m}`)];
  const fromSitemap = sitemapLocs.map((u) => new URL(u).pathname);
  const paths = [...new Set([...FROZEN, ...live, ...fromSitemap])];
  const twins = paths.flatMap((p) => (p === '/' || /\.[a-z]+$/i.test(p) ? [p] : [p, p.endsWith('/') ? p.slice(0, -1) : `${p}/`]));
  return [...new Set([...twins, ...QUERY_LINKS])];
}

/** Does a Cloudflare _routes.json rule match this path? ('*' = anything, slashes included — verified with wrangler.) */
export function routeRuleMatches(rule, pathname) {
  const re = new RegExp(`^${rule.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
  return re.test(pathname);
}

/** Would the function run for this path? (exclude beats include, as on Pages.) */
export function functionRuns(routes, pathname) {
  if (routes.exclude.some((r) => routeRuleMatches(r, pathname))) return false;
  return routes.include.some((r) => routeRuleMatches(r, pathname));
}

/**
 * Run every shipped route through the routing table + the real handler (with the asset server faked as the SPA
 * fallback's 200). Returns the routes that would be a 404 — must be empty.
 */
export async function checkShippedRoutes({ routes, onRequest, sitemapLocs = [], env = {} }) {
  const bad = [];
  for (const r of everShippedRoutes(sitemapLocs)) {
    const url = new URL(r, 'https://typeaword.com');
    if (!functionRuns(routes, url.pathname)) continue; // the static server / SPA fallback answers: never our 404
    for (const method of ['GET', 'HEAD']) {
      const res = await onRequest({
        request: new Request(url, { method }),
        env,
        next: async () => new Response('<div id="root"></div>', { status: 200, headers: { 'content-type': 'text/html' } }),
      });
      if (res.status === 404) bad.push(`${method} ${r}`);
    }
  }
  return bad;
}
