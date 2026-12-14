// e2e/support/longshotStates.js — every LONGSHOT screen a player meets, reachable in one go each (dec13 LONGSHOT pass): solo
// (title, typing, mid-flight, the landing card, the daily results, the endless run's end) and a room driven by mocked odd_*
// frames (lobby with 2 / 8 seats — long names, a bot —, the 3-2-1, typing, flight, the landing card, the final standings, and
// a watcher's view). Used by e2e/longshot-pass.spec.js.
import { readFileSync, readdirSync } from 'node:fs';
import { listSlug } from '../../src/oddball/slug.js';
import { menuReady } from './menu.js';

export const ME = 'e2e-player';
const DIR = new URL('../../src/oddball/lists/', import.meta.url);
const LISTS = readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(f, DIR), 'utf8')));
const listOf = (name) => JSON.parse(readFileSync(new URL(`${listSlug(name)}.json`, DIR), 'utf8'));
const PROMPT = LISTS.find((l) => l.name && l.n > 20) || LISTS[0];
export const SEED = { 'taw.seenGameSpotlight': '1', 'taw.reveal': 'all', 'taw.main': 'riot', 'wa_playername': 'MAXIMILIAN_THE_G', 'taw.playerName': 'MAXIMILIAN_THE_G' };

const NAMES = ['MAXIMILIAN_THE_G', 'caffeinatedowl68', 'MAINFRAME-MABEL', 'scarletthistle28', 'catalina_popcorn', 'bashfulboulder11', 'zeppelin_oatmeal', 'MR SPELLING BEE'];
const HEROES = ['riot', 'glitch', 'hype', 'brawl', 'hex', 'riot', 'glitch', 'hype'];
export const seats = (n) => NAMES.slice(0, n).map((name, i) => ({ id: i === 0 ? ME : `p${i}`, name, hero: HEROES[i], ...(i === 0 ? { isHost: true } : {}), ...(name === 'MAINFRAME-MABEL' ? { isBot: true } : {}) }));

const askOf = async (page) => (await page.getByTestId('oddball-ask').textContent()).trim().toLowerCase();
const answerFor = (asked) => { const L = LISTS.find((l) => (l.ask || '').toLowerCase() === asked); return L ? L.d[Math.min(L.n - 1, 3)] : 'cat'; };

async function solo(page, mode = /^PLAY/) {
  await page.goto('/longshot');
  const root = page.getByTestId('oddball');
  await root.locator('xpath=.').waitFor({ timeout: 20000 });
  await page.waitForFunction(() => document.querySelector('[data-testid=oddball]')?.dataset.phase === 'title', null, { timeout: 20000 });
  if (mode) {
    await page.getByRole('button', { name: mode }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid=oddball]')?.dataset.phase === 'play');
    await page.waitForFunction(() => (document.querySelector('[data-testid=oddball-ask]')?.textContent || '…') !== '…');
  }
}
async function fire(page) {
  await page.getByTestId('oddball-input').fill(answerFor(await askOf(page)));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-testid=oddball]')?.dataset.phase === 'fly');
}
const cardUp = (page) => page.getByTestId('oddball-reveal').waitFor({ timeout: 30000 });

