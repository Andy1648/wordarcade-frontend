// SkillShop.jsx — the ASCENSION SHOP (phase 2, dec6). Opened from the REBIRTH screen once ★ ≥ 1. A row of skill cards:
// the kind tag (META / HOLD / TAP), the name, ONE line, and the price in INK — BUY, OWNED, or chained to the world that
// opens it (one new skill per world: the shop drips in). Buying is permanent (no respec). A full-screen dialog over the
// REBIRTH dialog; finite one-shots only.
import { useEffect, useReducer, useRef } from 'react';
import './SkillShop.css';
import { KitBackButton } from './kit/index.js';
import LockChains from './lockChains/LockChains';
import { SKILLS, SKILLS_CHANGE, getInk, skillState, buySkill } from '../progress/v3/skills';
import { WORLDS } from '../theme/worlds';
import { sndRebirth } from '../audio/gameSounds';
import { formatNum } from '../format';

const worldName = (star) => (WORLDS.find((w) => w.star === star) || {}).name || `WORLD ${star}`;

export default function SkillShop({ stars, onClose }) {
  const [, bump] = useReducer((x) => x + 1, 0);
  const cardRefs = useRef({});
  useEffect(() => {
    window.addEventListener(SKILLS_CHANGE, bump);
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener(SKILLS_CHANGE, bump); window.removeEventListener('keydown', esc); };
  }, [onClose]);

  const buy = (id) => {
    const r = buySkill(id, stars);
    if (!r.ok) return;
    sndRebirth();
    const el = cardRefs.current[id];
    if (el && el.animate) {
      el.style.willChange = 'transform';
      el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08) rotate(-2deg)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 320, easing: 'cubic-bezier(.3,1.4,.5,1)' }).onfinish = () => { el.style.willChange = ''; };
    }
    bump();
  };

  return (
    <div className="sk" role="dialog" aria-modal="true" aria-label="Ascension skills">
      <header className="sk-head">
        <KitBackButton label="BACK" ariaLabel="Back to rebirth" onClick={onClose} className="sk-back" />
        <h2 className="sk-title">SKILLS</h2>
        <span className="sk-ink" data-testid="sk-ink"><b>{formatNum(getInk())}</b> INK</span>
      </header>
      <p className="sk-sub">KEEP FOREVER · +INK EVERY ASCENSION</p>
      <div className="sk-grid">
        {SKILLS.map((sk) => {
          const st = skillState(sk, stars);
          return (
            <div key={sk.id} className={`sk-card is-${st} kind-${sk.kind.toLowerCase()}`} data-skill={sk.id} ref={(e) => { cardRefs.current[sk.id] = e; }}>
              <span className="sk-kind">{sk.kind}</span>
              {sk.icon ? <img className="sk-icon" src={sk.icon} alt="" /> : <span className="sk-icon sk-icon--blank" aria-hidden="true" />}
              <span className="sk-name">{sk.name}</span>
              <span className="sk-line">{sk.line}</span>
              {st === 'owned' && <span className="sk-owned">OWNED</span>}
              {(st === 'buy' || st === 'poor') && (
                <button type="button" className="sk-buy-btn" disabled={st !== 'buy'} onClick={() => buy(sk.id)} aria-label={`Buy ${sk.name} for ${formatNum(sk.cost)} ink`}>
                  {formatNum(sk.cost)} INK
                </button>
              )}
              {st === 'soon' && <span className="sk-soon">NEXT UPDATE</span>}
              {st === 'locked' && (
                <>
                  <span className="sk-lock">★{sk.star} · {worldName(sk.star)}</span>
                  <LockChains />
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
