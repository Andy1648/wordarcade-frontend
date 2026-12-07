// numbersAudit.s2.test.js — NUMBERS AUDIT (Andy item 5), SEASON2 ON: "stats screen = BASE × each multiplier = TOTAL
// and the math must multiply out". For every state below, the v2 STATS chain (statChain over statBoard):
//   1. multiplies out AS DISPLAYED — the printed BASE × every printed chip lands on the printed TOTAL (to display
//      precision: chips print exact to 2 decimals below ×10,000);
//   2. multiplies out EXACTLY — BASE × every chip value = TOTAL;
//   3. TOTAL is what the game PAYS — perWordRateNow / letterXpNow, the real bank (bankWordWins) and the real MENU KEY
//      credit (xpPerInput — v4: the menu is the only XP source; a game letter, creditLetterXp, pays 0);
//   4. TOTAL is PROGRESSION FINAL's formula (v3/econ.js, claude/progression-FINAL.md):
//        XP / letter = 10 × 2.5^P × 2^R × (1 + ★) × MARK
//        WINS / word = 22 × len/5 × MODE × 2^R × (1 + ★) × MARK   (MODE: WB/Blitz 1 · RACE 1.5 · CHAIN 2 · SAT 3 · FUSE 1)
//      with MARK = FINAL's tier multiplier (COMMON 1.1 … LEGENDARY 2 … MYTHIC 3 … SECRET 5) × the INDEX it carries.
// States: R0/P0/★0, R3/P2/★0, R10/P5/★2 · no mark, +% WINS, +% XP, +BASE WINS, LEGENDARY, MYTHIC · every MODE.
// The flag is fixed at module load, so it is turned on BEFORE anything is imported (node --test: one process a file).
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
  clear: () => mem.clear(),
  key: (i) => [...mem.keys()][i] ?? null,
  get length() { return mem.size; },
};
globalThis.location = { search: '?season2=1' };

const { V3 } = await import('./season.js');
await import('./v3/install.js');
const { statBoard, statChain, boardMult } = await import('./statBoard.js');
const { perWordRateNow, bankWordWins, getWins, minWordsFor } = await import('./wins.js');
const { letterXpNow, creditLetterXp, resetLetterXp, markXpBoost } = await import('./letterXp.js');
const { roundWordXp, xpPerInput, keyTierCost } = await import('./xp.js');
const { ROLL_STATE_KEY } = await import('./markRolls.js');
const { MARKS_EQUIPPED_KEY } = await import('./marks.js');
const { indexMult, loadRollState, rollMarkById, substatsOf } = await import('./markRollsCore.js');
const { STARS_KEY } = await import('./v3/store.js');
const { formatStatRate, SUFFIXES } = await import('../format.js');
const E = V3.econ;

// payout key → gameData id (econ's MODE table) + FINAL's MODE multiplier, spelled out so a table drift fails here
const MODES = [
  ['wordBomb', 'word-bomb', 1],
  ['blitz', 'category-blitz', 1],
  ['wordRace', 'word-race', 1.5],
  ['chain', 'chain', 4], // Andy oct13: the locked modes pay for the lock
  ['satRush', 'sat-rush', 5],
  ['fuse', 'fuse', 6],
];
const STATES = [
  { p: 0, r: 0, s: 0 },
  { p: 2, r: 3, s: 0 },
  { p: 5, r: 10, s: 2 },
];
// GEAR POOL v2: the RARE floor's +% WINS / +% XP / +BASE WINS, and the one-mode WINS gears (DETONATOR — WORD BOMB, RARE;
// HEADMASTER — SAT RUSH, LEGENDARY), which must pay in their mode and nowhere else
const MARKS = [null, 'mk-smith', 'mk-scholar', 'mk-cyclone', 'mk-eclipse', 'mk-singularity', 'mk-detonator', 'mk-headmaster'];
const FINAL_TIER = { rare: 1.5, epic: 2.5, legendary: 5, mythic: 15, secret: 40 }; // GEAR OP 2 (Andy oct13)

