import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdMusicFor, whenMusicMayLoad, musicHolds, __resetMusicGate } from './musicGate.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('the music waits out a short settle, then loads when nothing holds it', async () => {
  __resetMusicGate();
  let fired = 0;
  whenMusicMayLoad(() => { fired += 1; });
  await wait(200);
  assert.equal(fired, 0, 'not inside the settle window (a card press takes its hold on click)');
  await wait(400);
  assert.equal(fired, 1);
});

test('a mode preload holds the music until its loads settle', async () => {
  __resetMusicGate();
  let release;
  holdMusicFor(new Promise((r) => { release = r; }));
  assert.equal(musicHolds(), 1);
  let fired = 0;
  whenMusicMayLoad(() => { fired += 1; });
  await wait(700);
  assert.equal(fired, 0, 'held');
  release();
  await wait(150);
  assert.equal(fired, 1, 'loads once the hold settles');
  assert.equal(musicHolds(), 0);
});

test('a failed preload releases its hold too, and cancel stops a pending load', async () => {
  __resetMusicGate();
  holdMusicFor(Promise.reject(new Error('offline')));
  await wait(10);
  assert.equal(musicHolds(), 0);
  let fired = 0;
  const cancel = whenMusicMayLoad(() => { fired += 1; });
  cancel();
  await wait(600);
  assert.equal(fired, 0);
});
