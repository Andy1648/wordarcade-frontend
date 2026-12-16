// contracts/DailyTile.jsx — the menu's DAILY tile: the streak FLAME CHIP + today's three contracts as pips (ONE readout —
// Andy hates pips AND "1/3"; the phone icon face, with no room for pips, carries the 1/3 tag instead).
// Two faces, both JOINING an existing cluster (never their own fixed spot — Andy oct21 "put the dailies on right side
// where profile is"): `chip` (default) in the paged desktop's right column under the icons, `icon` as the icon
// cluster's first tile (narrow desktop + phone). A tap opens the CONTRACTS sheet (lazy). Static at rest (MENU MOTION LAW); the flame pops once when a contract
// finished while the menu is up. It reads storage through the eager bus only — the pool + rules (contracts/live.js) load
// on the first gesture, deal a new day and say so on CONTRACTS_CHANGE (payload ratchet: the homepage carries none of it).
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import OverlaySkeleton from '../OverlaySkeleton';
import { peekToday, loadLive, CONTRACTS_CHANGE } from '../../progress/contracts/bus.js';
import { getStreak } from '../../progress/streak.js';
import { kitPlay } from '../kit/motion.js';
import { KitIconButton } from '../kit/KitNavButton.jsx';
import { formatNum } from '../../format';
import { playWipe } from '../../lib/navWipe';
import { useSound } from '../../contexts/SoundContext';

const ContractsSheet = lazy(() => import('./ContractsSheet.jsx'));
const QuestsSheet = lazy(() => import('../quests/QuestsSheet.jsx')); // QUESTS: the sheet's second tab (same door)
const EMPTY = { picks: ['a', 'b', 'c'], done: [] }; // three empty pips until today is dealt
const POP = [{ transform: 'scale(1)' }, { transform: 'scale(1.3) rotate(-8deg)', offset: 0.4 }, { transform: 'scale(1) rotate(0)' }];

/** @param kit the worn POP STYLE's bar kit (progress/kitArt.js kitOf — edge / well / fill art), or null: the track wears it */
export default function DailyTile({ onPlay, navigating = false, variant = 'chip', kit = null }) {
  const [s, setS] = useState(() => peekToday() || EMPTY);
  const [streak, setStreak] = useState(() => getStreak().count);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('contracts');
  const flame = useRef(null);
  // NAV WIPE (oct24): the CONTRACTS sheet opens/closes under the same pooled wipe as every major door — after
  // the commit (an effect), so the sheet is already there; purely cosmetic.
  const { sound } = useSound();
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current === open) return;
    wasOpen.current = open;
    if (playWipe(open ? 'DAILY CONTRACTS' : '', open ? 'forward' : 'back')) sound.whoosh();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- sound is a stable context value
  const doneRef = useRef(s.done.length);
  useEffect(() => {
    const on = () => {
      const next = peekToday() || EMPTY;
      if (next.done.length > doneRef.current) kitPlay(flame.current, POP, { duration: 380, easing: 'cubic-bezier(.2,1.4,.4,1)' });
      doneRef.current = next.done.length;
      setS(next);
      setStreak(getStreak().count);
    };
    const vis = () => { if (document.visibilityState === 'visible') on(); };
    window.addEventListener(CONTRACTS_CHANGE, on);
    document.addEventListener('visibilitychange', vis);
    // deal today on the first gesture (writes + fires CONTRACTS_CHANGE on a new day) — never before one (payload ratchet)
    const deal = () => { off(); loadLive().then((m) => { m.today(); on(); }, () => {}); };
    const off = () => { window.removeEventListener('pointerdown', deal, true); window.removeEventListener('keydown', deal, true); };
    window.addEventListener('pointerdown', deal, true);
    window.addEventListener('keydown', deal, true);
    return () => { off(); window.removeEventListener(CONTRACTS_CHANGE, on); document.removeEventListener('visibilitychange', vis); };
  }, []);
  const n = s.done.length;
  const of = s.picks.length;
  const label = `Daily contracts — ${n} of ${of} done · ${streak} day streak`;
  const play = onPlay ? (id, el) => { setOpen(false); onPlay(id, el); } : null;
  const close = () => { setOpen(false); setTab('contracts'); };
  const sheet = open ? (
    // the sheet's chrome while its chunk downloads (dec16 film: a cold open sat 1.8 s on the menu with no sign of the press)
    <Suspense fallback={<OverlaySkeleton title={tab === 'quests' ? 'QUESTS' : 'DAILY CONTRACTS'} />}>
      {tab === 'quests'
        ? <QuestsSheet onClose={close} onPlay={play} onTab={() => setTab('contracts')} />
        : <ContractsSheet onClose={close} onPlay={play} onTab={() => setTab('quests')} />}
    </Suspense>
  ) : null;
  if (variant === 'icon') {
    return (
      <>
        <KitIconButton art="/cast/props/flame.webp" tone="hot" className="hp-ico is-daily" data-nav="contracts" tag={`${n}/${of}`}
          disabled={navigating} onClick={() => setOpen(true)} ariaLabel={label} title="Daily contracts" />
        {sheet}
      </>
    );
  }
  return (
    <>
      <button
        type="button"
        className={`hp-daily${n >= of ? ' is-swept' : ''}`}
        data-nav="contracts"
        disabled={navigating}
        onClick={() => setOpen(true)}
        aria-label={label}
      >
        <span ref={flame} className={`hp-daily-flame${streak > 0 ? '' : ' is-cold'}`} aria-hidden="true">
          <img src="/cast/props/flame.webp" alt="" width="64" height="64" draggable="false" />
          <b className="hp-daily-n">{formatNum(streak)}</b>
        </span>
        <span className="hp-daily-txt" aria-hidden="true">
          <span className="hp-daily-k">CONTRACTS</span>
          <span className="hp-daily-row">
            {/* nov4 (Andy: "horrible progress bar dots … they dont fit crazy good looks"): today's three contracts are ONE
                framed track in three cells, the XP bar's own construction — a worn painted look dresses it in its rim, its
                well and its painted strip (each cell shows its third of the art, so done cells read as one bar) */}
            <span
              className="hp-daily-track"
              data-kit={kit ? kit.id : undefined}
              data-testid="daily-track"
              style={kit ? { '--dt-edge': kit.edge, '--dt-well': kit.well, '--dt-fill': `url(${kit.fill})` } : undefined}
            >
              {s.picks.map((id) => <i key={id} className={s.done.includes(id) ? 'is-done' : ''} />)}
            </span>
          </span>
        </span>
      </button>
      {sheet}
    </>
  );
}
