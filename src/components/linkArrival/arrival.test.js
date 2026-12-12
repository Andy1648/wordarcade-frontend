// arrival.test.js — what each handed-out link promises the arrival screen says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readArrival, arrivalCopy, packCheckoutPending } from './arrival.js';

const loc = (search) => ({ search });

test('an invite names the room', () => {
  const a = readArrival({ join: 'kzrtb', loc: loc('?join=kzrtb') });
  assert.deepEqual(a, { kind: 'join', code: 'KZRTB' });
  const c = arrivalCopy(a);
  assert.equal(c.title, 'JOINING ROOM'); assert.equal(c.plate, 'KZRTB'); assert.equal(c.busy, true);
  const e = arrivalCopy({ ...a, error: 'That room does not exist.' });
  assert.equal(e.busy, false); assert.equal(e.line, 'That room does not exist.');
});

test('a race challenge names the sender, the target and the time', () => {
  const a = readArrival({ race: true, loc: loc('?vs=XAVI&t=41200&n=25&race=1&play=race') });
  assert.equal(a.kind, 'race'); assert.equal(a.vs, 'XAVI'); assert.equal(a.time, '41.2 SEC');
  const c = arrivalCopy(a);
  assert.equal(c.title, 'XAVI CHALLENGED YOU'); assert.equal(c.plate, 'BEAT 41.2 SEC'); assert.match(c.line, /TYPE 25 WORDS FASTER/);
  assert.equal(arrivalCopy(readArrival({ race: true, loc: loc('?race=1') })).title, 'QUICK RACE');
});

test('Stripe returns: received / cancelled, only with payments on, never over a roll-pack reveal', () => {
  assert.equal(readArrival({ payments: true, loc: loc('?paid=1') }).kind, 'paid');
  assert.equal(readArrival({ payments: true, loc: loc('?paid=0') }).kind, 'cancelled');
  assert.equal(readArrival({ payments: false, loc: loc('?paid=1') }), null);
  assert.equal(readArrival({ payments: true, packPending: true, loc: loc('?paid=1') }), null);
  assert.equal(readArrival({ payments: true, loc: loc('?paid=10') }), null);
  assert.equal(arrivalCopy({ kind: 'cancelled' }).line, 'NOTHING WAS CHARGED');
});

test('a plain visit promises nothing', () => {
  assert.equal(readArrival({ loc: loc('') }), null);
  assert.equal(arrivalCopy(null), null);
});

test('the roll-pack stash is read like payClient reads it', () => {
  const mem = (v) => ({ getItem: () => v });
  assert.equal(packCheckoutPending(mem(JSON.stringify({ pack: 'p1', at: Date.now() }))), true);
  assert.equal(packCheckoutPending(mem(JSON.stringify({ pack: 'p1', at: Date.now() - 2 * 3600e3 }))), false);
  assert.equal(packCheckoutPending(mem(null)), false);
  assert.equal(packCheckoutPending({ getItem: () => { throw new Error('blocked'); } }), false);
});

import { holdOpen, holdRelease, whenArrivalClosed, onCredited, __resetHold } from './arrivalHold.js';
test('PAYMENT RECEIVED holds the gem fly until it closes, and learns the amount', () => {
  __resetHold();
  const ran = []; let seen = 0;
  whenArrivalClosed(() => ran.push('now'));
  assert.deepEqual(ran, ['now']); // nothing open: straight through
  holdOpen();
  const off = onCredited((n) => { seen = n; });
  whenArrivalClosed(() => ran.push('held'), 1700);
  assert.deepEqual(ran, ['now']); assert.equal(seen, 1700);
  holdRelease();
  assert.deepEqual(ran, ['now', 'held']);
  off(); __resetHold();
});
