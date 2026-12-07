// RebirthV2.jsx — THE v2 REBIRTH SCREEN (claude/mockups/v2/Rebirth.dc.html; SEASON2 only, P3).
//
// LAZY, its own chunk: ShopScreen renders it in place of the live REBIRTH view only while the SEASON2 flag is on
// (live players see the old view, untouched, until the flip). Built from the v2 kit (KitBackButton, KitPill,
// KitHoldButton, KitIcon, kit motion) on the REAL v3 logic:
//   * HOLD TO REBIRTH — KitHoldButton (1.0 s charge + rattle). The rebirth is sent ONLY when the hold completes:
//     performRebirth() (leaderboard/serverRebirth.js — lb_rebirth, server-checked, persisted idempotent request id,
//     single-flight). The button is DISABLED while the request is pending; a refusal (gate / pace / offline) shows one
//     numbers-first line (rebirthFlow.rebirthRefusalText) and applies nothing. ONE rebirth per hold — never bulk.
//   * on ok: the stage SHAKES, the screen FLASHES, the AFTER numeral SLAMS in with the new count (kit FX one-shots).
//   * PROGRESSION FINAL v2: a rebirth at LV 15 + 18·R → BACK TO LV 1 · KEY KEPT. YOU GET ×3 XP & WINS (3^R → 3^(R+1))
//     forever (no gems — gems come from games).
//   * UNLOCKS — the diamond track from v3/unlocks.js (START ROLL + INDEX · R1 AUTO ROLL · R2 AUTO REBIRTH · R5 2ND GEAR ·
//     R7 LUCK), lit by unlocked(feature, { rebirths, stars }).
//   * AUTO REBIRTH (R2): a toggle here; Homepage runs it (one performRebirth per rebirth, server-checked).
//   * ASCENSION is hidden in v2 (econ.canAscend is always false), so HOLD TO ASCEND never renders.
// The emblem is a HEXAGON plate (vector, no cog — cogs belong to marks). Motion: transform / opacity one-shots only;
// nothing loops at rest; REDUCE MOTION drops every effect (kit motion.js).
import { useEffect, useRef, useState } from 'react';
import './RebirthV2.css';
import { KitBackButton, KitHoldButton, KitPill, KitIcon, FX, fx } from './kit/index.js';
import { kitPlay } from './kit/motion.js';
import ShardBurst from './gains/ShardBurst.jsx';
import AscendScreen from './AscendScreen.jsx';
import SkillShop from './SkillShop.jsx';
import { getInk } from '../progress/v3/skills';
import { nextWorld } from '../theme/worlds';
// the hex plate rests at rotate(-4deg) (RebirthV2.css): the slam keeps the tilt in every frame
// THE JACKPOT MOMENT (REBIRTH ROAD, Andy oct13): R5, R10, R15 … — a gold stamp SLAMS over the stage, holds, and lifts
// away. One finite transform/opacity one-shot on a node that rests invisible.
const JACKPOT_SLAM = [
  { transform: 'translate(-50%, -50%) rotate(-14deg) scale(2.4)', opacity: 0 },
  { transform: 'translate(-50%, -50%) rotate(-6deg) scale(.9)', opacity: 1, offset: 0.12 },
  { transform: 'translate(-50%, -50%) rotate(-8deg) scale(1.05)', opacity: 1, offset: 0.2 },
  { transform: 'translate(-50%, -50%) rotate(-8deg) scale(1)', opacity: 1, offset: 0.82 },
  { transform: 'translate(-50%, -62%) rotate(-8deg) scale(.96)', opacity: 0 },
];
const HEX_SLAM = [{ transform: 'rotate(-4deg) scale(1)' }, { transform: 'rotate(-10deg) scale(1.55)', offset: 0.18 }, { transform: 'rotate(2deg) scale(.86)', offset: 0.45 }, { transform: 'rotate(-5deg) scale(1.06)', offset: 0.7 }, { transform: 'rotate(-4deg) scale(1)' }];
import { V3 } from '../progress/season';
import { loadProgress, getRebirths, rebirthThreshold, rebirthMult } from '../progress/xp';
import { takeRebirthNow } from '../progress/rebirthNow';
import { rebirthWordsShort, WORDS_PER_REBIRTH } from '../progress/rebirthWords';
import { performRebirth, warmRebirth } from '../leaderboard/serverRebirth';
import { rebirthRefusalText } from '../leaderboard/rebirthFlow';
import { emblemSrc } from '../progress/rebirthEmblem.js';
import { rebirth as evRebirth, refreshSessionProps } from '../lib/events.js';
import { sndRebirth } from '../audio/gameSounds';
import { useMomentHold } from '../lib/useMomentSlot';
import { formatNum, formatMult } from '../format';

