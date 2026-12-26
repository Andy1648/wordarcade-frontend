// ModeDialog.jsx
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { KitCloseButton } from './kit/KitButton.jsx';
import './kit/tokens.css';
import { createPortal } from 'react-dom';
import './ModeDialog.css';
import ModeDialogBackground from './ModeDialogBackground';
import { MODES } from './modeDialogConfig';
import ConnectingContent from './ConnectingContent';
import PackPicker from './PackPicker';
import packs from '../data/packs';
import { reduceMotion } from '../lib/reduceMotion';
import KitIcon from './kit/KitIcon.jsx';
import { GEM_RATING } from './gemRating.js';
import { perWordRateNow } from '../progress/wins';
import { formatRate } from '../format';
import useFitScale from '../lib/useFitScale.js';
import FitText from './kit/FitText.jsx';

const BIG_FIT = { max: 2.4 };


// Open/close feel (fix/dialog-quality item 2): ONE transform+opacity transition on ONE element
// (the shell), 200ms ease-out. No FLIP morph, no separate content transition, no canvas repaint
// competing — the scrim fades separately (CSS, also 200ms) and nothing else animates.
const OPEN_MS = 200;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const OPEN_TRANSITION = `transform ${OPEN_MS}ms ${EASE}, opacity ${OPEN_MS}ms ${EASE}`;

// game.id -> animated-mode key (the prototype's MODES config keys).
const MODE_KEY = {
  'word-bomb': 'bomb',
  'category-blitz': 'blitz',
  chain: 'chain',
  fuse: 'fuse',
  'word-race': 'race',
  'sat-rush': 'sat',
  oddball: 'longshot',
};

function prefersReduced() {
  return reduceMotion();
}

// Darken a #rrggbb hex toward black by `f` (0..1) — used for the colored CTA
// outline (DESIGN: outline is a darker shade of the fill, not black).
function darken(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * (1 - f));
  const g = Math.round(((n >> 8) & 255) * (1 - f));
  const b = Math.round((n & 255) * (1 - f));
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * A mode card expanded into a centered dialog. It fades + scales in as one element
 * (200ms, item 2); `sourceEl` is unused now (the old card→dialog FLIP morph is gone).
 * CREATE/JOIN call back into App's existing room/join flow via onCreate/onJoin. Behind the
 * content sits a STATIC per-mode background (ModeDialogBackground — no canvas, no rAF).
 */
// the art panel: a 2:3 card <= 230px on a PC, a full-width banner on a phone (ModeDialog.css)
const ART_SIZES = '(max-width: 640px) 100vw, 230px';
const cut = (src) => `${src.replace(/\.webp$/, '-400.webp')} 400w, ${src} 640w`;

