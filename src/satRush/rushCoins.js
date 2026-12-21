// rushCoins.js — THE RUN'S COINS (dec20, Andy picked "every answer pays, faster pays more"). A LANGUAGE RUSH answer pays
// from the first frame the word is on the board: +max at once, falling to +min at decayMs, times the streak (capped).
// Every shopEvery answers the run opens a 4-item shop: ×2 for a few words, a SHIELD (the next miss keeps the streak),
// 50/50 (two wrong choices go on the next word) and +1 s (the full pay holds 1 s longer for a few words).
//
// Coins live and die INSIDE ONE RUN: nothing here reaches the arcade economy, gems, XP or the server. The only thing
// kept is the run's best total per language + mode + length (a local record, like bestLane).
// Pure: a wallet is a plain object, every function returns a new one. No React, no DOM, no clock.

/** What an answer pays: `ms` since the word was first on the board, `streak` counting this answer. */
export function payFor(ms, streak, cfg, wallet = null) {
  const hold = wallet && wallet.holdWords > 0 ? cfg.holdMs : 0;
  const t = Math.max(0, (Number(ms) || 0) - hold);
  const f = Math.min(1, t / cfg.decayMs);
  const base = Math.round(cfg.max - (cfg.max - cfg.min) * f);
  const mult = Math.min(Math.max(1, Math.floor(streak) || 1), cfg.streakCap);
  return base * mult * (wallet && wallet.doubleWords > 0 ? 2 : 1);
}

export function createWallet() {
  return { coins: 0, earned: 0, spent: 0, answers: 0, doubleWords: 0, holdWords: 0, shields: 0, fifty: 0, shopsAt: 0, bought: [] };
}

/** A right answer: the pay goes in, the word-long buffs tick down. */
export function earn(wallet, ms, streak, cfg) {
  const amount = payFor(ms, streak, cfg, wallet);
  const next = {
    ...wallet,
    coins: wallet.coins + amount,
    earned: wallet.earned + amount,
    answers: wallet.answers + 1,
    doubleWords: Math.max(0, wallet.doubleWords - 1),
    holdWords: Math.max(0, wallet.holdWords - 1),
  };
  return { wallet: next, amount, doubled: wallet.doubleWords > 0, held: wallet.holdWords > 0 };
}

/** A miss: pays nothing; a SHIELD (if any) is spent and the streak is kept. Word-long buffs still tick down. */
export function missWith(wallet) {
  const shielded = wallet.shields > 0;
  return {
    wallet: {
      ...wallet,
      answers: wallet.answers + 1,
      shields: shielded ? wallet.shields - 1 : 0,
      doubleWords: Math.max(0, wallet.doubleWords - 1),
      holdWords: Math.max(0, wallet.holdWords - 1),
    },
    shielded,
  };
}

/** The shop opens after every shopEvery-th answer (once each), never after the run's last word. */
export function shopDue(wallet, cfg, runOver = false) {
  // the shop only opens when something in it can be bought: an all-grey shop is a wall between the player and the next word
  const affordable = cfg.items.some((i) => wallet.coins >= i.price);
  return !runOver && affordable && wallet.answers > 0 && wallet.answers % cfg.shopEvery === 0 && wallet.shopsAt !== wallet.answers;
}
export function markShop(wallet) {
  return { ...wallet, shopsAt: wallet.answers };
}

export function canBuy(wallet, id, cfg) {
  const item = cfg.items.find((i) => i.id === id);
  return !!item && wallet.coins >= item.price;
}

/** Buy one item. An item that can't be afforded changes nothing (ok: false). */
export function buy(wallet, id, cfg) {
  const item = cfg.items.find((i) => i.id === id);
  if (!item || wallet.coins < item.price) return { wallet, ok: false };
  const w = { ...wallet, coins: wallet.coins - item.price, spent: wallet.spent + item.price, bought: [...wallet.bought, id] };
  if (id === 'double') w.doubleWords += item.words;
  else if (id === 'hold') w.holdWords += item.words;
  else if (id === 'shield') w.shields += 1;
  else if (id === 'fifty') w.fifty += 1;
  return { wallet: w, ok: true };
}

/** A new word: a bought 50/50 is spent on it. Returns the two wrong choices to take away (chosen by `rng`). */
export function startWord(wallet, choiceWords, answer, rng = Math.random) {
  if (!(wallet.fifty > 0) || !Array.isArray(choiceWords)) return { wallet, hide: [] };
  const wrong = choiceWords.filter((w) => w !== answer);
  const hide = [];
  while (hide.length < 2 && wrong.length) hide.push(wrong.splice(Math.floor(rng() * wrong.length), 1)[0]);
  return { wallet: { ...wallet, fifty: wallet.fifty - 1 }, hide };
}

// ---- the run's best total (a local record; private windows simply have none) ----
const bestKey = (lang, mode, total) => `wa_${lang}rush_coins_${mode === 'briefing' ? 'briefing' : 'lineup'}_${total}`;
export function readCoinBest(lang, mode, total) {
  try {
    const n = Number(window.localStorage.getItem(bestKey(lang, mode, total)));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}
/** Keep this run's total if it beat the record. Returns { best, isNew } (best = the record before this run). */
export function saveCoinBest(lang, mode, total, coins) {
  const best = readCoinBest(lang, mode, total);
  if (!(coins > best)) return { best, isNew: false };
  try {
    window.localStorage.setItem(bestKey(lang, mode, total), String(coins));
  } catch {
    /* no storage: no record */
  }
  return { best, isNew: true };
}
