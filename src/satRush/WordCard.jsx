// WordCard.jsx — the MANGA PANEL / bounty notice. The ante row and the word panel
// are ONE wanted notice: the word is a fugitive, the multiplier is its REWARD, a
// missed word returns as an ESCAPEE. Anatomy, top to bottom:
//   WANTED header (screentone plate) → case id (the meta) →
//   FIELDS (LAST SEEN / DESCRIPTION / KNOWN ALIASES) → mugshot SLOTS →
//   REWARD footer (AnteMeter — the bounty is the ante).
// Reveals are driven by the ENGINE's 3-stage schedule (view.reveals): meta +
// sentence at stage 0, gloss + root at stage 1, first letter at stage 2. Several
// types share a stage, so the fields light up in groups.
// STATE READS THROUGH THE PANEL'S SHAPE (the deep/revenant/atfinal classes on the
// root reshape .sr-cardframe): Deep Cut = a heavy rule + the MOST
// WANTED header; Revenant = a broken rule + the ESCAPED overprint; final
// stage = the frame tightens + tone rises; clear/miss = a stamp across the poster. (SatRushPlay.css draws the
// SAT frames; the LANGUAGE rushes keep the clipped shapes in SatRush.css.) Every state still carries a text label. The root .sr-card class is load-bearing (juice
// centres bursts on it and the wrong-key shake runs on it).
import UnlistedSlot from '../unlisted/UnlistedSlot.jsx';
import { useEffect, useRef } from 'react';
import Slots from './Slots';
import AnteMeter from './AnteMeter';
import { speakFr, hasFrVoice, withArticle, autoSpeakOn } from './speak';
import { rushLang } from './rushLang';
import SayButton from './SayButton';
import { rushSoundOn } from './rushMute';
import { prefersReducedMotion } from '../juice/settings.js';
import EnglishLine from './EnglishLine';

