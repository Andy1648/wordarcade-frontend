import test from 'node:test';
import assert from 'node:assert/strict';
import { climbPushDue, installClimbPush, CLIMB_GAP_MS, REBIRTH_GAP_MS, CLIMB_CHECK_MS, HIDE_GAP_MS } from './climbPush.js';

const last = { at: 1000, level: 1, rebirths: 78 };

test('the gaps: 120 s for a climb, 15 s for the first push after a rebirth', () => {
  assert.equal(CLIMB_GAP_MS, 120000);
  assert.equal(REBIRTH_GAP_MS, 15000);
});
test('due: a level change after the 120 s gap', () => {
  assert.equal(climbPushDue({ now: 1000 + CLIMB_GAP_MS, cur: { level: 40, rebirths: 78 }, last }), true);
});
test('not due inside the gap, however much changed', () => {
  assert.equal(climbPushDue({ now: 1000 + CLIMB_GAP_MS - 1, cur: { level: 400, rebirths: 78 }, last }), false);
});
test('not due when nothing changed, however long ago', () => {
  assert.equal(climbPushDue({ now: 1e12, cur: { level: 1, rebirths: 78 }, last }), false);
});
test('a rebirth alone counts as a change, and only waits 15 s', () => {
  assert.equal(climbPushDue({ now: 1e9, cur: { level: 1, rebirths: 79 }, last }), true);
  assert.equal(climbPushDue({ now: 1000 + REBIRTH_GAP_MS - 1, cur: { level: 30, rebirths: 79 }, last }), false);
  assert.equal(climbPushDue({ now: 1000 + REBIRTH_GAP_MS, cur: { level: 30, rebirths: 79 }, last }), true);
});
test('dec17: a rebirth long after the last push still waits 15 s from when it was first seen', () => {
  assert.equal(climbPushDue({ now: 1e6, cur: { level: 1, rebirths: 79 }, last, rebornAt: 1e6 }), false);
  assert.equal(climbPushDue({ now: 1e6 + REBIRTH_GAP_MS - 1, cur: { level: 9, rebirths: 79 }, last, rebornAt: 1e6 }), false);
  assert.equal(climbPushDue({ now: 1e6 + REBIRTH_GAP_MS, cur: { level: 9, rebirths: 79 }, last, rebornAt: 1e6 }), true);
  // a push later than the sighting still counts from the push (the DB throttle)
  assert.equal(climbPushDue({ now: 1000 + REBIRTH_GAP_MS - 1, cur: { level: 9, rebirths: 79 }, last, rebornAt: 0 }), false);
});
test('never from a hidden tab, never before the first answered push', () => {
  assert.equal(climbPushDue({ now: 1e9, cur: { level: 9, rebirths: 78 }, last, hidden: true }), false);
  assert.equal(climbPushDue({ now: 1e9, cur: { level: 9, rebirths: 78 }, last: null }), false);
});

function rig({ level = 1, rebirths = 78 } = {}) {
  const st = { level, rebirths, now: 0, hidden: false, pushes: [], tick: null, listeners: {} };
  const meta = { last: { at: 0, level, rebirths } };
  const on = (t, f) => { (st.listeners[t] = st.listeners[t] || []).push(f); };
  const off = (t, f) => { st.listeners[t] = (st.listeners[t] || []).filter((g) => g !== f); };
  const win = { setInterval: (f, ms) => { assert.equal(ms, CLIMB_CHECK_MS); st.tick = f; return 1; }, clearInterval: () => { st.tick = null; }, setTimeout: (f, ms) => { st.soon = { f, at: st.now + ms }; return 2; }, clearTimeout: () => { st.soon = null; }, addEventListener: on, removeEventListener: off };
  const doc = { get hidden() { return st.hidden; }, addEventListener: on, removeEventListener: off };
  st.fire = (t) => (st.listeners[t] || []).forEach((f) => f({ type: t }));
  st.uninstall = installClimbPush({
    read: () => ({ level: st.level, rebirths: st.rebirths }),
    push: async (opts) => { st.pushes.push({ at: st.now, ...opts }); meta.last = { at: st.now, level: st.level, rebirths: st.rebirths }; return true; },
    meta, win, doc, now: () => st.now,
  });
  return st;
}
const flush = () => new Promise((r) => setImmediate(r));

