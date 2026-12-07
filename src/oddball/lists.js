// oddball/lists.js — lazy-loads ONE list file per prompt (each is its own small chunk: a round never downloads the
// 300-list set). Vite turns the glob into one dynamic import per file.
import { listSlug } from './slug.js';
import deck from './deck.json';

const FILES = import.meta.glob('./lists/*.json', { import: 'default' });
const cache = new Map();

/** The endless deck (list names) and each list's singular ask. */
export const ENDLESS_DECK = deck.endless;
export const askFor = (name) => deck.asks[name] || String(name || '').toUpperCase();

/** Resolve a list by name (cached). Rejects for an unknown name. */
export function loadList(name) {
  if (cache.has(name)) return cache.get(name);
  const load = FILES[`./lists/${listSlug(name)}.json`];
  const p = load ? load() : Promise.reject(new Error(`no ODDBALL list "${name}"`));
  cache.set(name, p);
  p.catch(() => cache.delete(name));
  return p;
}
