// OverchargeKey.jsx — the ASCENSION SHOP's OVERCHARGE skill on the menu (phase 2, dec6). A SPACE keycap in the XP bar's
// lead (it joins that cluster — no new fixed UI): the keycap IS the instruction. Hold SPACE (phone: hold the keycap) for
// 1.2 s — the cap fills — and XP pays ×3 for 15 s (the cap turns cyan and drains), then a 90 s recharge (dim, refilling).
// Finite: the rAF runs only while a hold is in progress; the countdown is a 1 s timeout chain that stops at READY.
import { useEffect, useReducer, useRef } from 'react';
import './OverchargeKey.css';
import { overchargeState, startOvercharge, OVERCHARGE, SKILLS_CHANGE } from '../progress/v3/skills';
import { wakeAscendAudio, ascendRiser, ascendDrop, ascendBoom } from '../audio/ascendSounds';

const secs = (ms) => {
  const s = Math.ceil(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}`;
};

export default function OverchargeKey({ isBlocked }) {
  const [, bump] = useReducer((x) => x + 1, 0);
  const st = useRef({ c: 0, holding: false, riser: null, raf: 0, last: 0 });
  const fillRef = useRef(null);
  const capRef = useRef(null);
  const phase = overchargeState();

  // the 1 Hz countdown while active / recharging (stops itself at READY)
  useEffect(() => {
    if (phase.phase === 'ready') return undefined;
    const t = setTimeout(bump, Math.min(1000, phase.left + 20));
    return () => clearTimeout(t);
  });
  useEffect(() => {
    window.addEventListener(SKILLS_CHANGE, bump);
    return () => window.removeEventListener(SKILLS_CHANGE, bump);
  }, []);

  function setFill(f) {
    if (fillRef.current) fillRef.current.style.transform = `scaleX(${f.toFixed(3)})`;
  }
  function tick(t) {
    const s = st.current;
    const dt = Math.min(64, t - (s.last || t));
    s.last = t;
    s.c = Math.min(1, s.c + dt / OVERCHARGE.chargeMs);
    setFill(s.c);
    if (s.c >= 1) { fire(); return; }
    s.raf = requestAnimationFrame(tick);
  }
  function hold(on) {
    const s = st.current;
    if (on === s.holding) return;
    if (on && overchargeState().phase !== 'ready') return;
    s.holding = on;
    wakeAscendAudio();
    if (on) {
      s.c = 0;
      s.last = 0;
      s.riser = ascendRiser(OVERCHARGE.chargeMs / 1000);
      if (capRef.current) capRef.current.classList.add('is-holding');
      s.raf = requestAnimationFrame(tick);
    } else {
      cancelAnimationFrame(s.raf);
      if (s.riser) s.riser.stop(0.08);
      s.riser = null;
      if (capRef.current) capRef.current.classList.remove('is-holding');
      if (s.c > 0.05 && s.c < 1) ascendDrop();
      s.c = 0;
      setFill(0);
    }
  }
  function fire() {
    const s = st.current;
    s.holding = false;
    if (s.riser) s.riser.stop(0.05);
    s.riser = null;
    if (capRef.current) capRef.current.classList.remove('is-holding');
    if (startOvercharge()) {
      ascendBoom();
      const el = capRef.current;
      if (el && el.animate) {
        el.style.willChange = 'transform';
        el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.3) rotate(-6deg)', offset: 0.3 }, { transform: 'scale(1)' }], { duration: 360, easing: 'cubic-bezier(.3,1.5,.5,1)' }).onfinish = () => { el.style.willChange = ''; };
      }
    }
    setFill(0);
    bump();
  }

  useEffect(() => {
    const ok = (e) => !(e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) && !(isBlocked && isBlocked());
    // SPACE is the skill's key on the menu: it must not also "press" whatever button has focus (a focused rail button
    // would open its screen on the keyup)
    const space = (e) => e.code === 'Space' || e.key === ' ';
    const down = (e) => { if (space(e) && ok(e)) { e.preventDefault(); if (!e.repeat) hold(true); } };
    const up = (e) => { if (space(e)) { if (ok(e)) e.preventDefault(); hold(false); } };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    const s0 = st.current;
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      cancelAnimationFrame(s0.raf);
      if (s0.riser) s0.riser.stop(0.05);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pd = (e) => { e.preventDefault(); e.stopPropagation(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ } hold(true); };
  const pu = (e) => { e.preventDefault(); e.stopPropagation(); hold(false); };
  const label = phase.phase === 'active' ? `×${OVERCHARGE.mult} ${secs(phase.left)}` : phase.phase === 'cooldown' ? secs(phase.left) : 'SPACE';
  const rest = phase.phase === 'active' ? phase.left / OVERCHARGE.activeMs : phase.phase === 'cooldown' ? 1 - phase.left / OVERCHARGE.cooldownMs : 0;
  return (
    <button
      type="button"
      ref={capRef}
      className={`oc-key is-${phase.phase}`}
      data-testid="oc-key"
      onPointerDown={pd}
      onPointerUp={pu}
      onPointerCancel={pu}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={phase.phase === 'ready' ? 'Overcharge: hold space for triple XP' : `Overcharge ${phase.phase}`}
    >
      <span className="oc-bar" aria-hidden="true">
        <span className="oc-rest" style={{ transform: `scaleX(${rest.toFixed(3)})` }} />
        <span className="oc-fill" ref={fillRef} />
      </span>
      <span className="oc-label">{label}</span>
    </button>
  );
}
