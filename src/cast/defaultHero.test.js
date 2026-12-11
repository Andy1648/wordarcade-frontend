// defaultHero.test.js — dec10 (Andy: "we should have a default avatar - like the black standard one. i dont like how
// everyones got avatars and its unearned"). BOMB is what you wear until you pick a hero and what any player without a
// known hero shows; RIOT / HYPE / BRAWL cost 750 gems now, and a save from before the change keeps all three.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ALL_HEROES, BOMB, CAST, CAST_BEATS, CAST_IDLE, HERO_PRICE, castFor, castSrc, hasPose, ownsHero, ownedHeroes, readMain, writeMain } from './cast.js';
import { buyHero } from './heroShop.js';
import { keepStarters, STARTERS, STARTER_STAMP } from './starterOwners.js';
import { mainFaceSrc, titleHeroSrc, isHeroId } from './mainFace.js';
import { HEAD_BOX } from './faceBox.js';
import { unseenHeroes, peekUnseen } from './heroSeen.js';
import { bumpHeroWin, heroWins } from './heroWins.js';
import { exportSave, importSave } from '../save/saveBackup.js';
import * as G from '../progress/gems.js';

function storage(seed) {
  const map = new Map(Object.entries(seed || {}));
  return { map, getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), key: (i) => [...map.keys()][i] ?? null, get length() { return map.size; } };
}
function withSave(seed, fn) {
  const saved = globalThis.localStorage;
  const st = storage(seed);
  globalThis.localStorage = st;
  try { return fn(st.map, st); } finally { if (saved === undefined) delete globalThis.localStorage; else globalThis.localStorage = saved; }
}
const gems = (bal) => JSON.stringify({ v: 1, bal, peak: 1, streak: 0, mig: 1 });

test('BOMB: free, common, painted in all three poses, with its own beat, idle and head box', () => {
  assert.equal(BOMB.name, 'BOMB');
  assert.ok(!BOMB.price && !BOMB.elite && !BOMB.gold && !BOMB.legend && !BOMB.chase);
  assert.ok(!CAST.includes(BOMB), 'not a seat-colour crew member');
  for (const pose of ['hero', 'win', 'ko']) {
    assert.ok(hasPose('bomb', pose));
    assert.ok(fs.existsSync(new URL(`../../public${castSrc('bomb', pose)}`, import.meta.url)), pose);
  }
  for (const table of [CAST_BEATS, CAST_IDLE]) {
    assert.ok(table.bomb);
    for (const [id, b] of Object.entries(table)) if (id !== 'bomb') assert.notDeepEqual(b, table.bomb, id);
  }
  assert.ok(HEAD_BOX.bomb);
});

test('a brand-new save wears BOMB and owns nothing else', () => withSave({}, (map) => {
  assert.equal(readMain(), 'bomb');
  assert.deepEqual(ownedHeroes(), []);
  assert.deepEqual(ALL_HEROES.filter((h) => ownsHero(h.id)).map((h) => h.id), ['bomb']);
  assert.equal(mainFaceSrc(), '/cast/bomb-hero.webp');
  assert.equal(titleHeroSrc(), '/cast/bomb-title.webp');
  assert.ok(isHeroId('bomb'));
  assert.equal(map.get(STARTER_STAMP), '1');
}));

test('a player with no known hero is BOMB, never a hero they did not get', () => withSave({ 'taw.main': 'hype' }, () => {
  for (let i = 0; i < 200; i++) assert.equal(castFor(`p${i}`).id, 'bomb');
  assert.equal(castFor().id, 'bomb');
  assert.equal(castFor('me', true).id, 'hype', 'you still wear your own pick');
  assert.equal(castSrc('someone-new'), '/cast/bomb-hero.webp');
  assert.equal(mainFaceSrc('someone-new'), '/cast/bomb-hero.webp');
}));

test('a save from before that never picked a hero: shows BOMB, still owns RIOT / HYPE / BRAWL', () => {
  // each of these alone is a played save
  for (const seed of [{ 'taw.gems': gems(40) }, { 'taw.xp': '{"lv":4,"f":0}' }, { 'taw.s2.xp': '1' }, { 'taw.s2.heroes.gf3': '1' }]) {
    withSave(seed, () => {
      assert.equal(readMain(), 'bomb');
      for (const id of STARTERS) assert.equal(ownsHero(id), true, `${JSON.stringify(seed)} keeps ${id}`);
      assert.equal(ownsHero('glitch'), false);
    });
  }
});

test('a save that picked one keeps wearing it, and keeps what it had bought', () => withSave({ 'taw.main': 'brawl', 'taw.s2.heroes': '["mecha"]' }, () => {
  assert.equal(readMain(), 'brawl');
  assert.deepEqual([...ownedHeroes()].sort(), ['brawl', 'hype', 'mecha', 'riot']);
}));

test('the hand-over runs once: a new save that plays on never gets them free', () => withSave({}, (map) => {
  keepStarters(); // boot, before anything else is written
  map.set('taw.gems', gems(10));
  map.set('taw.s2.xp', '500');
  keepStarters(); // the next visit
  for (const id of STARTERS) assert.equal(ownsHero(id), false, id);
  writeMain('riot'); // a hand-edited pick
  assert.equal(readMain(), 'bomb');
}));

test('a progress reset (settings + board name left) starts over like a new save', () => withSave({ 'taw.lb.name': 'GLOWWORM', 'taw.reduceMotion': '1' }, () => {
  assert.equal(ownsHero('riot'), false);
}));

test('RIOT / HYPE / BRAWL are the cheapest heroes: 750 gems, bought and worn', () => withSave({ [STARTER_STAMP]: '1', [G.GEMS_KEY]: gems(800) }, () => {
  for (const id of STARTERS) assert.equal(HERO_PRICE[id], 750);
  assert.equal(Math.min(...Object.values(HERO_PRICE)), 750);
  assert.deepEqual(buyHero('riot'), { ok: true });
  assert.equal(G.getGems(), 50);
  assert.equal(readMain(), 'riot');
  assert.deepEqual(buyHero('hype'), { ok: false, reason: 'unaffordable' });
  assert.deepEqual(buyHero('bomb'), { ok: true }, 'back to BOMB any time, free');
  assert.equal(readMain(), 'bomb');
  assert.equal(G.getGems(), 50);
}));

test('an older save restored onto a new browser keeps all three after the reload', () => {
  const code = exportSave(storage({ 'taw.main': 'hype', 'taw.gems': gems(5), 'taw.s2.xp': '900' }));
  withSave({ [STARTER_STAMP]: '1', 'taw.gems': gems(0) }, (map, st) => {
    const r = importSave(code, st);
    assert.equal(r.ok, true, JSON.stringify(r));
    keepStarters(); // the reload's boot
    assert.equal(readMain(), 'hype');
    for (const id of STARTERS) assert.equal(ownsHero(id), true, id);
  });
});

test('BOMB is never a NEW HERO reveal, and wins with no pick count for BOMB', () => withSave({ 'taw.gems': gems(5), 'taw.s2.heroes.seen': JSON.stringify(STARTERS) }, () => {
  assert.deepEqual(peekUnseen(), []);
  assert.deepEqual(unseenHeroes(), []);
  bumpHeroWin();
  assert.equal(heroWins('bomb'), 1);
  assert.equal(heroWins('riot'), 0);
}));
