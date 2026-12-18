// useMusicPlayer.js
// Manages a single looping HTML5 <audio> element for background music
// (LEMMiNO - Firecracker) plus a Web Audio analysis graph for beat sync.
//
// Graph (built once on first play):
//   MediaElementSource --> AnalyserNode            (analysis tap, full amplitude)
//                      \-> GainNode --> destination (audible output, volume here)
//
// Volume/mute/duck are applied on the GAIN node, not the element, so the
// analyser always sees the track at full amplitude even while the music is
// quiet (0.3) or ducked in-game (0.15). That's what makes the beat sync punchy.

import { useCallback, useEffect, useRef, useState } from 'react';
import { primeAudioCtx, sharedAudioCtx } from '../juice/audio';
import { whenMusicMayLoad } from '../lib/musicGate';

const DEFAULT_VOLUME = 0.3;
// how long after the load event the idle prime waits (the boot's own work runs first; a visitor rarely types sooner)
const PRIME_DELAY_MS = 1200;

// Music-mute preference persists across reloads (like the keystroke/event toggles), so a player who
// silenced music stays silenced next visit. Stored as a plain '1' flag; absent/blocked → unmuted.
// This only records the PREFERENCE — playback is still started solely from a user gesture (the splash
// dismiss), so a persisted mute never causes anything to play on its own.
const MUSIC_SRC = '/firecracker.mp3';

// THE TRACK LOADS LATE (dec13, the in-game cold path). The gesture that starts the music used to point the element at the
// 1.6 MB track at once; for a cold visitor that gesture is usually the press on a mode card, so on a slow link the music
// downloaded alongside that mode's code and pushed back its first typeable frame (Fast 3G: the whole line for ~9 s).
// Now the element is built on a tiny SILENT clip (by the idle prime or the gesture); the gesture plays it once — that is
// what unlocks the element for later playback (iOS needs the play() inside the gesture) — and the real track is attached
// when lib/musicGate.js opens (no mode preload in flight, an idle slot). A muted player never downloads it at all until
// they unmute. Same file, same loop, and the beat sync reads the live track exactly as before.
// 2 ms of 8 kHz 8-bit silence (a 60-byte WAV): played once inside the gesture
const SILENT = 'data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YRAAAACAgICAgICAgICAgICAgICA';
const MUSIC_MUTE_KEY = 'taw.musicMuted';
function readMusicMuted() {
  try {
    return localStorage.getItem(MUSIC_MUTE_KEY) === '1';
  } catch {
    return false;
  }
}
function writeMusicMuted(muted) {
  try {
    if (muted) localStorage.setItem(MUSIC_MUTE_KEY, '1');
    else localStorage.removeItem(MUSIC_MUTE_KEY);
  } catch {
    /* storage blocked — preference just won't persist this session */
  }
}