function seed({ p, r, s }, mark) {
  mem.clear();
  resetLetterXp();
  localStorage.setItem('taw.keytier', String(p));
  localStorage.setItem('taw.rebirths', String(r));
  localStorage.setItem(STARS_KEY, String(s));
  if (mark) {
    localStorage.setItem(ROLL_STATE_KEY, JSON.stringify({ v: 2, starter: true, marks: { [mark]: { n: 1 } } }));
    localStorage.setItem(MARKS_EQUIPPED_KEY, mark);
  }
}
/** FINAL's MARK factors for the worn mark: { wins, xp, winsBase, xpBase } (the +N BASE stats are BASE addends). */
function finalMark(mark, mode = null) {
  const out = { wins: 1, xp: 1, winsBase: 0, xpBase: 0 };
  if (!mark) return out;
  const m = rollMarkById(mark);
  const f = FINAL_TIER[m.tier];
  if (m.stat.kind === 'winsPct') out.wins = f;
  // a one-mode WINS gear: 2× the tier's percent, in its own mode only
  if (mode && m.stat.kind === `${{ wordBomb: 'wb', blitz: 'blitz', satRush: 'sat', chain: 'chain', fuse: 'fuse', wordRace: 'race' }[mode]}WinsPct`) out.wins = 1 + 2 * (f - 1);
  if (m.stat.kind === 'xpPct') out.xp = f;
  if (m.stat.kind === 'baseWins') out.winsBase = 2 * (f - 1) * 10; // sized on BASE 10, ×2 (Andy oct11 BASE_WINS_SCALE)
  if (m.stat.kind === 'baseXp') out.xpBase = (f - 1) * 10;
  // gear card v4: the gear's substat rows add BASE WINS / BASE XP on top of the MAIN (★0 here — the seeds own one copy)
  for (const x of substatsOf(mark, null)) {
    if (x.kind === 'baseWins') out.winsBase += x.value;
    if (x.kind === 'baseXp') out.xpBase += x.value;
  }
  return out;
}
/** A printed number back to a value: "×1,024" → 1024, "67.6K" → 67,600 (formatNum's named suffixes). */
function shownNum(t) {
  const m = /^×?(-?[\d,]*\.?\d+)(.*)$/.exec(String(t));
  const i = m[2] ? SUFFIXES.indexOf(m[2]) : 0;
  assert.ok(i >= 0, `unknown suffix in ${t}`);
  return Number(m[1].replace(/,/g, '')) * 1000 ** i;
}
// A chip ≥ ×1M prints 3 sig. figs with a suffix ("×1.27M" — the late rebirths, ×5 from R5): ±0.5% per such chip.
const sfx = (c) => 0.002 + 0.005 * c.chips.filter((k) => k.mult >= 1e6).length;
const relClose = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * rel), `${msg}: ${a} vs ${b}`);

