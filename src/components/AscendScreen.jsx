// AscendScreen.jsx — THE ASCENSION MOMENT (dec6, Andy "Yes, build it"; design locked nov13 v2). Opened from the REBIRTH
// screen's gold ASCEND button once R ≥ 10 + 5 × ★. Readable with no text to parse (Andy: "anything needing explanation
// fails"): the next WORLD's painting sits in the orb, ×2 FOREVER under it, a KEEP row and a RESET row of icons, and the
// one instruction — HOLD SPACE (phone: hold the orb). Proven in the POWERS LAB round 2 (/?powers=2, PROGRESSION):
// holding charges the orb, the screen rumbles harder, A-S-C-E-N-D lights letter by letter, letting go drains it; full
// sends ONE lb_ascend (performAscend) and the new world SLAMS in behind a white flash.
//
// Motion: finite WAAPI one-shots + per-frame transform / stroke writes while the hold runs (no layout reads in the loop,
// nothing loops at rest). Reduced motion: no rumble, the ring still fills.
import { useEffect, useReducer, useRef } from 'react';
import './AscendScreen.css';
import { KitBackButton } from './kit/index.js';
import { performAscend } from '../leaderboard/serverRebirth';
import { rebirthRefusalText } from '../leaderboard/rebirthFlow';
import { nextWorld, announceWorld } from '../theme/worlds';
import { wakeAscendAudio, ascendRiser, ascendDrop, ascendBoom } from '../audio/ascendSounds';
import { formatNum } from '../format';
import { inkForAscend } from '../progress/v3/skills';

const HOLD_MS = 2200;
const WORD = 'ASCEND';
const reduced = () => {
  try { return document.documentElement.hasAttribute('data-reduce-motion'); } catch { return false; }
};
function play(el, frames, opts) {
  if (!el || !el.animate) return;
  el.style.willChange = 'transform, opacity';
  const a = el.animate(frames, { fill: 'forwards', ...opts });
  a.onfinish = () => { el.style.willChange = ''; };
}

const KEEP = [
  { icon: '/icons/gears-v2.webp', label: 'GEAR' },
  { icon: '/icons/gems.webp', label: 'GEMS' },
  { icon: '/icons/achievements.webp', label: 'TROPHIES' },
];
const RESET = [
  { icon: '/icons/stats.webp', label: 'LEVEL' },
  { icon: '/icons/rebirth.webp', label: 'REBIRTHS' },
  { icon: '/icons/upgrades.webp', label: 'POWER' },
  { icon: '/icons/wins.webp', label: 'WINS' },
];

/**
 * @param {{ stars:number, rebirths:number, econ:object, touch:boolean, onClose:()=>void, onDone:()=>void }} p
 */
