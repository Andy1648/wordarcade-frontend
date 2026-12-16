// MarkBadge — a mark's drawn GLYPH inside its COG (ROLL v1, Andy oct5 mockup claude/mockups/roll-v1/MarkCard.dc.html:
// "this is gold"). The cog is twelve teeth + a ring in the TIER colour (markCard/palette.js), black-inked, around a
// dark inner disc; SECRET's teeth are the rainbow (one static colour per tooth — never an animated fill). The glyph
// sits on a hard black drop shadow; once the lazy glyph chunk (markGlyphsRolled.jsx) has loaded, every glyph also
// gets its SHADE (a lower-right crescent), a HIGHLIGHT gleam and EXTRAS (markGlyphFinish.jsx). ART VS MOTION: every
// shape here is vector art; CSS only moves it — the cog spins ONCE on a reveal / hover (MarkCard.css), never loops.
//
// Kept small on purpose: this file rides the menu's index chunk (the worn-mark chip). Payload ratchet.
import { earnedArt } from './earnedArt.js';
import { cloneElement, memo, useEffect, useId, useState } from 'react';
import { CARD_RAR, RAINBOW_TEETH, LOCKED, cardTier } from './markCard/palette.js';
import './MarkBadge.css';

// Rank rims (legacy marks, ranks II–V): the cog's colour once a legacy mark ranks up.
export const RANK_RIMS = [
  { fill: '#C98A4B', line: '#6E3F17' }, // I bronze
  { fill: '#CFD8E3', line: '#5F6F84' }, // II silver
  { fill: '#FFD54A', line: '#A8800F' }, // III gold
  { fill: '#2EFFE0', line: '#0F8F7E' }, // IV cyan
  { fill: '#FF4FA3', line: '#A3175E' }, // V pink
];


const INK = '#0d0618';

// Glyphs, drawn in a 100×100 box centred on (50,50), ~44 units across. Uneven on purpose. Only the legacy (never
// rolled) marks live here; the rollable glyphs are in markGlyphsRolled.jsx (lazy, kit construction).
const GLYPHS = {
  'mk-linguist': (
    <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
      <path d="M50 36 C42 31 32 31 25 34 L25 68 C32 65 42 65 50 70 Z" fill="#fff" />
      <path d="M50 36 C58 31 68 31 75 34 L75 68 C68 65 58 65 50 70 Z" fill="#EDE6FF" />
      <path d="M31 44 L43 44 M31 51 L43 51 M57 44 L69 44 M57 51 L66 51" strokeWidth="2.5" strokeLinecap="round" />
    </g>
  ),
  'mk-eternal': (
    <path
      d="M50 51 C43 41 29 40 28 51 C29 62 43 61 50 51 C57 41 71 40 72 51 C71 62 57 61 50 51 Z"
      fill="none"
      stroke="#9A1AFF"
      strokeWidth="8"
      strokeLinejoin="round"
    />
  ),
  // ---- STEP 49: the eight new marks, same hand: uneven, chunky ink, flat fills ----
  'mk-curator': (
    <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
      <rect x="26" y="34" width="48" height="36" rx="4" fill="#9A1AFF" />
      <path d="M26 42 L38 42 L42 36 L58 36" fill="none" />
      <rect x="32" y="26" width="30" height="16" rx="2" fill="#fff" transform="rotate(-6 47 34)" />
      <path d="M36 32 L54 30" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M50 50 L53 57 L60 58 L55 63 L56 70 L50 66 L44 70 L45 63 L40 58 L47 57 Z" fill="#FFE94A" strokeWidth="2" />
    </g>
  ),
  'mk-legend': (
    <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
      <path d="M24 66 L28 34 L40 48 L50 26 L60 48 L72 34 L76 66 Z" fill="#FFD54A" />
      <path d="M24 66 L76 66 L74 74 L26 74 Z" fill="#A8800F" />
      <circle cx="50" cy="56" r="5" fill="#FF4FA3" strokeWidth="2.5" />
      <circle cx="35" cy="58" r="3.5" fill="#2EFFE0" strokeWidth="2" />
      <circle cx="65" cy="58" r="3.5" fill="#2EFFE0" strokeWidth="2" />
    </g>
  ),
};
// The MARK ROLLS glyphs (29 rollable + 6 permanent) + every glyph's FINISH (shade / highlight / extras) live in markGlyphsRolled.jsx (lazy —
// payload ratchet). A screen that needs them registers them (RollScreen, MarksIndex); a badge drawn before that
// loads the module once and re-draws.
const EXTRA = {};
let FINISH = null;
let extraLoad = null;
export function registerMarkGlyphs(map, finish) {
  Object.assign(EXTRA, map);
  if (finish) FINISH = finish;
}
function loadExtraGlyphs() {
  if (!extraLoad) {
    extraLoad = import('./markGlyphsRolled.jsx').then((m) => registerMarkGlyphs(m.ROLLED_GLYPHS, m.GLYPH_FINISH), () => { extraLoad = null; });
  }
  return extraLoad;
}
/** Fetch the painted art of these gears ahead of the badge that draws them (a board row under the pointer: its profile is
 *  the likely next tap). No ids = only the glyph table. */
