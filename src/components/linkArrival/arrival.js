// arrival.js â€” WHAT A LINK PROMISED (dec12 "arriving from a link"). Read ONCE at boot from the address the visitor
// opened, before App's own launch readers tidy it: a room invite, a WORD RACE challenge, or a Stripe return. The
// LinkArrival screen says it out loud until the thing it promised shows up (or fails), so a cold visitor never sees the
// menu flash first and wonder whether the link worked. Pure: pass `loc` in tests.
import { parseChallenge, secText } from '../../race/challenge.js';

export function readArrival({ join = null, race = false, payments = false, packPending = false, loc = globalThis.location } = {}) {
  let search = '';
  try { search = (loc && loc.search) || ''; } catch { search = ''; }
  if (join) return { kind: 'join', code: String(join).toUpperCase() };
  if (race) {
    const c = parseChallenge(search);
    return c ? { kind: 'race', vs: c.vs || 'A FRIEND', t: c.t, n: c.n, time: `${secText(c.t)} SEC` } : { kind: 'race' };
  }
  if (payments) {
    // back from buying a ROLL PACK: the sealed-roll reveal (pay/PaidPacks.jsx) IS that arrival — never cover it
    if (/[?&]paid=1(?:&|$)/.test(search) && !packPending) return { kind: 'paid' };
    if (/[?&]paid=0(?:&|$)/.test(search)) return { kind: 'cancelled' };
  }
  return null;
}

/** The arrival screen's words for a state. `error` is the friendly server error a pending join / race got instead. */
export function arrivalCopy(a) {
  if (!a) return null;
  if (a.kind === 'join') {
    if (a.error) return { kicker: 'ROOM INVITE', title: "COULDN'T JOIN", plate: a.code, line: a.error, busy: false, tone: 'orange' };
    return { kicker: 'ROOM INVITE', title: 'JOINING ROOM', plate: a.code, line: 'CONNECTING YOU TO YOUR FRIENDS', busy: true, tone: 'cyan' };
  }
  if (a.kind === 'race') {
    const kicker = a.vs ? 'WORD RACE CHALLENGE' : 'WORD RACE';
    const title = a.vs ? `${a.vs} CHALLENGED YOU` : 'QUICK RACE';
    const plate = a.vs && a.time ? `BEAT ${a.time}` : null;
    const goal = a.vs && a.n ? `TYPE ${a.n} WORDS FASTER` : null;
    if (a.error) return { kicker, title, plate, line: a.error, busy: false, tone: 'orange' };
    return { kicker, title, plate, line: goal ? `${goal} Â· FINDING A RACE` : 'FINDING A RACE', busy: true, tone: 'yellow' };
  }
  if (a.kind === 'paid') return { kicker: 'THANK YOU', title: 'PAYMENT RECEIVED', plate: null, line: 'YOUR GEMS LAND IN YOUR WALLET IN A MOMENT', busy: false, tone: 'cyan' };
  if (a.kind === 'cancelled') return { kicker: 'CHECKOUT', title: 'CHECKOUT CANCELLED', plate: null, line: 'NOTHING WAS CHARGED', busy: false, tone: 'orange' };
  return null;
}

/** payClient's roll-pack checkout stash (payments/payClient.js PACK_OPEN_KEY) — read here so App never loads payClient. */
export function packCheckoutPending(store = globalThis.sessionStorage) {
  try {
    const r = JSON.parse(store.getItem('taw.pay.packOpen') || 'null');
    return !!(r && typeof r.pack === 'string' && Date.now() - r.at < 60 * 60 * 1000);
  } catch { return false; }
}