export default function ModeDialog({ game, sourceEl, onClose, onCreate, onJoin, onPlay, onPlaySolo, connecting, coldStart, gaveUp = null, onRetry, onPlayOffline, blitzPacks, onToggleBlitzPack, onSetAllBlitzPacks, blitzRounds, onSetBlitzRounds }) {
  const shellRef = useRef(null);
  const scrimRef = useRef(null);
  const closingRef = useRef(false);

  const modeKey = MODE_KEY[game.id] || 'bomb';
  const TitleBox = modeKey === 'blitz' ? FitText : 'div'; // the one-line Blitz title fits its box (see the title below)
  const mode = MODES[modeKey];
  // SOLO variant (CHAIN / FUSE): one PLAY button + a per-word wins line, instead of
  // CREATE/JOIN. Driven by `onPlay` being wired AND the mode being flagged solo — the
  // unlocked sibling of LockedPreviewDialog. Everything else (morph, bg, layout) is shared.
  const isSolo = !!onPlay && !!mode.solo;
  // dec12: on a PC the dialog grows to fill the screen (the `scale` property; the fades below drive `transform`)
  // dec14 big screens: up to 2.4x (was the hook's 1.8) so a 2560x1440 dialog fills the screen too; the art is 640x960, so it
  // never draws past its own pixels at the widest art column (260px x 2.4)
  useFitScale(shellRef, BIG_FIT);

  // OPEN: fade + gentle scale-up the shell as ONE element (transform+opacity, 200ms). No FLIP
  // morph, no content stagger, no canvas repaint. `sourceEl` is unused now (the card→dialog
  // morph is gone), kept only for call-site compatibility. Reduced motion drops the scale.
  useLayoutEffect(() => {
    const shell = shellRef.current;
    if (!shell) return undefined;
    const reduce = prefersReduced();
    shell.style.opacity = '0';
    shell.style.transform = reduce ? 'none' : 'scale(0.96)';
    // will-change only for the fade's run: held at rest it pinned the raster, and a dialog scaled up to fill a PC screen
    // (useFitScale) read soft
    shell.style.willChange = 'transform, opacity';
    const settle = window.setTimeout(() => { shell.style.willChange = ''; }, OPEN_MS + 50);
    const raf = requestAnimationFrame(() => {
      shell.style.transition = reduce ? `opacity ${OPEN_MS}ms ${EASE}` : OPEN_TRANSITION;
      shell.style.opacity = '1';
      shell.style.transform = 'scale(1)';
    });
    const scrim = scrimRef.current;
    const scrimRaf = requestAnimationFrame(() => scrim && scrim.classList.add('is-in'));
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(scrimRaf);
      window.clearTimeout(settle);
    };
  }, []);

  // CLOSE: fade + scale the shell back out over the same 200ms, then unmount.
  const handleClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    const shell = shellRef.current;
    const scrim = scrimRef.current;
    if (scrim) scrim.classList.remove('is-in');
    const reduce = prefersReduced();
    if (shell) {
      shell.style.willChange = 'transform, opacity';
      shell.style.transition = reduce ? `opacity ${OPEN_MS}ms ${EASE}` : OPEN_TRANSITION;
      shell.style.opacity = '0';
      if (!reduce) shell.style.transform = 'scale(0.96)';
    }
    window.setTimeout(onClose, OPEN_MS);
  }, [onClose]);

  // Escape closes (matches the scrim click).
  // LAYOUT effect: the listener exists from the commit that shows the dialog — a plain effect runs after paint, so
  // an Escape pressed the instant the dialog appears (CI's mode-dialog flake; a quick player) was lost.
  useLayoutEffect(() => {
    // the Enter that OPENED this dialog can still be dispatching when it mounts (a loaded chunk mounts in the same event):
    // only a key pressed after the mount counts
    const mountedAt = performance.now();
    function onKey(e) {
      if (e.key === 'Escape') handleClose();
      // Enter on the dialog ITSELF (focus lands on the shell when it opens) = its first, primary button — CREATE / the first
      // choice / PLAY (dec12, the keyboard pass: Enter did nothing). Enter on a focused control keeps that control's own action.
      else if (e.key === 'Enter' && !e.repeat && e.timeStamp > mountedAt && shellRef.current && document.activeElement === shellRef.current) {
        const primary = shellRef.current.querySelector('.mode-dialog-btn-create:not(:disabled), .mode-dialog-btn:not(:disabled)');
        if (primary) { e.preventDefault(); primary.click(); }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleClose]);

  // A11y (MED-1): move focus INTO the dialog on open and TRAP Tab inside it, so a keyboard user
  // can't Tab back out to the still-mounted menu cards behind the modal. Matches the SHOP overlay's
  // focus-on-open; adds the containment the mode dialog was missing. Escape still closes (above).
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return undefined;
    shell.focus(); // shell is tabIndex=-1; keyboard user then Tabs through the controls inside
    const onTab = (e) => {
      if (e.key !== 'Tab') return;
      const list = Array.from(
        shell.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      ).filter((el) => !el.disabled && el.offsetParent !== null);
      if (list.length === 0) { e.preventDefault(); shell.focus(); return; }
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || active === shell || !shell.contains(active)) { e.preventDefault(); last.focus(); }
      } else if (active === last || !shell.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };
    shell.addEventListener('keydown', onTab);
    return () => shell.removeEventListener('keydown', onTab);
  }, []);

  const accent = mode.accent;
  const art = game.artLayers || null;
  // WHAT IT PAYS (Andy oct10 "ABSOLUTELY know where the gems come from"; kept through design audit nov2 #4): ONE compact
  // row — the card's gem-friendly rating (1–3 lit gems, gemRating.js) and the base WINS / WORD (the same perWordRateNow
  // the menu card prints; ODDBALL banks on Blitz's rails, as ModeExample says). No sentence.
  const gemsLit = GEM_RATING[game.id] || 0;
  const rateNow = perWordRateNow({ mode: game.id === 'oddball' ? 'category-blitz' : game.id });
  const overlay = (
    <div className="mode-dialog-overlay" role="presentation">
      <div className="mode-dialog-scrim" ref={scrimRef} onClick={handleClose} />
      <div
        className={`mode-dialog-shell${modeKey === 'blitz' ? ' is-blitz' : ''}`}
        ref={shellRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-label={`${mode.t1} ${mode.t2} options`}
        style={{ borderColor: game.baseColor }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* STATIC background layer: a flat 2-stop mode gradient + one static SVG starburst +
            the bottom legibility gradient. No canvas, no rAF (item 1). */}
        <div
          className="mode-dialog-bg"
          aria-hidden="true"
          // FLAT FACETS, not a fade (fine-tune oct2, loop C: the colour-to-black fade broke the flat-colour
          // rule): the mode colour, then a hard-edged darker band — two flat fills, one hard edge.
          style={{ background: `linear-gradient(160deg, ${mode.bg[0]} 0 56%, ${mode.bg[1]} 56% 100%)` }}
        >
          <ModeDialogBackground mode={modeKey} />
          <div className="mode-dialog-legibility" />
        </div>

        <KitCloseButton className="mode-dialog-close" onClick={handleClose} ariaLabel="Close" />

        <div className={`mode-dialog-content${art ? ' has-art' : ''}`}>
          {/* THE HERO (design audit nov2 #4): the mode's own painted card art — its backdrop + hero, the same 2:3 frame
              the menu card shows (already cached by the menu), still. No tagline chip, no EXAMPLE box, no stats list:
              the title, one hook line, the art and the choice. SAT RUSH / WORD RACE have no painted card yet, so none. */}
          {art ? (
            <div className="mode-dialog-art" aria-hidden="true" style={{ '--md-hy': art.heroY || '-11%', '--md-hs': art.heroScale || 0.76, borderColor: darken(game.baseColor, 0.45) }}>
              {/* dec13 image weight: the card's 400px cuts + srcset (a PC dialog draws the art <= 230px wide; it fetched the
                  640s, ~200 KB per mode) - a phone banner / a 2x screen still picks the 640 */}
              <img className="mode-dialog-art-l" src={art.bg} srcSet={cut(art.bg)} sizes={ART_SIZES} alt="" draggable="false" decoding="async" />
              <img className="mode-dialog-art-l mode-dialog-art-hero" src={art.hero} srcSet={cut(art.hero)} sizes={ART_SIZES} alt="" draggable="false" decoding="async" />
            </div>
          ) : null}

          <div className={`mode-dialog-lower${modeKey === 'blitz' ? ' mode-dialog-lower--blitz' : ''}`}>
            {/* the Blitz title is ONE line ("CATEGORY BLITZ"): a FitText box that stops short of the ✕ — in Bungee it never
                scales; a wider fallback font (Google Fonts failed) shrinks to it instead of running under the ✕ */}
            <TitleBox {...(modeKey === 'blitz' ? { as: 'div', min: 0.6 } : {})} className={`mode-dialog-title${modeKey === 'blitz' ? ' md-title-fit' : ''}`} style={{ '--md-len': (isSolo ? String(mode.name) : `${mode.t1} ${mode.t2}`).length }}>
              {isSolo ? (
                <span className="mode-dialog-title-w2" style={{ color: accent }}>
                  {mode.name}
                </span>
              ) : (
                <>
                  <span className="mode-dialog-title-w1">{mode.t1}</span>{' '}
                  <span className="mode-dialog-title-w2" style={{ color: accent }}>
                    {mode.t2}
                  </span>
                </>
              )}
            </TitleBox>
            <div className="mode-dialog-liner">{mode.liner}</div>
            <div className="mode-dialog-payrow" data-testid="mode-dialog-pay">
              {gemsLit ? (
                <span className="mode-dialog-pay-gems" data-gems={gemsLit} role="img" aria-label={`Gem friendly: ${gemsLit} of 3`}>
                  {[1, 2, 3].map((i) => <KitIcon key={i} name="gems" size={20} shadow={1} extras={false} className={i <= gemsLit ? 'is-lit' : 'is-dim'} />)}
                </span>
              ) : null}
              {/* a FitText line (dec14): a big rate on a phone (CHAIN "BASE 62.5K / WORD" at 390) or a wide fallback font scales
                  down to the plate instead of running "/ WORD" out of it; with room to spare it never scales */}
              <FitText min={0.75} className="mode-dialog-pay-wins" data-testid="mode-dialog-wins">
                <KitIcon name="wins" size={22} shadow={1} extras={false} />
                {game.id === 'fuse' ? null : <span className="mode-dialog-pay-k">BASE</span>}
                <b className="mode-dialog-pay-n">{formatRate(rateNow.rate)}</b>
                <span className="mode-dialog-pay-k">/ WORD</span>
              </FitText>
            </div>

            {modeKey === 'blitz' && (
              <PackPicker
                packs={packs}
                selected={blitzPacks}
                onToggle={onToggleBlitzPack}
                onSetAll={onSetAllBlitzPacks}
                rounds={blitzRounds}
                onSetRounds={onSetBlitzRounds}
              />
            )}

            {/* SOLO (CHAIN/FUSE): a single PLAY button (the wins rate now lives in the example
                block above). */}
            {isSolo ? (
              <div className={`mode-dialog-actions${mode.choices ? ' has-choices' : ''}`}>
                {mode.choices ? (
                  mode.choices.map((c, i) => (
                    <button
                      key={c.id}
                      className={`mode-dialog-btn mode-dialog-btn-choice${i === 0 ? ' mode-dialog-btn-create' : ''}`}
                      style={i === 0 ? { background: accent, borderColor: darken(accent, 0.45) } : undefined}
                      onClick={() => onPlay(c.id)}
                      data-choice={c.id}
                    >
                      <span className="mode-dialog-choice-label">{c.label}</span>
                      <span className="mode-dialog-choice-line">{c.line}</span>
                    </button>
                  ))
                ) : (
                  <button
                    className="mode-dialog-btn mode-dialog-btn-create"
                    style={{ background: accent, borderColor: darken(accent, 0.45) }}
                    onClick={() => onPlay()}
                  >
                    PLAY
                  </button>
                )}
              </div>
            ) : (
              /* CREATE/JOIN show the shared CONNECTING… / WAKING THE SERVER…
                 feedback IN PLACE of their label while their action is pending —
                 inside the dialog, above ModeDialog's own scrim (the Homepage
                 bottom-bar indicator would be hidden behind that scrim). Both are
                 disabled while EITHER is pending so a second tap can't double-fire. */
              gaveUp && !connecting ? (
                /* GIVE UP (dec12): the wait ended without a server — say so, and offer the two ways on: the same
                   CREATE / JOIN again, or a mode that needs no server. Never a spinner that never stops. */
                <div className="mode-dialog-gaveup" role="alert" data-testid="connect-gave-up">
                  <div className="mdg-title">{gaveUp.offline ? 'NO INTERNET' : 'SERVER ASLEEP'}</div>
                  <div className="mdg-line">
                    {gaveUp.offline
                      ? 'Rooms need the internet. Solo modes still play.'
                      : 'It didn’t wake up this time. Try again in a moment — or play solo now.'}
                  </div>
                  <div className="mode-dialog-actions">
                    <button
                      className="mode-dialog-btn mode-dialog-btn-create"
                      style={{ background: accent, borderColor: darken(accent, 0.45) }}
                      onClick={onRetry}
                      data-testid="connect-retry"
                    >
                      TRY AGAIN
                    </button>
                    <button className="mode-dialog-btn mode-dialog-btn-join" onClick={onPlayOffline} data-testid="connect-play-solo">
                      PLAY SOLO
                    </button>
                  </div>
                </div>
              ) : (
                <div className={`mode-dialog-actions${onPlaySolo ? ' has-solo' : ''}`}>
                  {/* PLAY SOLO (Word Bomb, feat/wb-solo): straight into a round vs a medium bot - no
                      name screen, no lobby. It LEADS: it is the one path that ends in a live round
                      with no one else involved. PLAY (a room you can share) and JOIN are unchanged. */}
                  {onPlaySolo && (
                    <button
                      className="mode-dialog-btn mode-dialog-btn-solo"
                      style={{ background: accent, borderColor: darken(accent, 0.45) }}
                      onClick={onPlaySolo}
                      disabled={!!connecting}
                    >
                      {connecting === 'solo' ? <ConnectingContent cold={coldStart} /> : mode.lead || 'SOLO'}
                    </button>
                  )}
                  <button
                    className="mode-dialog-btn mode-dialog-btn-create"
                    style={onPlaySolo ? undefined : { background: accent, borderColor: darken(accent, 0.45) }}
                    onClick={onCreate}
                    disabled={!!connecting}
                  >
                    {connecting === 'create' ? <ConnectingContent cold={coldStart} /> : mode.create}
                  </button>
                  <button
                    className="mode-dialog-btn mode-dialog-btn-join"
                    onClick={onJoin}
                    disabled={!!connecting}
                  >
                    {connecting === 'join' ? <ConnectingContent cold={coldStart} /> : 'JOIN'}
                  </button>
                </div>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}
