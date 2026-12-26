// satRush/juice.js — SAT RUSH game-feel, built ENTIRELY on the shared juice
// primitives (../juice). No new canvas, no new AudioContext, no parallel system:
// every effect here is a composition of squash/flash/shake/hitStop, burst/ring/
// screenFlash, and the synthesized cues. All primitives already honor
// prefers-reduced-motion and the global motion/sound flags, so callers just call.
//
// Priority (per the build spec): the multiplier drop + its tick is the mechanic
// and gets the most attention; then Deep Cut, Revenant, and the death/score reveal.
import {
  squash,
  flash,
  shake,
  hitStop,
  setShakeRoot,
  burst,
  screenFlash,
  sfx,
  scoreTick,
  defeatTone,
  sparkle,
  unlockAudio,
} from '../juice';
// The PRINT-SHOP transition sounds (feat/french-rush-sound): paper, ink, stamps — gated so they never stack.
import {
  sndCardIn,
  sndStageTick,
  sndStrike,
  sndCapture,
  sndMiss,
  sndRevenant,
  sndDeepCut,
  sndCaseClosed,
  sndCount,
  sndGo,
} from './rushSounds';
// SAT JUICE (?satjuice=1): the prototype's layer, forwarded the same verdicts (a no-op with the flag off)
import { satCapture, satMiss } from './satJuice';
import { isStreakMilestone } from './milestones';

// Print-role palette. The retro-print rebuild moved the STATE visuals onto the
// page itself (stamps, the panel frame, the page tear), so the per-event particle bursts / screen washes are gone — cues
// stay, screen-wide spam went. What survives here mostly plays sound; only a few
// rare, high-impact moments (death, the closing stamp) keep a wash. STRICT DUOTONE:
// every wash/shard is INK or PAPER — no spot colour, no chrome greys, no white, no
// red. Danger reads through heavy ink + jagged form + screentone. Deep Cut is its
// audio cue + the CSS treatment (form, not colour).
const INK = '#111111';
const PAPER = '#f0ead9';

const el = (sel) => (typeof document !== 'undefined' ? document.querySelector(sel) : null);

// Call inside a real user gesture (Play click / first keydown) so later cues can
// sound. Safe to call repeatedly.
export { unlockAudio };

// Scope screen-shake to this mode's container (Word Bomb retargets the shake root
// to its own wrapper, so SAT RUSH must claim it on mount and release it on exit,
// or shake would target a stale/detached node). Pass null to release.
export function setShakeTarget(elm) {
  setShakeRoot(elm || null);
}

// --- PRIORITY 1: the multiplier drop ---------------------------------------
// Fires on every stage advance. The number punches and dims, and a pitched tick
// DESCENDS with the ante so "the value is dropping" is felt as much as seen.
export function multiplierDrop(stage, maxStage) {
  const m = el('.sr-mult');
  if (m) {
    squash(m);
    flash(m, INK);
  }
  // Higher stage = lower ante = lower pitch: a dry INK TICK that falls with the reward.
  sndStageTick(maxStage > 0 ? 1 - stage / maxStage : 0);
}

// --- THE COUNT-IN: 3, 2, 1 stamped, then the sheet is pulled -----------------
export function countBeat(n) {
  sndCount(n);
}
export function countGo() {
  sndGo();
}

// --- a new card lands -------------------------------------------------------
// A plain word slides onto the desk (a revenant / deep cut has its own arrival instead).
export function cardIn() {
  sndCardIn();
}

// --- a choice crossed out / a letter spelled in by the clock ----------------
export function strike() {
  sndStrike();
}

// --- a correct clear --------------------------------------------------------
// The clear's VISUALS now live on the page (the "GOT IT!" / "CLOSE!" stamp, the
// tile squash). juice just plays the cue, whose pitch rises with the streak so a
// hot run reads as higher-stakes. No burst, no ring, no card flash.
export function answerCorrect({ streak = 0, gained = 0 } = {}) {
  sndCapture(streak); // the CAPTURED stamp — its ping climbs with the streak
  satCapture({ streak, gained, milestone: isStreakMilestone(streak) });
}

// --- a rejected keystroke ---------------------------------------------------
// Carried visually by the CSS shake / bad-pulse + the "TCH!" tick; juice just
// plays the buzz (no screen wash, no juice shake — the CSS wiring owns the shake).
export function wrongKey() {
  sfx('reject');
}

// --- PRIORITY 3: Deep Cut ---------------------------------------------------
// Marked for the whole word by the black corner ribbon (CSS); arrival is its whoosh.
export function deepCutEnter() {
  sndDeepCut();
}

// --- PRIORITY 4: Revenant ---------------------------------------------------
// The "IT'S BACK" stamp (CSS) carries the arrival; juice plays the slash.
export function revenantEnter() {
  sndRevenant();
}

// A plain miss (life lost): the "MISS!!" stamp + page tear
// (CSS) carry it; the KO thud + a shake stay (shake is kept for miss + death).
export function miss() {
  sndMiss(); // the poster tears
  shake(6, 340);
  satMiss({});
}

// --- PRIORITY 5: death ------------------------------------------------------
// The final life. A heavy world-stop + white-out; the results screen picks up
// the score reveal from here.
export function death() {
  hitStop(120);
  sndMiss();
  sndCaseClosed(); // the case is closed — outranks the tear, both land
  screenFlash({ alpha: 0.7, color: PAPER, life: 0.4 });
  shake(11, 460);
  satMiss({ gameOver: true });
}

// --- results-screen celebration primitives (reused from the shared layer) ---
export { scoreTick, sfx as resultSfx, burst as resultBurst, screenFlash as resultFlash };
export function resultsStamp() {
  sndCaseClosed(); // heavy slam for the DEAD / CASE CLOSED stamp
  screenFlash({ alpha: 0.5, color: PAPER, life: 0.3 });
  shake(6, 320);
}
export function resultsSting() {
  defeatTone();
}
export function resultsBest() {
  sparkle();
}
