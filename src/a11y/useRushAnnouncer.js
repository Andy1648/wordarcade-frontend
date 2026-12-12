// a11y/useRushAnnouncer.js — SAT RUSH + the language rushes, for a screen reader (dec12). Reads the rush's VIEW (what the
// poster already prints) and speaks each change into the ONE pooled live node (a11y/announce.js): the count-in, each new
// word and each clue as its stage reveals it, the verdict (+ the answer + its meaning on a miss), a life lost, the last
// call, the end + score. Refs only — no state, no game logic; the slot / key path never reaches it (no per-keystroke work).
import { useEffect, useRef } from 'react';
import { announce } from './announce.js';

const lc = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const blanked = (s) => lc(String(s || '').replace(/_+/g, ' blank '));
// one full stop, never two (a clue that already ends a sentence keeps its own mark)
const stop = (s) => (/[.!?…]$/.test(s) ? s : `${s}.`);

export function useRushAnnouncer(view, { name = 'SAT Rush' } = {}) {
  const r = useRef({ phase: null, word: null, stage: -1, stamp: 0, lives: null, final: false });
  const v = view || {};
  const clueKey = v.hasWord ? `${v.wordNumber}|${v.stage}` : '';

  useEffect(() => {
    const prev = r.current.phase;
    r.current.phase = v.phase;
    if (v.phase === prev) return;
    if (v.phase === 'count') announce(`${name}. Get ready.`);
    if (v.phase === 'playing' && prev !== 'count') announce(`${name}.`); // the language rushes have no count-in
    if (v.phase === 'over' && v.results) {
      const x = v.results;
      const how = x.complete === false ? 'Out of lives.' : 'Run complete.';
      announce(`${how} ${x.cleared || 0} caught, ${x.missed || 0} missed. Score ${x.score || 0}.`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.phase]);

  // a new word, and each clue as its stage reveals it
  useEffect(() => {
    if (!v.hasWord || v.phase !== 'playing') return;
    const fresh = r.current.word !== v.wordNumber;
    const from = fresh ? -1 : r.current.stage;
    r.current.word = v.wordNumber;
    r.current.stage = v.stage;
    const parts = [];
    if (fresh) {
      // "N left" (a word that got away comes back, so a running "word N" would repeat)
      const left = v.runTotal ? `, ${Math.max(0, v.runTotal - (v.settled || 0))} left` : '';
      parts.push(`New word${left}. ${lc(v.pos)}, ${v.wordLength} letters.`);
    }
    for (const rv of v.reveals || []) {
      if (!rv.visible || rv.stage <= from) continue;
      if (rv.type === 'gloss' && v.gloss) parts.push(stop(`Meaning: ${lc(v.gloss)}`));
      else if (rv.type === 'sentence' && v.context) parts.push(stop(`Sentence: ${blanked(v.context)}`));
      else if (rv.type === 'root' && v.root) {
        const fam = [v.root.morpheme, ...(v.root.cousins || [])].filter(Boolean).map(lc).join(', ');
        if (fam) parts.push(stop(`Word family: ${fam}${v.root.meaning ? `, meaning ${lc(v.root.meaning)}` : ''}`));
      }
      else if (rv.type === 'firstLetter' && Array.isArray(v.slots) && v.slots[0] && v.slots[0].char) parts.push(`Starts with ${String(v.slots[0].char).toUpperCase()}.`);
    }
    if (parts.length) announce(parts.join(' '));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clueKey, v.phase]);

  // the verdict (a stamp per clear / miss), with the answer + its meaning on a miss
  const stampId = v.stamp ? v.stamp.id : 0;
  useEffect(() => {
    if (!stampId || stampId === r.current.stamp) return;
    r.current.stamp = stampId;
    const s = v.stamp;
    if (s.kind === 'miss') {
      const re = v.reEncode;
      announce(stop(`Missed. The word was ${re ? lc(re.word) : ''}${re && re.gloss ? `: ${lc(re.gloss)}` : ''}`));
    } else {
      announce(`${v.lastClearedWord ? `${lc(v.lastClearedWord)}. ` : ''}Correct!${s.kind === 'streak' ? ` Streak ${v.streak}.` : ''}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stampId]);

  // lives
  useEffect(() => {
    const before = r.current.lives;
    r.current.lives = typeof v.lives === 'number' ? v.lives : before;
    if (typeof before === 'number' && typeof v.lives === 'number' && v.lives < before && v.lives > 0) {
      announce(`${v.lives} ${v.lives === 1 ? 'life' : 'lives'} left.`);
    }
  }, [v.lives]);

  // the last call (the timed rushes' final stage): once per word
  const final = !!(v.hasWord && v.phase === 'playing' && v.atFinal && v.pace !== 'self');
  useEffect(() => {
    const was = r.current.final;
    r.current.final = final;
    if (final && !was) announce('Last call.');
  }, [final]);
}
