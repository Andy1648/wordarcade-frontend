import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POOL, QUESTS_KEY, dayKey } from './quests.js';
import { questModeOf, questsMayTick } from './questsMayTick.js';

const NOW = new Date('2026-11-11T15:00:00').getTime();
const board = (over = {}) => JSON.stringify({ v: 1, day: dayKey(NOW), picks: ['q-wb-words', 'q-ch-links', 'q-sat-caps'], wpick: 'w-games25', done: [], ...over });

test('the id → mode rule matches every quest in the pool (questsMayTick never imports the pool)', () => {
  for (const q of POOL) assert.equal(questModeOf(q.id), q.mode, q.id);
  assert.equal(QUESTS_KEY, 'taw.quests');
});

test('a weekly (always ANY) or an ANY daily can tick in every mode', () => {
  assert.equal(questsMayTick('blitz', NOW, board()), true); // the weekly
  assert.equal(questsMayTick('blitz', NOW, board({ done: ['w-games25'], picks: ['q-games3', 'q-wb-win', 'q-sat-caps'] })), true);
});

test('only finished or other-mode quests left: nothing can tick here', () => {
  assert.equal(questsMayTick('blitz', NOW, board({ done: ['w-games25'] })), false);
  assert.equal(questsMayTick('wb', NOW, board({ done: ['w-games25'] })), true);
  assert.equal(questsMayTick('wb', NOW, board({ done: ['w-games25', 'q-wb-words'] })), false);
});

test('no board yet, a new day or an unreadable save: a fresh deal is coming → true', () => {
  assert.equal(questsMayTick('blitz', NOW, null), true);
  assert.equal(questsMayTick('blitz', NOW, board({ day: '2026-11-10', done: ['w-games25'] })), true);
  assert.equal(questsMayTick('blitz', NOW, '{nope'), true);
});
