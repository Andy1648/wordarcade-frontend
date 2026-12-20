// CaseSetup.jsx — CASE SETUP: the run is finite now (Andy oct17: "on main screen the user can
// choose a difficulty as well as how many questions they want (for lineup). for briefing, they
// should just answer how many questions they learn"). Two choices and a go button, on the same
// paper page as PICK YOUR BEAT. The last choices are preselected, so a returning player's setup is
// one press. Both rows are radio groups (arrow keys move, Enter starts).
import { useState, useRef, useEffect } from 'react';
import PrintPicker from './PrintPicker';
import FitText from '../components/kit/FitText';
import useEscBack from '../hooks/useEscBack';
import useFitZoom from '../hooks/useFitZoom';
import { DIFFICULTY_ORDER, LENGTHS, normalizeSpec, difficultiesFor } from './runSpec';

const isBriefPreview = (mode) => mode === 'briefing';

function Choice({ label, options, value, onPick, render, stack = false, grid = false, duo = false, aside = null }) {
  const id = `sr-setup-${label.replace(/\s+/g, '-')}`;
  return (
    <div className={`sr-setup-row${stack ? ' stack' : ''}${grid ? ' grid' : ''}${duo ? ' duo' : ''}`}>
      <div className="sr-setup-labelrow">
        <div className="sr-setup-label" id={id}>
          {label}
        </div>
        {aside}
      </div>
      <div className="sr-setup-opts" role="radiogroup" aria-labelledby={id}>
        {options.map((o) => {
          const on = o === value;
          return (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={on}
              className={`sr-setup-opt${on ? ' sel' : ''}`}
              onClick={() => onPick(o)}
            >
              {render(o)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// a level as a student reads it: the name, and 1-2-3 ink pips (the hardest is the fullest and prints in red ink)
export function LevelLabel({ level }) {
  const rank = level.rank || 0;
  return (
    <>
      {/* dec20: DIFFICILE / MEDIUM / DIFÍCIL are one unbreakable word each; on a phone's three-across row they ran past
          the card's border. The name keeps its size when it fits and shrinks (transform) when it does not. */}
      <FitText className="sr-setup-opt-main fit-center" min={0.55}>
        {level.label}
      </FitText>
      {rank > 0 && (
        <span className={`fr-pips r${rank}`} aria-hidden="true">
          {[1, 2, 3].map((i) => (
            <i key={i} className={i <= rank ? 'on' : ''} />
          ))}
        </span>
      )}
    </>
  );
}

export default function CaseSetup({ mode = 'lineup', prefs = null, knownCount = 0, packSize = 0, categories = [], pack = 'sat', ui = null, onStart, onBack, onExit }) {
  const U = ui || {};
  // a LANGUAGE pack prints its menus in its language (packs.js menuUi); SAT has no `menu` and stays English
  const M = U.menu || null;
  const levelTable = difficultiesFor(pack);
  const DIFFICULTIES = M ? Object.fromEntries(Object.entries(levelTable).map(([k, v]) => [k, { ...v, label: M.levels[k] || v.label }])) : levelTable;
  const p = prefs || {};
  // a pack may set its own first-visit length (FRENCH RUSH: 20 words in a quiz)
  const firstLength = U.defaultLength && U.defaultLength[mode];
  // a pack may set its own first-visit level (the LANGUAGE rushes: HARD — nov24 round 2, Andy: "default difficulty = HARD")
  const initial = normalizeSpec({ mode, difficulty: p.difficulty || U.defaultDifficulty, length: p[mode] != null ? p[mode] : firstLength });
  const [difficulty, setDifficulty] = useState(initial.difficulty);
  const [length, setLength] = useState(initial.length);
  // THEME (packs with categories — FRENCH RUSH's six AP themes + connectors): 'all' or one theme
  const catIds = categories.map((c) => c.id);
  const [category, setCategory] = useState(catIds.includes(p.category) ? p.category : 'all');
  const catLabel = (id) => (id === 'all' ? (M ? M.allThemes : 'All themes') : (categories.find((c) => c.id === id) || {}).label || id);
  // PACE (packs with a default pace — FRENCH RUSH): 'self' (no clock) | 'timed'
  const hasPace = !!U.pace;
  const [pace, setPace] = useState(p.pace === 'timed' || p.pace === 'self' ? p.pace : U.pace || 'timed');
  const [copied, setCopied] = useState(false);
  useEscBack(onBack || onExit, !!(onBack || onExit)); // Esc = the first way back (← MODES), like every other screen's (dec15)
  // STUDY FIRST (FRENCH RUSH): leave out words already studied — on unless the player turned it off
  const [skipStudied, setSkipStudied] = useState(p.skipStudied !== false);
  const offerSkip = hasPace && isBriefPreview(mode);
  // TEACHER LINK: this exact set as a URL — a class opens it and lands here with it preselected
  function copyLink() {
    try {
      const q = new URLSearchParams({ mode, level: difficulty, n: String(length), pace });
      if (category !== 'all') q.set('theme', category);
      const url = `${window.location.origin}${window.location.pathname}?${q.toString()}`;
      const done = () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2200);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, done);
      else done();
    } catch {
      /* no clipboard — nothing to do */
    }
  }
  const goRef = useRef(null);
  // dec20 live sweep: on a PC the ~520px page sat alone on a black screen. It grows with the window like the lobby (the
  // same fit: up to 80% of the height, never past the window); phones keep their size. SAT only: FRENCH's setup has its own.
  const pageRef = useRef(null);
  useFitZoom(pageRef, !U.compactSetup);
  useEffect(() => {
    if (goRef.current) goRef.current.focus();
  }, []);
  // KEYBOARD AUDIT (dec14): Escape backs out to the mode pick, like every other screen's BACK. An open theme
  // picker (PrintPicker) claims its own Escape first (preventDefault), so this only fires with it closed.
  const backRef = useRef(onBack);
  backRef.current = onBack;
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !backRef.current) return;
      e.preventDefault();
      backRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const isBrief = mode === 'briefing';
  const start = () =>
    onStart({
      difficulty,
      length,
      category: category === 'all' ? null : category,
      pace: hasPace ? pace : null,
      skipStudied: offerSkip ? skipStudied : null,
    });

  // FRENCH RUSH (nov21, Andy: "a bit too much stuff, try to make it more concise"): the title, four
  // choices and START — no sub-head, no pitch lines, no word counts. DIFFICULTY leads, big, with 1-2-3
  // ink pips so HARD is impossible to miss; the theme is one printed picker.
  if (U.compactSetup) {
    const title = (U.modes && U.modes[mode] && U.modes[mode].title) || (isBrief ? 'BRIEFING' : 'LINEUP');
    return (
      <div className="sr-screen">
        <div className="sr-modeselect sr-setup fr-setup">
          <div className="sr-modeselect-head sr-print" data-v={title}>
            {title}
          </div>
          <div className="fr-setup-grid">
            <Choice
              label={M ? M.difficulty : 'difficulty'}
              stack
              options={DIFFICULTY_ORDER}
              value={difficulty}
              onPick={setDifficulty}
              render={(d) => <LevelLabel level={DIFFICULTIES[d]} />}
            />
            <div className="fr-setup-rest">
              {catIds.length > 0 && (
                <PrintPicker
                  className="fr-setup-theme"
                  label={M ? M.theme : 'theme'}
                  value={category}
                  options={['all', ...catIds].map((id) => ({ value: id, label: catLabel(id) }))}
                  onChange={setCategory}
                />
              )}
              {hasPace && (
                <Choice
                  label={M ? M.timer : 'timer'}
                  duo
                  options={['timed', 'self']}
                  value={pace}
                  onPick={setPace}
                  render={(v) => (
                    // dec20: CON TIEMPO / SINE TEMPORE ran over the border at every size — it shrinks to its half instead
                    <FitText className="sr-setup-opt-main fit-center" min={0.6}>
                      {v === 'self' ? (M ? M.noTimer : 'NO TIMER') : M ? M.timed : 'TIMED'}
                    </FitText>
                  )}
                />
              )}
              <Choice
                label={M ? M.words : 'words'}
                options={LENGTHS[mode]}
                value={length}
                onPick={setLength}
                render={(n) => <span className="sr-setup-opt-main">{n}</span>}
                aside={
                  offerSkip ? (
                    <button type="button" role="checkbox" aria-checked={skipStudied} className="fr-tick" onClick={() => setSkipStudied((v) => !v)}>
                      <span className="fr-tick-box" aria-hidden="true">
                        {skipStudied ? '✓' : ''}
                      </span>
                      <span>{M ? M.skipStudied : 'skip studied'}</span>
                    </button>
                  ) : null
                }
              />
            </div>
          </div>
          <div className="fr-setup-foot">
            <button type="button" ref={goRef} className="sr-btn fr-go" onClick={start}>
              {/* dec20: on a phone the way back keeps its words and START takes the rest — Commencer / Empezar shrink to it */}
              <FitText className="fit-center" min={0.6}>
                {isBrief ? (M ? M.study : 'Study') : U.startLabel || 'Start'}
              </FitText>
            </button>
            {onBack && (
              <button type="button" className="sr-exit-chip" onClick={onBack}>
                <span aria-hidden="true">←</span> {M ? M.back : 'BACK'}
              </button>
            )}
            {hasPace && (
              <button type="button" className="sr-exit-chip fr-copy-link" onClick={copyLink} aria-label={M ? undefined : 'Copy a link to this set'}>
                {copied ? (M ? M.copied : 'COPIED') : M ? M.copyLink : 'COPY LINK'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="sr-screen">
      <div className="sr-modeselect sr-setup" ref={pageRef}>
        {(() => {
          const title = (U.modes && U.modes[mode] && U.modes[mode].title) || (isBrief ? 'BRIEFING' : 'LINEUP');
          return (
            <div className="sr-modeselect-head sr-print" data-v={title}>
              {title}
            </div>
          );
        })()}
        <div className="sr-setup-sub">{U.setupSub || 'case setup'}</div>

        {/* With a THEME row (FRENCH RUSH) the page splits into two columns on a wide screen —
            themes left, difficulty / length / go right — so it never needs a scrollbar. */}
        <div className={`sr-setup-cols${catIds.length ? ' has-themes' : ''}`}>
          {catIds.length > 0 && (
            <div className="sr-setup-col">
              <Choice
                label="theme"
                grid
                options={['all', ...catIds]}
                value={category}
                onPick={setCategory}
                render={(id) => <span className="sr-setup-opt-theme">{catLabel(id)}</span>}
              />
              {/* phones: the same choice as one printed picker row (the 8-card grid cost ~200px) */}
              <PrintPicker
                className="sr-setup-select"
                label="theme"
                value={category}
                options={['all', ...catIds].map((id) => ({ value: id, label: catLabel(id) }))}
                onChange={setCategory}
              />
            </div>
          )}
          <div className="sr-setup-col">
            <Choice
              label="difficulty"
              stack
              options={DIFFICULTY_ORDER}
              value={difficulty}
              onPick={setDifficulty}
              render={(d) => (
                <>
                  <span className="sr-setup-opt-main">{DIFFICULTIES[d].label}</span>
                  <span className="sr-setup-opt-sub">{DIFFICULTIES[d].line}</span>
                </>
              )}
            />
            {hasPace && (
              <Choice
                label="pace"
                duo
                options={['self', 'timed']}
                value={pace}
                onPick={setPace}
                render={(v) => (
                  <>
                    <span className="sr-setup-opt-main">{v === 'self' ? 'MY PACE' : 'TIMED'}</span>
                    <span className="sr-setup-opt-sub">{v === 'self' ? 'no timer' : 'on the clock'}</span>
                  </>
                )}
              />
            )}
            <Choice
              label={isBrief ? 'words to study' : U.setupSub ? 'how many words' : 'words in the case'}
              options={LENGTHS[mode]}
              value={length}
              onPick={setLength}
              render={(n) => <span className="sr-setup-opt-main">{n}</span>}
              aside={
                offerSkip ? (
                  <button type="button" role="checkbox" aria-checked={skipStudied} className="fr-tick" onClick={() => setSkipStudied((v) => !v)}>
                    <span className="fr-tick-box" aria-hidden="true">
                      {skipStudied ? '✓' : ''}
                    </span>
                    <span>skip ones I&apos;ve studied</span>
                  </button>
                ) : null
              }
            />

            {packSize > 0 && (
              <div className="sr-setup-known">
                you know <b>{knownCount}</b> of {packSize} words
              </div>
            )}

            <button type="button" ref={goRef} className="sr-btn" onClick={start}>
              {U.startLabel ? (isBrief ? 'Study the words' : U.startLabel) : isBrief ? 'Study the words' : 'Open the case'}
            </button>

          </div>
        </div>
        <div className="sr-setup-exits">
          {hasPace && (
            <button type="button" className="sr-linkbtn" onClick={copyLink}>
              {copied ? 'Link copied — send it to your class' : 'Teacher? Copy a link to this set'}
            </button>
          )}
          {onBack && (
            <button type="button" className="sr-exit-chip" onClick={onBack}>
              <span aria-hidden="true">←</span> {U.setupSub ? 'BACK' : 'MODES'}
            </button>
          )}
          {onExit && !U.setupSub && (
            <button type="button" className="sr-exit-chip" onClick={onExit} aria-label="Exit to menu">
              MENU
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