test('FINAL v2: BASE × every chip = TOTAL (exact AND as printed) = the payout = 10 × len/5 × MODE × 3^R × MARK', () => {
  let n = 0;
  for (const st of STATES) {
    for (const mark of MARKS) {
      for (const [key, id, modeX] of MODES) {
        seed(st, mark);
        const tag = `P${st.p} R${st.r} ★${st.s} ${mark || 'no mark'} ${key}`;
        const c = statChain(statBoard({ mode: key }).wins, { v3: V3, stars: st.s });
        // the chain names FINAL's factors, in FINAL's order
        const by = Object.fromEntries(c.chips.map((k) => [k.id, k.mult]));
        assert.equal(by.mode, modeX, `${tag}: MODE`);
        assert.equal(by.rebirth, E.rebirthMult(st.r), `${tag}: REBIRTH 3^R (×5 from R5)`);
        assert.equal(by.ascend, st.s > 0 ? 2 ** st.s : undefined, `${tag}: STARS ×2^★ once a ★ is earned (ascension, dec6)`);
        const fm = finalMark(mark, key);
        const idx = indexMult(loadRollState());
        assert.ok(Math.abs(by.mark - fm.wins) < 1e-9, `${tag}: MARK is FINAL's tier ×${fm.wins} (was ${by.mark})`);
        // 2. exact
        // one tenth (the payout grid, after roundWordXp's 12-significant-digit pass), not half of one — see the LIVE audit
        relClose(c.chips.reduce((p, k) => p * k.mult, c.base), c.total, 0.1 / Math.max(1, c.total) + 1e-12, `${tag} exact`);
        // 1. as printed (base and result through formatStatRate — StatsV2's — chips through boardMult)
        const shown = c.chips.reduce((p, k) => p * shownNum(boardMult(k.mult)), shownNum(formatStatRate(c.base)));
        relClose(shown, c.total, sfx(c) + 0.05 / c.total, `${tag} printed chips vs TOTAL`); // + the payout's tenth-of-a-win grid // chips print to 3 decimals (<×10) / 2 (<×10,000)
        relClose(shownNum(formatStatRate(c.total)), shown, sfx(c) + 0.004, `${tag} as printed`); // the printed TOTAL is 3 sig. figs from 10,000
        // 3. the payout
        assert.equal(c.total, perWordRateNow({ mode: key }).rate, `${tag}: TOTAL is the payout`);
        // 4. FINAL's formula (whole-XP grid: a word is whole tenths of a win)
        const final = E.winsPerWord({ length: 5, mode: id, rebirths: st.r, mark: fm.wins * idx, markBase: fm.winsBase }) * E.starMult(st.s);
        assert.equal(c.total, roundWordXp(final * 10) / 10, `${tag}: TOTAL is FINAL's formula`);
        // the REAL bank: three 5-letter words clear the gate and pay 3 × TOTAL (tenths carried)
        const before = getWins();
        const gate = minWordsFor(); // the rebirth-scaled gate (3 + 1 per 5 rebirths, Andy oct16)
        const paid = bankWordWins({ mode: key, prevWords: 0, nowWords: gate, wordLength: 5 });
        assert.equal(paid, Math.floor(roundWordXp(gate * c.total * 10) / 10), `${tag}: the bank paid ${gate} × TOTAL`);
        assert.equal(getWins() - before, paid);
        n += 1;
      }
    }
  }
  assert.equal(n, STATES.length * MARKS.length * MODES.length);
});

test('FINAL v3: XP / LETTER chain — BASE 1 × (10 + N)/10 × KEY 2^T × REBIRTH 3^R × MARK = TOTAL = what a letter credits', () => {
  let n = 0;
  for (const st of STATES) {
    for (const mark of MARKS) {
      seed(st, mark);
      const tag = `P${st.p} R${st.r} ★${st.s} ${mark || 'no mark'} XP`;
      const fm = finalMark(mark);
      const c = statChain(statBoard().xp, { v3: V3, stars: st.s, markBaseXp: fm.xpBase });
      const by = Object.fromEntries(c.chips.map((k) => [k.id, k.mult]));
      assert.equal(c.base, (10 + fm.xpBase) / 10, `${tag}: BASE (1, a +N BASE mark sized against 10)`);
      assert.equal(by.power, 2 ** st.p, `${tag}: KEY 2^T`);
      assert.equal(by.rebirth, E.rebirthMult(st.r), `${tag}: REBIRTH 3^R (×5 from R5)`);
      assert.equal(by.ascend, st.s > 0 ? 2 ** st.s : undefined, `${tag}: STARS ×2^★ once a ★ is earned`);
      assert.ok(Math.abs(by.mark - fm.xp) < 1e-9, `${tag}: MARK is FINAL's tier ×${fm.xp} (was ${by.mark})`);
      relClose(c.chips.reduce((p, k) => p * k.mult, c.base), c.total, 1e-9, `${tag} exact`);
      const shown = c.chips.reduce((p, k) => p * shownNum(boardMult(k.mult)), shownNum(formatStatRate(c.base)));
      relClose(shown, c.total, sfx(c), `${tag} printed chips vs TOTAL`); // chips print to 3 decimals (<×10) / 2 (<×10,000)
      relClose(shownNum(formatStatRate(c.total)), shown, sfx(c) + 0.004, `${tag} as printed`); // the printed TOTAL is 3 sig. figs from 10,000
      assert.equal(c.total, letterXpNow(), `${tag}: TOTAL is letterXpNow`);
      const idx = indexMult(loadRollState());
      const final = E.xpPerLetter({ power: st.p, rebirths: st.r, mark: fm.xp * idx, markBase: fm.xpBase }) * E.starMult(st.s);
      relClose(c.total, final, 1e-12, `${tag}: TOTAL is FINAL's formula`);
      // v4 "SIMPLE": a MENU key credits exactly TOTAL (the full rate, unrounded); a game letter credits nothing
      relClose(xpPerInput({ mode: 'menu', markMult: markXpBoost() }), c.total, 1e-12, `${tag}: one menu key credits TOTAL`);
      assert.equal(creditLetterXp(1, { mode: 'chain' }), null, `${tag}: a game letter pays 0 XP`);
      n += 1;
    }
  }
  assert.equal(n, STATES.length * MARKS.length);
});

