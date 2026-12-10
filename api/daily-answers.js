// api/daily-answers.js — server-rendered DAILY BLITZ ANSWERS pages (vercel.json rewrites):
//   /daily/answers -> the newest day that is over in every time zone ("yesterday")
//   /daily/<n>     -> a past day (#LAUNCH_DAY .. latest); anything newer or older is a 404, never a spoiler
// Real HTML for crawlers ("daily blitz answers today"). The tallies (migration 062) are read with the public
// anon key — the same read-only RPC the results screen calls — and the page is CDN-cached for an hour.
import { readFileSync } from 'node:fs';
import { renderRequest as renderCore, fetchDayTallies } from '../src/dailyBlitz/answersPage.js';

export { fetchDayTallies };

let DATA = null;
function data() {
  if (!DATA) {
    DATA = {
      dataJson: JSON.parse(readFileSync(new URL('../src/dailyBlitz/data.json', import.meta.url), 'utf8')),
      oddJson: JSON.parse(readFileSync(new URL('../src/dailyBlitz/oddAnswers.json', import.meta.url), 'utf8')),
    };
  }
  return DATA;
}

/** Pure-ish core (tests call it): -> { status, headers, body }. */
export function renderRequest(opts) {
  return renderCore({ ...data(), ...opts });
}

export default async function handler(req, res) {
  // the rewrite hands us the ORIGINAL path in ?path= (vercel.json); fall back to the URL itself
  const url = new URL(req.url || '/', 'https://typeaword.com');
  const path = url.searchParams.get('path') || url.pathname;
  const out = await renderRequest({ path });
  res.statusCode = out.status;
  for (const [k, v] of Object.entries(out.headers)) res.setHeader(k, v);
  res.end(out.body);
}
