// Customize.jsx — THE ONE CUSTOMIZE MENU (Andy oct28: "i want all cosmetics to be from profile … you'd have a menu to
// customize all of those. be simplistic here"). Every cosmetic you wear, one tab strip: HERO (one grid — tap an owned
// hero to wear it), FRAME (KitPicker: try it on your hero, wear / buy), POP STYLE (the shop's LOOKS cards, try-on
// included). Reached from PROFILE and from the shop's COSMETICS button — the shop has no cosmetics screen
// of its own any more. No new cosmetic types: this only gathers the existing ones in one place.
import { useEffect, useRef, useState } from 'react';
import HeroPicker from '../../cast/HeroPicker.jsx';
import KitPicker from '../../cast/KitPicker.jsx';
import LookStage from '../../cast/LookStage.jsx';
import { heroById, CAST } from '../../cast/cast.js';
import { kitById } from '../../cast/kit.js';
import FitText from '../kit/FitText.jsx';
import ShopV2Looks from '../ShopV2Looks.jsx';
import { MenuXpFx } from '../MenuXp';
import { menuTier } from '../../progress/menuTier';
import { loadProgress, getRebirths } from '../../progress/xp';
import { getGems, subscribeGems } from '../../progress/gemsCore';
import { V3 } from '../../progress/season';
import '../ShopV2.css';
import './Customize.css';

// WIN FX + SOUND retired nov2 (Andy: "dont want win fx or sound" — cosmeticsRetire.js refunded the paid ones)
export const CZ_TABS = [['hero', 'HERO'], ['frame', 'FRAME'], ['pop', 'POP STYLE']];

/** @param hero your MAIN · @param kit { frame, fx } worn · @param onKit(slot, id) · @param onEquip(heroId) · @param onBought(heroId)
 *  @param tab0 the tab to open on */
export default function Customize({ hero, kit, onKit, onEquip, onBought, tab0 = 'hero' }) {
  const [tab, setTab] = useState(CZ_TABS.some((t) => t[0] === tab0) ? tab0 : 'hero');
  const [gems, setGems] = useState(getGems);
  const [note, setNote] = useState(null);
  const tryFxRef = useRef(null); // the POP STYLE try-on's pop layer (the menu's own MenuXpFx)
  const [tryTier] = useState(() => menuTier(loadProgress().level, getRebirths()));
  useEffect(() => subscribeGems((v) => setGems(typeof v === 'number' ? v : getGems())), []);
  useEffect(() => setNote(null), [tab]);
  const looks = tab === 'pop';
  const h = heroById(hero) || CAST[0];
  const wornFrame = kit.frame ? kitById(kit.frame) : null;
  // the shop's COSMETICS dot (v3/shopDots.js): the looks you can now afford are SEEN once this shelf shows them
  useEffect(() => { if (looks && V3.dots) V3.dots.markLooksSeen(gems); }, [looks, gems]);
  return (
    <div className={`cz is-${tab}`} data-testid="customize">
      <div className="cz-tabs" role="tablist" aria-label="Customize">
        {CZ_TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={k === tab} className={`cz-tab${k === tab ? ' is-on' : ''}`} data-cz={k} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>
      <div className="cz-body">
        {tab === 'hero' ? (
          // nov30 rework: the same try-on stage as FRAME — your hero in the frame you wear, live — beside the hero grid
          <div className="cz-split is-hero">
            <div className="cz-stagecol">
              <LookStage hero={hero} frame={kit.frame} />
              <div className="skp-info cz-cap" style={{ '--sk-c': h.color }}>
                <FitText className="skp-name">{h.name}</FitText>
                <span className="skp-tag">YOUR MAIN{wornFrame ? ` · ${wornFrame.name} FRAME` : ''}</span>
              </div>
            </div>
            <div className="cz-list"><HeroPicker current={hero} onEquip={onEquip} onBought={onBought} tapEquips /></div>
          </div>
        ) : null}
        {tab === 'frame' ? <KitPicker key={tab} hero={hero} kit={kit} onKit={onKit} /> : null}
        {looks ? (
          <div className="cz-looks">
            {tab === 'pop' ? <div className="sp2-tryfx" aria-hidden="true"><MenuXpFx ref={tryFxRef} menuTier={tryTier} /></div> : null}
            <ShopV2Looks key={tab} tab="looks" only={tab} gems={gems} onNote={setNote} tryFxRef={tryFxRef} />
            <div className="cz-note" role="status" aria-live="polite">{note}</div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