export function warmGearArt(ids = []) {
  return loadExtraGlyphs().then(() => {
    for (const id of ids) {
      const el = EXTRA[id];
      const src = id && (earnedArt(id) || (el && el.props && el.props.href));
      if (src) new Image().src = src;
    }
  });
}
// THE GEARS REEL'S ART ON DEMAND (dec16 side-screen art pass): the reel's ~37 off-screen cells used to fetch their painted
// glyph on open (~600K on Fast 3G, only 7 on screen). They now draw without it (`art={false}`) until a spin, and the
// ROLL button warms the whole rollable set on hover / focus / press; a spin waits for its own strip (gearArtReady).
const artSrcOf = (id) => {
  const p = earnedArt(id);
  if (p) return p;
  const el = EXTRA[id];
  return el && el.props && el.props.href ? el.props.href : null;
};
const artDecoded = new Set();
const artLoads = new Map();
const artHeld = new Set(); // the in-flight Image()s: an unreferenced one can be collected mid-load and its decode rejected
const artSubs = new Set();
const decoded = (src) => {
  if (artDecoded.has(src)) return;
  artDecoded.add(src);
  for (const fn of artSubs) fn(src);
};
/** Subscribe to 'a painted glyph just finished decoding' (the reel swaps that cell's placeholder for its art). */
export function onGearArt(fn) {
  artSubs.add(fn);
  return () => { artSubs.delete(fn); };
}
// priority: 'low' = a warm-up (whatever the screen paints goes first), 'high' = the art a spin is about to slow over
const decodeOnce = (src, priority) => {
  if (!artLoads.has(src)) {
    const im = new Image();
    artHeld.add(im);
    im.decoding = 'async';
    if (priority) im.fetchPriority = priority;
    im.src = src;
    const p = (typeof im.decode === 'function' ? im.decode() : new Promise((ok, no) => { im.onload = ok; im.onerror = no; }))
      .then(() => { decoded(src); }, () => { artLoads.delete(src); }) // failed: NOT ready (a spin's hold cap still bounds the wait); retried on the next ask
      .then(() => { artHeld.delete(im); });
    artLoads.set(src, p);
  }
  return artLoads.get(src);
};
const srcsOf = (ids) => [...new Set(ids.map(artSrcOf).filter(Boolean))];
/** URGENT: every painted glyph of these gears fetched (high priority, now, in this order) + decoded. Resolves true once
 *  all are decoded; failures settle too (false), so it always resolves. A spin's slow-down cells ask this way, so they
 *  jump the warm-up queue below. */
export function gearArtReady(ids = []) {
  warmHeld += 1;
  const done = (v) => { warmHeld -= 1; pump(); return v; };
  return loadExtraGlyphs()
    .then(() => Promise.all(srcsOf(ids).map((s) => decodeOnce(s, 'high'))))
    .then(() => srcsOf(ids).every((s) => artDecoded.has(s)))
    .then(done, () => done(false));
}
// THE WARM-UP QUEUE: the whole rollable set (~1.5 MB) is fetched WARM_PAR at a time at low priority - never all at once,
// so a spin's urgent strip (gearArtReady) is never stuck behind 60 queued warm-ups on a slow line.
const WARM_PAR = 6; // a browser's connections per host on HTTP/1.1: the line stays full, and a spin's strip still jumps the queue
const warmQ = [];
let warmLive = 0;
let warmHeld = 0; // urgent asks in flight: no NEW warm-up starts until they land (a slow line is all theirs)
const pump = () => {
  while (!warmHeld && warmLive < WARM_PAR && warmQ.length) {
    const s = warmQ.shift();
    if (artDecoded.has(s) || artLoads.has(s)) continue;
    warmLive += 1;
    decodeOnce(s, 'low').then(() => { warmLive -= 1; pump(); });
  }
};
/** Background: queue these gears' painted glyphs (a no-op for any already fetched or in flight). front = in this order
 *  ahead of everything already queued (a spin's blur cells, in the order they reach the window). */
