// skills.test.js — the ASCENSION SHOP (phase 2): INK from ascensions, permanent buys, one new skill a world, AUTO POWER
// on the menu return, OVERCHARGE ×3 XP for 15 s then a 90 s recharge. Season 2 on before anything loads.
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

const S = await import('../season.js');
await import('./install.js');
const SK = await import('./skills.js');
const X = await import('../xp.js');
const W = await import('../wins.js');
const STARS = await import('../stars.js');
const SHOP = await import('../shop.js');

const reset = () => { mem.clear(); SK.resetSkillsCache(); };

test('INK: an ascension pays 2 + the new ★ (A1 3, A2 4); nothing else does', () => {
  reset();
  assert.equal(SK.getInk(), 0);
  X.saveRebirths(10);
  const a = S.V3.hooks.ascend();
  assert.deepEqual([a.ok, a.stars, a.ink, SK.getInk()], [true, 1, 3, 3]);
  X.saveRebirths(15);
  assert.equal(S.V3.hooks.ascend().ink, 4);
  assert.equal(SK.getInk(), 7);
});

test('SHOP: a ★1 skill opens at ★1, costs INK, is permanent; later worlds stay chained; SOON cards cannot be bought', () => {
  reset();
  const auto = SK.SKILLS.find((s) => s.id === 'autoPower');
  const sling = SK.SKILLS.find((s) => s.id === 'slingshot');
  assert.equal(SK.skillState(auto, 0), 'locked');
  assert.equal(SK.skillState(auto, 1), 'poor');
  SK.grantInk(2);
  assert.equal(SK.skillState(auto, 1), 'buy');
  assert.deepEqual(SK.buySkill('autoPower', 1), { ok: true });
  assert.equal(SK.getInk(), 0);
  assert.equal(SK.skillState(auto, 1), 'owned');
  assert.equal(SK.buySkill('autoPower', 1).reason, 'owned', 'no double buy');
  assert.equal(SK.skillState(sling, 1), 'locked');
  SK.grantInk(9);
  assert.equal(SK.skillState(sling, 2), 'soon');
  assert.equal(SK.buySkill('slingshot', 2).ok, false);
  // one new skill per world: every world's picks sit on their own ★
  const byStar = {};
  for (const s of SK.SKILLS) byStar[s.star] = (byStar[s.star] || 0) + 1;
  assert.ok(Object.keys(byStar).length >= 3);
});

test('AUTO POWER: the menu return buys POWER while the wins last (and only for an owner)', () => {
  reset();
  W.saveWins(150 + 750 + 3750); // T0→1, 1→2, 2→3
  assert.equal(STARS.runAutomation({ buyKey: SHOP.buyKeyPower }).keys, 0, 'not owned: nothing bought');
  SK.grantInk(2);
  SK.buySkill('autoPower', 1);
  const r = STARS.runAutomation({ buyKey: SHOP.buyKeyPower });
  assert.equal(r.keys, 3);
  assert.equal(X.getKeyTier(), 3);
});

test('OVERCHARGE: owners only; ×3 XP for 15 s, then a 90 s recharge, then ready again', () => {
  reset();
  const t0 = 1_000_000;
  assert.equal(SK.startOvercharge(t0), false, 'not owned');
  SK.grantInk(3);
  SK.buySkill('overcharge', 1);
  const base = X.levelXpPerLetter(0, 0, 1, 0);
  assert.equal(SK.startOvercharge(t0), true);
  assert.deepEqual(SK.overchargeState(t0 + 1000), { phase: 'active', left: 14000 });
  assert.equal(SK.overchargeMult(t0 + 1000), 3);
  assert.equal(SK.startOvercharge(t0 + 2000), false, 'no re-fire while active');
  assert.equal(SK.overchargeState(t0 + 20_000).phase, 'cooldown');
  assert.equal(SK.overchargeMult(t0 + 20_000), 1);
  assert.equal(SK.overchargeState(t0 + 105_000).phase, 'ready');
  // the live XP rate carries it (the hooks read Date.now): clear the old timer, fire now, read now
  mem.delete('taw.s2.overcharge');
  SK.resetSkillsCache();
  assert.equal(SK.startOvercharge(), true);
  assert.equal(X.levelXpPerLetter(0, 0, 1, 0), base * 3);
});
