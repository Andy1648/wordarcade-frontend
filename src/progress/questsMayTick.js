// questsMayTick.js — CAN THIS GAME MOVE A QUEST? read synchronously BEFORE an end card first paints (dec16, Blitz end card:
// "zero resize after first paint"). The progress parade's rows land up to ~900 ms after the card (they wait for the quest
// RESULT and the board read), so a card that sized itself on whether rows had ARRIVED shrank 1.3x → 1x under the player's
// eyes. The card sizes itself on this answer instead, once: a player with a quest this mode could tick gets the room for the
// rows from the first frame; one without keeps the grown card.
//
// TINY ON PURPOSE: it rides the GameScreen chunk (payload ratchet), so it reads storage and the quest ids only — never the
// quest pool (quests.js stays in the lazy parade chunk). The id → mode rule below is held to the pool by questsMayTick.test.js.
const KEY = 'taw.quests'; // quests.js QUESTS_KEY
const PREFIX = { wb: 'wb', bl: 'blitz', sat: 'sat', ch: 'chain', fu: 'fuse', ra: 'race' };

/** The mode a quest id belongs to ('any' for the every-mode dailies and every weekly). */
export function questModeOf(id) {
  const m = /^q-([a-z]+)-/.exec(String(id || ''));
  return (m && PREFIX[m[1]]) || 'any';
}

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (now) => { const d = new Date(now); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

function questsOff() {
  if (typeof window !== 'undefined' && window.__TAW_NO_QUESTS) return true;
  try { return localStorage.getItem('taw.e2e.noQuests') === '1'; } catch { return false; }
}

/**
 * True when an unfinished quest on the board could tick in a `mode` game: one of today's dailies or the weekly, of this mode
 * or 'any'. A board not dealt yet today (no save, a new day) always deals fresh quests → true. Never throws.
 * @param {string} mode  the quest mode id ('wb' | 'blitz' | 'sat' | 'chain' | 'fuse' | 'race')
 */
export function questsMayTick(mode, now = Date.now(), raw = undefined) {
  if (questsOff()) return false;
  try {
    const text = raw !== undefined ? raw : localStorage.getItem(KEY);
    if (!text) return true;
    const s = JSON.parse(text);
    if (!s || !Array.isArray(s.picks) || s.day !== dayKey(now)) return true;
    const done = new Set(Array.isArray(s.done) ? s.done : []);
    return [...s.picks, s.wpick].some((id) => id && !done.has(id) && (questModeOf(id) === 'any' || questModeOf(id) === mode));
  } catch {
    return true; // unreadable: assume the rows may come (the card keeps their room; it never resizes)
  }
}
