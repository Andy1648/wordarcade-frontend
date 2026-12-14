// Cloudflare Pages Function: the DAILY BLITZ ANSWERS pages (/daily/answers, /daily/<n>) — the same core
// Vercel ran from api/daily-answers.js. Only /daily/* invokes a function; every other path is a free static
// asset (Pages' SPA fallback serves index.html for app routes). Anything else under /daily/ falls through.
import { renderRequest, fetchDayTallies } from '../../src/dailyBlitz/answersPage.js';
import dataJson from '../../src/dailyBlitz/data.json';
import oddJson from '../../src/dailyBlitz/oddAnswers.json';

export async function onRequestGet({ request, params, env, next }) {
  if (!/^(answers|\d{1,5})$/.test(String(params.n || ''))) return next();
  const path = new URL(request.url).pathname;
  const out = await renderRequest({ path, dataJson, oddJson, tallies: (n) => fetchDayTallies(n, env) });
  return new Response(out.body, { status: out.status, headers: out.headers });
}
