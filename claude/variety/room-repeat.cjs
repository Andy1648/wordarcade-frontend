// Repeat rate across a SESSION of games in one room, per server mode (Andy nov4 "more combo variety"). Drives the backend's real
// pickers. MEM=none | last (what shipped nov4: the previous game only, and lost on a lobby rematch) | roll (dec6: a rolling
// room memory). node claude/variety/room-repeat.cjs <backend dir> [games=10]
const path = require('path');
const B = process.argv[2], GAMES = +(process.argv[3] || 10), SESSIONS = 300, MEM = process.env.MEM || 'roll';
const WB = require(path.join(B, 'gameLogic.js')), CB = require(path.join(B, 'categoryBlitzLogic.js')), MN = require(path.join(B, 'miner.js'));
let roll; try { roll = require(path.join(B, 'roomMemory.js')); } catch { roll = null; }
const players = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const modes = {
  'word-bomb': { cap: roll && roll.RECENT_CAP['word-bomb'], game(carry) {
    const g = WB.createGame(players, 'medium'); if (carry) WB.applyRecentCombos(g, carry);
    const L = pick([12, 18, 22, 25, 30, 35, 40]); const out = [g.currentCombo];
    for (let t = 1; t < L; t++) { g.currentCombo = WB.nextCombo(g, t); out.push(g.currentCombo); }
    return { shown: out, used: [...g.usedCombos] };
  } },
  'category-blitz': { cap: roll && roll.RECENT_CAP['category-blitz'], game(carry) {
    const g = CB.createGame(players, 'medium', false, null, null, pick([3, 3, 3, 5, 10])); if (carry) CB.applyRecentCategories(g, carry);
    const out = [g.currentCategory];
    for (let r = 1; r < g.rounds; r++) { const c = CB.pickRandomCategory(g.usedCategories, g.selectedPacks, g.rounds, g.recentCategories || null); g.usedCategories.add(c); out.push(c); }
    return { shown: out, used: [...g.usedCategories] };
  } },
  miner: { cap: roll && roll.RECENT_CAP.miner, game(carry) {
    const g = MN.createGame(players); if (carry) for (const p of carry) g.used.add(p);
    const L = pick([8, 10, 12, 15, 20]); const out = [];
    for (let r = 0; r < L; r++) { const p = MN.pickPrompt(g.used); g.used.add(p); out.push(p); }
    return { shown: out, used: out };
  } },
};
for (const [name, m] of Object.entries(modes)) {
  let seen = 0, open = 0, n = 0;
  for (let s = 0; s < SESSIONS; s++) {
    const session = new Set(); let carry = null;
    for (let g = 0; g < GAMES; g++) {
      const lobbyRematch = Math.random() < 0.5; // half the rematches go back through the lobby (resetGame)
      const { shown, used } = m.game(carry);
      if (g > 0) { seen += shown.filter((c) => session.has(c)).length / shown.length; open += session.has(shown[0]) ? 1 : 0; n++; }
      shown.forEach((c) => session.add(c));
      if (MEM === 'none') carry = null;
      else if (MEM === 'last') carry = lobbyRematch ? null : used;
      else carry = roll.rollRecent(carry, used, m.cap);
    }
  }
  console.log(`${name.padEnd(15)} MEM=${MEM}  seen-before ${(100 * seen / n).toFixed(1)}%   first prompt seen-before ${(100 * open / n).toFixed(1)}%`);
}