/** a room: the lobby with n seats, then (unless lobbyOnly) the game up to `upTo` */
// push a frame until the room reaches the phase it leads to (the room screen is a lazy chunk: a frame that lands before it
// mounts still reduces, but a busy machine can miss the first beat)
async function until(page, mock, frame, phase, tries = 3) {
  for (let i = 0; i < tries; i++) {
    mock.pushToClient(typeof frame === 'function' ? frame() : frame);
    try { await page.waitForSelector(`[data-testid=oddball-room][data-phase=${phase}]`, { timeout: 6000 }); return; } catch (e) { if (i === tries - 1) throw e; }
  }
}
async function room(page, mock, n, upTo, { watch = false } = {}) {
  const P = seats(n);
  await page.goto('/?portal=1');
  await menuReady(page);
  // a frame pushed before the app's socket is open is lost: wait for it
  for (let t = 0; mock.connectionAttempts() === 0 && t < 150; t++) await page.waitForTimeout(100);
  await page.waitForTimeout(300);
  const seat = () => {
    if (watch) mock.pushToClient({ type: 'room_spectating', payload: { code: 'LONG8' } });
    mock.pushToClient({ type: 'room_update', payload: { code: 'LONG8', gameType: 'oddball', hostId: watch ? 'p1' : ME, players: watch ? P.slice(1) : P, status: watch ? 'playing' : 'waiting' } });
  };
  seat();
  if (upTo === 'lobby') {
    for (let i = 0; i < 3; i++) {
      try { await page.getByTestId('oddball-lobby').waitFor({ timeout: 8000 }); break; } catch (e) { if (i === 2) throw e; seat(); }
    }
    await page.waitForTimeout(1500); // the knife wipe ends
    return;
  }
  const players = watch ? P.slice(1) : P;
  const start = () => {
    const now = Date.now();
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'oddball', ...(watch ? { watchOnly: true, spectator: true } : {}) } });
    mock.pushToClient({ type: 'odd_start', payload: { serverNow: now, goAt: now + (upTo === 'count' ? 60000 : 3200), of: 6, players: players.map((p) => ({ ...p, m: 0 })) } });
  };
  for (let i = 0; i < 3; i++) {
    if (i) seat();
    start();
    try { await page.waitForSelector('[data-testid=oddball-room]', { timeout: 10000 }); break; } catch (e) { if (i === 2) throw e; }
  }
  if (upTo === 'count') { await page.waitForSelector('[data-testid=oddball-room][data-phase=wait]', { timeout: 15000 }); await page.waitForTimeout(600); return; }
  await page.waitForTimeout(3400);
  await until(page, mock, () => ({ type: 'odd_round', payload: { serverNow: Date.now(), round: 2, of: 6, prompt: PROMPT.name, ask: PROMPT.ask, startsAt: Date.now(), endsAt: Date.now() + 60000 } }), 'play');
  if (upTo === 'play') { await page.waitForTimeout(800); return; }
  mock.pushToClient({ type: 'odd_locked', payload: { ids: players.map((p) => p.id) } });
  const words = listOf(PROMPT.name).d;
  const shots = players.map((p, i) => ({ id: p.id, answer: words[Math.min(words.length - 1, 2 + i * 5)], points: 20 + i * 9, pct: 30 - i * 3, gain: 200 + i * 90, ms: 2600 + i * 120, bonk: i === 3 }));
  if (shots[3]) shots[3].answer = shots[2].answer;
  mock.pushToClient({ type: 'odd_launch', payload: { serverNow: Date.now(), shots } });
  if (upTo === 'fly') { await page.waitForTimeout(1300); return; }
  await page.waitForTimeout(4500);
  await until(page, mock, () => ({ type: 'odd_land', payload: { serverNow: Date.now(), deep: words[0], nextInMs: 60000, over: false, players: players.map((p, i) => ({ id: p.id, m: 400 + shots[i].gain * 3 })) } }), 'reveal');
  if (upTo === 'land') { await page.waitForTimeout(900); return; }
  await until(page, mock, { type: 'odd_over', payload: { winnerIds: [players[players.length - 1].id], reason: 'done', standings: players.map((p, i) => ({ id: p.id, name: p.name, hero: p.hero, isBot: !!p.isBot, m: 1200 + i * 731 })) } }, 'over');
  await page.waitForTimeout(1200);
}

export const STATES = {
  'solo-title': async (page) => { await solo(page, null); await page.waitForTimeout(800); },
  'solo-play': async (page) => { await solo(page); await page.getByTestId('oddball-input').fill('supercalifragilistic'); await page.waitForTimeout(500); },
  'solo-fly': async (page) => { await solo(page); await fire(page); await page.waitForTimeout(1400); },
  'solo-card': async (page) => { await solo(page); await fire(page); await cardUp(page); await page.waitForTimeout(900); },
  'solo-results': async (page) => {
    await solo(page);
    const go = page.getByTestId('oddball-go');
    for (let i = 0; i < 6; i++) {
      await page.waitForFunction(() => document.querySelector('[data-testid=oddball]')?.dataset.phase === 'play', null, { timeout: 15000 });
      await fire(page);
      await cardUp(page);
      await page.waitForTimeout(600);
      await go.click();
    }
    await page.waitForFunction(() => document.querySelector('[data-testid=oddball]')?.dataset.phase === 'results', null, { timeout: 20000 });
    await page.waitForTimeout(1500);
  },
  'endless-over': async (page) => {
    await solo(page, /ENDLESS/);
    const go = page.getByTestId('oddball-go');
    for (let i = 0; i < 3; i++) {
      await go.click(); // SKIP
      await cardUp(page);
      await page.waitForTimeout(600);
      await go.click(); // NEXT / SEE RESULT
    }
    await page.waitForFunction(() => document.querySelector('[data-testid=oddball]')?.dataset.phase === 'over', null, { timeout: 15000 });
    await page.waitForTimeout(1200);
  },
  'room-lobby-2': (page, mock) => room(page, mock, 2, 'lobby'),
  'room-lobby-8': (page, mock) => room(page, mock, 8, 'lobby'),
  'room-count-8': (page, mock) => room(page, mock, 8, 'count'),
  'room-play-2': (page, mock) => room(page, mock, 2, 'play'),
  'room-play-8': (page, mock) => room(page, mock, 8, 'play'),
  'room-fly-8': (page, mock) => room(page, mock, 8, 'fly'),
  'room-land-8': (page, mock) => room(page, mock, 8, 'land'),
  'room-over-8': (page, mock) => room(page, mock, 8, 'over'),
  'room-over-2': (page, mock) => room(page, mock, 2, 'over'),
  'watch-fly-8': (page, mock) => room(page, mock, 8, 'fly', { watch: true }),
  'watch-over-8': (page, mock) => room(page, mock, 8, 'over', { watch: true }),
};