export function gearArtWarm(ids = [], { front = false } = {}) {
  loadExtraGlyphs().then(() => {
    const add = srcsOf(ids).filter((s) => !artDecoded.has(s) && !artLoads.has(s));
    for (const s of add) { const i = warmQ.indexOf(s); if (i >= 0) warmQ.splice(i, 1); }
    if (front) warmQ.unshift(...add); else warmQ.push(...add);
    pump();
  });
}
// a drawn glyph's own load event marks its art ready too - so waiting for the reel's on-screen cells never adds a request:
// an off-DOM Image() is a LOW-priority fetch, and an on-screen glyph sharing it waits with it (measured: the reel's first
// art 2.9 s -> 5 s on Fast 3G when the wait fetched)
const onGlyphLoad = (e) => { const s = e.currentTarget && e.currentTarget.getAttribute('href'); if (s) decoded(s); };
/** Synchronous: is every painted glyph of these gears already decoded? (false until the glyph table has loaded) */
export function gearArtIsReady(ids = []) {
  if (!FINISH) return false; // the glyph table is not in yet (RollScreen registers it itself, so not extraLoad)
  return ids.every((id) => { const s = artSrcOf(id); return !s || artDecoded.has(s); });
}
const LOCK = (
  <g stroke="#6b5a86" strokeWidth="4" strokeLinejoin="round" fill="none">
    <path d="M38 48 L38 40 C38 30 62 30 62 40 L62 48" />
    <rect x="32" y="48" width="36" height="26" rx="4" fill="#2a1648" />
    <circle cx="50" cy="60" r="3.5" fill="#6b5a86" stroke="none" />
  </g>
);
const SHADOW = { filter: 'drop-shadow(3px 3px 0 #000)' };
const TEETH = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];
/** The COG: twelve black-inked teeth + the ring, in `line` (or the rainbow, one colour a tooth), in a 120 box. */
export function CogRing({ line, rainbow = false }) {
  return (
    <g className="mb-cog">
      <g stroke="#000" strokeWidth="3" strokeLinejoin="round">
        {TEETH.map((a, i) => (
          <rect key={a} x="51" y="1" width="18" height="20" rx="2" fill={rainbow ? RAINBOW_TEETH[i % 5] : line} transform={a ? `rotate(${a} 60 60)` : undefined} />
        ))}
      </g>
      <circle cx="60" cy="60" r="44" fill={line} stroke="#000" strokeWidth="5" />
    </g>
  );
}

/**
 * @param mark        a marks entry ({ id, tier }) or null (an empty slot)
 * @param rank        1..5 — a legacy mark's rank (II–V recolour the cog; V adds the crown)
 * @param locked      the LOCK glyph in a dead grey cog (legacy panels, blank reel cells)
 * @param silhouette  ROLL v1 locked card: the mark's own glyph in solid black, the cog still in its tier colour
 * @param permanent   a PERMANENT (hard-achievement) mark — the cyan cog
 * @param size        px
 * @param cog         false = no cog (MarkCard draws its own, in an HTML layer it can spin on the compositor)
 * @param layered     the menu YOUR GEAR slot (dec12 Chromebook pass): cog, face and glyph as three stacked <svg>s in
 *                    HTML layers, so the slot's idle cog turn + glyph bob are compositor transforms. Rotating an SVG
 *                    <g> repaints the whole badge on the main thread every frame (measured: the menu's last idle cost).
 */
