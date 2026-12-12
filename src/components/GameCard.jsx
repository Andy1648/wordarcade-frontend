// GameCard.jsx
import LockChains from './lockChains/LockChains.jsx';
import { useEffect, useRef, useState } from 'react';
import { GAME_ART_COMPONENTS } from './GameArt';
import { useMagneticPull } from '../lib/magneticPull';
import { perWordRateNow } from '../progress/wins';
import { modePower } from '../progress/xp';
import { frenzyShort, formatFrenzy } from '../progress/frenzy';
import { useFrenzyClock } from '../frenzy/useFrenzyClock';
import { formatRate, formatMultExact } from '../format';
import KitIcon from './kit/KitIcon.jsx';
import CardLayers from './cardLayers/CardLayers.jsx';
import './GameCard.css';

import { GEM_RATING } from './gemRating.js';
import { reduceMotion, onReduceMotionChange } from '../lib/reduceMotion';

// Per-mode neon accent, consumed as the --card-glow CSS var by the beat-glow
// layer in GameCard.css. Falls back to the card's fill for any other game.
const CARD_NEON = {
  'word-bomb': '#FF6B3D',
  'category-blitz': '#3DA8FF',
  // SAT RUSH is a manga (cream) card: the neon glow does nothing on paper, so its
  // beat/select FX are ink (see [data-game='sat-rush'] in GameCard.css). This
  // keeps the click glitch-pop monochrome ink rather than a coloured flash.
  'sat-rush': '#111111',
  chain: '#2EFFE0',
  fuse: '#FFE94A',
};