test('FINAL mark tiers reach the rolled pool: LEGENDARY ×5, MYTHIC +280 BASE (+1,400% of BASE 10 ×2), SECRET ×40 (GEAR OP 2, Andy oct13)', () => {
  assert.equal(rollMarkById('mk-eclipse').stat.value, 400);
  assert.equal(rollMarkById('mk-singularity').stat.value, 280);
  assert.equal(rollMarkById('mk-origin').stat.value, 3900);
});

// The menu's rate line and the rail's UPGRADES tile at the very start (T0 R0, nothing worn): "+1 XP / KEY" (v4: one
// number — games pay wins only), and the UPGRADES tile prints the T1 price (150 wins).
test('v4 at T0 R0: a menu key pays +1 XP, a game letter 0; POWER doubles it at once (T1 = 2, T2 = 4); UPGRADES shows 150', () => {
  localStorage.clear();
  assert.equal(xpPerInput({ mode: 'menu' }), 1, '+1 XP / KEY');
  assert.equal(letterXpNow(), 1, 'the rate line reads letterXpNow: +1');
  resetLetterXp();
  assert.equal(creditLetterXp(1, { mode: 'chain' }), null, 'a game letter credits nothing');
  assert.equal(keyTierCost(0), 150, 'UPGRADES: the T1 price');
  assert.deepEqual([1, 2, 3].map((t) => keyTierCost(t)), [750, 3750, 18750]);
  // no ×0.2 share, no rounding, no floor: every POWER tier shows on the very next key
  for (const [t, xp] of [[1, 2], [2, 4], [3, 8]]) {
    localStorage.setItem('taw.keytier', String(t));
    assert.equal(xpPerInput({ mode: 'menu' }), xp, `T${t} = ${xp} a key`);
  }
  localStorage.setItem('taw.rebirths', '2');
  assert.equal(xpPerInput({ mode: 'menu' }), 8 * 9, 'T3 R2 = 2^3 × 3^2 a key');
  localStorage.clear();
});

