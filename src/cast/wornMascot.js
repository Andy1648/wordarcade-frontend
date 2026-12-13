// wornMascot.js — the results screens' big reaction pose, in the hero the player WEARS (dec13, worn cosmetics in-game:
// Blitz and Word Race ended on the bomb mascot while Word Bomb's results showed your hero). WIN on a win, K.O. on a loss
// (castSrc gives the hero art for a pose that isn't painted). The default hero, BOMB, keeps the mascot: null.
import { castSrc, heroById, readMain } from './cast.js';

export function wornMascotSrc(won, id = readMain()) {
  if (!id || id === 'bomb' || !heroById(id)) return null;
  return castSrc(id, won ? 'win' : 'ko');
}
