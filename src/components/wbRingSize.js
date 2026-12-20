// wbRingSize.js — the ring's diameter, derived from the box it sits in.
//
// THE BUG THIS EXISTS TO KILL. The first ring shipped its diameter as a media-query
// guess (`min(46vw, 62vh)`, `min(42vw, 48vh)`, `min(84vw, 44vh)`) — a number picked
// from the VIEWPORT while the ring actually lives inside a padded stage that also
// owes height to a header, a hero prompt and an input row. The two never agreed: at
// 1366x768 the guess produced a 476px ring inside a 686px-tall budget and the bottom
// of the circle ran off the board; at 1280x720 the shrink-to-fit rule jammed it into
// a 346px column in the left third of a 1148px stage.
//
// So the diameter is COMPUTED from the stage's own box and the height its siblings
// actually measure, never from vw/vh:
//
//   d = clamp(220, min( min(stageW, stageH) * 0.72,   <- the design size
//                       freeHeight,                   <- what the rows leave
//                       freeWidth ),                  <- what the rails leave
//             520)
//
// NO FEEDBACK LOOP, by construction: the stage's height is pinned in CSS (it is a
// dvh box, not content-sized), the top stack and the bottom bar are full-width rows
// whose heights cannot depend on the ring, and the side rails are capped to the ring
// so a long used-word list can never grow the row it shares. Changing --wb-size
// therefore cannot change any input to this function.

export const WB_RING_MIN = 220;
// STEP 53 (Andy oct2: "spread the Word Bomb board out — the middle feels weird"): the ring may now
// grow to 720px (was 520) and, on the wide board, 0.78 of its shorter side (was 0.72) — on a 1920x1080
// board the seats sat inside ±260px of a 1700px stage.
export const WB_RING_MAX = 720;
export const WB_RING_OF_STAGE = 0.72; // the phone STACK's design size (unchanged)
export const WB_RING_OF_STAGE_RAILS = 0.78; // the wide RAILS board's
// RAILS layout only: the grid gives the ring row ALL the slack between the prompt and input rows
// (`auto auto 1fr auto`), so the ring may use it all — minus room for the active seat's YOUR TURN
// flag, which floats above the ring box. The old rule reserved the TALLER stack on BOTH sides, a
// leftover from when the ring row was centred between two equal 1fr tracks.
export const WB_FLAG_ROOM = 28;
// A HARD CEILING ON THE BOARD'S SHORTER SIDE, applied after the 220px design floor.
// On a 320px phone the app frame (a 15px scrollbar gutter each edge plus the wrap's
// own padding) leaves a 274px-wide board, and 0.72 of that is 197px - under the
// floor. The floor would then push the ring to 80% of the board. A ring that crowds
// its board is worse than a slightly small one, so the board always wins: this is
// the only place the 220px floor can be overruled, and only downward.
export const WB_RING_OF_STAGE_MAX = 0.75;
// PHONE (Andy oct2: "the WB phone ring — a layout change, not a formula tweak"). On a phone the board
// is one column and the ring row already takes ALL the slack between the prompt and the input
// (`auto auto 1fr auto`), but the size still came from the old CENTRED layout: the taller stack
// reserved on BOTH sides, then 0.72 of the board's width, then a 0.75 cap. Measured: a 247px ring at
// 390x844 with ~250px of empty height around it, 163px at 360x640. The phone layout sizes the ring to
// the row it actually has — the height between the stacks (minus the YOUR TURN flag) and up to
// WB_RING_OF_WIDTH_PHONE of the board's content width (seats sit INSIDE the square, so it never
// reaches the board's edge).
export const WB_RING_OF_WIDTH_PHONE = 0.92;

/**
 * Pure geometry — exported so it can be unit-tested without a DOM.
 * All inputs are CSS pixels of the STAGE's border box / content box.
 */
