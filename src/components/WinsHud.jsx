// WinsHud.jsx — the shared live "+N WINS" HUD pill and the game-over "WINS EARNED" total.
// Used by EVERY mode (Word Bomb, Blitz, SAT Rush, CHAIN, FUSE) so the wins feedback is one
// component in one position everywhere. Purely presentational.
//
// The pill is visible from the FIRST word of a run (it no longer hides at 0). Below the
// MIN_WORDS payout gate it makes the gate explicit — "3 WORDS TO EARN" — then flips to the
// running "+N WINS" once the gate is crossed, so a player is never left staring at nothing.
import { memo } from 'react';
import './WinsHud.css';
import { formatNum } from '../format';
import { useCountUp } from '../hooks/useCountUp';
import { minWordsFor } from '../progress/wins';
import LiveWpm from './LiveWpm';

// showWpm: the live typing-speed readout only rides along in modes where it MEANS something —
// the continuous-typing modes (SAT Rush, CHAIN, FUSE) + the menu. Word Bomb and Category Blitz are
// turn-based (you spend the round waiting for your turn), so wall-clock-free WPM there is noise;
// they pass showWpm={false} and get the wins pill without it (§2).
// inline: the pill sits IN its screen's header cluster instead of the fixed corner (Word Bomb / Blitz on a PC, dec20)
// countdown (CHAIN / FUSE, dec26 audit): the pre-gate pill ticks DOWN as words land — "3 WORDS TO EARN", then 2, then (main's label: a longer one pushed FUSE 390's layout)
// 1 — so the first words read as progress, not as nothing; each tick is one finite pop (WinsHud.css wins-tick).
export const WinsHudPill = memo(function WinsHudPill({ amount = 0, words = 0, showWpm = true, inline = false, countdown = false }) {
  const place = inline ? ' wins-hud--inline' : '';
  const gate = minWordsFor(); // rises with rebirths (wins.js)
  const earning = words >= gate && amount > 0;
  // THE one count-up (Andy oct3 #4): each word's wins climb into the tally over 1.2–2 s, a word
  // landing mid-count retargets it, reduced motion is instant. The count is aria-hidden so the live
  // region announces the label (the real total), never every frame.
  const { shown } = useCountUp(earning ? amount : 0);
  // the count climbs from 0 when the gate flips, so its first frame read "+0 WINS" — the one thing a player must never see
  const shownN = Math.max(1, Math.round(shown));
  const left = Math.max(0, gate - words);
  return (
    <>
      {earning ? (
        <div className={`wins-hud${place}`} aria-live="polite" aria-label={`${formatNum(amount)} wins so far`}>
          <span className="wins-hud-plus" aria-hidden="true">+{formatNum(shownN)}</span>
          <span className="wins-hud-label">WINS</span>
        </div>
      ) : (
        // Pre-gate: advertise what it takes to start earning.
        <div
          className={`wins-hud wins-hud--gate${place}`}
          aria-live="polite"
          aria-label={countdown ? (left > 0 ? `${left} more words to start earning wins` : 'the next word earns wins') : `${gate} words to start earning wins`}
        >
          {countdown ? (
            left > 0 ? (
              <>
                <span key={left} className="wins-hud-plus wins-hud-tick">{left}</span>
                <span className="wins-hud-label">{left === 1 ? 'WORD TO EARN' : 'WORDS TO EARN'}</span>
              </>
            ) : (
              <span className="wins-hud-label">NEXT WORD EARNS</span>
            )
          ) : (
            <>
              <span className="wins-hud-plus">{gate}</span>
              <span className="wins-hud-label">WORDS TO EARN</span>
            </>
          )}
        </div>
      )}
      {/* WPM (§2): live typing speed, under the wins pill — only in the continuous-typing modes. */}
      {showWpm && (
        <div className="wpm-hud">
          <LiveWpm />
        </div>
      )}
    </>
  );
});

/**
 * The end-of-run payout, ITEMISED.
 *
 * ANDY: "I be here getting like 800 but it gives like over 2k." He was right, and this component
 * was half the reason: it printed ONE number — the per-word total — while the balance had also
 * taken an achievement payout and/or a collection milestone. Measured on a 20-word run: the card
 * said +15,010 and taw.wins moved 20,010.
 *
 * So the total is now the sum of NAMED LINES, and the words are just the first line. A bonus that
 * can only be known at the end still gets its own row; nothing is ever folded into the total
 * silently. `lines` comes from the wins ledger (progress/wins.js), which is the same source the
 * moment-of-credit toast reads — so the two can never disagree.
 *
 * The data-wins-* attributes are the gate's handle (e2e/no-hidden-wins.spec.js sums them and
 * asserts the sum equals the delta in taw.wins). They are on the rendered rows on purpose: a gate
 * that reads component state could pass while the player sees nothing.
 */
export function WinsEarnedTotal({ amount, lines = [] }) {
  const bonus = lines.filter((l) => l && l.kind === 'bonus' && l.amount > 0);
  const words = Number.isFinite(amount) && amount > 0 ? amount : 0;
  const total = words + bonus.reduce((a, l) => a + l.amount, 0);
  if (total <= 0) return null;
  return (
    <div className="wins-earned">
      {words > 0 && (
        <div className="wins-earned-line" data-wins-line="WORDS" data-wins-amount={words}>
          <span className="wins-earned-line-label">WORDS</span>
          <span className="wins-earned-line-amt">+{formatNum(words)}</span>
        </div>
      )}
      {bonus.map((l) => (
        <div className="wins-earned-line" key={l.id} data-wins-line={l.label} data-wins-amount={l.amount}>
          <span className="wins-earned-line-label">{l.label}</span>
          <span className="wins-earned-line-amt">+{formatNum(l.amount)}</span>
        </div>
      ))}
      {/* data-wins-total: the exact figure for gates — the text is abbreviated past 9,999 (12.3K) */}
      <span className="wins-earned-num" data-wins-total={total}>+{formatNum(total)}</span>
      <span className="wins-earned-label">WINS EARNED</span>
    </div>
  );
}
