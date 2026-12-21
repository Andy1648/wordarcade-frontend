// languageRun.test.js — THE LANGUAGE RUN (dec20, Andy: "a wrong answer never ends the run"): the language rushes have no
// lives. A miss snaps the streak and the word comes back; the run ends when every word is settled — never early.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSatRushEngine } from './engine.js';
import { RUSH_RUN, RUSH_LOOP, RUSH_LANGS, RUSH_LANG_ORDER } from './rushLang.js';
import { generateSuspects } from './suspects.js';
import { saveIfBest } from './bestLane.js';

const IDENTITY_RNG = () => 0.9999999;
const row = (word) => ({ word, pos: 'n', tier: 1, gloss: `def ${word}`, context: 'a ___ b', root: null, alts: [] });
const WORDS = Array.from({ length: 20 }, (_, i) => row(`w${i}`));

function run(config) {
  return createSatRushEngine({ words: WORDS, queue: WORDS, rng: IDENTITY_RNG, config: { revenantOffset: 3, requeueShaky: true, ...config } });
}

test('RUSH_RUN: no lives, a capped number of returns', () => {
  assert.equal(RUSH_RUN.lives, Infinity);
  assert.ok(Number.isInteger(RUSH_RUN.missReturns) && RUSH_RUN.missReturns >= 1);
});

test('the 75% student (every 4th answer wrong) reaches every word and the run COMPLETES', () => {
  const e = run({ lives: RUSH_RUN.lives, maxMissReturns: RUSH_RUN.missReturns });
  const seen = new Set();
  let n = 0;
  let cur;
  while ((cur = e.nextWord())) {
    seen.add(cur.word);
    n += 1;
    if (n % 4 === 0) {
      const m = e.miss();
      assert.equal(m.gameOver, false, 'a miss never ends the run');
      assert.equal(e.getState().currentStreak, 0, 'a miss snaps the streak');
    } else e.submitCorrect({ revealed: 0 });
    assert.ok(n < 200, 'the run ends');
  }
  assert.equal(seen.size, 20, 'no word is "never reached"');
  assert.equal(e.results().complete, true);
});

test('a student who misses everything still finishes: each word stops coming back after its returns', () => {
  const e = run({ lives: RUSH_RUN.lives, maxMissReturns: RUSH_RUN.missReturns });
  let n = 0;
  while (e.nextWord()) {
    e.miss();
    n += 1;
    assert.ok(n <= 20 * (RUSH_RUN.missReturns + 1), 'bounded');
  }
  assert.equal(n, 20 * (RUSH_RUN.missReturns + 1));
  assert.equal(e.results().complete, true);
});

test('the same words learned in FEWER tries is a new record; a tie in the same tries is not', () => {
  const mem = new Map();
  globalThis.window = { localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) } };
  const log = (oks) => oks.map((ok) => ({ ok }));
  assert.equal(saveIfBest('it', 'lineup', 3, log([true, false, true, false, true])).isNew, true);
  assert.equal(saveIfBest('it', 'lineup', 3, log([true, false, true, false, true])).isNew, false, 'a tie keeps the record');
  assert.deepEqual(saveIfBest('it', 'lineup', 3, log([true, false, true, true])), { isNew: true, beat: true }, 'fewer tries beats it');
});

test('every language says the results in its own words (no English leak, one "to review" count)', () => {
  for (const id of RUSH_LANG_ORDER) {
    const R = RUSH_LANGS[id].menu.results;
    assert.equal(typeof R.of(20), 'string', id);
    assert.ok(R.replay(6).includes('6'), `${id} replay names the count`);
    assert.ok(R.goal && R.goal.label && R.goal.first(20).includes('20') && R.goal.today(14).includes('14') && R.goal.up('X').includes('X') && R.goal.top, `${id} goal`);
    assert.ok(R.keep && R.missedN(3).includes('3'), `${id} keep-missing`);
    const B = RUSH_LANGS[id].menu.board;
    assert.ok(B && B.hint && B.show && B.cont && B.second && B.streak && B.words && B.home && B.back(2).includes('2'), `${id} board words`);
    assert.notEqual(RUSH_LANGS[id].englishToggle, 'in English', `${id} toggle is in the language`);
  }
});

test('THE ONE-SECOND LOOP: 4 choices in QUIZ and STUDY FIRST, the answer always among them', () => {
  assert.equal(RUSH_LOOP.choices, 4);
  assert.ok(RUSH_LOOP.nextMs <= 500 && RUSH_LOOP.missMs >= 1000);
  const pool = Array.from({ length: 30 }, (_, i) => ({ ...row('abcd'.replace(/./g, (c, j) => String.fromCharCode(97 + ((i * 7 + j * 3) % 26)))), pos: 'n' }));
  const answer = { ...row('mnop'), pos: 'n' };
  for (let k = 0; k < 20; k += 1) {
    const s = generateSuspects({ answer, pool, size: RUSH_LOOP.choices, plausible: true, rng: Math.random });
    assert.equal(s.lineup.length, 4);
    assert.equal(s.lineup.filter((x) => x.isAnswer).length, 1);
    assert.equal(s.lineup.filter((x) => x.eliminatedAtStage == null).length, 2, 'the answer and one survivor stand to the end');
  }
  // SAT keeps its six
  assert.equal(generateSuspects({ answer, pool }).lineup.length, 6);
  for (const mode of ['lineup', 'briefing']) {
    const e = createSatRushEngine({ words: [...pool, answer], queue: [answer], config: { mode, choices: true, lineupSize: 4, briefingChoices: 4, plausibleDistractors: true } });
    const w = e.nextWord();
    const n = w.choices ? w.choices.choices.length : w.suspects.lineup.length;
    assert.equal(n, 4, mode);
  }
});
