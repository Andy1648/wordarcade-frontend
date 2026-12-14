import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gearsGate } from './gearsGate.js';
import { GEARS_LV } from './reveal.js';

test('the GEARS teaser names the gate the player is closer to — gems or level, never a level that is not the blocker', () => {
  // a newcomer: LV1, 0 gems → the gems path (a bot win pays gems far faster than levels move)
  assert.deepEqual(
    [gearsGate({ level: 1, gems: 0, price: 75 }).label, gearsGate({ level: 1, gems: 0, price: 75 }).gemsToGo],
    ['75 GEMS', 75],
  );
  // two won games: 60 of 75 gems at LV1 → still gems, 15 to go
  const g = gearsGate({ level: 1, gems: 60, price: 75 });
  assert.equal(g.by, 'gems');
  assert.equal(g.gemsToGo, 15);
  assert.equal(g.says, '75 gems');
  // a typer: LV5 (4/5 of the way) with 10 gems → the level path
  const l = gearsGate({ level: 5, gems: 10, price: 75 });
  assert.equal(l.by, 'level');
  assert.equal(l.label, `LV${GEARS_LV}`);
  assert.equal(l.levelsToGo, GEARS_LV - 5);
  // the peak counts like revealFor's (a rebirth resets the level)
  assert.equal(gearsGate({ level: 1, peak: 5, gems: 0, price: 75 }).by, 'level');
  // junk in → a sane gate
  assert.equal(gearsGate({ level: NaN, gems: -4, price: 0 }).gemsToGo, 1);
});
