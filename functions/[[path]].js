// Cloudflare Pages Function: a REAL 404 for addresses the app does not serve (dec13). Pages' SPA fallback answers every
// unknown path with index.html + 200, so a typo / dead link was a "soft 404" to search engines (the app then drew NOT
// FOUND). This runs only on paths dist/_routes.json does not exclude (vite.config.js routesPlugin excludes every asset
// and every known app path, so it costs ~nothing), and decides with the SAME rules the client uses
// (src/notFound/knownPath.js → notFoundStatus), so server and client cannot drift. Same body as before: the app shell,
// which boots and shows NOT FOUND — only the status changes. /daily/<n> (functions/daily/[n].js) and /api/* are more
// specific routes and never reach this file.
import { notFoundStatus } from '../src/notFound/knownPath.js';

export async function onRequest({ request, next }) {
  const res = await next();
  const status = notFoundStatus(request.method, new URL(request.url), res.status);
  if (status === res.status) return res;
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', 'no-store');
  return new Response(res.body, { status, statusText: 'Not Found', headers });
}
