// KitNavButton.jsx — the v2 02 ICON tile + 03 LEFT RAIL buttons (claude/mockups/v2/KitButtons.dc.html),
// split from KitButton.jsx (which re-exports both) so a screen that needs only these — the menu — loads
// only these and the shared button base (KitNavButton.css). Real <button>s, ≥ 44px, transform/opacity only.
import LockChains from '../lockChains/LockChains.jsx';
import { useEffect, useRef } from 'react';
import FitText from './FitText.jsx';
import KitIcon from './KitIcon.jsx';
import { FX, fx } from './motion.js';
import './tokens.css';
import './KitNavButton.css';

const cx = (...a) => a.filter(Boolean).join(' ');

/**
 * 02 ICON tile. `tag` = rank sticker text (#4); `dot` = a count (or true) for a real to-do.
 */
export function KitIconButton({ icon, art, tone = 'yellow', rot = 0, tag, tagTone, dot, ariaLabel, onClick, className, ...rest }) {
  const dotRef = useRef(null);
  const tagRef = useRef(null);
  const hasDot = dot != null && dot !== false && dot !== 0;
  useEffect(() => {
    if (hasDot && dotRef.current) {
      fx(dotRef.current, FX.dotIn);
    }
  }, [hasDot]);
  useEffect(() => {
    if (hasDot && dotRef.current) {
      const a = dotRef.current.__kitAnim;
      // one beat after the dot lands (the mockup's 1.4s pulse, played once)
      if (!a) fx(dotRef.current, FX.dotBeat);
    }
  }, [dot, hasDot]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (tag != null) fx(tagRef.current, FX.bump);
  }, [tag]);
  return (
    <button type="button" className={cx('kb', 'kb--icon', `kb-tone-${tone}`, className)} style={{ '--kb-rot': `${rot}deg` }} onClick={onClick} aria-label={ariaLabel} {...rest}>
      <span className="kb-shadow" aria-hidden="true" />
      <span className="kb-lip" aria-hidden="true" />
      <span className="kb-iface">
        <span className="kb-ibar" aria-hidden="true" />
        {art ? <span className="kb-art" aria-hidden="true"><img src={art} alt="" aria-hidden="true" draggable="false" /></span> : <KitIcon name={icon} size={44} shadow={2} extras={false} />}
      </span>
      {tag != null && (
        <span ref={tagRef} className={cx('kb-itag', `kb-tone-${tagTone || 'yellow'}`)}>
          {tag}
        </span>
      )}
      {hasDot && (
        <span ref={dotRef} className="kb-idot" aria-hidden="true">
          {dot === true ? '' : dot}
        </span>
      )}
    </button>
  );
}

/**
 * 03 LEFT RAIL item. `tone` / `toneD` = the destination colour and its shade.
 * `value` = the live line under the label — a string, or { full, short } (a narrow slab shows `short`, e.g. "55" for "55 ROLLS") (Andy oct6 SEASON 2 #5: "1,250 WINS", "3 ROLLS", "IN 12 LV", "14/120").
 * `locked` = the gate it opens at ("R2", "LV10"): the face goes dark, the icon becomes the padlock, the value line
 * says the gate, and a tap SHAKES the face instead of opening (the button stays focusable — aria-disabled).
 * `onLocked` = what a tap on the LOCKED tile opens after the shake (the GEARS teaser's preview, dec13: a locked tile that
 * only shook was a dead click for a newcomer). A gate longer than a number ("75 GEMS") shrinks to the tile (FitText).
 */
export function KitRailButton({ icon, art, label, tone = 'yellow', active = false, dot = false, value, locked, onLocked, onClick, className, ...rest }) {
  const ptrRef = useRef(null);
  const dotRef = useRef(null);
  const faceRef = useRef(null);
  useEffect(() => {
    if (active) fx(ptrRef.current, FX.slamSmall);
  }, [active]);
  const showDot = dot && !active && !locked;
  useEffect(() => {
    if (showDot) fx(dotRef.current, FX.dotIn);
  }, [showDot]);
  const click = locked
    ? () => {
        fx(faceRef.current, FX.shake);
        if (onLocked) onLocked();
      }
    : onClick;
  const sub = locked ? locked : value;
  return (
    <span className={cx('kb-rwrap', active && 'is-active', locked && 'is-locked', className)}>
      <button
        type="button"
        className={cx('kb', 'kb--rail', `kb-tone-${locked ? 'off' : tone}`, active && 'is-active', sub != null && sub !== '' && 'has-value')}
        aria-current={active ? 'page' : undefined}
        aria-disabled={locked ? 'true' : undefined}
        onClick={click}
        {...rest}
      >
        <span className="kb-shadow" aria-hidden="true" />
        <span ref={faceRef} className="kb-rface">
          <span className="kb-redge" aria-hidden="true" />
          {locked ? <LockChains wide className="kb-chains" /> : null}
          {/* .kb-rico: the icon's MOTION host (the menu's beat bounce + dot nudge animate it; hover/press animate the
              svg inside), so the three never fight over one transform */}
          <span className="kb-rico" aria-hidden="true">
            {/* `art`: a painted image in the icon's place (the UPGRADES tile wears your POWER form) — the same .kit-icon box,
                so every rail size / hover / beat rule sizes it like the icon it replaces */}
            {art && !locked ? (
              <svg className="kit-icon kit-icon--bare kb-rart" viewBox="0 0 100 100" width={28} height={28} aria-hidden="true" focusable="false" data-icon="art" style={{ '--ki-drop': '2px' }}>
                <image href={art} x="0" y="0" width="100" height="100" preserveAspectRatio="xMidYMid meet" />
              </svg>
            ) : (
              <KitIcon name={icon} size={28} shadow={2} extras={false} />
            )}
          </span>
          <span className="kb-rtext">
            <span className="kb-rlabel">{label}</span>
            {sub != null && sub !== '' && (
              <span className={cx('kb-rval', locked && 'is-lock')}>
                {typeof sub === 'object' ? (
                  <>
                    <span className="kb-rval-full">{sub.full}</span>
                    <FitText className="kb-rval-short">{sub.short}</FitText>
                    {/* TILE (the 2-column desktop rail, feat/menu-rail-2col): the NUMBER big, its unit small under it */}
                    {sub.big != null && (
                      <span className="kb-rval-tile">
                        <FitText className={cx('kb-rval-big', /[A-Z]{4,}/.test(String(sub.big)) && 'is-word')}>{sub.big}</FitText>
                        <span className="kb-rval-unit">{sub.unit}</span>
                      </span>
                    )}
                  </>
                ) : locked ? (
                  <FitText className="kb-rval-lockfit fit-center">{sub}</FitText>
                ) : (
                  sub
                )}
              </span>
            )}
          </span>
        </span>
      </button>
      {active && (
        <svg ref={ptrRef} className={cx('kb-rptr', `kb-tone-${tone}`)} width="22" height="30" viewBox="0 0 22 30" aria-hidden="true" focusable="false">
          <path d="M2 3 L19 15 L2 27 Z" stroke="#000" strokeWidth="4" strokeLinejoin="round" />
        </svg>
      )}
      {showDot && <span ref={dotRef} className="kb-rdot" aria-hidden="true" />}
    </span>
  );
}