/** Everything the screen shows, read fresh (after a rebirth / ascension it is simply read again). */
function readState() {
  const level = loadProgress().level;
  const rebirths = getRebirths() || 0;
  const stars = V3.store ? V3.store.getStarsV3() : 0;
  const gate = rebirthThreshold(rebirths);
  const auto = !!(V3.hooks && V3.hooks.autoRebirthOn());
  const wordsShort = rebirthWordsShort(); // 035: game words since the last rebirth (menu keys never count)
  return { level, rebirths, stars, gate, auto, wordsShort, levelReady: level >= gate, ready: level >= gate && wordsShort === 0 };
}

/** THE REBIRTH EMBLEM (nov2, design audit #12 "REBIRTH has no prestige object"): a painted hexagon badge that climbs
 *  a band every JACKPOT rebirth (R5, R10, R15, R20): bronze → silver → gold → crystal → mythic. */
function HexPlate({ rebirths }) {
  return (
    <div className="rb2-hex" aria-hidden="true">
      <img className="rb2-hex-art" src={emblemSrc(rebirths)} width="256" height="256" alt="" draggable="false" />
    </div>
  );
}

function GetRow({ icon, label, value, tone }) {
  return (
    <div className="rb2-get-row">
      <KitIcon name={icon} size={36} shadow={2} extras={false} />
      <span className="rb2-get-label">{label}</span>
      <span className={`rb2-get-val is-${tone}`}>{value}</span>
    </div>
  );
}

/** Big screens: the 1280×720 stage scales up to fit (measured on mount / resize only — never per frame). */
function useStageScale(ref) {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1000); // Andy oct14: tablets + narrow laptops take the stacked layout (was < 700 — a 1280/1366 stage squeezed or shrunk to 0.6)
  useEffect(() => {
    const set = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const k = w >= 1000 ? Math.max(1, Math.min(w / 1280, h / 720)) : 1;
      if (ref.current) ref.current.style.setProperty('--rb2-k', k.toFixed(4));
      setNarrow(w < 1000);
    };
    set();
    window.addEventListener('resize', set);
    return () => window.removeEventListener('resize', set);
  }, [ref]);
  return narrow;
}

