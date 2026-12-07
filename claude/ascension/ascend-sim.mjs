#!/usr/bin/env node
// ascend-sim.mjs — ASCENSION climb times (Andy nov13 v2 + dec6 "build it"): how long each ascension's climb takes
// for a ×M-per-★ multiplier, on the shipped season-2 econ formulas (src/progress/v3/econ.js: the level curve, the
// rebirth gate 15 + 18·R, rebirthMult ×3/×4/×15, POWER 150 × 5^T doubling XP) and the median player of the CI sim
// (claude/econ-oct2/final-sim.mjs: 14 game words/min for 70% of the time, 60 menu keys/min, ×1 mode, no gear, no quests).
//
// Model, per 1-minute step: menu XP = 60 keys × xpPerLetter(T, R) × M^★; game XP = 14 × 0.7 × 5.5 letters × 0.2 keys
// (GAME_WORD_XP_SHARE) at the same rate; wins = 14 × 0.7 × winsPerWord(5.5, R) × M^★. POWER is bought greedily; a rebirth
// fires the moment the level reaches the gate, ≤ 12 an hour (the server pace). The bot ascends the moment R reaches
// 10 + 5 × ★. ASCENSION resets level, R, POWER and wins; ★ + 1.
//   node claude/ascension/ascend-sim.mjs                 # M = 1.5 / 2 / 3, ten ascensions, the median
//   node claude/ascension/ascend-sim.mjs --mult=2 --ascensions=12 --speed=2   # a player 2× the median
import { xpPerLetter, winsPerWord, rebirthGate, powerCost, CURVE_BASE, CURVE_GROWTH } from '../../src/progress/v3/econ.js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = a.match(/^--([^=]+)(?:=(.*))?$/); return m ? [m[1], m[2] ?? true] : [a, true]; }));
const MULTS = args.mult ? String(args.mult).split(',').map(Number) : [1.5, 2, 3];
const ASCENSIONS = Number(args.ascensions) || 10;
const SPEED = Number(args.speed) || 1; // × the median's words and keys
const BONUS = args.bonus === 'on'; // surplus rebirths → starting POWER (the bot ascends late by args.late rebirths)
const LATE = Number(args.late) || 0; // ascend this many rebirths past the gate (A1 only)
const WPM = 14 * SPEED, GAME = 0.7, KEYS = 60 * SPEED, LEN = 5.5, GAME_XP_SHARE = 0.2, PACE = 12;

// XP to climb from level 1 to level L: Σ need(n), n = 1 … L−1 (need(n) = 100 × 1.15^(n−1))
const xpTo = (L) => (CURVE_BASE * (Math.pow(CURVE_GROWTH, L - 1) - 1)) / (CURVE_GROWTH - 1);

function climb(M) {
  let star = 0, R = 0, T = 0, wins = 0, xp = 0, min = 0, startMin = 0, paceWindow = [];
  const out = [];
  while (star < ASCENSIONS && min < 60 * 24 * 365) {
    const sm = Math.pow(M, star);
    const perKey = xpPerLetter({ power: T, rebirths: R }) * sm;
    xp += perKey * (KEYS + WPM * GAME * LEN * GAME_XP_SHARE);
    wins += WPM * GAME * winsPerWord({ length: LEN, mode: 1, rebirths: R }) * sm;
    for (let g = 0; g < 400 && wins >= powerCost(T); g++) { wins -= powerCost(T); T++; }
    min++;
    paceWindow = paceWindow.filter((t) => t > min - 60);
    while (xp >= xpTo(rebirthGate(R)) && paceWindow.length < PACE) { R++; xp = 0; paceWindow.push(min); }
    if (R >= 10 + 5 * star + (star === 0 ? LATE : 0)) {
      out.push({ star: star + 1, gate: 10 + 5 * star, hours: (min - startMin) / 60, total: min / 60, powerAtAscend: T });
      const surplus = R - (10 + 5 * star);
      star++; R = BONUS ? Math.min(5, Math.floor(surplus / 3)) : 0; T = 0; wins = 0; xp = 0; startMin = min; paceWindow = [];
    }
  }
  return out;
}

for (const M of MULTS) {
  const rows = climb(M);
  console.log(`\n×${M} per ★ (speed ×${SPEED}${BONUS ? `, ascend ${LATE} late + bonus` : ''})`);
  let prev = null;
  for (const r of rows) {
    const back = prev ? '' : '';
    console.log(`  A${r.star} (gate R${r.gate}): ${r.hours.toFixed(1)} h  · total ${r.total.toFixed(1)} h${prev ? ` · ×${(r.hours / prev.hours).toFixed(2)} the last climb` : ''}${back}`);
    prev = r;
  }
}
