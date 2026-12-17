// KitPicker.jsx — CUSTOMIZE → FRAME (kit.js). Rework (Andy nov4/nov6: feel like the game cards + gear cards). Left: the
// LookStage — your hero as a card in the frame you're looking at, fanned behind the big sticker badge on its pedestal,
// both live; under it the frame's name, where it comes from, and the ONE thing that gets it (WEAR / TAKE OFF / HOLD TO
// BUY / its mastery road / the daily wheel). Right: every frame as a collectible tile — YOUR hero on that badge (the real
// AvatarFrame, still), its name, and its state at a glance: WORN, OWNED, a gem price, or chained shut (road / wheel).
// Picking a tile pops it (one finite WAAPI run) and deals the stage in again; buying / wearing plays your hero's WIN.
import { useEffect, useState } from 'react';
import { FRAMES, kitById, ownsKit, kitProgress, buyKit, wearKit } from './kit.js';
import AvatarFrame from './AvatarFrame.jsx';
import LookStage, { playOnce } from './LookStage.jsx';
import LockChains from '../components/lockChains/LockChains.jsx';
import { heroById, BOMB, castSrc } from './cast.js';
import { KitHoldButton, KitIcon } from '../components/kit/index.js';
import FitText from '../components/kit/FitText.jsx';
import { getGems, subscribeGems } from '../progress/gemsCore';
import { formatNum } from '../format';
import { sndPurchase } from '../audio/gameSounds';
import './KitPicker.css';

// a phone gets a full-width HOLD TO BUY (read once per render — never in a per-frame path)
const narrow = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(max-width: 760px)').matches;
const POP = [{ transform: 'scale(1)' }, { transform: 'scale(.9)', offset: 0.3 }, { transform: 'scale(1.1)', offset: 0.7 }, { transform: 'scale(1)' }];
/** Where a frame you don't own comes from — the tile's chip. */
const sourceOf = (k) => (k.road ? 'MASTERY' : k.wheel ? 'WHEEL' : null);

