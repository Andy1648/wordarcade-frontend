// a11y/usePlayAnnouncer.js — what a screen reader hears during a game (dec12): a word accepted / rejected (+ why), whose turn
// it is (and the letters when it is yours), a life lost, a player out, a Blitz round's category, a round's results, the
// winner. READ-ONLY: it watches the props the screen already has and diffs them against the last values it saw (refs) —
// no state, no game logic, no WS. Each change is one announce() into the single pooled live node (a11y/announce.js).
import { useEffect, useRef } from 'react';
import { announce } from './announce.js';

const lc = (s) => String(s || '').toLowerCase();

export function usePlayAnnouncer({
  gameType, myId, lastWordResult = null, rejectText = null,
  players = null, currentPlayerId = null, combo = '', gameOver = null,
  categoryRound = null, roundResults = null,
}) {
  const seen = useRef({ result: null, turn: null, lives: null, over: null, round: null, results: null });
  const nameOf = (id) => {
    if (id === myId) return 'You';
    const p = (players || []).find((x) => x.id === id);
    return p ? p.name : 'Someone';
  };

  // a word / answer judged
  useEffect(() => {
    if (!lastWordResult || lastWordResult === seen.current.result) return;
    seen.current.result = lastWordResult;
    const w = lastWordResult.word || lastWordResult.answer || '';
    if (lastWordResult.accepted) announce(w ? `${lc(w)} accepted.` : 'Accepted.');
    else {
      const why = rejectText ? rejectText(lastWordResult) : '';
      announce(`${w ? `${lc(w)} rejected` : 'Rejected'}${why ? `: ${lc(why)}` : ''}.`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastWordResult]);

  // whose turn (Word Bomb)
  useEffect(() => {
    if (gameType !== 'word-bomb' || !currentPlayerId || currentPlayerId === seen.current.turn) return;
    const first = seen.current.turn === null;
    seen.current.turn = currentPlayerId;
    if (currentPlayerId === myId) announce(`Your turn. Letters: ${String(combo || '').toUpperCase().split('').join(' ')}.`);
    else if (!first) announce(`${nameOf(currentPlayerId)}'s turn.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameType, currentPlayerId, myId]);

  // lives lost / players out
  useEffect(() => {
    if (!Array.isArray(players)) return;
    const prev = seen.current.lives;
    const now = {};
    for (const p of players) if (typeof p.lives === 'number') now[p.id] = p.lives;
    seen.current.lives = now;
    if (!prev) return;
    for (const p of players) {
      const before = prev[p.id];
      if (typeof before !== 'number' || typeof p.lives !== 'number' || p.lives >= before) continue;
      const who = nameOf(p.id);
      if (p.lives <= 0) announce(p.id === myId ? 'You are out.' : `${who} is out.`);
      else announce(`${who} lost a life. ${p.lives} ${p.lives === 1 ? 'life' : 'lives'} left.`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [players]);

  // a Category Blitz round starts
  useEffect(() => {
    if (!categoryRound || !categoryRound.category) return;
    const key = `${categoryRound.round}|${categoryRound.category}`;
    if (key === seen.current.round) return;
    seen.current.round = key;
    const of = categoryRound.totalRounds ? ` of ${categoryRound.totalRounds}` : '';
    announce(`Round ${categoryRound.round || 1}${of}. Category: ${categoryRound.category}.`);
  }, [categoryRound]);

  // a Category Blitz round's results
  useEffect(() => {
    if (!roundResults || roundResults === seen.current.results) return;
    seen.current.results = roundResults;
    const rows = Array.isArray(roundResults.playerResults) ? roundResults.playerResults : [];
    const mine = rows.find((r) => r.id === myId);
    const top = rows.reduce((a, r) => (!a || (r.roundScore || 0) > (a.roundScore || 0) ? r : a), null);
    const parts = [`Round ${roundResults.round || ''} over.`];
    if (mine) parts.push(`You scored ${mine.roundScore || 0}${Array.isArray(mine.answers) ? ` with ${mine.answers.length} ${mine.answers.length === 1 ? 'answer' : 'answers'}` : ''}.`);
    if (top && top.id !== myId) parts.push(`${top.name} led with ${top.roundScore || 0}.`);
    announce(parts.join(' '));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundResults]);

  // the game ends
  useEffect(() => {
    if (!gameOver || gameOver === seen.current.over) return;
    seen.current.over = gameOver;
    const id = gameOver.winnerId;
    if (!id) announce('Game over.');
    else announce(id === myId ? 'Game over. You win!' : `Game over. ${nameOf(id)} wins.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameOver]);
}
