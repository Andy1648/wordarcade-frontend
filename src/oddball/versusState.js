// oddball/versusState.js — an ODDBALL room on the client: a PURE reducer over the server's odd_* frames. The server is
// the only judge (answers, rarity, distances, BONK, who won); this mirrors what it said, in arrival order. App dispatches
// every drained frame from the FIFO queue, so two frames in one tick are both applied.
//
// Clock: timed frames carry `serverNow`; offset = serverNow - local now, so a countdown is right on a device whose clock
// is off. status: lobby -> start (3-2-1) -> aim -> flight -> landed -> aim ... -> over.
//
// Action: { frame: { type, payload }, now } | { type: 'reset' }.
import { formatNum } from '../format.js';
import { MODE_NAME, MODE_PATH } from './name.js';

export const MAX_PLAYERS = 8;
/** QUICK CHAT: the wire carries only the index (server.js ODD_CHAT_LINES), so add at the end and keep both in step. */
export const CHAT = ['Hi!', 'Ready?', 'Good one!', 'One more!'];

const KEEP = 30; // results kept; the screen handles each one once, by seq

export function oddReducer(state, action) {
  if (!action) return state;
  if (action.type === 'reset') return null;
  const { frame, now = Date.now() } = action;
  if (!frame || typeof frame.type !== 'string') return state;
  const p = frame.payload || {};
  if (frame.type === 'odd_chat') {
    return { ...(state || { status: 'lobby', players: [] }), chat: { id: p.id, line: p.line, seq: ((state && state.chat && state.chat.seq) || 0) + 1 } };
  }
  if (frame.type === 'odd_start') {
    const offset = Number.isFinite(p.serverNow) ? p.serverNow - now : 0;
    return {
      status: 'start', key: `${p.goAt || now}`, offset, players: p.players || [], of: p.of || 6, goAt: (p.goAt || now) - offset,
      round: 0, prompt: '', ask: '', startsAt: 0, endsAt: 0, lockedIds: [], shots: null, bounces: {}, deep: null, last: false,
      nextAt: 0, readyIds: [], results: [], seq: 0, over: null, chat: null,
    };
  }
  if (!state || !state.key) return state; // a frame from a game we never saw start
  const offset = Number.isFinite(p.serverNow) ? p.serverNow - now : state.offset;
  switch (frame.type) {
    case 'odd_round':
      return {
        ...state, status: 'aim', offset, round: p.round, of: p.of || state.of, prompt: p.prompt, ask: p.ask || p.prompt,
        startsAt: p.startsAt - offset, endsAt: p.endsAt - offset, lockedIds: [], shots: null, bounces: {}, deep: null, readyIds: [],
      };
    case 'odd_result': // mine alone: the verdict on what I just typed
      return { ...state, seq: state.seq + 1, results: [...state.results, { ...p, seq: state.seq + 1, prompt: state.prompt, round: state.round }].slice(-KEEP) };
    case 'odd_locked':
      return { ...state, lockedIds: p.ids || [] };
    case 'odd_launch':
      return { ...state, status: 'flight', shots: p.shots || [] };
    case 'odd_bounce':
      return { ...state, bounces: { ...state.bounces, [p.id]: p } };
    case 'odd_land':
      return {
        ...state, status: 'landed', deep: p.deep || null, last: !!p.over, nextAt: now + (Number(p.nextInMs) || 0),
        players: state.players.map((x) => ({ ...x, ...((p.players || []).find((y) => y.id === x.id) || {}) })),
      };
    case 'odd_ready':
      return { ...state, readyIds: p.ids || [] };
    case 'odd_left':
      return { ...state, players: state.players.map((x) => (x.id === p.id ? { ...x, left: true } : x)) };
    case 'odd_over':
      return { ...state, status: 'over', over: { winnerIds: p.winnerIds || [], reason: p.reason, standings: p.standings || [] } };
    default:
      return state;
  }
}

/** Furthest first; the same distance shares a place. places: [{ id, m }] -> [{ ...x, place }]. */
export function ranked(list) {
  const out = [...list].sort((a, b) => b.m - a.m);
  return out.map((x) => ({ ...x, place: 1 + out.filter((y) => y.m > x.m).length }));
}

export function ordinal(n) {
  const v = n % 100;
  return `${n}${v > 10 && v < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
}

/** Who said the same thing as me (a BONK)? */
export function bonkedWith(shots, id) {
  const mine = (shots || []).find((s) => s.id === id);
  if (!mine || !mine.bonk) return [];
  return shots.filter((s) => s.id !== id && s.answer === mine.answer).map((s) => s.id);
}

/** "GLITCH", "GLITCH and HYPE", "3 players". */
export function nameList(names) {
  if (names.length <= 2) return names.join(' and ');
  return `${names.length} players`;
}

export function versusShareText({ m, place, count, origin = 'https://typeaword.com' }) {
  return `${MODE_NAME}\nI flew ${formatNum(Math.round(m))} m and came ${ordinal(place)} of ${count}.\n${origin}${MODE_PATH}?s=share`;
}