export default function RebirthV2({ onBack }) {
  useMomentHold(true); // no queued moment (rank-up, tutorial…) starts under this screen
  const [s, setS] = useState(readState);
  const [busy, setBusy] = useState(false); // a lb_rebirth / lb_ascend request is in flight
  const [msg, setMsg] = useState(null);
  const [charging, setCharging] = useState(false);
  const [ascendOpen, setAscendOpen] = useState(false); // dec6: the ASCEND moment (AscendScreen) over this screen
  const [skillsOpen, setSkillsOpen] = useState(false); // dec6 phase 2: the ASCENSION SHOP (SkillShop)
  const busyRef = useRef(false);
  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const flashRef = useRef(null);
  const afterRef = useRef(null);
  const shardsRef = useRef(null);
  const jackRef = useRef(null);
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const narrow = useStageScale(rootRef);

  useEffect(() => {
    // REBIRTH READY opens this screen with a one-shot intent; in season 2 the HOLD is the confirm, so the intent is
    // only consumed here (never auto-sent).
    takeRebirthNow();
    rootRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onBackRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // warm the server side as soon as a rebirth is possible (on open, and again after each rebirth if the next is ready)
  useEffect(() => {
    if (s.ready) warmRebirth();
  }, [s.ready, s.rebirths]);

  // THE ×3 MOMENT (NIGHT oct8 #3): one one-shot under 600 ms — the hex plate SLAMS, the new rank slams and ONE burst of flat shards flies out of it.
  // No popup, no text box: the numbers on the screen are the message.
  const boom = (jackpot = false) => {
    if (jackpot && jackRef.current) {
      kitPlay(jackRef.current, JACKPOT_SLAM, { duration: 2400, easing: 'cubic-bezier(.2,1.2,.4,1)' });
    } // ONE burst either way (from the hex, below) — a jackpot throws it in gold, never a second stacked spray
    fx(stageRef.current, FX.shake);
    fx(flashRef.current, FX.flash);
    fx(afterRef.current, FX.slamBig);
    const hex = stageRef.current && stageRef.current.querySelector('.rb2-hex');
    if (hex) kitPlay(hex, HEX_SLAM, { duration: 600, easing: 'cubic-bezier(.2,1.3,.4,1)' });
    // the shards burst out of the NEW rank (the payoff, slammed big above) — gold on a jackpot
    const at = afterRef.current;
    if (at && shardsRef.current) {
      const r = at.getBoundingClientRect(); // once, on the rebirth itself (never per frame)
      shardsRef.current.burst({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, { w: r.width, h: r.height, set: jackpot ? 'gold' : 'violet' });
    }
  };

  // ONE rebirth, sent only when the 1 s hold completes. Single-flight here AND in the flow.
  const doRebirth = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMsg(null);
    let res;
    try {
      res = await performRebirth();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
    const next = readState();
    setS(next);
    if (!res || !res.ok) {
      setMsg(rebirthRefusalText(res));
      return;
    }
    sndRebirth();
    evRebirth(next.rebirths);
    refreshSessionProps({ rebirths: next.rebirths });
    const jack = !!(V3.econ && V3.econ.isJackpotRebirth(next.rebirths));
    // the line says it too (screen readers, REDUCE MOTION — where the stamp never plays)
    if (jack) setMsg(`JACKPOT REBIRTH — ×${formatNum(V3.econ.rebirthStep(next.rebirths))} · +${formatNum(V3.econ.rebirthGems(next.rebirths))} GEMS`);
    boom(jack);
  };


  const { level, rebirths, stars, gate, auto, ready, levelReady, wordsShort } = s;
  const econ = V3.econ;
  const canAscend = !!(econ && econ.canAscend(rebirths, stars));
  // the next world's painting is in the ASCEND orb: fetch it while the door is on screen
  useEffect(() => {
    if (!canAscend) return;
    const w = nextWorld(stars);
    if (w) { const im = new Image(); im.src = w.bg; }
  }, [canAscend, stars]);
  const jackpot = !!(econ && econ.isJackpotRebirth && econ.isJackpotRebirth(rebirths + 1)); // the NEXT rebirth is a JACKPOT
  // the JACKPOT the last rebirth landed on (for the stamp's text — it plays right after the rebirth)
  const landed = econ && econ.isJackpotRebirth && econ.isJackpotRebirth(rebirths) ? rebirths : null;
  const autoOpen = !!(V3.unlocks && V3.unlocks.unlocked('autoRebirth', { rebirths, stars }));
  const unlocks = V3.unlocks ? V3.unlocks.UNLOCKS : [];
  const lastAt = unlocks.length ? unlocks[unlocks.length - 1].at : 10;
  // the track fills to the last unlock reached, then part-way to the next (evenly spaced diamonds)
  const reached = unlocks.filter((u) => rebirths >= u.at).length;
  const nextU = unlocks[reached];
  const prevAt = reached > 0 ? unlocks[reached - 1].at : 0;
  const partial = nextU ? Math.max(0, Math.min(1, (rebirths - prevAt) / (nextU.at - prevAt))) : 0;
  const slots = Math.max(1, unlocks.length - 1);
  const trackF = reached === 0 ? 0 : Math.min(1, (reached - 1 + partial) / slots);

  const needWords = levelReady && wordsShort > 0; // 035: the level is there, the game words are not
  const holdLabel = busy ? 'REBIRTHING…' : ready ? 'HOLD TO REBIRTH' : needWords ? 'PLAY A GAME' : 'NEED LEVELS';
  const holdSub = ready ? `LV ${formatNum(level)} → 1` : needWords ? `${formatNum(wordsShort)} MORE ${wordsShort === 1 ? 'WORD' : 'WORDS'}` : `GATE LV ${formatNum(gate)}`; // the gate line says how many to go

  return (
    <div className="rb2" role="dialog" aria-modal="true" aria-label="Rebirth" tabIndex={-1} ref={rootRef}>
      <div className={`rb2-stripes${charging ? ' is-charging' : ''}`} aria-hidden="true" />
      <div className="rb2-scale">
      <div className="rb2-stage" ref={stageRef}>
        <header className="rb2-head">
          <KitBackButton label="MENU" ariaLabel="Back to menu" onClick={onBack} className="rb2-back" />
          <h2 className="rb2-title">REBIRTH</h2>
          <div className="rb2-levels">
            <KitPill kind="levels" value={level} ariaLabel={`Level ${formatNum(level)}`} />
          </div>
        </header>

        <section className="rb2-left">
          <div className="rb2-now-after">
            <HexPlate rebirths={rebirths} />
            <div className="rb2-r">
              <span className="rb2-cap">NOW</span>
              <span className="rb2-r-now" data-testid="rb2-now">R{formatNum(rebirths)}</span>
            </div>
            <svg className="rb2-arrow" width="70" height="44" viewBox="0 0 70 44" aria-hidden="true" focusable="false">
              <path d="M4 16 L44 16 L44 4 L66 22 L44 40 L44 28 L4 28 Z" fill="#B04BFF" stroke="#000" strokeWidth="5" strokeLinejoin="round" />
            </svg>
            <div className={`rb2-r rb2-r--after${jackpot ? ' is-jackpot' : ''}`} ref={afterRef}>
              {jackpot ? <span className="rb2-jack-tag" data-testid="rb2-jackpot">JACKPOT</span> : <span className="rb2-cap">AFTER</span>}
              <span className="rb2-r-after">R{formatNum(rebirths + 1)}</span>
            </div>
          </div>

          <div
            className="rb2-actions"
            onPointerDownCapture={() => {
              setCharging(ready && !busy);
              if (ready && !busy) warmRebirth(); // the push rides the 1 s hold
            }}
            onPointerUpCapture={() => setCharging(false)}
            onPointerLeave={() => setCharging(false)}
            onPointerCancelCapture={() => setCharging(false)}
          >
            <KitHoldButton
              tone="purple"
              className="rb2-hold"
              label={holdLabel}
              holdingLabel="HOLD…"
              sub={holdSub}
              width={narrow ? 320 : canAscend ? 300 : 420}
              labelSize={canAscend || narrow ? 24 : 30}
              disabled={busy || !ready}
              aria-busy={busy}
              ariaLabel={ready ? `Hold to rebirth to R${rebirths + 1}` : `Rebirth needs level ${gate}`}
              confirmText={`R${formatNum(rebirths + 1)}`}
              onConfirm={() => {
                setCharging(false);
                doRebirth();
              }}
            />
            {canAscend && (
              <button
                type="button"
                className="rb2-ascend-btn"
                data-testid="rb2-ascend"
                disabled={busy}
                onClick={() => setAscendOpen(true)}
                aria-label={`Ascend to star ${stars + 1}`}
              >
                <span className="rb2-ascend-t">ASCEND</span>
                <span className="rb2-ascend-s">★{formatNum(stars + 1)} · ×2 FOREVER</span>
              </button>
            )}
          </div>
          {/* Andy oct22 "5 bars … and then 0/5 again": the gate says what it is ONCE — the button's sub carries the count */}
          <div className="rb2-gate" aria-hidden={ready ? 'true' : undefined}>
            <span className="rb2-gate-txt">{ready ? `GATE LV ${formatNum(gate)} — READY` : needWords ? `QUEST: PLAY ${formatNum(WORDS_PER_REBIRTH)} WORDS IN A GAME` : `${formatNum(gate - level)} LEVELS TO GO`}</span>
          </div>
          <div className="rb2-cost" data-testid="rb2-cost">BACK TO LV 1 · KEY KEPT</div>
          {stars > 0 && (
            <button type="button" className="rb2-skills-btn" data-testid="rb2-skills" onClick={() => setSkillsOpen(true)}>
              SKILLS · {formatNum(getInk())} INK
            </button>
          )}
          {autoOpen && (
            <button
              type="button"
              className={`rb2-auto${auto ? ' is-on' : ''}`}
              aria-pressed={auto}
              data-testid="rb2-auto"
              onClick={() => {
                V3.hooks.setAutoRebirth(!auto);
                setS(readState());
              }}
            >
              AUTO REBIRTH: {auto ? 'ON' : 'OFF'}
            </button>
          )}
          <div className="rb2-msg" role="status" aria-live="polite">
            {msg}
          </div>
        </section>

        <section className="rb2-get" aria-label="You get">
          <div className="rb2-get-head">YOU GET</div>
          <GetRow icon="boost" label={jackpot ? 'JACKPOT' : 'WINS + XP'} tone={jackpot ? 'gold' : 'lilac'} value={`×${formatNum(econ ? econ.rebirthStep(rebirths + 1) : 3)}`} />
          <div className="rb2-get-sub">{`×${formatMult(rebirthMult(rebirths))} → ×${formatMult(rebirthMult(rebirths + 1))} FOREVER`}</div>
          {econ && econ.rebirthGems(rebirths + 1) > 0 ? <GetRow icon="gems" label="GEMS" tone="cyan" value={`+${formatNum(econ.rebirthGems(rebirths + 1))}`} /> : null}
          <GetRow icon="power" label="POWER" tone="gold" value="KEPT" />
          <GetRow icon="levels" label="LEVELS" tone="hot" value="→ LV 1" />
          {stars > 0 && <div className="rb2-stars">★{formatNum(stars)} · ×{formatNum(econ && econ.starMult ? econ.starMult(stars) : 2 ** stars)} XP + WINS FOREVER</div>}
          {econ && econ.ASCENSION_ON && !canAscend && rebirths >= 5 && <div className="rb2-stars">ASCEND AT R{formatNum(econ.ascendAt(stars))}</div>}
        </section>

        <section className="rb2-track" aria-label="Unlocks">
          <div className="rb2-track-head">UNLOCKS</div>
          <div className="rb2-track-rail" aria-hidden="true">
            <div className="rb2-track-fill" style={{ transform: `scaleX(${trackF.toFixed(3)})` }} />
          </div>
          <ol className={`rb2-track-list${unlocks.length > 6 ? ' is-long' : ''}`} style={{ '--rb2-n': unlocks.length }}>
            {unlocks.map((u) => {
              const got = V3.unlocks.unlocked(u.id, { rebirths, stars });
              return (
                <li key={u.id} className={`rb2-ms${got ? ' is-got' : ''}${econ && econ.isJackpotRebirth && econ.isJackpotRebirth(u.at) ? ' is-jackpot' : ''}`} data-unlock={u.id} data-at={u.at}>
                  <span className="rb2-ms-dia" aria-hidden="true">
                    <span className="rb2-ms-r">{u.at === 0 ? 'GO' : `R${u.at}`}</span>
                  </span>
                  <span className="rb2-ms-what">
                    {u.id === 'ascend' ? `ASCEND ★ AT R${econ ? econ.ascendAt(stars) : u.at}` : u.label}
                    <span className="rb2-sr">{got ? ' (unlocked)' : ` (at rebirth ${u.at})`}</span>
                  </span>
                </li>
              );
            })}
          </ol>
          <span className="rb2-sr">{`Unlocks run to R${lastAt}`}</span>
        </section>
      </div>
      </div>
      <div className="rb2-flash" ref={flashRef} aria-hidden="true" />
      <div className="rb2-jack" ref={jackRef} aria-hidden="true">
        <span className="rb2-jack-t">JACKPOT</span>
        <span className="rb2-jack-s">{landed && econ ? `×${formatNum(econ.rebirthStep(landed))} · +${formatNum(econ.rebirthGems(landed))} GEMS` : ''}</span>
      </div>
      <ShardBurst ref={shardsRef} />
      {skillsOpen && <SkillShop stars={stars} onClose={() => { setSkillsOpen(false); setS(readState()); }} />}
      {ascendOpen && (
        <AscendScreen
          stars={stars}
          rebirths={rebirths}
          econ={econ}
          touch={narrow}
          onClose={() => { setAscendOpen(false); setS(readState()); }}
          onDone={() => { setAscendOpen(false); setS(readState()); onBackRef.current && onBackRef.current(); }}
        />
      )}
    </div>
  );
}
