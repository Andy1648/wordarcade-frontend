// oddball/world.js — THE PIXEL WORLD (v2, dec9; Andy on the prototype: "love it"). One canvas: five painted lands in a
// strip that wraps for ever, a cannon where you stand, a signpost every 500 m, a flag at your best, and everybody in the
// air. It draws and it animates; it decides nothing. The screens (OddballGame, OddballVersus) tell it who fires how far
// and it calls back when a hero lands.
//
// BUDGET: the canvas is tiny (screen / S, about 340x190) and scaled by CSS. Nothing is measured per frame: resize() is
// handed the box by a ResizeObserver. The loop stops on a hidden tab and when the picture is still (aiming, camera
// settled), so an idle prompt costs nothing. Reduce motion: no trail, no shake, no title hop or drift.
import { flightHeight, flightMs, gainFor, heightAt, travelAt } from './flight.js';
import { heroSprite, loadImg } from './sprites.js';
import { tierFor } from './engine.js';

const GROUND = 150; // the ground line inside the 184px strip
const STRIP_H = 184;
const LAP = 6820; // the strip's width: it wraps
const K = 0.5; // world pixels per metre
const FLASH = 0.35; // s: the fire flash (recoil + boom sprite + the cannon squash)
// the squash over the flash (t 0..1): full on the first frames, spring back by 60% with a small overshoot
const squashAt = (t) => (t < 0.12 ? 1 : t < 0.6 ? 1 - ((t - 0.12) / 0.48) * 1.15 : Math.min(0, -0.15 + ((t - 0.6) / 0.4) * 0.15));
const CX = 124; // where 0 m stands: far enough in that a room's standings (left, on a laptop) don't cover the cannon
const INK = '#140826';
const FOOT = 108; // css px the input bar needs under the ground line
const PILE = 12; // world px: heroes closer than this before a launch are one pile (world.js queue)
const QUEUE_GAP = 22; // the first in the queue stands this far in front of the cannon's spot (its mouth ends 7 px in)
const QUEUE_STEP = 24; // the most room one hero in a queue gets; it shrinks to fit the screen…
const QUEUE_MIN = 9; // …down to this (a phone with eight: they overlap, every face still shows)
const TAG_ROWS = 8; // name tags that would sit on each other climb a line at a time, up to this many (eight in a phone's queue need seven)
const SIGN_EVERY = 500;
const ART = { world: '/oddball/world-v1.webp', cannon: '/oddball/cannon-v1.webp', boom: '/oddball/boom-v1.webp', sign: '/oddball/sign-v1.webp' };

// a 3x5 pixel font for signposts, name tags and the flag
const GLYPHS = {
  0: '75557', 1: '26227', 2: '71747', 3: '71717', 4: '55711', 5: '74717', 6: '74757', 7: '71111', 8: '75757', 9: '75717',
  A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755', I: '72227', J: '11153',
  K: '55655', L: '44447', M: '57755', N: '65555', O: '75557', P: '75744', Q: '75571', R: '65655', S: '34216', T: '72222',
  U: '55557', V: '55552', W: '55577', X: '55255', Y: '55222', Z: '71247', '-': '00700', _: '00007', '.': '00002', '!': '22202',
};
const round = Math.round;
const X = (m) => CX + m * K;

