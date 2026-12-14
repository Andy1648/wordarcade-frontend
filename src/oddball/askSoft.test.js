import test from 'node:test';
import assert from 'node:assert/strict';
import deck from './deck.js';
import { askSoft } from './askSoft.js';

test('names keep their capitals in running text, everything else is lower case', () => {
  for (const want of ['MLS team', 'Pixar movie', 'US state capital', 'app on your phone', 'Among Us color', 'K-pop group', 'Fourth of July thing', 'English or British monarch',
    'F1 driver', 'thing in Area 51', 'river', 'sidekick', "McDonald's menu item", 'Half-Life enemy', 'thing at a football game', 'TV show', 'language (not English)']) {
    assert.equal(askSoft(want.toUpperCase()), want);
  }
  for (const ask of Object.values(deck.asks)) assert.equal(askSoft(ask).toUpperCase(), ask.toUpperCase());
});