// The re-encode BEAT (a miss, or a clear that leaned on the spell-along). The old
// flow flashed the word for half a second; this teaches instead — the SENTENCE
// with the answer filled in and highlighted (the same encode step as the
// briefing), the definition, and ONE cousin from the root if there is one. Held
// for the between-word pause, or dismissed early by any key (handled in the hook).
function ReEncode({ data, ui, speak, selfPaced, onContinue, tap }) {
  const { word, pos, gender, falseFriend, context, contextEn, gloss, cousin, kind, example } = data;
  const [before, after] = context.split(/_+/);
  const review = (ui && ui.review) || {};
  const tag = review[kind] || (kind === 'miss' ? 'IT WAS' : kind === 'got' ? 'CAPTURED' : 'BARELY — REMEMBER IT');
  // FRENCH RUSH: the word is said aloud as the card lands (once per card), and can be replayed
  const said = useRef(false);
  useEffect(() => {
    // auto-say can be switched off (a CLASS ROOM teacher's choice); the 🔊 button always works
    if (speak && !said.current && autoSpeakOn() && rushSoundOn() && hasFrVoice()) {
      said.current = true;
      speakFr(word);
    }
  }, [speak, word]);
  const contRef = useRef(null);
  const P = (ui && ui.menu && ui.menu.board) || {}; // a LANGUAGE RUSH's own words (SAT: English)
  useEffect(() => {
    if (selfPaced && contRef.current) contRef.current.focus({ preventScroll: true });
  }, [selfPaced]);
  // THE LEAN CARD (FRENCH RUSH, nov23 — Andy: "too much in answer page"): whether you got it, the word, what it
  // means, and CONTINUE. Nothing else: no example, no English line, no false-friend note, no word family, no
  // "press any key" (the example and the family live on the study cards and the results list).
  if (review.lean) {
    const shown = speak ? withArticle(word, pos, gender) : word;
    return (
      <div className={`sr-reencode lean ${kind}${example ? ' loop' : ''}`} role="status" onClick={tap && !selfPaced && onContinue ? () => onContinue() : undefined}>
        <div className="sr-reencode-tag">{tag}</div>
        <div className="sr-reencode-word" style={{ '--len': shown.length }}>
          <span className="sr-reencode-text" lang={rushLang().htmlLang}>{shown}</span>
          {speak && <SayButton word={word} hint />}
        </div>
        <p className="sr-reencode-def">{gloss}</p>
        {/* THE ONE-SECOND LOOP (dec21): only a MISS stops on this card now, so it carries the example too */}
        {example && context && (
          <p className="sr-reencode-sentence">
            “{before}
            <mark className="sr-brief-fill">{word}</mark>
            {after}”
          </p>
        )}
        {selfPaced && (
          <button type="button" ref={contRef} className="sr-btn sr-continue" onClick={onContinue}>
            {P.cont || 'Continue'} <span className="sr-kbd" aria-hidden="true">⏎</span>
          </button>
        )}
      </div>
    );
  }
  return (
    <div className={`sr-reencode ${kind}`} role="status" onClick={tap && !selfPaced && onContinue ? () => onContinue() : undefined}>
      <div className="sr-reencode-tag">{tag}</div>
      <div className="sr-reencode-word">
        {speak ? withArticle(word, pos, gender) : word}
        {speak && <SayButton word={word} hint />}
      </div>
      {/* oct17 (Andy): the DEFINITION is plain text; the EXAMPLE is the quote. */}
      <p className="sr-reencode-def">{gloss}</p>
      {falseFriend && <p className="sr-reencode-ff">false friend — it doesn&apos;t mean what it looks like</p>}
      <p className="sr-reencode-sentence">
        “{before}
        <mark className="sr-brief-fill">{word}</mark>
        {after}”
      </p>
      {/* FRENCH RUSH: the example's English, on request (a struggling student can still read it) */}
      <EnglishLine text={contextEn} className="sr-reencode-en" />
      {cousin && (
        <p className="sr-reencode-cousin">
          same root as <b>{cousin}</b>
        </p>
      )}
      {selfPaced ? (
        <button type="button" ref={contRef} className="sr-btn sr-continue" onClick={onContinue}>
          {P.cont || 'Continue'} <span className="sr-kbd" aria-hidden="true">⏎</span>
        </button>
      ) : (
        <div className="sr-reencode-hint" aria-hidden="true">{tap ? 'tap to skip' : 'press any key'}</div>
      )}
    </div>
  );
}