export function ringDiameter({
  stageW,
  stageH,
  contentW,
  contentH,
  headH = 0,
  topH,
  botH,
  railW = 0,
  rowGap = 0,
  colGap = 0,
  layout = 'stack',
  // H2c: the cap scales with the board's --wb-k (1 everywhere below the 2200x1250 huge tier).
  ringMax = WB_RING_MAX,
  // the flag is drawn --wb-k times bigger on the huge tier, so its room is too (it ran 6px into the prompt at 2560x1440)
  flagRoom = WB_FLAG_ROOM,
}) {
  // THE HEADER ROW is chrome: it is taken off the TOP of the content box once, and
  // the ring is then centred in what is left (the PLAY AREA). It is the one band
  // that is NOT reserved twice — which is exactly why the header is a row of its
  // own instead of sitting inside the top stack, where its height would have cost
  // the ring double.
  const playH = contentH - (headH ? headH + rowGap : 0);
  // The ring row sits between two EQUAL 1fr tracks (that equality is what centres
  // it in the play area), so each track gets whatever is left over halved — meaning
  // the ring may only take the height that remains after the TALLER of the two
  // stacks has been reserved on BOTH sides.
  const reserved = Math.max(topH, botH) + rowGap;
  if (layout === 'phone') {
    // the ring row's real height: what the header, prompt and input stacks leave, minus the flag
    const rowH = playH - topH - botH - 2 * rowGap - flagRoom;
    const d = Math.min(contentW * WB_RING_OF_WIDTH_PHONE, rowH, ringMax);
    return Math.max(0, Math.floor(d));
  }
  // Rails: whichever leaves MORE — when the two stacks are near-equal the old symmetric reserve is
  // the roomier one (the flag allowance would cost 28px), when they differ the new one is.
  const freeHeight = layout === 'rails'
    ? Math.max(playH - 2 * reserved, playH - topH - botH - 2 * rowGap - flagRoom)
    : playH - 2 * reserved;
  // Same argument horizontally: the rails are equal 1fr tracks either side.
  const freeWidth = contentW - 2 * (railW + colGap);
  const shorterSide = Math.min(stageW, stageH);
  const design = shorterSide * (layout === 'rails' ? WB_RING_OF_STAGE_RAILS : WB_RING_OF_STAGE);
  const d = Math.min(design, freeHeight, freeWidth);
  const floored = Math.max(WB_RING_MIN, Math.min(ringMax, Math.floor(d)));
  // THE FLOOR IS A PREFERENCE; THE SPACE IS A CONSTRAINT. `floored` can raise the ring
  // back up to 220px on a small board, and on a 320x640 phone that put a ring 27px
  // TALLER than the rows actually left - the 6-o'clock seat and its floated name landed
  // on the used-word strip. Clamping by freeHeight here costs nothing on every board
  // where the rows do leave 220px (this term simply isn't the smallest), and is the
  // difference between a slightly small ring and two overlapping captions.
  return Math.floor(Math.min(floored, shorterSide * WB_RING_OF_STAGE_MAX, Math.max(freeHeight, 0)));
}

/**
 * THE SEAT PLATES' PLAN (dec9, Andy: "no overlap in typing box and nearby design ui"). Six or more players sit on plates of
 * a FIXED height (GameScreen.css .wb-ring-6up), so on a short board four rows of them ran past the ring row and over the
 * typing box: 8 players at 1366x625 covered a third of it. `rowH` is the height really left between the prompt and the
 * input bar, and it alone picks the plan:
 *   full - two columns under the bomb;  wide - four columns, half the height;  bare - four columns, and the bomb and the
 *   side lists step out (the prompt already shows the fragment), for a landscape phone or an open keyboard.
 * The used-words strip is NOT part of rowH: `bare` hides it, so counting it would make the plan flip back and forth.
 */
export function seatPlan(rowH, layout, seats = 8) {
  if (layout !== 'phone') return rowH >= 284 ? 'full' : rowH >= 176 ? 'wide' : 'bare';
  // PHONE (dec14, "nothing under 13px"): four columns gave a name ~80px, so 8-player names drew at 6-10px. A phone keeps TWO
  // columns of 30px plates in every plan (a name gets ~165px = 13px); `wide` keeps the bomb above them, `bare` drops it, and
  // when not even the plates fit (a 360x640 phone with the keyboard up: they ran over the clock and the typing box) the
  // plan is `none` - the seats step out until there is room again. The prompt, the clock and the field always stay.
  if (rowH >= 262) return 'full';
  // wide = the plates + the bomb's floor (56px tall) + the used-words strip, which shows in `wide` but is not counted in rowH
  if (rowH >= Math.max(196, platesHeight(seats) + 6 + 56 + WB_USED_ALLOW)) return 'wide';
  return rowH >= platesHeight(seats) ? 'bare' : 'none';
}