// ---- CURSOR-MAGNETIC TILT (shared controller) ----------------------------
// The mode cards sit dead still at rest but lean toward the cursor in 3D - they
// "feel" the cursor from a distance (magnetic), the nearest leaning most. One
// window pointermove listener feeds a shared cursor position and a SINGLE rAF
// loop lerps every mounted card toward its target tilt, so the three cards share
// one listener + one loop instead of each running its own. The lean composes on
// top of each card's static resting rotate (--rest-rot, read from CSS).
const MAXTILT = 22; // deg - peak lean at the card edge nearest the cursor
const RANGE = 560; // px - magnetic falloff radius from each card's centre
const SMOOTH = 0.16; // lerp factor toward the target each frame
const LIFT = 0; // px - extra upward translate while hovered (Andy oct15: "they can tilt but they dont need to jump out" — was 18)

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const magnet = (() => {
  const cards = new Set(); // each: { el, rest, hovered, rx, ry, lift, rect }
  let cursor = null; // {x,y} viewport coords, or null when the pointer is absent
  let raf = 0;
  // Magnetic effect only runs for a fine pointer (mouse) with motion allowed.
  // On touch / reduced-motion we never start the loop, leaving the CSS rest
  // rotate as the static pose.
  let active = false;

  function measure() {
    for (const c of cards) c.rect = c.el.getBoundingClientRect();
  }

  // SLEEPS AT REST (dec12 Chromebook pass): the loop used to reschedule itself every frame forever, rewriting
  // three transforms 60x a second on an idle menu (a style recalc per frame — 32 rAF/s, 20 long tasks per
  // 10 s idle at 4x CPU). It now runs only while a card is still easing toward its target, and wakes on
  // pointer movement / leave / hover. will-change is on only while it runs (CLAUDE.md animation budget).
  function wake() {
    if (!active || raf || !cards.size) return;
    for (const c of cards) c.el.style.willChange = 'transform';
    raf = requestAnimationFrame(frame);
  }
  function sleep() {
    raf = 0;
    for (const c of cards) c.el.style.willChange = '';
  }
  function onMove(e) {
    cursor = { x: e.clientX, y: e.clientY };
    wake();
  }
  function onLeave() {
    cursor = null; // pointer left the window/viewport - settle back to rest
    wake();
  }

  function frame() {
    let moving = false;
    for (const c of cards) {
      let tRx = 0;
      let tRy = 0;
      let tLift = c.hovered ? LIFT : 0;
      if (cursor && c.rect) {
        const cx = c.rect.left + c.rect.width / 2;
        const cy = c.rect.top + c.rect.height / 2;
        const dx = cursor.x - cx;
        const dy = cursor.y - cy;
        const dist = Math.hypot(dx, dy);
        const influence = Math.max(0, 1 - dist / RANGE);
        const halfW = c.rect.width / 2;
        const halfH = c.rect.height / 2;
        tRy = clamp(dx / halfW, -1.5, 1.5) * MAXTILT * influence;
        tRx = -clamp(dy / halfH, -1.5, 1.5) * MAXTILT * influence;
      }
      // Smooth lerp toward the target so motion eases in/out, never snaps.
      c.rx += (tRx - c.rx) * SMOOTH;
      c.ry += (tRy - c.ry) * SMOOTH;
      c.lift += (tLift - c.lift) * SMOOTH;
      if (Math.abs(tRx - c.rx) > 0.01 || Math.abs(tRy - c.ry) > 0.01 || Math.abs(tLift - c.lift) > 0.01) moving = true;
      else { c.rx = tRx; c.ry = tRy; c.lift = tLift; }
      c.el.style.transform =
        `rotate(${c.rest}deg) rotateX(${c.rx.toFixed(2)}deg) ` +
        `rotateY(${c.ry.toFixed(2)}deg) translateY(${(-c.lift).toFixed(2)}px)`;
    }
    if (moving) raf = requestAnimationFrame(frame);
    else sleep();
  }

  function start() {
    active =
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: fine)').matches &&
      !reduceMotion();
    if (!active) return; // touch / reduced-motion: stay static (CSS rest pose)
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('blur', onLeave);
    document.addEventListener('mouseleave', onLeave);
    window.addEventListener('resize', measure);
    measure();
    wake();
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    cursor = null;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('blur', onLeave);
    document.removeEventListener('mouseleave', onLeave);
    window.removeEventListener('resize', measure);
  }

  // Live REDUCE MOTION: flipping the toggle restarts the loop (on → stays at the CSS rest pose).
  onReduceMotionChange(() => {
    if (!cards.size) return;
    stop();
    for (const c of cards) {
      c.el.style.transform = '';
      c.el.style.willChange = '';
    }
    start();
  });

  return {
    register(card) {
      cards.add(card);
      if (cards.size === 1) start();
      else if (active) { card.rect = card.el.getBoundingClientRect(); wake(); }
      // will-change is set by wake() for the life of the loop only — never on a card at rest.
    },
    wake,
    unregister(card) {
      cards.delete(card);
      card.el.style.transform = ''; // hand the rest pose back to CSS
      card.el.style.willChange = '';
      if (cards.size === 0) stop();
    },
  };
})();

/**
 * Renders one game selection card. All visual variation (colors, text,
 * which icon/artwork to show) comes from the `game` object - this
 * component has no hardcoded knowledge of any specific game, so adding
 * a 7th game means adding an entry to gameData.js plus one art component
 * and one icon component, not editing this file.
 *
 * `onSelect` is called with the game's id when a non-disabled card is
 * clicked. The "more soon" card has `enabled: false` and renders without
 * a click handler or hover-lift, matching its disabled visual state.
 */
