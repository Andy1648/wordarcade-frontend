// Hud.jsx — top status row: one ruled arcade strip fused to the page's top edge.
// SCORE (zero-padded to 6) / STREAK / WORD # / LIVES (ink hearts), and — at the far end — the WAY OUT. Pure display: every value
// reads as text/shape, not colour alone. `onExit` (present only mid-run) wires
// the exit to a clean abandon + go-home.
//
// THE EXIT WAS A BARE ✕ AT 40px WIDE — under the 44px touch minimum and naming
// nothing. That is the identical defect fix/solo-exit removed from CHAIN and FUSE
// (see solo/SoloExit.jsx), and it matters most here for the same reason: a visitor
// who arrived on a /sat-rush/play link has never seen the menu, and this control is
// the only door to the other five modes. It is now labelled with its destination at
// >=44x44, in SAT RUSH's own paper-and-ink language — NOT the neon house chip.
import { useEffect, useState } from 'react';
import { heatTier } from '../juice/ladder';
import { isStreakMilestone } from './milestones';
import { formatNum } from '../format';
import { rushSoundOn, setRushSound, syncRushSound } from './rushMute';

// SOUND on/off (feat/french-rush-sound): a classroom of phones needs a way to go quiet. It JOINS this strip's
// control end beside the way out (CLAUDE.md: no orphan fixed UI) and drives the arcade's own mute (rushMute.js).
export function SoundToggle({ className = '' }) {
  const [on, setOn] = useState(rushSoundOn);
  useEffect(() => {
    syncRushSound();
  }, []);
  return (
    <button
      type="button"
      className={`sr-hud-sound${on ? '' : ' off'}${className ? ` ${className}` : ''}`}
      role="switch"
      aria-checked={on}
      aria-label="Sound"
      title={on ? 'sound on — tap to mute' : 'sound off — tap to turn on'}
      onClick={() => setOn(setRushSound(!on))}
    >
      <span className="sr-hud-sound-inner" aria-hidden="true">{on ? '🔊' : '🔇'}</span>
    </button>
  );
}

// The odometer pad is a style for SMALL scores only; from 10,000 the shared formatter takes over
// (Andy oct3 #3: never raw long digits — a 1,343,513 score must not print "1343513").
const scoreText = (s, pad = true) => {
  const n = Math.max(0, Math.floor(Number(s) || 0));
  return pad && n < 10000 ? String(n).padStart(6, '0') : formatNum(n);
};

export default function Hud({ score, streak, wordNumber, settled = 0, caseSize = 0, lives, maxLives, onExit, exitLabel = 'MENU', caseLabel = 'case', scoreLabel = 'score', scoreKey = undefined, scoreMult = false, streakLabel = 'streak' }) {
  // a self-paced run has no lives to lose (maxLives is a placeholder 999) — the cell goes
  return (
    <div className="sr-hud">
      <div className="sr-hcell">
        <span className="sr-hlabel">{scoreLabel}</span>
        {/* THE RUN'S COINS (language rushes): the balance, punched (static class) when a pay lands */}
        <b className={`sr-hval${scoreKey ? ' punch' : ''}`} key={scoreKey}>
          {scoreText(score, !scoreMult)}
        </b>
      </div>
      {/* the STREAK reads louder once it is a streak (3+): the cell inverts to ink — a static state,
          not a loop; the capture stamp names the milestones */}
      {/* nov12 (the Word Bomb pass, Andy: "they need to feel benefits of playing"): the cell climbs the shared ladder (juice/ladder.js)
          in ink — T3 the number grows, T4 the cell prints in red ink. Static per tier, nothing animates. */}
      <div className={`sr-hcell sr-hcell-streak${streak >= 3 ? ' hot' : ''}`} data-tier={heatTier(streak)}>
        <span className="sr-hlabel">{streakLabel}</span>
        <b className={`sr-hval${isStreakMilestone(streak) ? ' punch' : ''}`} key={streak}>{String(streak).padStart(2, '0')}</b>
      </div>
      {/* a FINITE run shows the case file's progress: words settled / words in the case */}
      <div className="sr-hcell">
        <span className="sr-hlabel">{caseSize > 0 ? caseLabel : 'word'}</span>
        <b className="sr-hval">
          {caseSize > 0 ? `${settled}/${caseSize}` : `#${String(wordNumber).padStart(2, '0')}`}
        </b>
      </div>
      {/* the LAST LIFE is a held state, like the hot streak: the cell prints in red ink and says so */}
      {maxLives <= 9 && <div className={`sr-hcell sr-hcell-lives${lives === 1 ? ' last' : ''}`}>
        <span className="sr-hlabel">{lives === 1 ? 'last life' : 'lives'}</span>
        <div className={`sr-lives${lives < maxLives ? ' punch' : ''}`} key={lives} aria-label={`${lives} of ${maxLives} lives left`}>
          {Array.from({ length: maxLives }, (_, i) => (
            <span key={i} className={`sr-life${i < lives ? '' : ' gone'}`} aria-hidden="true">
              ♥
            </span>
          ))}
        </div>
      </div>}
      {onExit && (
        <div className="sr-hud-ctl">
          <SoundToggle />
          <button type="button" className="sr-hud-exit" onClick={onExit} aria-label="Exit to menu">
            {/* Counter-skewed like the .sr-hcell contents — .sr-hud is skewX(-6deg). */}
            <span className="sr-hud-exit-inner">
              <span aria-hidden="true">←</span> {exitLabel}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
