// swRegister: a FIRST visit registers the worker only after the app has been calm (no boot/intro/game) for 3 s.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerSwWhenSettled, appBusy } from './swRegister.js';

function fakes({ controller = null, busySel = false, view = 'home', hidden = false } = {}) {
  const calls = [];
  const timers = [];
  const state = { busySel, view, hidden };
  const nav = { serviceWorker: { controller, register: (u, o) => { calls.push([u, o]); return Promise.resolve(); } } };
  const doc = {
    readyState: 'complete',
    get hidden() { return state.hidden; },
    documentElement: { getAttribute: () => state.view },
    querySelector: () => (state.busySel ? {} : null),
  };
  const win = {
    setTimeout: (fn) => timers.push(fn),
    requestIdleCallback: (fn) => fn(),
    addEventListener: (_e, fn) => fn(),
  };
  const run = (n) => { for (let i = 0; i < n && timers.length; i++) timers.shift()(); };
  return { nav, doc, win, calls, run, state };
}

test('first visit: nothing registers while the intro is up or a game is on; 3 calm seconds later it does', () => {
  const f = fakes({ busySel: true });
  assert.equal(registerSwWhenSettled(f), 'deferred');
  f.run(10);
  assert.equal(f.calls.length, 0, 'intro on screen');
  f.state.busySel = false; f.state.view = 'game';
  f.run(10);
  assert.equal(f.calls.length, 0, 'in a game');
  f.state.view = 'home';
  f.run(2);
  assert.equal(f.calls.length, 0, 'not calm long enough yet');
  f.run(1);
  assert.deepEqual(f.calls, [['/sw.js', { scope: '/' }]]);
  f.run(10);
  assert.equal(f.calls.length, 1, 'once');
});

test('returning visitor (a worker already controls the page) registers at load, as before', () => {
  const f = fakes({ controller: {} });
  assert.equal(registerSwWhenSettled(f), 'returning');
  assert.equal(f.calls.length, 1);
});

test('no serviceWorker support: a no-op', () => {
  assert.equal(registerSwWhenSettled({ nav: {}, doc: {}, win: {} }), 'none');
});

test('appBusy: a hidden tab counts as busy (never precache in a background tab)', () => {
  const f = fakes({ hidden: true });
  assert.equal(appBusy(f.doc), true);
});