export function createWorld(canvas, { calm = false, onLand = null, onDistance = null, onBonk = null } = {}) {
  const g = canvas.getContext('2d', { alpha: false });
  const art = {};
  let S = 4; let VW = 300; let VH = 190; let GY = 150;
  let unit = 4; // css px per world pixel
  let roof = 0; let blocks = []; // where the words on top end, and every box nothing may be written under (world pixels)
  let mode = 'title'; // title | lobby | aim | fly
  let actors = []; // { id, name, hero, you, m, y, a, fly, sprites, armed }
  let cam = 30; let shake = 0; let flash = 0; let bits = [];
  let best = 0; let raf = 0; let last = 0; let dirty = true; let dead = false; let bonked = false; let shown = -1;
  let still = calm; let paused = false;

  const me = () => actors.find((p) => p.you) || actors[0] || null;

  // ---- art ----
  const artReady = Promise.all(Object.entries(ART).map(([k, src]) => loadImg(src).then((img) => { art[k] = img; }).catch(() => {})));
  artReady.then(() => wake());
  function dress(p) {
    p.sprites = p.sprites || {};
    const load = (pose) => heroSprite(p.hero, pose).then((s) => { if (s) { p.sprites[pose] = s; wake(); } });
    load('hero').then(() => { if (p.you) { load('win'); load('ko'); } });
  }

  // ---- size ----
  /** The box in CSS px, and how many real px one of those is on screen (the app may be zoomed to fit a laptop): the pixel
   *  size S is whole on SCREEN, so the art never shimmers as it scrolls. */
  function resize(cssW, cssH, zoom = 1) {
    if (!(cssW > 0 && cssH > 0)) return;
    const z = zoom > 0 ? zoom : 1;
    const w = cssW * z;
    const h = cssH * z;
    S = Math.max(2, Math.min(Math.max(2, round(h / 190)), Math.max(2, Math.floor(w / 125))));
    VW = Math.ceil(w / S);
    VH = Math.ceil(h / S);
    canvas.width = VW;
    canvas.height = VH;
    canvas.style.width = `${(VW * S) / z}px`;
    canvas.style.height = `${(VH * S) / z}px`;
    GY = round(VH - Math.max(26, (FOOT * z) / S + 8));
    unit = S / z;
    wake();
  }
  /** What the page put over the world, in css px: [{ x, y, w, h, roof }]. Flights stay under the one marked roof, name tags
   *  stay out of all of them. The screens measure when the words change, never per frame. */
  function setCover(list) {
    blocks = list.map((r) => ({ l: r.x / unit, t: r.y / unit, r: (r.x + r.w) / unit, b: (r.y + r.h) / unit }));
    roof = Math.ceil(Math.max(0, ...list.filter((r) => r.roof).map((r) => r.y + r.h)) / unit) + 2;
    wake();
  }

  // ---- particles (one capped list, no nodes) ----
  function bit(x, y, c, vx, vy, n = 2) {
    if (bits.length < 160) bits.push({ x, y, c, vx, vy, n, l: 1 });
  }
  function burst(x, y, colors, n) {
    if (still) return;
    for (let i = 0; i < n; i++) bit(x, y, colors[i % colors.length], (Math.random() - 0.5) * 130, -Math.random() * 110 - 15, 2 + (i % 3));
  }

  // ---- the game drives these ----
  /** list: [{ id, name, hero, you, m }] — keeps a hero's sprites when the id stays. */
  function setActors(list) {
    const old = new Map(actors.map((p) => [p.id, p]));
    actors = list.map((x) => {
      const was = old.get(x.id);
      const p = { y: 0, a: 0, fly: null, armed: false, ...x, sprites: was && was.hero === x.hero ? was.sprites : {} };
      if (!was || was.hero !== x.hero) dress(p);
      return p;
    });
    wake();
  }
  function title() { mode = 'title'; wake(); }
  /** A room's waiting room: everybody in it stands in a row. */
  function lobby() { mode = 'lobby'; cam = 30; wake(); }
  function aim() {
    mode = 'aim';
    bonked = false;
    for (const p of actors) { p.fly = null; p.y = 0; p.a = 0; p.armed = false; p.dud = false; }
    if (cam < 30) cam = 30;
    wake();
  }
  /** A versus opponent has an answer in (they hop on the spot). */
  function arm(id) { const p = actors.find((x) => x.id === id); if (p) { p.armed = true; wake(); } }
  function setBest(m) { best = Number(m) || 0; wake(); }

  /** A paused solo run: everything hangs where it is. */
  function pause(on) { paused = !!on; if (!on) wake(); }
  /** Where everybody is right now (the live standings poll this while they fly). */
  const places = () => actors.map((p) => ({ id: p.id, m: p.m }));
  /** SKIP in the air: one flyer (or all of them) comes straight down. Distances don't change. */
  function skip(id = null) { for (const p of actors) if (p.fly && (id === null || p.id === id)) p.fly.t = Math.max(p.fly.t, 0.97); wake(); }

  /** Fire (n = 0) or bounce (n > 0) an actor. ms / gain default to the shared rules; the server's win when given. */
  function shoot(id, { points, n = 0, bonk = false, gain = null, ms = null }) {
    const p = actors.find((x) => x.id === id);
    if (!p) return;
    mode = 'fly';
    p.dud = !points;
    p.y = 0;
    p.fly = { points, n, bonk, from: p.m, gain: gain === null ? gainFor(points, n, bonk) : gain, t: 0, d: (ms === null ? flightMs(points, n) : ms) / 1000, h: flightHeight(points, n) };
    if (n === 0 && p.you) {
      flash = FLASH;
      if (!still) shake = 1;
      burst(X(p.m) + 16, 40, ['#ffe94a', '#ff6b3d', '#ffffff'], 26);
    }
    wake();
  }

  function land(p) {
    const f = p.fly;
    p.m = f.from + f.gain;
    p.y = 0;
    p.a = 0;
    p.fly = null;
    burst(X(p.m), 2, ['#ffffff', tierFor(f.points).deep, '#ffe94a'], p.you ? 26 : 8);
    if (p.you && !still) shake = 0.5 + f.points / 160;
    if (onLand) onLand(p.id, f.n);
  }

  // ---- drawing ----
  function tiny(text, x, y, c) {
    const s = String(text).toUpperCase();
    const x0 = round(x - (s.length * 4 - 1) / 2);
    for (let pass = 0; pass < 2; pass++) {
      g.fillStyle = pass ? c : INK;
      for (let i = 0; i < s.length; i++) {
        const rows = GLYPHS[s[i]];
        if (!rows) continue;
        for (let j = 0; j < 5; j++) {
          for (let k = 0; k < 3; k++) {
            if ((+rows[j] >> (2 - k)) & 1) {
              if (pass) g.fillRect(x0 + i * 4 + k, y + j, 1, 1);
              else g.fillRect(x0 + i * 4 + k - 1, y + j - 1, 3, 3);
            }
          }
        }
      }
    }
  }
  function sprite(img, w, h, x, y, a = 0, kx = 1, ky = 1) {
    if (!img || x < -60 || x > VW + 60) return;
    g.save();
    g.translate(round(x), round(y));
    if (kx !== 1 || ky !== 1) g.scale(kx, ky); // a squash, anchored on the sprite's foot
    if (a) { // turns in eighths, so a spinning sprite stays pixel art
      g.translate(0, -h / 2);
      g.rotate(round(a / (Math.PI / 8)) * (Math.PI / 8));
      g.translate(0, h / 2);
    }
    g.drawImage(img, -(w >> 1), -h);
    g.restore();
  }
  function strip(sx, sy, sh, dy, dh) {
    let x = ((sx % LAP) + LAP) % LAP;
    let d = 0;
    while (d < VW) {
      const w = Math.min(VW - d, LAP - x);
      g.drawImage(art.world, x, sy, w, sh, d, dy, w, dh);
      d += w;
      x = 0;
    }
  }
  function poseOf(p) {
    const s = p.sprites;
    if (p.fly && !p.dud) return s.win || s.hero;
    if (p.dud) return s.ko || s.hero;
    return s.hero;
  }

  /** THE QUEUE (dec13): before a launch, everybody standing on one spot (all of a room at 0 m on the first prompt; two who
   *  landed together later) was one pile — one sprite, one name tag. Each pile fans out along the ground: the one at the
   *  cannon lines up in front of its mouth, any other spreads around where they landed, a step apart that shrinks to fit the
   *  screen. Positions only (the art is the same), worked out from the actors each frame — no layout, no nodes.
   *  Returns id -> x on screen (world px) for the heroes that move; everybody else stands at their own distance. */
  function queue(you, cx) {
    const youX = X(you.m) - cx;
    const piles = [];
    for (const q of actors) {
      if (q.you || q.fly) continue;
      const x = X(q.m) - cx;
      const pile = piles.find((p) => Math.abs(p.x - x) < PILE);
      if (pile) pile.list.push(q); else piles.push({ x, list: [q] });
    }
    const out = new Map();
    for (const pile of piles) {
      const n = pile.list.length;
      const atCannon = Math.abs(pile.x - youX) < PILE;
      if (n < 2 && !atCannon) continue;
      if (atCannon) {
        const from = youX + QUEUE_GAP;
        const step = n > 1 ? Math.max(QUEUE_MIN, Math.min(QUEUE_STEP, (VW - 12 - from) / (n - 1))) : 0;
        pile.list.forEach((q, j) => out.set(q.id, from + j * step));
      } else {
        const step = Math.max(QUEUE_MIN, Math.min(QUEUE_STEP, (VW - 24) / (n - 1)));
        pile.list.forEach((q, j) => out.set(q.id, Math.min(VW - 12, Math.max(12, pile.x + (j - (n - 1) / 2) * step))));
      }
    }
    return out;
  }

  function step(dt) {
    for (const p of actors) {
      const f = p.fly;
      if (!f) continue;
      f.t += dt / f.d;
      const u = Math.min(1, f.t);
      p.m = f.from + f.gain * travelAt(u);
      const cap = Math.max(6, GY - (actors.length > 1 ? 46 : 36) - roof); // a hero, plus a name tag in a room, under the word
      p.y = heightAt(u, f.h, cap, !f.n);
      p.a = f.points ? u * Math.PI * 2 * (1 + round(f.points / 25)) : 0;
      if (f.bonk && u > 0.45 && !f.hit) {
        f.hit = true;
        burst(X(p.m), p.y + 16, ['#ffffff', '#ffe94a', '#e0352b'], 14);
        if (!bonked) {
          bonked = true;
          if (!still) shake = 1;
          if (onBonk) onBonk();
        }
      }
      if (p.you && !still) bit(X(p.m), p.y + 14, ['#ff4fa3', '#ffe94a', '#ffffff'][(Math.random() * 3) | 0], -20, 0, 3);
      if (u >= 1) land(p);
    }
  }

  function draw(now, dt) {
    const you = me();
    let want = 30;
    if (mode === 'title') want = 30 + (still ? 0 : (now / 1000) * 14);
    else if (you && mode !== 'lobby') want = X(you.m) - VW * (mode === 'aim' ? (VW < 200 ? 0.3 : 0.28) : 0.46);
    want = Math.max(30, want);
    cam = mode === 'title' ? want : cam + (want - cam) * Math.min(1, dt * (mode === 'fly' ? 12 : 6));
    if (Math.abs(want - cam) < 0.4) cam = want;
    shake = Math.max(0, shake - dt * 2.6);
    flash = Math.max(0, flash - dt);
    const sx = shake ? round((Math.random() - 0.5) * 6 * shake) : 0;
    const sy = shake ? round((Math.random() - 0.5) * 6 * shake) : 0;
    const cx = round(cam);
    g.imageSmoothingEnabled = false;
    g.setTransform(1, 0, 0, 1, sx, sy);
    const top = GY - GROUND;
    if (top > 0) strip(cx, 0, 1, -8, top + 8);
    strip(cx, 0, STRIP_H, top, STRIP_H);
    for (let y = GY + 33; y < VH + 4; y += 14) strip(cx, 169, 14, y, 14);

    if (mode === 'title') {
      const s = you && (you.sprites.win || you.sprites.hero);
      const hop = still ? 0 : Math.abs(Math.sin(now / 260)) * 16;
      // stand clear of the title's button column (Oddball.css .ob-title .ob-btns, 392px wide → 196 css px a side): at 3 css
      // px a world px (1366x625) a fixed 72 put BOMB under ENDLESS (dec12 PC fill)
      if (s && VH > 130) sprite(s.img, s.w, s.h, VW > 220 ? VW / 2 - Math.max(72, Math.min(Math.ceil(196 / S) + 26, VW / 2 - 20)) : VW / 2, GY + 5 - hop);
    } else if (mode === 'lobby') {
      const gap = Math.min(46, (VW - 34) / Math.max(1, actors.length - 1));
      actors.forEach((p, i) => {
        const s = p.sprites.hero;
        if (s) sprite(s.img, s.w, s.h, VW / 2 + (i - (actors.length - 1) / 2) * gap, GY + 6 + (i % 2) * 5);
      });
    } else if (you) {
      const from = Math.max(SIGN_EVERY, Math.floor((cx - CX) / K / SIGN_EVERY) * SIGN_EVERY);
      for (let m = from; X(m) < cx + VW + 40; m += SIGN_EVERY) {
        if (art.sign) sprite(art.sign, art.sign.width, art.sign.height, X(m) - cx, GY + 4);
        tiny(m, X(m) - cx - 2, GY - 22, '#ffffff');
      }
      if (best > 200) {
        const x = round(X(best) - cx);
        g.fillStyle = INK; g.fillRect(x - 1, GY - 46, 4, 50); g.fillRect(x + 2, GY - 47, 25, 13);
        g.fillStyle = '#ffe94a'; g.fillRect(x, GY - 45, 2, 48); g.fillRect(x + 2, GY - 46, 24, 11);
        tiny('BEST', x + 14, GY - 43, '#ffffff');
      }
      const loaded = mode === 'aim';
      if (loaded || (you.fly && you.fly.n === 0)) {
        const m = you.fly ? you.fly.from : you.m;
        // dec25 audit #2: the cannon SQUASHES the frame you fire (wide + flat on its foot), then springs back as it recoils
        const sq = flash > 0 && !still ? squashAt(1 - flash / FLASH) : 0;
        if (art.cannon) sprite(art.cannon, art.cannon.width, art.cannon.height, X(m) - 14 - cx - (flash ? round(flash * 14) : 0), GY + 8, 0, 1 + 0.2 * sq, 1 - 0.24 * sq);
        if (flash > 0.12 && art.boom) sprite(art.boom, art.boom.width, art.boom.height, X(m) + 10 - cx, GY - 18);
      }
      const many = actors.length > 1;
      const spot = loaded && many ? queue(you, cx) : null;
      let i = 0;
      const tags = [];
      for (const p of [...actors.filter((q) => q !== you), you]) { // you last: nobody stands in front of you
        if (!p.you) i += 1;
        if (p.you && loaded) continue; // you are in the barrel
        const s = poseOf(p);
        const off = p.you ? 0 : (i % 5) * 2 - 3;
        const y = loaded && p.armed && !still ? Math.abs(Math.sin(now / 130 + i)) * 4 : p.y;
        const at = spot && spot.has(p.id) ? spot.get(p.id) : X(p.m) - cx;
        if (s) sprite(s.img, s.w, s.h, at, GY + 6 + off - y, p.a);
        if (many) tags.push({ text: String(p.name).slice(0, 10), x: at, y: GY - 36 + (spot ? 0 : off) - y, you: p.you }); // a queue's tags share one baseline: their rows line up
      }
      // name tags: yours first; one that would sit on another goes one line up, or is left out (the standings have it)
      const put = [];
      for (const t of tags.sort((a, b) => (b.you ? 1 : 0) - (a.you ? 1 : 0))) {
        const half = t.text.length * 2 + 1;
        t.x = Math.min(Math.max(t.x, half + 1), VW - half - 1); // a hero at the edge keeps a whole name tag over it
        const clash = () => put.some((o) => Math.abs(o.x - t.x) < o.half + half && Math.abs(o.y - t.y) < 8);
        // a line up for every clash, up to TAG_ROWS (a queue of eight at the cannon needs seven on a phone; a PC two)
        for (let r = 1; r < TAG_ROWS && clash(); r++) t.y -= 8;
        if (clash()) continue;
        put.push({ x: t.x, y: t.y, half });
        if (blocks.some((b) => t.x + half > b.l && t.x - half < b.r && t.y + 6 > b.t && t.y - 1 < b.b)) continue;
        tiny(t.text, t.x, t.y, t.you ? '#ffe94a' : '#ffffff');
      }
    }
    if (bits.length) {
      for (const b of bits) {
        b.l -= dt * 1.7;
        b.x += b.vx * dt;
        b.y -= b.vy * dt;
        b.vy += 240 * dt;
        if (b.l > 0) {
          g.fillStyle = b.c;
          const n = Math.max(1, round(b.n * b.l));
          g.fillRect(round(b.x - cx), round(GY - Math.max(0, b.y)), n, n);
        }
      }
      bits = bits.filter((b) => b.l > 0);
    }
    return want !== cam;
  }

  // ---- the loop: runs only while something moves ----
  function frame(now) {
    raf = 0;
    if (dead || paused || document.hidden) return;
    const dt = Math.min(0.04, (now - last) / 1000 || 0);
    last = now;
    dirty = false;
    step(dt);
    let moving = false;
    if (art.world) moving = draw(now, dt);
    const you = me();
    if (you && onDistance && round(you.m) !== shown && mode !== 'title' && mode !== 'lobby') { shown = round(you.m); onDistance(shown); }
    const busy = moving || shake > 0 || flash > 0 || bits.length > 0 || actors.some((p) => p.fly || (p.armed && !still)) || (mode === 'title' && !still);
    if (busy || dirty) raf = requestAnimationFrame(frame);
  }
  function wake() {
    dirty = true;
    if (!raf && !dead && !paused && !document.hidden) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }
  const onVisible = () => { if (!document.hidden) wake(); };
  document.addEventListener('visibilitychange', onVisible);

  return {
    ready: artReady,
    resize, setCover, setActors, title, lobby, aim, arm, shoot, setBest, pause, skip, places,
    setCalm(v) { still = !!v; wake(); },
    me,
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisible);
    },
  };
}