/** @param hero your MAIN's id · @param kit { frame } worn · @param onKit(slot, id|null) a slot changed */
export default function KitPicker({ hero, kit, onKit }) {
  const slot = 'frame';
  const [look, setLook] = useState(kit.frame || FRAMES[0].id);
  const [gems, setGems] = useState(getGems);
  const [cheer, setCheer] = useState(0);
  const [, bump] = useState(0);
  useEffect(() => subscribeGems(setGems), []);
  const s = kitById(look) || FRAMES[0];
  const worn = kit[slot];
  const own = ownsKit(s.id);
  const prog = own ? null : kitProgress(s.id);
  const h = heroById(hero) || BOMB;
  const src = castSrc(h.id, 'hero');
  const wear = (id) => { if (wearKit(slot, id)) { onKit(slot, id); if (id) setCheer((n) => n + 1); } };
  const buy = () => {
    const r = buyKit(s.id);
    if (r.ok) { try { sndPurchase(); } catch { /* audio blocked */ } onKit(slot, s.id); bump((n) => n + 1); setCheer((n) => n + 1); }
  };
  const pick = (e, id) => {
    setLook(id);
    playOnce(e.currentTarget.querySelector('.skp-t-art'), POP, { duration: 260, easing: 'ease-out' });
  };
  let cta;
  if (own) {
    cta = s.id === worn
      ? <button type="button" className="skp-cta is-off" onClick={() => wear(null)}>TAKE OFF</button>
      : <button type="button" className="skp-cta" onClick={() => wear(s.id)}>WEAR {s.name}</button>;
  } else if (s.wheel) {
    cta = <span className="skp-locked"><KitIcon name="lock" size={24} shadow={1} extras={false} />WON ON THE DAILY WHEEL</span>;
  } else if (s.road) {
    cta = <span className="skp-locked"><KitIcon name="lock" size={24} shadow={1} extras={false} />ON THE {s.tag.replace(/ MASTERY$/, '')} MASTERY ROAD</span>;
  } else {
    cta = (
      <KitHoldButton tone="gold" width={narrow() ? 290 : 280} labelSize={gems >= s.price ? 26 : 24} label={gems >= s.price ? 'HOLD TO BUY' : 'NOT ENOUGH GEMS'}
        sub={gems >= s.price ? `${formatNum(s.price)} GEMS` : `NEED ${formatNum(s.price - gems)} MORE`}
        disabled={gems < s.price} confirmText="YOURS!" onConfirm={buy} ariaLabel={`Hold to buy ${s.name} for ${formatNum(s.price)} gems`} />
    );
  }
  const state = own ? (s.id === worn ? 'WORN' : 'OWNED') : s.road || s.wheel ? 'LOCKED' : `${formatNum(s.price)} GEMS`;
  return (
    <div className="skp cz-split" style={{ '--sk-c': s.color }} data-testid="kit-picker">
      <div className="cz-stagecol">
        <LookStage hero={h.id} frame={s.id} cheer={cheer} />
        <div className="skp-info">
          <div className="skp-head">
            <FitText className="skp-name">{s.name}</FitText>
            <span className={`skp-state is-${own ? (s.id === worn ? 'worn' : 'own') : 'shop'}`}>{state}</span>
          </div>
          <span className="skp-tag">{s.tag}{s.rare ? ' · RARE' : ''}</span>
          {prog ? (
            <span className="skp-prog" aria-label={`${prog.have} of ${prog.need} ${prog.label.toLowerCase()}`}>
              <span className="skp-prog-bar"><span className="skp-prog-fill" style={{ transform: `scaleX(${Math.min(1, prog.have / prog.need)})` }} /></span>
              <span className="skp-prog-n">{formatNum(prog.have)} / {formatNum(prog.need)} {prog.label}</span>
            </span>
          ) : null}
          <div className="skp-act">
            {cta}
            {!own && !s.road && !s.wheel ? <span className="skp-gems"><KitIcon name="gems" size={22} shadow={2} extras={false} />{formatNum(gems)}</span> : null}
          </div>
        </div>
      </div>
      <div className="skp-list">
        <div className="skp-grid is-frames" role="radiogroup" aria-label="Frames">
          {FRAMES.map((k) => {
            const mine = ownsKit(k.id);
            const chained = !mine && (k.road || k.wheel);
            const tag = k.id === worn ? 'WORN' : mine ? 'OWNED' : sourceOf(k);
            return (
              <button key={k.id} type="button" role="radio" aria-checked={k.id === s.id}
                className={`skp-tile${k.id === s.id ? ' is-look' : ''}${k.id === worn ? ' is-worn' : ''}${mine ? ' is-own' : ' is-locked'}${chained ? ' is-chained' : ''}${k.rare ? ' is-rare' : ''}`}
                style={{ '--t-c': k.color }} onClick={(e) => pick(e, k.id)} aria-label={`${k.name}${k.id === worn ? ', worn' : mine ? ', owned' : chained ? ', locked' : `, ${formatNum(k.price)} gems`}`}>
                <span className="skp-t-art"><AvatarFrame preview={k.id} src={src} bg={h.color} still className="skp-t-badge" /></span>
                {/* a two-word name (BOMB SQUAD) takes a second line instead of FitText shrinking it under 13px (dec12 shop pass) */}
                {k.name.includes(' ')
                  ? <span className="skp-t-name is-wrap">{k.name}</span>
                  : <FitText className="skp-t-name fit-center" min={0.82}>{k.name}</FitText>}
                {tag
                  ? <span className={`skp-t-chip is-${tag.toLowerCase()}`}>{tag}</span>
                  : <span className="skp-t-chip is-price"><KitIcon name="gems" size={16} shadow={1} extras={false} />{formatNum(k.price)}</span>}
                {chained ? <LockChains className="skp-t-chains" /> : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