test('an hour of nonstop climbing: ≤ 1 push per 120 s (30 an hour), single-flight', async () => {
  const st = rig();
  for (let t = CLIMB_CHECK_MS; t <= 3600 * 1000; t += CLIMB_CHECK_MS) {
    st.now = t; st.level += 3; st.tick(); st.tick(); // a double tick in the same instant must not double-push
    await flush();
  }
  assert.equal(st.pushes.length, 30);
  for (let i = 1; i < st.pushes.length; i += 1) assert.ok(st.pushes[i].at - st.pushes[i - 1].at >= CLIMB_GAP_MS);
  st.uninstall();
});

test('an hour of climbing with a rebirth every 5 min (the server allows 12/h): 30 + 12 pushes, each post-rebirth push within 25 s', async () => {
  const st = rig();
  const rebirthAt = [];
  for (let t = CLIMB_CHECK_MS; t <= 3600 * 1000; t += CLIMB_CHECK_MS) {
    st.now = t; st.level += 3;
    if (t % 300000 === 0) { st.rebirths += 1; st.level = 1; rebirthAt.push(t); }
    st.tick(); await flush();
  }
  assert.ok(st.pushes.length <= 30 + 12, `${st.pushes.length} pushes`);
  for (const t of rebirthAt) {
    const next = st.pushes.find((p) => p.at >= t);
    if (next) assert.ok(next.at - t <= 25000, `rebirth at ${t}: first push ${next.at - t} ms later`);
  }
  st.uninstall();
});

test('dec17: a rebirth 3 min after the last push: no push inside 15 s of it, then one at exactly +15 s (one-shot)', async () => {
  const st = rig();
  st.now = 180000; st.rebirths += 1; st.level = 1; st.tick(); await flush();
  assert.equal(st.pushes.length, 0, 'the sighting tick does not push');
  st.now += CLIMB_CHECK_MS; st.level = 12; st.tick(); await flush();
  assert.equal(st.pushes.length, 0, '10 s after: still waiting');
  assert.equal(st.soon && st.soon.at, 180000 + REBIRTH_GAP_MS, 'the one-shot is set for +15 s');
  st.now = st.soon.at; const f = st.soon.f; st.soon = null; f(); await flush();
  assert.deepEqual(st.pushes.map((p) => p.at), [180000 + REBIRTH_GAP_MS]);
  st.uninstall();
});

test('idle (no change): zero pushes; hidden tab: zero pushes from the timer', async () => {
  const st = rig();
  for (let t = CLIMB_CHECK_MS; t <= 600 * 1000; t += CLIMB_CHECK_MS) { st.now = t; st.tick(); await flush(); }
  assert.equal(st.pushes.length, 0);
  st.hidden = true;
  for (let t = 600 * 1000; t <= 1200 * 1000; t += CLIMB_CHECK_MS) { st.now = t; st.level += 5; st.tick(); await flush(); }
  assert.equal(st.pushes.length, 0, 'a hidden tab never pushes on a timer');
  st.uninstall();
});

test('pagehide / hidden: one keepalive push when the level moved (≥ 5 s after the last), none when it did not', async () => {
  const st = rig();
  st.now = HIDE_GAP_MS - 1; st.level = 9; st.fire('pagehide'); await flush();
  assert.equal(st.pushes.length, 0, 'inside the DB throttle: skipped');
  st.now = HIDE_GAP_MS; st.hidden = true; st.fire('visibilitychange'); await flush();
  assert.deepEqual(st.pushes.map((p) => p.keepalive), [true]);
  st.now += 60000; st.fire('pagehide'); await flush();
  assert.equal(st.pushes.length, 1, 'nothing changed since: no second push');
  st.hidden = false; st.level = 20; st.fire('visibilitychange'); await flush();
  assert.equal(st.pushes.length, 1, 'becoming VISIBLE is not a hide');
  st.uninstall();
});

test('installs once per page', () => {
  const a = rig();
  const again = installClimbPush({ read: () => ({}), push: async () => true, meta: { last: null }, win: {}, doc: {} });
  assert.equal(again, a.uninstall);
  a.uninstall();
});
