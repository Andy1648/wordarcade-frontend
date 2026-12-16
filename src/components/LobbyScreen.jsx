// LobbyScreen.jsx
import { useState, useEffect, useRef } from 'react';
import { KitBackButton } from './kit/KitButton.jsx';
import './kit/tokens.css';
import { getStoredName, rememberName } from '../playerName';
import { useSound } from '../contexts/SoundContext';
import useFitZoom from '../hooks/useFitZoom';
import useEscBack from '../hooks/useEscBack';
import './LobbyScreen.css';

const MAX_NAME_LENGTH = 20;

/**
 * `wsStatus` and `serverError` are now real, coming from App.jsx's live
 * WebSocket connection - `serverError` covers cases like "room not
 * found" or "room full" that only the backend can know about, and is
 * displayed through the same error UI as local validation errors so the
 * player sees one consistent error experience regardless of source.
 */
export default function LobbyScreen({ mode, defaultPublic = false, onBack, onContinue, wsStatus, serverError }) {
  // Pre-fill from the last name the player used (persisted in localStorage) so
  // returning players don't retype it. Falls back to '' on a fresh device / when
  // storage is unavailable. We keep the stored copy in sync as they edit.
  const [name, setName] = useState(() => getStoredName());
  // A PHONE with a name already filled in does not pop the keyboard (dec13 phone first-ten-minutes pass): at 360x640 the
  // keyboard covered CONTINUE, so the one obvious tap landed on nothing. A laptop (or an empty name) still focuses the field.
  const [focusName] = useState(() => {
    try { return !String(getStoredName() || '').trim() || !window.matchMedia('(pointer: coarse)').matches; } catch { return true; }
  });
  const [error, setError] = useState('');
  // Create-room visibility. Public (App's default, useRoom.goToLobby) lists the room in the
  // browser / makes it quick-play-able and lets lobby bots in; private = code-only.
  // Only meaningful when creating a room (ignored in join mode).
  const [isPublic, setIsPublic] = useState(defaultPublic);
  const { sound } = useSound();
  // True once a valid Continue has been sent - locks the button until the
  // screen transitions (success) or the server bounces it back (error below).
  const [submitting, setSubmitting] = useState(false);
  // Scale the form to the viewport (see hooks/useFitZoom.js).
  const boxRef = useRef(null);
  useFitZoom(boxRef);
  useEscBack(() => { sound.click(); onBack(); });

  useEffect(() => {
    if (serverError) {
      setError(serverError);
      // The submission failed (e.g. room not found / full) - let them fix and retry.
      setSubmitting(false);
    }
  }, [serverError]);

  function handleNameChange(event) {
    const next = event.target.value;
    setName(next);
    // Persist as they type so the name carries to Quick Play / Browse and across
    // sessions. rememberName trims + no-ops on empty, so clearing the field keeps
    // the last good name rather than wiping it.
    rememberName(next);
    if (error) setError('');
  }

  function handleContinue() {
    // Already sent and waiting on the server - ignore repeat clicks / Enter.
    if (submitting) return;

    sound.click(); // the action press (button or Enter-to-submit), not typing

    const trimmedName = name.trim();

    if (trimmedName.length === 0) {
      setError('DROP A NAME FIRST.');
      return;
    }

    if (wsStatus !== 'open') {
      setError('HOLD UP — STILL CONNECTING. TRY AGAIN IN A SEC.');
      return;
    }

    const payload = { name: trimmedName, mode };
    payload.isPublic = isPublic;

    // Validation passed and we're about to send - lock the button and persist the
    // final trimmed name for the no-prompt flows / next visit.
    rememberName(trimmedName);
    setSubmitting(true);

    if (onContinue) onContinue(payload);
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter') {
      handleContinue();
    }
  }

  const isFormValid = name.trim().length > 0;

  const connectionLabel =
    wsStatus === 'connecting' ? 'HOOKING YOU UP…'
    : wsStatus === 'error' ? 'SERVER GHOSTED YOU — HIT REFRESH.'
    : wsStatus === 'closed' ? 'CONNECTION DROPPED.'
    : null;

  return (
    <div className="lobby-wrap">
      <div className="lobby-box" ref={boxRef}>
        <KitBackButton label="MENU" ariaLabel="Back to menu" className="lobby-back-btn" onClick={() => { sound.click(); onBack(); }} />

        {/* THE HEADLINE IS GONE. A screen with one job does not need a title naming the job:
            .lobby-title ("JOIN ROOM" / the mode name) and .lobby-subtitle were 20px and 16px of
            decoration above a 16px field, and on a phone the title was the biggest text here.
            One instruction line replaces both. */}
        {/* CLUTTER PASS: the "TYPE YOUR NAME TO OPEN THE ROOM" line went too — the YOUR NAME label
            on the focused field below says what this screen wants. */}

        <label className="lobby-field-label" htmlFor="player-name-input">
          YOUR NAME
        </label>
        <input
          id="player-name-input"
          className="lobby-input"
          type="text"
          placeholder="e.g. WordWizard99"
          value={name}
          onChange={handleNameChange}
          onKeyDown={handleKeyDown}
          maxLength={MAX_NAME_LENGTH}
          autoFocus={focusName}
        />

        <div className="lobby-field-group">
          {/* CLUTTER PASS: no "ROOM VISIBILITY" label — 🔒 PRIVATE / 🌐 PUBLIC say it (the group keeps its aria-label). */}
          <div className="lobby-toggle" role="group" aria-label="Room visibility">
            <button
              type="button"
              className={`lobby-toggle-btn${!isPublic ? ' active' : ''}`}
              aria-pressed={!isPublic}
              onClick={() => {
                sound.click();
                setIsPublic(false);
              }}
            >
              🔒 PRIVATE
            </button>
            <button
              type="button"
              className={`lobby-toggle-btn${isPublic ? ' active' : ''}`}
              aria-pressed={isPublic}
              onClick={() => {
                sound.click();
                setIsPublic(true);
              }}
            >
              🌐 PUBLIC
            </button>
          </div>
          <div className="lobby-toggle-hint">
            {isPublic
              ? 'ANYONE CAN JOIN.'
              : 'CODE ONLY.'}
          </div>
        </div>

        {error && (
          <div className="lobby-error" role="alert">
            {error}
          </div>
        )}
        {connectionLabel && (
          <div className="lobby-connection-status" role="status">
            {connectionLabel}
          </div>
        )}

        <button
          className="lobby-continue-btn"
          onClick={handleContinue}
          disabled={!isFormValid || submitting}
        >
          {submitting ? 'CONNECTING...' : 'CONTINUE'}
        </button>
      </div>
    </div>
  );
}