function MarkBadge({ mark, rank = 1, locked = false, silhouette = false, size = 56, className = '', permanent = false, cog = true, layered = false, art = true }) {
  const uid = useId().replace(/[^\w-]/g, '');
  const r = Math.max(1, Math.min(5, rank || 1));
  const dead = locked || !mark;
  const tier = permanent ? 'permanent' : cardTier(mark && mark.tier);
  const pal = CARD_RAR[tier];
  const line = dead ? '#3d3150' : r > 1 ? RANK_RIMS[r - 1].fill : pal.line;
  const rainbow = !dead && r === 1 && tier === 'secret';
  const [, redraw] = useState(0);
  const want = !!mark && !locked && (!(GLYPHS[mark.id] || EXTRA[mark.id]) || !FINISH);
  useEffect(() => {
    if (!want) return undefined;
    let live = true;
    loadExtraGlyphs().then(() => { if (live) redraw((n) => n + 1); });
    return () => { live = false; };
  }, [want]);
  // the EARNED gears are painted now (Andy oct17 "the other legendaries with achievements need to do better"): the
  // sticker in place of the code-drawn glyph, the same box the rolled gears' painted art uses (no finish layer)
  const paintedSrc = !dead && mark ? earnedArt(mark.id) : null;
  const glyph0 = dead ? LOCK : paintedSrc ? <image href={paintedSrc} x="6" y="6" width="88" height="88" /> : GLYPHS[mark.id] || EXTRA[mark.id] || null;
  const glyph = glyph0 && glyph0.type === 'image' ? cloneElement(glyph0, { onLoad: onGlyphLoad }) : glyph0;
  // art={false}: a painted glyph (an <image>) is not drawn - and so not fetched - yet. The cog + face keep the badge's
  // box, and a flat TOKEN (two plain circles in the tier's colours) stands in for the art, so a passing cell is never a hole
  const holder = !!glyph && art === false && glyph.type === 'image';
  const glyphG = glyph && !holder ? (
    <g className={silhouette ? 'mx-sil' : undefined} transform="translate(60 60) scale(1.32) translate(-50 -50)">
      {glyph}
      {!dead && !silhouette && FINISH && !paintedSrc ? FINISH(mark.id, uid) : null}
    </g>
  ) : null;
  const face = <circle cx="60" cy="60" r="35" fill={dead ? '#1a0b2e' : silhouette ? LOCKED.inner : pal.inner} stroke="#000" strokeWidth="4" />;
  const token = holder ? (
    <g className="mb-token">
      <circle cx="60" cy="60" r="21" fill={line} stroke="#000" strokeWidth="4" />
      <circle cx="60" cy="60" r="8" fill={pal.inner} stroke="#000" strokeWidth="3" />
    </g>
  ) : null;
  const crown = !dead && r >= 5 ? <path d="M44 -2 L49 -14 L55 -5 L60 -17 L65 -5 L71 -14 L76 -2 Z" fill="#FFE94A" stroke="#000" strokeWidth="3" strokeLinejoin="round" /> : null;
  if (layered) {
    const box = { viewBox: '0 0 120 120', width: '100%', height: '100%', style: { overflow: 'visible', display: 'block' } };
    return (
      <span className={`mark-badge mb-layered${dead ? ' is-locked' : ''}${silhouette ? ' is-sil' : ''} ${className}`} aria-hidden="true">
        {cog ? <span className="mb-l mb-l-cog"><span className="mb-l mb-l-fast"><svg {...box}><CogRing line={line} rainbow={rainbow} /></svg></span></span> : null}
        <span className="mb-l"><svg {...box}>{face}{token}{crown}</svg></span>
        {glyphG ? <span className="mb-l mb-l-glyph"><svg {...box}><g style={SHADOW}>{glyphG}</g></svg></span> : null}
      </span>
    );
  }
  return (
    <svg
      className={`mark-badge${dead ? ' is-locked' : ''}${silhouette ? ' is-sil' : ''} ${className}`}
      viewBox="0 0 120 120"
      width={size}
      height={size}
      aria-hidden="true"
      style={{ overflow: 'visible' }}
    >
      {cog ? <CogRing line={line} rainbow={rainbow} /> : null}
      {face}
      {token}
      {glyphG ? <g className="mb-glyph" style={SHADOW}>{glyphG}</g> : null}
      {crown}
    </svg>
  );
}

export default memo(MarkBadge);
