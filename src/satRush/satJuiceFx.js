// satJuiceFx.js — the SAT JUICE layer (lazy; satJuice.js loads it only under ?satjuice=1). Retro-print, strictly:
// ink, paper and the one red ink. Every effect is a FINITE WAAPI one-shot on transform / opacity, on a FIXED POOL of
// nodes made once on attach (one ring, three fly-ups, one red frame, one slash). Nothing loops; nothing is created per
// verdict; will-change is set for the run of an animation and cleared on its finish. The only layout reads are in
// prime() (the strip appearing, a resize) — a verdict spawns from the cached rects, pure writes.
import './SatJuice.css';
import { formatNum } from '../format';

let layer = null;
let app = null;
let ring = null;
let flies = [];
let flyAt = 0;
let frame = null;
let slash = null;
let tag = null; // SAT GAME: the BOUNTY ×N tag under the stamp
let xp = null; // SAT GAME: the +N XP pop beside the REWARD multiplier
let box = null; // cached rects: { body, score, streak }
let reduced = false;
let onResize = null;

const mk = (cls, text) => {
  const n = document.createElement('div');
  n.className = cls;
  if (text) n.textContent = text;
  layer.appendChild(n);
  return n;
};

export function attach(appEl, { game = false } = {}) {
  detach();
  app = appEl;
  reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  layer = document.createElement('div');
  layer.className = 'sj-layer';
  layer.setAttribute('aria-hidden', 'true');
  ring = mk('sj-ring');
  flies = [mk('sj-fly'), mk('sj-fly'), mk('sj-fly')];
  frame = mk('sj-frame');
  slash = mk('sj-slash');
  if (game) { // SAT GAME's two (only under ?satgame=1 — the juice layer's own pool stays six)
    tag = mk('sj-bounty');
    xp = mk('sj-xp');
  }
  app.appendChild(layer);
  let raf = 0;
  onResize = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(prime);
  };
  window.addEventListener('resize', onResize);
  prime();
}

export function detach() {
  if (onResize) window.removeEventListener('resize', onResize);
  onResize = null;
  if (layer) layer.remove();
  layer = app = ring = frame = slash = tag = xp = box = null;
  flies = [];
}

const rectOf = (sel) => {
  const el = app && app.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, top: r.top, left: r.left } : null;
};

/** Measure the strip and the poster (on mount, a resize, the strip appearing) — never inside a verdict. */
export function prime() {
  if (!app) return;
  const body = rectOf('.sr-body');
  if (!body) return;
  box = {
    body,
    score: rectOf('.sr-hud .sr-hcell:first-child .sr-hval'),
    streak: rectOf('.sr-hud .sr-hcell-streak'),
    hud: rectOf('.sr-hud'), // a phone's HUD wraps to two rows: the LOST tag goes under all of it
    sentence: rectOf('.sr-sentence'), // the BOUNTY tag sits on the solved sentence: above the stamp, never on a choice
    ante: rectOf('.sr-mult'), // the REWARD footer's multiplier: the +N XP rises beside it (open space at every size)
    // where the CAPTURED!! stamp lands down the poster (SatRushPlay.css: top 30% on a short / phone page, 15% else)
    stampAt: window.innerHeight <= 820 || window.innerWidth <= 560 ? 0.37 : 0.24,
  };
}

// one finite run: will-change on for its life, off at its finish
function play(el, frames, opts) {
  if (!el || reduced || document.hidden) return null;
  el.style.willChange = 'transform, opacity';
  const a = el.animate(frames, { fill: 'both', ...opts });
  a.onfinish = a.oncancel = () => {
    el.style.willChange = '';
  };
  return a;
}

// the page's plate takes the hit: a short hard rattle on the poster (the `translate` property, so it composes with
// whatever transform the poster's own slide / lean is wearing)
function rattle(sel, px, ms) {
  const el = app && app.querySelector(sel);
  if (!el || reduced || document.hidden) return;
  const k = [0, px, -px, px * 0.6, -px * 0.4, 0];
  el.animate(
    k.map((v, i) => ({ translate: `${v}px ${i % 2 ? -v / 2 : v / 2}px` })),
    { duration: ms, easing: 'steps(6, end)' }
  );
}

