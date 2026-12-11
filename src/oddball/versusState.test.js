import test from 'node:test';
import assert from 'node:assert/strict';
import { oddReducer, ranked, ordinal, bonkedWith, nameList, versusShareText } from './versusState.js';

const run = (frames, s = null, now = 1000) => frames.reduce((st, [type, payload]) => oddReducer(st, { frame: { type, payload }, now }), s);
const START = ['odd_start', { players: [{ id: 'a', name: 'A', m: 0 }, { id: 'b', name: 'B', m: 0 }], of: 6, serverNow: 5000, goAt: 8000 }];
const ROUND = ['odd_round', { round: 1, of: 6, prompt: 'FRUITS', ask: 'FRUIT', startsAt: 11000, endsAt: 31000, serverNow: 8000 }];

test('a whole round, every frame landing in one tick, ends up where the server says', () => {
  const s = run([
    START, ROUND,
    ['odd_result', { accepted: true, kind: 'lock', answer: 'kiwi', points: 60 }],
    ['odd_result', { accepted: false, kind: 'bounce', reason: 'already_used' }],
    ['odd_locked', { ids: ['a'], total: 2 }],
    ['odd_launch', { round: 1, shots: [{ id: 'a', answer: 'kiwi', points: 60, gain: 600 }, { id: 'b', answer: null, points: 0, gain: 0 }] }],
    ['odd_bounce', { id: 'a', answer: 'plum', gain: 100 }],
    ['odd_land', { round: 1, over: false, deep: 'ugli', nextInMs: 8000, players: [{ id: 'a', m: 700 }, { id: 'b', m: 0 }] }],
    ['odd_ready', { ids: ['b'], total: 2 }],
  ]);
  assert.equal(s.status, 'landed');
  assert.deepEqual(s.results.map((r) => [r.seq, r.accepted, r.prompt]), [[1, true, 'FRUITS'], [2, false, 'FRUITS']]); // none lost
  assert.equal(s.bounces.a.answer, 'plum');
  assert.deepEqual(s.players.map((p) => [p.name, p.m]), [['A', 700], ['B', 0]]);
  assert.equal(s.nextAt, 9000);
});

test('server times become local times', () => {
  const s = run([START, ROUND]); // at local 1000 the server says 8000
  assert.equal(s.startsAt, 4000);
  assert.equal(s.endsAt, 24000);
});

test('a new round clears the old one; a new game clears everything; frames from an unseen game are ignored', () => {
  const s = run([START, ROUND, ['odd_launch', { shots: [] }], ['odd_bounce', { id: 'a' }], ['odd_round', { ...ROUND[1], round: 2 }]]);
  assert.deepEqual([s.status, s.round, s.shots, s.bounces], ['aim', 2, null, {}]);
  assert.equal(run([START], s).round, 0);
  assert.equal(run([ROUND]), null);
});

test('chat works in the lobby, before any game; the same line twice is two messages', () => {
  const s = run([['odd_chat', { id: 'a', line: 1 }], ['odd_chat', { id: 'a', line: 1 }]]);
  assert.deepEqual(s.chat, { id: 'a', line: 1, seq: 2 });
  assert.equal(run([ROUND], s).status, 'lobby');
});

test('ranking, bonks and the words around them', () => {
  assert.deepEqual(ranked([{ id: 'a', m: 5 }, { id: 'b', m: 9 }, { id: 'c', m: 5 }]).map((x) => [x.id, x.place]), [['b', 1], ['a', 2], ['c', 2]]);
  assert.deepEqual([1, 2, 3, 4, 11].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th']);
  const shots = [{ id: 'a', answer: 'x', bonk: true }, { id: 'b', answer: 'x', bonk: true }, { id: 'c', answer: 'y' }];
  assert.deepEqual(bonkedWith(shots, 'a'), ['b']);
  assert.deepEqual(bonkedWith(shots, 'c'), []);
  assert.equal(nameList(['A', 'B']), 'A and B');
  assert.equal(nameList(['A', 'B', 'C']), '3 players');
  assert.match(versusShareText({ m: 4120, place: 1, count: 4 }), /4,120 m and came 1st of 4/);
});
