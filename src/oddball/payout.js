// oddball/payout.js — ODDBALL through the ONE wins/XP pipeline (progress/wins.js), on the BLITZ rails (as MINER did:
// no new economy). An accepted answer banks exactly like a Blitz answer — mode 'blitz', a WEIGHTED mode — with the
// TIER as the rarity weight (COMMON ×1 · UNCOMMON ×2 · RARE ×4 · EPIC ×6 · LEGENDARY / ODDBALL ×8, capped by
// cappedWordMult like every weight). The same 3-answer gate applies (answers 1-2 bank nothing, answer 3 releases all).
// Called once per accepted answer with this run's accepted count and running weight BEFORE it.
import { awardWordXp, bankWordWins, bankWeight } from '../progress/wins.js';
import { cappedWordMult } from '../progress/xp.js';

export function bankOddballAnswer({ answer, tier, prevWords, prevWeight }) {
  const word = String(answer || '').trim();
  const wordLength = word.length;
  const prevN = Number.isFinite(prevWords) ? Math.max(0, Math.floor(prevWords)) : 0;
  const prevW = Number.isFinite(prevWeight) ? prevWeight : prevN;
  const weight = cappedWordMult(Math.max(1, (tier && tier.weight) || 1), 1, 1);
  const nowWeight = prevW + bankWeight(weight, word);
  awardWordXp({ mode: 'category-blitz', difficulty: null, wordLength, weight, word });
  const wins = bankWordWins({
    mode: 'blitz',
    difficulty: null,
    wordLength,
    prevWords: prevN,
    nowWords: prevN + 1,
    prevWeight: prevW,
    nowWeight,
  });
  return { wins, nowWeight };
}
