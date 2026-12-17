// The backend's real join refusals (chain-reaction-backend server.js humanizeError) all reach the player as the friendly
// line, never the raw server string (dec13: "No room found with that code." slipped past /not found/).
import test from 'node:test';
import assert from 'node:assert/strict';
import { friendlyError } from './friendlyError.js';

test('the backend join refusals read as friendly lines', () => {
  assert.match(friendlyError('No room found with that code.'), /GHOSTED/);
  assert.match(friendlyError('That room is full.'), /PACKED/);
  assert.match(friendlyError('That game has already started.'), /TOO LATE/);
  assert.match(friendlyError('room not found'), /GHOSTED/);
});

test('an unknown message passes through, capped', () => {
  assert.equal(friendlyError('Something odd'), 'Something odd');
  assert.equal(friendlyError(''), 'SOMETHING GLITCHED — GIVE IT ANOTHER SHOT.');
  assert.ok(friendlyError('x'.repeat(300)).length <= 120);
});