export function useMusicPlayer() {
  const audioRef = useRef(null);
  // The "intended" (unmuted) volume. setVolume updates this; toggleMute restores
  // from it. In a ref so the callbacks stay stable across volume changes.
  const volumeRef = useRef(DEFAULT_VOLUME);
  // Mirror of isMuted readable inside the stable callbacks. Seeded from the persisted preference so
  // a returning muted player stays muted (applyVolume honours mutedRef when play() finally runs).
  const mutedRef = useRef(readMusicMuted());
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(() => readMusicMuted());

  // Web Audio analysis pipeline, built lazily on first play. All optional - if
  // Web Audio is unavailable the music still plays (volume falls back to the
  // element), just without reactive animations.
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const sourceRef = useRef(null);
  const gainRef = useRef(null);
  const freqRef = useRef(null);
  // Previous frame's spectrum, for the spectral-flux onset measure.
  const prevSpectrumRef = useRef(null);
  // Active volume-fade interval (so a new fade cancels the old).
  const fadeRef = useRef(null);

  // THE ELEMENT IS CREATED ON THE FIRST GESTURE, NOT DURING RENDER.
  //
  // This used to run inline in the hook body with `preload = 'auto'`, which told the
  // browser to download the whole 4.2MB track the moment App rendered — 78% of the
  // homepage's initial payload, fetched before the player had done anything, and
  // unusable until a gesture arrives anyway because autoplay policy forbids playing it.
  // Now nothing is constructed (and so nothing is fetched) until play() is called, and
  // every play() call site is already inside a real gesture: the document-level
  // pointerdown/keydown/touchstart listener in App.jsx, and the splash click handler.
  // `preload = 'auto'` is kept — at creation time we genuinely do want the bytes.
  //
  // FIRST KEY (dec16): the idle PRIME below may build the element earlier, with preload 'none' — still no fetch. The
  // gesture's play() switches it to 'auto' and load()s it, so the download starts exactly where it always did.
  const ensureAudio = useCallback((preload = 'auto') => {
    if (audioRef.current === null && typeof Audio !== 'undefined') {
      const audio = new Audio();
      audio.preload = preload;
      // the silent unlock clip plays ONCE (a looping 2 ms clip restarts 500x a second — measured slower first frames);
      // the real track loops (scheduleAttach)
      audio.loop = false;
      audio.volume = DEFAULT_VOLUME; // used until the gain node takes over
      audio.src = SILENT;
      audioRef.current = audio;
    }
    return audioRef.current;
  }, []);

  // Kept from the deferred-audio work on this branch: play() issues one explicit
  // audio.load() on the first gesture. With ensureAudio above the element is built
  // (and its src set) inside that same gesture, so this is belt-and-braces rather
  // than the thing that starts the fetch — but it stays correct either way.
  const loadedRef = useRef(false);
  // the real track: attached once (lib/musicGate.js), wanted = the caller's last play()/pause()
  const attachedRef = useRef(false);
  const wantPlayRef = useRef(false);
  const gateRef = useRef(null);
  // set by the hidden-tab effect below; the attach honours it (a gate that opens in a hidden tab does not start the music)
  const hiddenPausedRef = useRef(false);
  const scheduleAttach = useCallback(() => {
    if (attachedRef.current || gateRef.current || mutedRef.current) return;
    gateRef.current = whenMusicMayLoad(() => {
      gateRef.current = null;
      const audio = audioRef.current;
      if (!audio || attachedRef.current || mutedRef.current) return;
      attachedRef.current = true;
      try {
        audio.loop = true;
        audio.src = MUSIC_SRC;
        audio.load();
      } catch { /* no-op */ }
      if (!wantPlayRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) hiddenPausedRef.current = true; // starts on return
      else audio.play().catch(() => {});
    });
  }, []);

  // Push the current intended/muted volume to wherever loudness is controlled:
  // the gain node once the graph exists, otherwise the bare element.
  const applyVolume = useCallback(() => {
    const desired = mutedRef.current ? 0 : volumeRef.current;
    if (gainRef.current) {
      gainRef.current.gain.value = desired;
    } else if (audioRef.current) {
      audioRef.current.volume = desired;
    }
  }, []);

  // Tear down on unmount so we never leak a playing element / audio context.
  useEffect(() => {
    return () => {
      if (gateRef.current) {
        gateRef.current();
        gateRef.current = null;
      }
      if (fadeRef.current) {
        clearInterval(fadeRef.current);
        fadeRef.current = null;
      }
      const audio = audioRef.current;
      if (audio) {
        try {
          audio.pause();
        } catch {
          /* no-op */
        }
        audioRef.current = null;
      }
      // The context is the SHARED juice one (juice/audio.js) — the SFX keep using it, so it is not closed here.
      const source = sourceRef.current;
      if (source) {
        try {
          source.disconnect();
        } catch {
          /* no-op */
        }
      }
      audioCtxRef.current = null;
    };
  }, []);

  // A HIDDEN TAB IS SILENT (dec14 hidden-tab audit): the track kept looping in a background tab — mid-round in a
  // solo mode, or parked on the menu. Hiding pauses it (only if it is playing); coming back resumes it where it
  // stopped. isPlaying is not touched, so the music button never flickers, and an explicit pause() while hidden
  // wins (the resume flag is cleared there). (hiddenPausedRef is declared with the attach above.)
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onVis = () => {
      const audio = audioRef.current;
      if (!audio) return;
      if (document.hidden) {
        if (!audio.paused) {
          hiddenPausedRef.current = true;
          try { audio.pause(); } catch { /* no-op */ }
        }
      } else if (hiddenPausedRef.current) {
        hiddenPausedRef.current = false;
        const ctx = audioCtxRef.current;
        if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
        audio.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Build the AudioContext + analyser + gain once (a MediaElementSource can only
  // be created once per element) and resume the context. Safe to call again.
  // FIRST KEY (dec16): built on the ONE shared juice context (one context to build, not two), and — when `primed` —
  // ahead of any gesture in an idle slot: the context is then born suspended and the gesture only resumes it.
  const ensureAnalyser = useCallback((primed = false) => {
    try {
      const audio = audioRef.current;
      if (!audio) return;
      if (!audioCtxRef.current) {
        const shared = primed ? primeAudioCtx() : sharedAudioCtx();
        if (!shared) return;
        audioCtxRef.current = shared;
      }
      const ctx = audioCtxRef.current;
      if (!primed && ctx.state === 'suspended') ctx.resume().catch(() => {});
      if (!sourceRef.current) {
        const source = ctx.createMediaElementSource(audio);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        // Low smoothing keeps percussive transients sharp frame-to-frame, which
        // the spectral-flux onset detection in useBeatSync relies on.
        analyser.smoothingTimeConstant = 0.2;
        const gain = ctx.createGain();
        gain.gain.value = mutedRef.current ? 0 : volumeRef.current;
        // Analyser is a pre-gain tap (full amplitude); gain feeds the speakers.
        source.connect(analyser);
        source.connect(gain);
        gain.connect(ctx.destination);
        // The element is now full-volume; the gain node owns loudness.
        audio.volume = 1;
        sourceRef.current = source;
        analyserRef.current = analyser;
        gainRef.current = gain;
        freqRef.current = new Uint8Array(analyser.frequencyBinCount);
      }
    } catch {
      // Analysis is optional - never let it break playback.
    }
  }, []);

  // FIRST KEY (dec16, perf/first-key-audio): on a repeat visit (no splash) the first gesture is often the first KEY,
  // and it paid for the whole audio setup — new AudioContext + the element + the analyser graph, 89–452 ms of handler
  // at 6x CPU — between the key and its paint. That setup needs no gesture, so it now runs in an idle slot once the
  // page has settled: the element (preload 'none', so nothing is fetched), the shared context (born suspended, silent)
  // and the graph. The gesture still decides WHEN the music starts; it only resumes, loads and plays. Skipped where
  // navigator.userActivation is missing (primeAudioCtx answers null: the gesture builds it all, as before).
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    let idleId = 0;
    let timer = 0;
    const prime = () => {
      idleId = 0;
      try {
        if (sourceRef.current || !primeAudioCtx()) return;
        if (!ensureAudio('none')) return;
        ensureAnalyser(true);
      } catch {
        /* the gesture builds it, as before */
      }
    };
    const schedule = () => {
      timer = 0;
      if (typeof window.requestIdleCallback === 'function') idleId = window.requestIdleCallback(prime, { timeout: 3000 });
      else timer = setTimeout(prime, 50);
    };
    // after the boot's own work: the load event, then a beat, then an idle slot
    const start = () => { timer = setTimeout(schedule, PRIME_DELAY_MS); };
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
    return () => {
      window.removeEventListener('load', start);
      if (timer) clearTimeout(timer);
      if (idleId && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId);
    };
  }, [ensureAudio, ensureAnalyser]);

  // Live frequency snapshot. Bands are normalized 0..1 (byte value / 255).
  // `flux` is the spectral flux over the percussive low-mid range (bins 0-32):
  // the average per-bin POSITIVE change since last frame, normalized 0..1. It
  // spikes on broadband percussive onsets (kick + snare/clap) and stays low on
  // sustained notes, so it's what useBeatSync uses to detect the beat.
  // kick: bins 0-2; bass: 0-4; mid: 5-15; high: 16-30; overall: all.
  const FLUX_BINS = 32;
  const getFrequencyData = useCallback(() => {
    const analyser = analyserRef.current;
    const arr = freqRef.current;
    if (!analyser || !arr) {
      return { kick: 0, bass: 0, mid: 0, high: 0, overall: 0, flux: 0 };
    }
    analyser.getByteFrequencyData(arr);

    // Spectral flux over the low-mid percussive range vs the previous frame.
    let prev = prevSpectrumRef.current;
    if (!prev || prev.length !== arr.length) {
      prev = new Uint8Array(arr.length);
      prevSpectrumRef.current = prev;
    }
    const hi = Math.min(FLUX_BINS, arr.length - 1);
    let pos = 0;
    let count = 0;
    for (let i = 0; i <= hi; i++) {
      const d = arr[i] - prev[i];
      if (d > 0) pos += d;
      prev[i] = arr[i];
      count += 1;
    }
    const flux = count ? pos / count / 255 : 0;

    const band = (start, end) => {
      let sum = 0;
      let n = 0;
      for (let i = start; i <= end && i < arr.length; i++) {
        sum += arr[i];
        n += 1;
      }
      return n ? sum / n / 255 : 0;
    };
    let total = 0;
    for (let i = 0; i < arr.length; i++) total += arr[i];
    const overall = arr.length ? total / arr.length / 255 : 0;
    return {
      kick: band(0, 2),
      bass: band(0, 4),
      mid: band(5, 15),
      high: band(16, 30),
      overall,
      flux,
    };
  }, []);

  // Start playback. Browsers reject play() outside a user gesture, so the
  // promise rejection is swallowed - the caller wires this to a real click.
  const play = useCallback(async () => {
    // Creates the element on the first call — this is the gesture that both allows
    // playback AND is the first moment the bytes are actually wanted.
    const audio = ensureAudio();
    if (!audio) return;
    wantPlayRef.current = true;
    scheduleAttach();
    // First gesture: start fetching the track now (preload='none' deferred it from mount).
    if (!loadedRef.current) {
      loadedRef.current = true;
      try {
        audio.preload = 'auto';
        audio.load();
      } catch {
        /* no-op — play() below still triggers the fetch */
      }
    }
    // Wire up the analyser graph on first play (within the gesture that allows
    // audio), then push volume to whichever node now owns it.
    ensureAnalyser();
    applyVolume();
    try {
      await audio.play();
      setIsPlaying(true);
    } catch {
      // Autoplay blocked (no gesture yet) - stay silent and try again later.
      setIsPlaying(false);
    }
  }, [ensureAudio, ensureAnalyser, applyVolume, scheduleAttach]);

  const pause = useCallback(() => {
    wantPlayRef.current = false;
    hiddenPausedRef.current = false; // a pause while hidden is not undone on return
    const audio = audioRef.current;
    if (!audio) return;
    try {
      audio.pause();
    } catch {
      /* no-op */
    }
    setIsPlaying(false);
  }, []);

  // Set the intended volume (applies immediately unless muted, in which case the
  // level is remembered and restored on unmute).
  const setVolume = useCallback(
    (v) => {
      volumeRef.current = Math.max(0, Math.min(1, v));
      applyVolume();
    },
    [applyVolume]
  );

  // Mute -> 0; unmute -> restore the remembered intended volume. Unmuting while
  // the element is paused (e.g. music never started on a no-splash load) must
  // actually START playback - flipping the gain alone leaves a paused element
  // silent. play() wires the analyser graph if needed and re-applies volume.
  const toggleMute = useCallback(() => {
    const nowMuted = !mutedRef.current;
    mutedRef.current = nowMuted;
    writeMusicMuted(nowMuted); // persist the preference across reloads
    applyVolume();
    setIsMuted(nowMuted);
    // `!audio` is the lazy case: unmuting BEFORE anything has ever played must still
    // start the music. The old `audio && audio.paused` test was written when the element
    // always existed, so it read as "paused" — with lazy creation that same condition
    // would silently do nothing, and the toggle is itself a gesture, so it may play.
    const audio = audioRef.current;
    if (!nowMuted && (!audio || audio.paused)) {
      play();
    } else if (!nowMuted) {
      scheduleAttach(); // playing the silent unlock clip while muted: now the track may load
    }
  }, [applyVolume, play, scheduleAttach]);

  // Smoothly ramp the intended volume to `target` over `ms` (used to fade the
  // music in after the splash). A new fade cancels any in-flight one.
  const fadeTo = useCallback(
    (target, ms = 500) => {
      const dest = Math.max(0, Math.min(1, target));
      if (fadeRef.current) {
        clearInterval(fadeRef.current);
        fadeRef.current = null;
      }
      const start = volumeRef.current;
      const steps = Math.max(1, Math.round(ms / 30));
      let i = 0;
      fadeRef.current = setInterval(() => {
        i += 1;
        setVolume(start + (dest - start) * (i / steps));
        if (i >= steps) {
          clearInterval(fadeRef.current);
          fadeRef.current = null;
        }
      }, 30);
    },
    [setVolume]
  );

  return {
    play,
    pause,
    setVolume,
    fadeTo,
    isPlaying,
    isMuted,
    toggleMute,
    getFrequencyData,
  };
}