/** a phone's plate grid: two columns of 30px plates, 4px apart */
export const WB_PLATE_H = 30;
/** the used-words strip under a phone's `wide` ring (label + one row of chips + the row gap), measured 45px + gap */
export const WB_USED_ALLOW = 52;
export function platesHeight(seats) {
  const rows = Math.ceil(Math.max(1, seats) / 2);
  return rows * WB_PLATE_H + (rows - 1) * 4;
}

const px = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Measure the stage once and write the result to `--wb-size` on it.
 * Returns the diameter it wrote (or null if the stage isn't laid out yet).
 */
export function applyRingSize(stage, { head, top, bottomBar, bottom } = {}) {
  if (!stage) return null;
  // LAYOUT size, never the painted rect. getBoundingClientRect includes every ancestor
  // TRANSFORM, and an accepted word punches/shakes the screen with a brief scale(~1.01). The
  // first accepted word also re-runs this measure (railSample 0 -> 1), so whenever that re-run
  // landed mid-punch the stage read ~7px bigger, the ring was written ~7px bigger, and nothing
  // ever corrected it: a ResizeObserver does not fire when a transform ends. offsetWidth/Height
  // are the untransformed border box (the same kind of read as the rows below), so the ring
  // is a function of LAYOUT only and an accept-time effect cannot change it.
  const box = { width: stage.offsetWidth, height: stage.offsetHeight };
  if (!box.width || !box.height) return null;
  const cs = getComputedStyle(stage);
  const contentW = box.width - px(cs.paddingLeft) - px(cs.paddingRight) - px(cs.borderLeftWidth) - px(cs.borderRightWidth);
  const contentH = box.height - px(cs.paddingTop) - px(cs.paddingBottom) - px(cs.borderTopWidth) - px(cs.borderBottomWidth);
  // `--wb-layout` is the ONE thing CSS tells JS: `rails` = used-words sits in the
  // right rail, `stack` = it sits under the input. Reading it beats duplicating the
  // breakpoint in a matchMedia string that would drift from the stylesheet.
  const stack = cs.getPropertyValue('--wb-layout').trim() === 'stack';
  const railW = stack ? 0 : px(cs.getPropertyValue('--wb-rail'));
  const rowGap = px(cs.rowGap);
  const colGap = stack ? 0 : px(cs.columnGap);
  // HUGE SCREENS (H2c): GameScreen.css sets --wb-k (~1.45) at >=2200x1250 so the ring may grow
  // past the 720px desk cap with the rest of the board. Unset (every smaller screen) -> 1.
  const k = px(cs.getPropertyValue('--wb-k')) || 1;
  const d = ringDiameter({
    stageW: box.width,
    stageH: box.height,
    contentW,
    contentH,
    headH: head ? head.offsetHeight : 0,
    topH: top ? top.offsetHeight : 0,
    botH: (stack ? bottom : bottomBar)?.offsetHeight || 0,
    railW,
    rowGap,
    colGap,
    layout: stack ? 'phone' : 'rails',
    ringMax: WB_RING_MAX * k,
    flagRoom: WB_FLAG_ROOM * k,
  });
  const heights = [head, top, bottomBar].map((el) => (el ? el.offsetHeight : 0));
  const rawRow = Math.floor(contentH - heights[0] - heights[1] - heights[2] - (heights[0] ? 3 : 2) * rowGap);
  const rowH = Math.max(0, rawRow);
  // seat count off the ring's own seats (this runs on resize / re-measure, never per frame or per key)
  const seats = stage.querySelectorAll('.wb-seat').length || 8;
  stage.dataset.seats = seatPlan(rowH, stack ? 'phone' : 'rails', seats);
  stage.style.setProperty('--wb-plates', `${platesHeight(seats)}px`);
  stage.style.setProperty('--wb-rowh', `${rowH}px`);
  // the `none` plan's one-line seat strip (GameScreen.css) hangs in the gaps around the empty row: it needs ~25px there (a
  // 360x640 phone with the keyboard up leaves 27). Shorter, it steps out like main's keyboard-up board.
  stage.dataset.strip = rawRow + 2 * rowGap >= 25 ? 'fits' : 'off';
  stage.style.setProperty('--wb-contentw', `${Math.floor(contentW)}px`);
  stage.style.setProperty('--wb-size', `${d}px`);
  stage.style.setProperty('--wb-sizen', String(Math.round(d))); // unitless twin: lets CSS scale by ring size
  return d;
}