// The SUSPECT LINEUP — and, since feat/sat-tap, THE ANSWER CHOICES. Every word carries a fixed set
// of choices (engine buildChoices): LINEUP's 6/4/2 same-length suspects, BRIEFING's 4. They NARROW
// with the ante, which is the whole point: answering early literally means answering with more
// suspects still standing. Eliminated suspects are crossed out IN PLACE with a CLEARED alibi
// (positions never move). With `onPick` each suspect is a BUTTON: on a touch device it is THE way to
// answer (no text field), on a desktop a click or its number key (1-N) is a shortcut beside typing.
function SuspectLineup({ suspects, ui, onPick, picked, keyed, disabled }) {
  const { lineup, standing, count } = suspects;
  const L = (ui && ui.lineup) || {};
  const cols = count >= 8 ? 4 : count >= 6 ? 3 : 2; // 8 → 4×2 (language rushes), 6 → 3×2, 4 → 2×2, 2 → 2×1 (phones + the side column: 2 wide)
  // a choice longer than 11 letters cannot sit two to a row on a wide phone at 16px (DÉSINFORMATION ran into its
  // chip's edge): the grid says so. 360-400px stacks only the choices over 12 letters (WIDE) one to a row and keeps
  // the rest two to a row — stacking all eight squeezed the meaning off the page (dec20, CONSECUENCIA at 360x640)
  const long = lineup.some((s) => s.word.length > 11);
  // CROWD (dec21): when most choices are WIDE (CALENTAMIENTO, DEFORESTACIÓN, ANALFABETISMO …) one to a row is six to eight
  // rows and the meaning is gone; they stay two to a row and the type steps down (13px floor) instead
  const crowd = lineup.filter((s) => s.word.length > 12).length > 2;
  return (
    <div className={`sr-lineup${onPick ? ' pickable' : ''}`}>
      <div className="sr-lineup-head">
        <span className="sr-lineup-label" aria-hidden="true">{L.label || 'Suspects'}</span>
        <span className="sr-lineup-count" aria-label={`${standing} ${L.label ? 'choices left' : 'suspects still standing'}`}>
          {standing} {(L.standing || 'standing').toUpperCase()}
        </span>
      </div>
      <ul className={`sr-lineup-grid${long ? ' long' : ''}${lineup.some((s) => s.word.length > 8) ? ' typed' : ''}${crowd ? ' crowd' : ''}`} data-count={count} style={{ '--cols': cols }}>
        {lineup.map((s, i) => {
          const mine = picked && picked.word === s.word ? (picked.ok ? ' picked ok' : ' picked bad') : '';
          return (
            <li
              key={s.word}
              className={`sr-suspect${s.eliminated ? ' cleared' : ''}${s.word.length > 12 ? ' wide' : ''}${mine}`}
              style={{ '--len': s.word.length }}
            >
              {onPick ? (
                <button
                  type="button"
                  className="sr-suspect-btn"
                  onClick={() => onPick(s.word)}
                  disabled={disabled || s.eliminated}
                  aria-label={keyed ? `${i + 1}: ${s.word}` : s.word}
                >
                  {keyed && <span className="sr-suspect-key" aria-hidden="true">{i + 1}</span>}
                  <span className="sr-suspect-word">{s.word.toUpperCase()}</span>
                </button>
              ) : (
                <span className="sr-suspect-word">{s.word.toUpperCase()}</span>
              )}
              {s.eliminated && (
                <span className="sr-suspect-alibi" aria-hidden="true">{L.cleared || 'CLEARED'}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// The blank's dash run matches the word's letter count EXACTLY (no cap), so it
// never contradicts the "N letters" case-id line or the slot count.
function Blank({ length }) {
  return (
    <span className="sr-blank" aria-label={`${length}-letter blank`}>
      {'–'.repeat(length)}
    </span>
  );
}

// One reveal -> its bounty FIELD (a bordered label chip + the content). Content
// stays hidden (opacity) until its stage, exactly like before. A root-null
// fugitive has no KNOWN ALIASES row at all.
function FieldRow({ type, visible, view }) {
  const F = (view.pack && view.pack.ui && view.pack.ui.fields) || {};
  const rootFull = F.root || 'Known aliases';
  const rootShort = F.rootShort || 'aliases';
  const rootLead = rootFull.slice(0, rootFull.length - rootShort.length); // "Known " / "Word "
  // sr-field--<type>: the fit blocks in SatRush.css set DESCRIPTION / KNOWN ALIASES inline with their
  // label chip (R3 oct8) — the clue (LAST SEEN) keeps its chip above.
  const cls = `sr-field sr-field--${type} sr-reveal${visible ? ' in' : ''}`;
  if (type === 'sentence') {
    const [before, after] = view.context.split(/_+/);
    return (
      <div className={cls}>
        <span className="sr-fieldlabel" aria-hidden="true">{F.sentence || 'Last seen'}</span>
        <div className="sr-fieldbody sr-sentence">
          “{before}
          <Blank length={view.wordLength} />
          {after}”
        </div>
      </div>
    );
  }
  if (type === 'gloss') {
    return (
      <div className={cls}>
        <span className="sr-fieldlabel" aria-hidden="true">{F.gloss || 'Description'}</span>
        <div className="sr-fieldbody sr-gloss">{visible ? view.gloss : ''}</div>
      </div>
    );
  }
  if (type === 'root') {
    if (!view.root) return null; // no shared root -> the fugitive has no known aliases
    return (
      <div className={cls}>
        <span className="sr-fieldlabel" aria-hidden="true">
          <span className="sr-known">{rootLead}</span>
          {rootShort}
        </span>
        <div className="sr-fieldbody sr-root">
          {visible ? (
            <>
              {view.root.morpheme ? (
                <>
                  <b>{view.root.morpheme}</b> —{' '}
                </>
              ) : null}
              {view.root.meaning}{' '}
              <span className="cz">
                {view.root.cousins.map((c) => (
                  <span key={c} className="cz-i">
                    {' · '}
                    {c}
                  </span>
                ))}
              </span>
            </>
          ) : (
            ''
          )}
        </div>
      </div>
    );
  }
  return null;
}

// the old .sr-card.shake keyframes (sr-shake, 0.19s, the CSS default `ease` per step)
const SHAKE_FRAMES = [
  { transform: 'translateX(0)', easing: 'ease' },
  { transform: 'translateX(-9px)', offset: 0.25, easing: 'ease' },
  { transform: 'translateX(9px)', offset: 0.75, easing: 'ease' },
  { transform: 'translateX(0)' },
];

export default function WordCard({ view, onHint, onSkip, onContinue, onPick, rarity = '' }) {
  const { fx, msg, stamp, atFinal, deepCut, revenant, missCount, reEncode, mode, suspects, choices } = view;
  const isLineup = mode === 'lineup';
  // TAP-TO-ANSWER: on a touch device the choices ARE the input — no slots, no field, no keyboard.
  const tap = view.answerMode === 'tap' && !!choices;
  // the lineup the poster shows: the pickable choice set when there is one, else LINEUP's suspects
  const lineupData = choices
    ? { count: choices.count, standing: choices.standing, lineup: choices.list }
    : isLineup && suspects
      ? suspects
      : null;
  // the poster's words come from the pack (WANTED / RECHERCHÉ); SAT is the default
  const UI = (view.pack && view.pack.ui) || { wanted: 'WANTED', mostWanted: 'MOST WANTED' };
  const P = (UI.menu && UI.menu.board) || {}; // a LANGUAGE RUSH's own words (SAT: English)

  // Reveals to render as fields (meta is the case id; firstLetter lives in slots).
  const rows = view.reveals.filter((r) => ['sentence', 'gloss', 'root'].includes(r.type));
  const shown = rows.filter((r) => r.visible).length;

  // Andy oct8: "part of the words are cut off by the borders". On a short phone the fields region
  // scrolls, and a reveal landing below its fold printed half a line under the bottom rule. When a new
  // field lights up, scroll just enough that it shows whole. Runs once per reveal (an event, never per
  // key or frame), so the one layout read here is fine.
  const fieldsRef = useRef(null);
  const stage = view.stage;
  // FIT LADDER (oct17, Andy: no scrollbar at 360x640 either). When a reveal lands and the fields
  // overflow, step down one cut at a time until they fit: fit-1 drops the root's cousins, fit-2
  // tightens the leading, fit-3 drops the inline field chips, fit-4 / fit-5 step the clue's type down (the language
  // rushes' big clue: a two-line gloss at 1920 still overflowed after fit-3). Same event-only cadence as below (one
  // read per step, a handful of steps per word at most). Reset on every new word.
  const wordNumber = view.wordNumber;
  useEffect(() => {
    const box = fieldsRef.current;
    if (!box) return;
    box.classList.remove('fit-1', 'fit-2', 'fit-3', 'fit-4', 'fit-5');
    for (let level = 1; level <= 5 && box.scrollHeight > box.clientHeight + 1; level++) {
      box.classList.add(`fit-${level}`);
    }
  }, [shown, stage, atFinal, wordNumber]);

  useEffect(() => {
    const box = fieldsRef.current;
    if (!box || shown < 2 || box.scrollHeight <= box.clientHeight) return;
    const lit = box.querySelectorAll('.sr-field.in');
    const last = lit[lit.length - 1];
    if (!last) return;
    const over = last.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom;
    if (over > 0) box.scrollTop += Math.ceil(over) + 2;
  }, [shown, stage, atFinal]);

  // WRONG-KEY SHAKE (dec14, perf): one finite WAAPI transform shake per wrong letter on the SAME node. The card used to be
  // keyed on the shake counter so the CSS animation restarted — every wrong letter REMOUNTED the whole poster (all its
  // DOM, both fit effects' scrollHeight reads). At 4x CPU that made a wrong key in a rush the slowest key in the game.
  const cardRef = useRef(null);
  const shakeCount = fx.shake;
  useEffect(() => {
    const el = cardRef.current;
    if (!el || !shakeCount || typeof el.animate !== 'function' || prefersReducedMotion()) return;
    el.style.willChange = 'transform';
    const a = el.animate(SHAKE_FRAMES, { duration: 190 });
    const off = () => { el.style.willChange = ''; };
    a.onfinish = off;
    a.oncancel = off;
  }, [shakeCount]);

  return (
    // The OUTER .sr-card is an unclipped positioning shell: the SFX burst is its
    // child so it can break PAST the panel edge (see .sr-stamp), while the visible
    // panel is the inner .sr-cardframe — that's what carries the state SHAPE
    // (deep = starburst, revenant = wavy/broken, atfinal = tightened) via clip-path,
    // so clipping the frame never clips the overflowing SFX. .sr-card stays load-
    // bearing (juice centres bursts on it; the wrong-key shake runs on it).
    // the wrong-key shake is a WAAPI one-shot on this node (above) — never a remount.
    <div
      ref={cardRef}
      className={`sr-card sr-poster${isLineup ? ' lineup' : ' briefing'}${tap ? ' tap' : ''}${deepCut ? ' deep' : ''}${revenant ? ' revenant' : ''}${
        atFinal ? ' atfinal' : ''
      }`}
    >
      {/* The SFX BURST (clear / miss only). It's a child of the UNCLIPPED outer card
          so it overflows/breaks past the panel edge, rotated, with a heavy ink
          outline + offset fill. Re-keyed per event so the PUNCH-in replays. */}
      {/* (a pack whose review card says it — FRENCH RUSH's BRAVO / THE ANSWER — skips the SFX burst) */}
      {stamp && !(reEncode && UI.stamps) && (
        <div className={`sr-stamp ${stamp.tone}`} key={`stamp-${stamp.id}`} aria-label={stamp.text}>
          {stamp.text}
        </div>
      )}

      {/* The visible panel: the manga PANEL whose EDGE reads the state (narrator
          rectangle → deep-cut starburst → revenant wavy break → tightened final). */}
      <div className="sr-cardframe">
      {/* MASTHEAD (oct17, Andy: "you spend so much space on WANTED and part of speech that there's a
          whole scroll bar when it gets to the definition"): the WANTED banner and the case id share
          ONE row, so the clue + definition get the height back. */}
      <div className={`sr-masthead${UI.wanted ? '' : ' plain'}`}>
        {UI.wanted ? (
          <div className="sr-wanted-wrap">
            <div className="sr-wanted sr-print" data-v={deepCut ? UI.mostWanted : UI.wanted}>
              {deepCut ? UI.mostWanted : UI.wanted}
            </div>
          </div>
        ) : (
          // no banner (FRENCH RUSH): the masthead is just which theme this word is from
          view.theme && <div className="sr-case-theme">{view.theme}</div>
        )}
        {/* Case id: part of speech · tier. The letter count is the slot row itself, so the case id
            no longer repeats it. */}
        <div className="sr-caseid" aria-label={view.meta}>
          <span className="sr-case-pos">
            <span className="sr-case-long">{view.pos}</span>
            <span className="sr-case-short">{view.posShort}</span>
          </span>
          {UI.wanted && <span className="sr-case-tier">tier {view.tier}</span>}
          {view.lastWord && UI.wanted ? (
            <span className="sr-case-return">last word</span>
          ) : (
            view.isReturn && <span className="sr-case-return">{P.second || 'second look'}</span>
          )}
        </div>
        {/* Revenant = an ESCAPED overprint: a double-ruled stamp across the masthead at a slight
            tilt, held for the whole word. */}
        {revenant && (
          <div className="sr-escaped" aria-label={`escaped ${missCount} times — reward doubled`}>
            {P.back ? P.back(missCount) : `ESCAPED ×${missCount} — REWARD ×2`}
          </div>
        )}
      </div>

      {/* Fields scroll inside this region on a small screen; the mugshot slots
          below stay pinned and always visible. */}
      <div className="sr-fields" ref={fieldsRef}>
        {rows.map((r) => (
          <FieldRow key={r.type} type={r.type} visible={r.visible} view={view} />
        ))}
      </div>

      {/* Mugshot slots, centred. (TAP: nothing is typed, so no slots — the choices below take the room.) */}
      {!tap && <div className="sr-slotwrap">
        <UnlistedSlot />
        {/* wrong key: a tiny "TCH!" tick near the typing row (re-keyed per reject) */}
        {fx.badKey ? (
          <span className="sr-tch" key={`tch-${fx.badKey}`} aria-hidden="true">
            TCH!
          </span>
        ) : null}
        <Slots slots={view.slots} badIndex={fx.badIndex} badKey={fx.badKey} />
      </div>}

      {/* LINEUP mode: the suspect lineup, narrowing with the ante (it has no spell-along — the lineup is the aid). */}
      {lineupData && (
        <SuspectLineup
          suspects={lineupData}
          ui={UI}
          onPick={choices && onPick ? onPick : null}
          picked={view.picked}
          keyed={!tap}
          disabled={view.pending !== 'idle'}
        />
      )}

      {/* HINT / SKIP (FRENCH RUSH): the player drives the clues — no clock needed. Enter = hint,
          Escape = skip on a keyboard; on a phone these are the only way (no Escape key). */}
      {onHint && (
        <div className="sr-actions">
          <button type="button" className="sr-act" onClick={onHint} disabled={view.pending !== 'idle'}>
            {P.hint || 'Hint'} <span className="sr-kbd" aria-hidden="true">⏎</span>
          </button>
          <button type="button" className="sr-act ghost" onClick={onSkip} disabled={view.pending !== 'idle'}>
            {P.show || 'Show answer'} <span className="sr-kbd" aria-hidden="true">esc</span>
          </button>
        </div>
      )}

      {/* REWARD footer — the bounty is the ante (replaces the old separate row). A pack without the
          bounty theme shows it only on the clock (timed pace), with no caption box. */}
      {(UI.wanted || view.pace !== 'self') && <AnteMeter
        multiplier={view.multiplier}
        stage={view.stage}
        maxStage={view.maxStage}
        wordNumber={view.wordNumber}
        interval={view.interval}
        leadMs={view.leadMs}
        graceMs={view.graceMs}
        atFinal={view.atFinal}
        running={view.pending === 'idle'}
        caption={!!UI.wanted}
      />}

      <div className={`sr-msg${msg ? ` ${msg.kind}` : ''}`}>{msg ? msg.text : ''}{msg && rarity ? ` · ${rarity}` : ''}</div>
      </div>
      {/* /.sr-cardframe */}

      {/* The re-encode teaching beat sits over the poster during the pause. */}
      {reEncode && (
        <ReEncode
          data={reEncode}
          ui={UI}
          speak={!!(view.pack && view.pack.lang && view.pack.lang !== 'en')} /* the LANGUAGE RUSH packs */
          selfPaced={view.pace === 'self'}
          onContinue={onContinue}
          tap={tap}
        />
      )}
    </div>
  );
}
