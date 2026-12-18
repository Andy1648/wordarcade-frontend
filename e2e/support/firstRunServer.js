// e2e/support/firstRunServer.js — a tiny fake Word Bomb server for the first-ten-minutes walks (PC + phone): one room,
// a bot that never answers, the first turn dealt at once after game_started (as roomManager sends it), and my third
// accepted word knocks the bot out. `sent` records every frame type the client sends.
export const ME = 'e2e-player';
export const COMBOS = ['st', 'in', 'an', 'er'];
export const WORDS = ['STRONG', 'WINTER', 'BANANA'];

/** A one-room Word Bomb server: the bot never answers; my third accepted word knocks it out. */
export async function fakeServer(page) {
  const g = { players: [], words: 0, sent: [] };
  await page.routeWebSocket(/onrender\.com/, (ws) => {
    const send = (type, payload) => ws.send(JSON.stringify({ type, payload }));
    g.push = send; // a test can push its own frames (e.g. more players into the room)
    const room = () => send('room_update', { code: 'FRST', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players: g.players });
    const turn = (id) => send('turn_update', { currentPlayerId: id, players: g.players, combo: COMBOS[g.words], timerSeconds: 20, maxLives: 3, round: 1, difficultyKey: 'chill', usedWords: [] });
    send('connected', { id: ME });
    ws.onMessage((raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      g.sent.push(m.type);
      const p = m.payload || {};
      if (m.type === 'create_room') { g.players = [{ id: ME, name: p.name || 'YOU', lives: 3, isHost: true }]; room(); }
      else if (m.type === 'add_bot') { g.players.push({ id: 'b1', name: 'BOT', isBot: true, botDifficulty: p.difficulty || 'medium', lives: 3 }); room(); }
      else if (['set_game_type', 'set_difficulty', 'set_name', 'set_hero'].includes(m.type)) room();
      else if (m.type === 'start_game' || m.type === 'rematch') {
        g.words = 0;
        for (const x of g.players) x.lives = 3;
        send('game_started', { gameType: 'word-bomb' });
        turn(ME); // like roomManager: the first turn at once, its timer after the countdown
      } else if (m.type === 'submit_word') {
        g.words += 1;
        send('word_result', { accepted: true, word: p.word, playerId: ME });
        const bot = g.players.find((x) => x.isBot);
        if (bot) bot.lives = Math.max(0, bot.lives - 1);
        if (g.words >= WORDS.length) { setTimeout(() => send('game_over', { winnerId: ME }), 300); return; }
        turn('b1');
        setTimeout(() => turn(ME), 700);
      }
    });
  });
  return g;
}


// THE DAY'S CONTRACTS, PINNED (dec17 red main). The daily pick is seeded by the LOCAL date (contracts/pool.js pickDay), so
// what a first bot win pays depended on the calendar: 2026-12-17 dealt a task the first game finishes
// ("1 of 3 done": +50 over the win's 30 = 80 gems, past season 2's 75-gem roll), GEARS opened before the specs' gem-gate
// checks, and every CI run went red that day with no code change. Today's board is three tasks no Word Bomb bot game can
// finish (SAT captures / a RARE Blitz answer / a WORD RACE win), so the first-run gem curve is the game's own, every day.
// NO GEM DROPS (dec18 board-names flake): an accepted game word drops 3–12 gems 1 time in 15 (season 2), and three drops in
// the first-run's six words (5 + 12 + 12) carried two bot wins (30 + 15 + 4 = 49) past the 75-gem roll — GEARS opened
// before the "still padlocked" check about 1 run in 20. The e2e reward seam (src/e2e/rewardSeam.js, e2e builds only)
// reads this flag at boot and makes every drop roll miss, so the first-run gem curve is the game's fixed payouts.
export async function pinGemDrops(page) {
  await page.addInitScript(() => { window.__TAW_NO_DROPS = true; });
}

export async function pinContracts(page) {
  await page.addInitScript(() => {
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    try {
      const cur = JSON.parse(localStorage.getItem('taw.contracts') || 'null');
      if (cur && cur.day === day) return; // a reload keeps the day's progress
      localStorage.setItem('taw.contracts', JSON.stringify({ v: 1, day, picks: ['sat-words', 'bl-rare', 'ra-win'], prog: {}, seen: {}, done: [], rerolled: false, sweep: false, kept: false }));
    } catch { /* blocked storage: the game deals its own */ }
  });
}