// GEAR POOL v2 (Andy oct9: "every number shown matches what actually pays"): in SEASON 2, every gear's printed MAIN
// stat — at ★0, ★2 and ★5 SHINY — is the number the payout path uses: the real per-word WINS in its mode, the real
// XP per key, the BASE addend (season 2 prints a +N BASE XP as its N/10 share of the 1 XP base), luck, OVERDRIVE, crit.
test('GEAR POOL v2: every gear prints exactly what it pays (season 2 values, ★ pips, shiny)', async () => {
  const MR = await import('./markRolls.js');
  const subSum = (id, s, kind) => substatsOf(id, s).filter((x) => x.kind === kind).reduce((a, x) => a + x.value, 0);
  const raw = (t) => { if (/^EVERY KEY/.test(t)) return 1; const m = /^(?:EVERY )?[+×]?([\d,]*\.?\d+)(K?)/.exec(t); return Number(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1); }; // "+11.2K%"
  // oct12: a multiplier stat prints as its percent ("+50% WINS" = ×1.5); "+100% CRIT POWER" = +1 power
  const num = (t) => (/% (WINS|XP|ROLL LUCK)/.test(t) ? 1 + raw(t) / 100 : /% CRIT POWER/.test(t) ? raw(t) / 100 : raw(t));
  for (const m of MR.ROLL_MARKS) {
    const per = MR.DUPES_PER_PIP[m.tier];
    for (const [n, shiny] of [[1, false], [1 + 2 * per, false], [1 + 5 * per, true]]) {
      seed({ p: 0, r: 0, s: 0 }, m.id);
      const st = JSON.parse(localStorage.getItem(ROLL_STATE_KEY));
      st.marks[m.id] = shiny ? { n, shiny: true } : { n };
      localStorage.setItem(ROLL_STATE_KEY, JSON.stringify(st));
      const s = loadRollState();
      const text = MR.mainTag(m.id, s);
      const v = num(text);
      const ix = indexMult(s);
      const k = m.stat.kind;
      const tag = `${m.id} ★n${n}${shiny ? ' shiny' : ''} "${text}"`;
      const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${tag}: pays ${a}, prints ${b}`);
      if (k === 'winsPct') near(MR.markWinsMult() / ix, v);
      else if (k === 'xpPct') near(MR.markXpMult() / ix, v);
      else if (k === 'baseWins') near(MR.markBaseWins() - subSum(m.id, s, 'baseWins'), v);
      else if (k === 'baseXp') near(MR.markBaseXp() / 10, v);
      else if (k === 'luckPct') near(1 + MR.markLuck() - subSum(m.id, s, 'luckPct') / 100, v);
      else if (k === 'gemsPct') near(MR.markGemsPct() - subSum(m.id, s, 'gemsPct'), v);
      else if (k === 'overdriveSec') near(MR.markOverdriveSec(), v);
      else if (k === 'critRatePct') near(MR.critTotals().rawRate, 0.01 + MR.critStatsOf(m.id, s).rate + v / 100);
      else if (k === 'critPower') near(MR.critTotals().power, 2 + MR.critStatsOf(m.id, s).power + v);
      else if (k === 'critEvery') assert.equal(MR.critTotals().every, v, tag);
      // GEAR EXPANSION (oct21): the conditional mains (6+ letter words / a win streak / game-word XP) pay through their own
      // readers; HOT HAND pays WINS only on a streak (none here)
      else if (k === 'longWinsPct') near(1 + MR.markLongWinsPct() / 100, v);
      else if (k === 'gameXpPct') near(1 + MR.markGameXpPct() / 100, v);
      else if (k === 'streakWinsPct') near(MR.markWinsMult() / ix, 1);
      else {
        const mode = MR.modeOfKind(k);
        near(MR.markWinsMult({ mode }) / ix, v);
        // and the real per-word payout in that mode is exactly ×v the same word with nothing worn
        const worn = perWordRateNow({ mode }).rate;
        localStorage.removeItem(MARKS_EQUIPPED_KEY);
        const bare = perWordRateNow({ mode }).rate;
        const subBase = (10 + subSum(m.id, s, 'baseWins')) / 10; // its substat +N BASE WINS rides the worn word too
        assert.ok(Math.abs(worn / subBase / bare - v) < 0.01 * v, `${tag}: ${mode} word ${worn} vs ${bare} (the INDEX rides on both)`);
      }
    }
  }
  localStorage.clear();
});