export default function AscendScreen({ stars, rebirths, econ, touch, onClose, onDone }) {
  const [, bump] = useReducer((x) => x + 1, 0);
  const st = useRef({ c: 0, holding: false, sent: false, done: false, lit: 0, riser: null, msg: null, landed: null });
  const el = useRef({});
  const world = nextWorld(stars);
  const head = econ && econ.ascendHeadStart ? econ.ascendHeadStart(rebirths, stars) : 0;
  const mult = econ && econ.starMult ? econ.starMult(stars + 1) : 2 ** (stars + 1);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (t) => {
      raf = requestAnimationFrame(loop);
      const s = st.current;
      const dt = Math.min(64, t - last);
      last = t;
      if (s.sent) return;
      if (s.holding) s.c = Math.min(1, s.c + dt / HOLD_MS);
      else if (s.c > 0) s.c = Math.max(0, s.c - (2 * dt) / HOLD_MS);
      const E = el.current;
      if (E.ring) E.ring.setAttribute('stroke-dashoffset', String(100 * (1 - s.c)));
      if (E.orb) {
        const k = reduced() ? 0 : s.c * s.c * 8;
        E.orb.style.transform = `translate(${((Math.random() - 0.5) * k).toFixed(1)}px, ${((Math.random() - 0.5) * k).toFixed(1)}px) scale(${(1 + 0.18 * s.c).toFixed(3)})`;
      }
      if (E.glow) E.glow.style.opacity = String((s.c * 0.85).toFixed(3));
      const lit = Math.floor(s.c * (WORD.length + 0.01));
      if (lit !== s.lit) { s.lit = lit; bump(); }
      if (s.c >= 1) send();
    };
    raf = requestAnimationFrame(loop);
    const down = (e) => {
      if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) hold(true); }
      else if (e.key === 'Escape' && !st.current.sent) { e.preventDefault(); onClose(); }
    };
    const up = (e) => { if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); hold(false); } };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    const s0 = st.current;
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      if (s0.riser) s0.riser.stop(0.05);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function hold(on) {
    const s = st.current;
    if (s.sent || s.holding === on) return;
    s.holding = on;
    wakeAscendAudio();
    if (on) {
      s.msg = null;
      s.riser = ascendRiser((HOLD_MS * (1 - s.c)) / 1000);
    } else {
      if (s.riser) s.riser.stop(0.1);
      s.riser = null;
      if (s.c > 0.05) ascendDrop();
    }
    bump();
  }

  async function send() {
    const s = st.current;
    if (s.sent) return;
    s.sent = true;
    s.holding = false;
    if (s.riser) s.riser.stop(0.05);
    s.riser = null;
    bump();
    let res = null;
    try { res = await performAscend(); } catch { res = null; }
    if (!res || !res.ok) {
      s.sent = false;
      s.c = 0;
      s.lit = 0;
      s.msg = rebirthRefusalText(res) || 'ASCENSION DIDN’T GO THROUGH — TRY AGAIN';
      ascendDrop();
      bump();
      return;
    }
    s.done = true;
    s.landed = { stars: Number(res.stars) || stars + 1, head: Number(res.headStart) || 0 };
    ascendBoom();
    const E = el.current;
    play(E.flash, [{ opacity: 0.95 }, { opacity: 0 }], { duration: 560, easing: 'ease-out' });
    // the new world paints behind the flash (and its music takes over — useMusicPlayer hears 'taw:world')
    setTimeout(() => announceWorld(s.landed.stars), 90);
    if (!reduced()) {
      play(E.stamp, [
        { opacity: 0, transform: 'translate(-50%, -50%) rotate(-12deg) scale(2.3)', easing: 'cubic-bezier(.2,1.3,.4,1)' }, // the ease shapes the SLAM only
        { opacity: 1, transform: 'translate(-50%, -50%) rotate(-4deg) scale(0.92)', offset: 0.14 },
        { opacity: 1, transform: 'translate(-50%, -50%) rotate(-5deg) scale(1.04)', offset: 0.22 },
        { opacity: 1, transform: 'translate(-50%, -50%) rotate(-5deg) scale(1)', offset: 0.88 },
        { opacity: 0, transform: 'translate(-50%, -58%) rotate(-5deg) scale(0.97)' },
      ], { duration: 2600 });
      play(E.burst, [
        { opacity: 1, transform: 'translate(-50%, -50%) scale(0.3) rotate(0deg)' },
        { opacity: 1, transform: 'translate(-50%, -50%) scale(1.25) rotate(14deg)', offset: 0.4 },
        { opacity: 0, transform: 'translate(-50%, -50%) scale(1.45) rotate(24deg)' },
      ], { duration: 950 });
    } else {
      play(E.stamp, [{ opacity: 1, transform: 'translate(-50%, -50%) rotate(-5deg)' }, { opacity: 1, transform: 'translate(-50%, -50%) rotate(-5deg)', offset: 0.9 }, { opacity: 0, transform: 'translate(-50%, -50%) rotate(-5deg)' }], { duration: 2600 });
    }
    bump();
    setTimeout(() => onDone(), 2800);
  }

  const s = st.current;
  const pd = (e) => { e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ } hold(true); };
  const pu = (e) => { e.preventDefault(); hold(false); };
  const landedWorld = s.landed ? world : null;
  return (
    <div className={`asc${s.holding ? ' is-holding' : ''}${s.done ? ' is-done' : ''}`} role="dialog" aria-modal="true" aria-label="Ascend">
      <div className="asc-glow" ref={(e) => { el.current.glow = e; }} aria-hidden="true" />
      <header className="asc-head">
        <KitBackButton label="BACK" ariaLabel="Back to rebirth" onClick={() => { if (!s.sent) onClose(); }} className="asc-back" />
        <div className="asc-word" aria-label="Ascend">
          {WORD.split('').map((ch, i) => <span key={i} className={i < s.lit || s.done ? 'on' : ''}>{ch}</span>)}
        </div>
      </header>

      <button
        type="button"
        className="asc-orb-btn"
        onPointerDown={pd}
        onPointerUp={pu}
        onPointerCancel={pu}
        onContextMenu={(e) => e.preventDefault()}
        disabled={s.sent}
        aria-label={`Hold to ascend to ${world ? world.name : 'the next world'}`}
      >
        <span className="asc-orb" ref={(e) => { el.current.orb = e; }}>
          {world && <img className="asc-world" src={world.bg} alt="" draggable="false" />}
          <svg viewBox="0 0 200 200" aria-hidden="true">
            <circle cx="100" cy="100" r="92" fill="none" stroke="#000" strokeWidth="14" />
            <circle ref={(e) => { el.current.ring = e; }} cx="100" cy="100" r="92" fill="none" stroke="#FFE94A" strokeWidth="9" strokeLinecap="round" pathLength="100" strokeDasharray="100" strokeDashoffset="100" transform="rotate(-90 100 100)" />
          </svg>
        </span>
      </button>

      <div className="asc-name">
        <span className="asc-star">★{formatNum(stars + 1)}</span>
        <span className="asc-world-name">{world ? world.name : 'NEW WORLD'}</span>
      </div>
      <div className="asc-mult">×2 FOREVER{mult > 2 ? <span className="asc-mult-total"> · ×{formatNum(mult)} TOTAL</span> : null}</div>

      <div className="asc-rows">
        <div className="asc-row asc-row--keep">
          <span className="asc-row-tag">KEEP</span>
          {KEEP.map((k) => (
            <span key={k.label} className="asc-chip"><img src={k.icon} alt="" />{k.label}</span>
          ))}
        </div>
        <div className="asc-row asc-row--reset">
          <span className="asc-row-tag">RESET</span>
          {RESET.map((k) => (
            <span key={k.label} className="asc-chip"><img src={k.icon} alt="" />{k.label}</span>
          ))}
        </div>
      </div>
      {head > 0 && <div className="asc-head-start">HEAD START: START AT R{formatNum(head)}</div>}

      <p className="asc-hint" aria-hidden={s.sent ? 'true' : undefined}>
        {s.sent && !s.done ? 'ASCENDING…' : (
          <><span className="asc-key">{touch ? 'HOLD' : 'SPACE'}</span>{touch ? ' THE ORB' : ' HOLD'}</>
        )}
      </p>
      <div className="asc-msg" role="status" aria-live="polite">{s.msg}</div>

      <div className="asc-flash" ref={(e) => { el.current.flash = e; }} aria-hidden="true" />
      <img className="asc-burst" src="/fx/burst-win.webp" alt="" ref={(e) => { el.current.burst = e; }} />
      <div className="asc-stamp" ref={(e) => { el.current.stamp = e; }} aria-hidden="true">
        <span className="asc-stamp-t">★{formatNum(s.landed ? s.landed.stars : stars + 1)} {landedWorld ? landedWorld.name : world ? world.name : ''}</span>
        <span className="asc-stamp-s">×2 FOREVER · +{formatNum(inkForAscend(s.landed ? s.landed.stars : stars + 1))} INK{s.landed && s.landed.head ? ` · START AT R${formatNum(s.landed.head)}` : ''}</span>
      </div>
    </div>
  );
}