/** A capture: the stamp's impact ring, the plate rattle, the +N flying up into the SCORE cell (which punches on
 *  landing) — and on a streak milestone, a second ring on the STREAK cell. */
export function capture({ gained = 0, streak = 0, milestone = false } = {}) {
  if (!layer || !box) return;
  const { body, score } = box;
  const sx = body.x;
  const sy = body.top + body.h * box.stampAt;
  ring.style.transform = `translate(${sx}px, ${sy}px)`;
  play(ring, [
    { transform: `translate(${sx}px, ${sy}px) translate(-50%, -50%) scale(0.3)`, opacity: 0.9 },
    { transform: `translate(${sx}px, ${sy}px) translate(-50%, -50%) scale(1.7)`, opacity: 0 },
  ], { duration: 420, delay: 60, easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)' });
  rattle('.sr-body', 5, 240);
  if (gained > 0 && score) {
    const f = flies[flyAt++ % flies.length];
    f.textContent = `+${formatNum(gained)}`;
    f.dataset.hot = streak >= 3 ? '1' : '';
    const dx = score.x - sx;
    const dy = score.y - sy;
    const a = play(f, [
      { transform: `translate(${sx}px, ${sy + 30}px) translate(-50%, -50%) scale(0.6) rotate(-6deg)`, opacity: 0 },
      { transform: `translate(${sx}px, ${sy - 10}px) translate(-50%, -50%) scale(1.5) rotate(-6deg)`, opacity: 1, offset: 0.28 },
      { transform: `translate(${sx + dx * 0.45}px, ${sy + dy * 0.6 - 50}px) translate(-50%, -50%) scale(1.15) rotate(4deg)`, opacity: 1, offset: 0.62 },
      { transform: `translate(${score.x}px, ${score.y}px) translate(-50%, -50%) scale(0.5) rotate(0deg)`, opacity: 0 },
    ], { duration: 760, delay: 140, easing: 'cubic-bezier(0.4, 0, 0.6, 1)' });
    if (a) {
      a.addEventListener('finish', () => {
        const v = app && app.querySelector('.sr-hud .sr-hcell:first-child .sr-hval');
        if (v) play(v, [{ transform: 'scale(1)' }, { transform: 'scale(1.55) rotate(-4deg)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'cubic-bezier(0.2, 0.9, 0.2, 1)', fill: 'none' });
      });
    }
  }
  if (milestone && box.streak) rattle('.sr-hud .sr-hcell-streak', 3, 300);
}

/** A miss: the page edge prints in red ink for a beat, a red slash is drawn across the poster, the plate jolts. */
export function miss({ gameOver = false } = {}) {
  if (!layer || !box) return;
  const { body } = box;
  play(frame, [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: gameOver ? 620 : 380, easing: 'ease-out' });
  const w = body.w * 0.86;
  slash.style.width = `${w}px`;
  const at = `translate(${body.x - w / 2}px, ${body.top + body.h * 0.42}px) rotate(-11deg)`;
  play(slash, [
    { transform: `${at} scaleX(0)`, opacity: 1 },
    { transform: `${at} scaleX(1)`, opacity: 1, offset: 0.22 },
    { transform: `${at} scaleX(1)`, opacity: 1, offset: 0.7 },
    { transform: `${at} scaleX(1)`, opacity: 0 },
  ], { duration: 640, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' });
  rattle('.sr-body', 9, 300);
}

// ---- SAT GAME (?satgame=1): the WINS combo as a BOUNTY ×N tag, and the capture's +N XP ----
// the combo tiers that SLAM (red ink, bigger, a plate rattle) instead of just printing
const TIERS = [1.5, 2, 2.5, 3];
let lastMult = 1;

/** A capture: the combo multiplier it now pays at, prints under the stamp; a new tier slams. The XP rises beside the REWARD. */
export function bounty({ mult = 1, xp: gain = 0 } = {}) {
  if (!layer || !box || !tag) return;
  const { body } = box;
  if (mult <= 1.1 + 1e-6) lastMult = 1; // a combo's first word (a new run, or after a break)
  const tier = TIERS.some((t) => lastMult < t - 1e-6 && mult >= t - 1e-6);
  lastMult = mult;
  if (mult > 1.001) {
    tag.textContent = `BOUNTY ×${mult.toFixed(1)}${tier ? '!' : ''}`;
    tag.dataset.tier = tier ? '1' : '';
    tag.dataset.torn = '';
    const sn = box.sentence || body;
    const x = sn.x;
    const y = sn.top + Math.min(sn.h * 0.5, tier ? 34 : 30);
    const at = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    play(tag, tier ? [
      { transform: `${at} rotate(-12deg) scale(3)`, opacity: 0 },
      { transform: `${at} rotate(-5deg) scale(0.85)`, opacity: 1, offset: 0.22 },
      { transform: `${at} rotate(-5deg) scale(1.12)`, opacity: 1, offset: 0.34 },
      { transform: `${at} rotate(-5deg) scale(1)`, opacity: 1, offset: 0.46 },
      { transform: `${at} rotate(-5deg) scale(1)`, opacity: 1, offset: 0.86 },
      { transform: `${at} rotate(-5deg) scale(1)`, opacity: 0 },
    ] : [
      { transform: `${at} rotate(-4deg) translateY(10px) scale(0.6)`, opacity: 0 },
      { transform: `${at} rotate(-4deg) scale(1.08)`, opacity: 1, offset: 0.25 },
      { transform: `${at} rotate(-4deg) scale(1)`, opacity: 1, offset: 0.4 },
      { transform: `${at} rotate(-4deg) scale(1)`, opacity: 1, offset: 0.82 },
      { transform: `${at} rotate(-4deg) translateY(-6px) scale(1)`, opacity: 0 },
    ], { duration: tier ? 780 : 680, delay: tier ? 160 : 220, easing: 'cubic-bezier(0.2, 0.9, 0.2, 1)' }); // gone by ~940 ms: before the next card is live
    if (tier) setTimeout(() => rattle('.sr-body', 7, 260), 260);
  }
  if (gain > 0 && box.ante) {
    xp.textContent = `+${formatNum(Math.round(gain))} XP`;
    const s = box.ante;
    // level with the multiplier and barely rising: the footer's own row, never up into the choices above it
    const at = `translate(${s.left + s.w + 16}px, ${s.y}px) translate(0, -50%)`;
    play(xp, [
      { transform: `${at} translateY(6px) scale(0.5) rotate(6deg)`, opacity: 0 },
      { transform: `${at} translateY(-2px) scale(1.12) rotate(-3deg)`, opacity: 1, offset: 0.22 },
      { transform: `${at} translateY(-4px) scale(1) rotate(0deg)`, opacity: 1, offset: 0.7 },
      { transform: `${at} translateY(-8px) scale(0.94) rotate(0deg)`, opacity: 0 },
    ], { duration: 640, delay: 240, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' });
  }
}

/** A miss broke a live combo: the BOUNTY tag prints its loss and tears off. */
export function bountyBreak() {
  if (!layer || !box || !tag || lastMult <= 1.001) { lastMult = 1; return; }
  tag.textContent = `BOUNTY ×${lastMult.toFixed(1)} LOST`;
  tag.dataset.tier = '';
  tag.dataset.torn = '1';
  lastMult = 1;
  // it tears off the STREAK cell (which just reset), over the empty top of the miss card — never on its teaching text
  const s = box.streak || box.body;
  const h = box.hud || s;
  const at = `translate(${s.x}px, ${h.top + h.h + 28}px) translate(-50%, -50%)`;
  play(tag, [
    { transform: `${at} rotate(-4deg) scale(1.3)`, opacity: 0 },
    { transform: `${at} rotate(-4deg) scale(1)`, opacity: 1, offset: 0.16 },
    { transform: `${at} rotate(-4deg) scale(1)`, opacity: 1, offset: 0.55 },
    { transform: `${at} translate(26px, 70px) rotate(14deg) scale(0.9)`, opacity: 0 },
  ], { duration: 900, delay: 200, easing: 'cubic-bezier(0.5, 0, 0.75, 0.5)' });
}