export default function GameCard({ game, onSelect, onHover, topper, locked = false, difficulty, onLockedSelect, playerLevel = 0, priority = false }) {
  const ArtComponent = GAME_ART_COMPONENTS[game.artKey];

  // The wrapper element + its magnet state. The card object is shared with the
  // module-level controller; mutating `hovered` here lets the rAF loop add the
  // hover lift without a React re-render.
  const wrapRef = useRef(null);
  const cardRef = useRef(null);
  // Magnetic cursor-pull on a NEW OUTER wrapper, composing OUTSIDE the existing
  // tilt/lift (which stays on .game-card-wrap). Gated to fine-pointer + motion.
  const magnetRef = useRef(null);
  useMagneticPull(magnetRef, {
    max: 11,
    base: 8,
  });

  // One-shot chromatic glitch-pop on select: a pure ::before accent (RGB fringe +
  // neon flash) that fires as the card->dialog FLIP morph springs out. It adds NO
  // transform to the card — the morph owns the physical expansion. Cleared after
  // ~200ms (one animation length); the timeout is cleared on unmount.
  const [glitching, setGlitching] = useState(false);
  const glitchTimerRef = useRef(0);
  useEffect(() => () => window.clearTimeout(glitchTimerRef.current), []);

  // Locked (level-gated) cards do nothing on click but shake ONCE (finite 200ms, transform
  // only) — the card stays visible with a padlock + "UNLOCKS AT LV n".
  const [shaking, setShaking] = useState(false);
  const shakeTimerRef = useRef(0);
  useEffect(() => () => window.clearTimeout(shakeTimerRef.current), []);
  function shakeOnce() {
    setShaking(true);
    window.clearTimeout(shakeTimerRef.current);
    shakeTimerRef.current = window.setTimeout(() => setShaking(false), 200);
  }

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const rest = parseFloat(getComputedStyle(el).getPropertyValue('--rest-rot')) || 0;
    const card = { el, rest, hovered: false, rx: 0, ry: 0, lift: 0, rect: null };
    cardRef.current = card;
    magnet.register(card);
    return () => magnet.unregister(card);
  }, []);

  // Mouse hover drives both the existing hover reaction (via onHover) and the
  // magnet's lift. Keyboard focus keeps the onHover reaction but doesn't lift.
  // PAINTED CARD (Andy oct14 art run): the FX layer loads on the first hover only — it is only ever SEEN on hover
  const [fxOn, setFxOn] = useState(false);
  function handleEnter() {
    if (onHover) onHover(game.id);
    if (cardRef.current) { cardRef.current.hovered = true; magnet.wake(); }
    if (game.artLayers && game.artLayers.fx && !fxOn) setFxOn(true);
  }
  function handleLeave() {
    if (onHover) onHover(null);
    if (cardRef.current) { cardRef.current.hovered = false; magnet.wake(); }
  }

  const cardClassName = [
    'game-card',
    game.dashedBorder ? 'dashed-border' : '',
    !game.enabled ? 'disabled' : '',
    game.featured ? 'featured' : '',
    // A mascot sits on this card's top edge - drop the top tape so it doesn't
    // poke through where the character is perched.
    topper ? 'has-topper' : '',
    // One-shot chromatic glitch-pop while a select is animating out.
    glitching ? 'game-card--glitch' : '',
    // Level-gated: dimmed with a padlock; click only shakes.
    locked ? 'locked' : '',
    shaking ? 'game-card--shake' : '',
  ]
    .filter(Boolean)
    .join(' ');

  // Pass the clicked card element up so the homepage can measure it for the
  // card->dialog FLIP morph (the expand starts from exactly this box).
  function handleClick(event) {
    if (locked) {
      shakeOnce(); // gated: a quick tactile shake…
      // …then open the preview dialog (mode rules + payout + unlock level). Falls back to
      // the shake-only behaviour when no handler is wired.
      if (onLockedSelect) onLockedSelect(game.id, event.currentTarget);
      return;
    }
    if (game.enabled) {
      // Fire the one-shot glitch accent, then clear it after the animation length.
      setGlitching(true);
      window.clearTimeout(glitchTimerRef.current);
      glitchTimerRef.current = window.setTimeout(() => setGlitching(false), 200);
      if (onSelect) onSelect(game.id, event.currentTarget);
    }
  }

  function handleKeyDown(event) {
    if ((game.enabled || locked) && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      handleClick(event);
    }
  }

  // Payout preview (what each accepted WORD pays in this mode). Shown on every
  // ENABLED, UNLOCKED card — a locked card shows just its mode name in the bar.
  // ANDY: "Multipliers should SHOW." This printed the BASE rate and appended the REBIRTH
  // multiplier as a separate "(x3)", so the player had to do the multiplication themselves — and
  // even then got the wrong answer, because momentum, level and the equipped mark were in neither
  // number. At R2 / LV40 / momentum 50 the card said "200 WINS / WORD (x9)" for a word that pays
  // 4,830. It now prints THE RESOLVED RATE — what this mode pays for a word right now — and
  // annotates it with everything the player has built, as one multiplier.
  //
  // THE UNIT READS "N WINS / WORD" AGAIN. I had cut "WINS" during the subtraction pass on the
  // grounds that it was printed five times on one screen — and Andy filed the result as a defect:
  // "800 / WORD" does not say what 800 is, and the card is where the player decides which mode to
  // play. A currency name is not decoration.
  // The overflow that cut prompted is real and still handled, but with the right lever: the two
  // halves are separate spans, and the CONTAINER query below drops them in order — " / WORD"
  // first, then " WINS" — only once the card is genuinely too narrow to hold them. At every width
  // the player actually sees on a phone or a laptop, the full unit is there.
  //
  // AND THE CARD SHOWS XP TOO, ABOVE THE WINS. The card was answering "what does this mode pay"
  // in one currency while the bar directly above it counts the other, and the player had no way
  // to connect them. Both lines come out of the SAME perWordRateNow() call — wins are the word's
  // XP ÷ 10, so the two numbers are one number read twice and cannot disagree. The multiplier is
  // the same product for both, which is the point: one stack, two readouts.
  const frenzy = useFrenzyClock();
  const rateNow = game.enabled && !locked ? perWordRateNow({ mode: game.id, difficulty }) : null;
  // The combined multiplier, printed ONCE per line and never on its own — a factor without the
  // value it produced is the defect this pattern exists to prevent.
  // formatMultExact — the RECEIPT's formatter. The one-decimal formatMult printed ×2.02 as ×2 and
  // ×1.05 as ×1.1: a multiplier the game does not apply (fix/payout-honesty).
  // Andy oct2: the MODE factor is now said by the perk line (POWER ×N), so the tag is what the
  // PLAYER has built — REBIRTH × MARK × BOOST (Rebirth Rush) — and a fresh player sees no tag at all.
  // H6 audit M2: the tag says what it is — "(×69.06 BONUS)", with the stack it multiplies in the tooltip.
  const built = rateNow ? rateNow.mult / (rateNow.factors.mode || 1) : 1;
  const multTag = rateNow && Math.abs(built - 1) > 1e-9 && (
    <span className="game-card-payout-mult" title="YOUR BONUS: REBIRTH × MARK × BOOST"> (×{formatMultExact(built)}<span className="game-card-bonus-word"> BONUS</span>)</span>
  );
  // PROGRESSION v11: the card's number is WINS / WORD (words pay WINS only); the tail says what fills the
  // level bar — "BASE 10 XP / LETTER" (every letter typed, × KEY / rebirth / mark in Stats and the shop).
  // THE PERK LINE replaced the XP / WORD line (Andy oct2: "remove XP per word from game-mode
  // screens"; the card's number is the BASE, and it should say what makes a word worth MORE).
  // It names the ONE thing that sets this mode apart, then the universal rule:
  //   SAT RUSH / CHAIN  POWER ×N  — the mode's multiplier against Word Bomb, really paid per word
  //   FUSE              ALL LETTERS → FRENZY ×5 — the timed ×5 its full strip unlocks (a live clock while it runs)
  //   every mode        LONGER WORDS PAY MORE (its own second line since E3)
  // It keeps the .game-card-xp slot (and its fit-to-slot sizing); the " · LONGER…" tail is its own
  // span that drops WHOLE on a narrow card (GameCard.css), so a narrow card keeps the perk head.
  const power = modePower(game.id);
  const isFuse = game.id === 'fuse';
  // less-is-more (Andy oct3): the match-win multiplier ("WIN → YOUR GAME ×7") is NOT on the card.
  // It is said ONCE, by the banner at the start of a multiplayer round with a human rival
  // (MatchWinBanner), and paid/stated on the end-of-game receipt.
  const perkHead = isFuse
    ? (frenzy.active ? `FRENZY ${frenzyShort()} · ${formatFrenzy(frenzy.ms)}` : `ALL LETTERS → FRENZY ${frenzyShort()}`)
    : power > 1 ? `POWER ×${formatMultExact(power)}`
    : null;
  const xpLine = null; // one line per card (Andy oct3 18:55); the perk now sits on the payout line
  // Andy oct5: the card shows the player's REAL pay per word — 10 × length/5 × MODE × 5^R × MARK × BOOST for the
  // reference 5-letter word (perWordRateNow), formatNum — one big number, "781K / WORD", no "BASE", no extra words.
  // MODE is inside the number (SAT's card reads 5× Word Bomb's), so the "POWER ×N" tag is gone; FUSE keeps its
  // FRENZY line (a rule, not a number already in the rate). data-rate carries the same live rate (e2e).
  const fusePerk = isFuse ? perkHead : null;
  const payout = rateNow && (
    <>
      {/* Andy oct10: "BASE" — the 5-letter rate before a word's own bonuses (length, crits), so the player knows a word
          can pay MORE. FUSE has no BASE tag: its FRENZY line already says how it pays more. */}
      {/* Andy oct10: the WINS icon + a bigger number ("we need bigger text but also the icon as well") */}
      <KitIcon name="wins" size={28} shadow={1} extras={false} className="game-card-payout-ico" />
      {!isFuse && <span className="game-card-payout-base">BASE </span>}
      <span className="game-card-payout-num">{formatRate(rateNow.rate)}</span>
      <span className="game-card-payout-per"> / WORD</span>
      {fusePerk && <span className={`game-card-payout-per game-card-perk${frenzy.active ? ' is-live' : ''}`}> · {fusePerk}</span>}
    </>
  );
  void multTag; // the built-bonus tag is no longer printed on the card (kept for the receipt's wording)
  // GEM FRIENDLY (Andy oct10: "on each game card include like the gem icon (but mini) to show how gem friendly it is
  // from 1-3 gems"): lit gems = how many ways this mode pays gems (ModeExample modeGemRows — the dialog says which).
  const gemsLit = GEM_RATING[game.id] || 0;
  const gemRating = gemsLit && game.enabled && !locked ? (
    <span className="game-card-gems" data-gems={gemsLit} aria-label={`Gem friendly: ${gemsLit} of 3`} title={`GEMS ${gemsLit}/3`}>
      {[1, 2, 3].map((i) => <KitIcon key={i} name="gems" size={24} shadow={1} extras={false} className={i <= gemsLit ? 'is-lit' : 'is-dim'} />)}
    </span>
  ) : null;
  // The badge carries its data-driven fill (game.badgeBg / badgeColor) so themes and
  // gameData stay the source of truth; menu.spec asserts its text === game.badgeText.
  const badge = (
    <span
      className="game-card-badge"
      style={{ background: game.badgeBg, color: game.badgeColor, borderColor: game.badgeBorderColor || '#000' }}
    >
      {game.badgeText}
    </span>
  );

  return (
    // Outermost MAGNETIC wrapper (cursor-pull translate + lift shadow) — a new
    // div whose only job is that transform. It composes OUTSIDE the
    // existing tilt/lift (which stays on .game-card-wrap) and re-provides the
    // grid's perspective for the inner 3D tilt. See .game-card-magnet in the CSS.
    <div ref={magnetRef} className="game-card-magnet" data-game={game.id}>
      {/* The grid item: static resting rotate + cursor-tilt via its own shared
          controller, left fully intact — the magnet only wraps it. */}
      <div
      ref={wrapRef}
      className="game-card-wrap"
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      onFocus={() => onHover && onHover(game.id)}
      onBlur={() => onHover && onHover(null)}
    >
      {/* A character perched on the card's top edge, leaning with the wrapper's
          magnetic tilt. Sits above the card; never intercepts pointer events. */}
      {topper}
      <div
        className={cardClassName}
        // --card-glow: the card's mode accent from CARD_NEON, consumed by the
        // beat-glow ::after layer in GameCard.css. Opacity-only pulse — never
        // touches this card's transform.
        style={{ background: game.baseColor, '--card-glow': CARD_NEON[game.id] || game.baseColor }}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        role="button"
        tabIndex={game.enabled || locked ? 0 : -1}
        aria-disabled={!game.enabled || locked}
        aria-label={
          locked
            ? `${game.name.replace('\n', ' ')} — locked, unlocks at level ${game.unlockLevel}`
            : `${game.name.replace('\n', ' ')} - ${game.badgeText}`
        }
      >
        {/* FULL-BLEED SCENE — the ART-LED v2 poster (GameArt.jsx), sliced to cover. */}
        {game.artLayers ? (
          // PAINTED CARD (Andy oct14 "the biggest images out there"): BACKDROP + HERO (+ an FX burst on hover), all one
          // 2:3 frame so they line up; CHAIN / FUSE add PARTS that perform the card's ACT now and then
          // (cardLayers/cardActs.js — finite WAAPI one-shots, transform/opacity only, nothing at rest).
          <CardLayers layers={game.artLayers} fxOn={fxOn} locked={locked} priority={priority} />
        ) : ArtComponent && (
          <div className="game-card-art">
            <ArtComponent />
          </div>
        )}

        {/* Foreground overlay: corner ribbon and the bottom title bar (or,
            for SAT RUSH, the manga masthead + foot). pointer-events:none so the whole
            card face stays one click target. */}
        <div className="game-card-fg">
          {/* Corner ribbon (decorative — the FEATURED / AI status is also in the card's
              aria-label; the ribbon bleeds off the corner, so aria-hidden keeps it out of
              the viewport-integrity clip walk). */}
          {game.featured && <div className="game-card-ribbon is-featured" aria-hidden="true">FEATURED</div>}
          {game.aiJudged && <div className="game-card-ribbon is-ai" aria-hidden="true">AI JUDGED</div>}
          {gemRating}


          {game.id === 'sat-rush' ? (
            <>
              <div className="game-card-masthead">
                <div className="game-card-mh-row">
                  <div className="game-card-name">{game.cardName || game.name}</div>
                </div>
                <div className="game-card-mh-tags">
                  {badge}
                  {game.limited && <span className="game-card-limited-tag" aria-hidden="true">LIMITED</span>}
                </div>
              </div>
              {/* Andy oct9: "the SAT RUSH card doesn't show wins/word — it looks the odd one out". The foot shows the
                  payout like every other card whenever there IS one (the slogan only when the mode can't pay yet). */}
              <div className="game-card-foot">
                {xpLine || payout ? (
                  <>
                    {xpLine && <span className="game-card-xp">{xpLine}</span>}
                    {payout && <span className="game-card-payout" data-rate={rateNow ? rateNow.rate : undefined}>{payout}</span>}
                  </>
                ) : (
                  game.description
                )}
              </div>
            </>
          ) : (
            <div className="game-card-titlebar">
              {badge}
              <div className="game-card-name">{game.cardName || game.name}</div>
              {xpLine && <div className="game-card-xp">{xpLine}</div>}
              {payout && <div className="game-card-payout" data-rate={rateNow.rate}>{payout}</div>}
            </div>
          )}
        </div>

        {/* Level gate (CHAIN/FUSE): the scene dims but stays visible, and the "UNLOCKS AT
            LV n" copy sits on a SOLID plaque so it never reads on raw art (BE-PICKY #11).
            A locked tap still credits XP (useXpCapture) + opens the preview — it just
            doesn't navigate. */}
        {locked && (
          <div className="game-card-lock">
            <LockChains className="game-card-chains" />
            <div className="game-card-lock-plaque">
              {/* Show the PATH, not just the gate: unlock level + how many to go, so
                  "locked" reads as reachable rather than a dead end. */}
              <div className="game-card-lock-label">
                UNLOCKS AT LV {game.unlockLevel}
                <span className="game-card-lock-sub">
                  {/* CLUTTER PASS: no "YOU'RE LV n ·" — the menu's level bar is right there. */}
                  {Math.max(0, game.unlockLevel - playerLevel)} TO GO
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
