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
import { currentWorld } from '../theme/worlds';

const DEFAULT_VOLUME = 0.3;

// Music-mute preference persists across reloads (like the keystroke/event toggles), so a player who
// silenced music stays silenced next visit. Stored as a plain '1' flag; absent/blocked → unmuted.
// This only records the PREFERENCE — playback is still started solely from a user gesture (the splash
// dismiss), so a persisted mute never causes anything to play on its own.
const MUSIC_SRC = '/firecracker.mp3';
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
  // ASCENSION WORLDS (dec6): a painted world (★1+) plays its SYNTHESIZED track (lazy src/audio/worldMusic.js) through
  // the same analyser + gain instead of the mp3. { track, handle } while it runs; playingRef mirrors isPlaying.
  const synthRef = useRef(null);
  const playingRef = useRef(false);
  const stopSynth = useCallback(() => {
    const cur = synthRef.current;
    synthRef.current = null;
    if (cur && cur.handle) cur.handle.stop();
  }, []);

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
  const ensureAudio = useCallback(() => {
    if (audioRef.current === null && typeof Audio !== 'undefined') {
      const audio = new Audio(MUSIC_SRC);
      audio.loop = true;
      audio.volume = DEFAULT_VOLUME; // used until the gain node takes over
      audio.preload = 'auto';
      audioRef.current = audio;
    }
    return audioRef.current;
  }, []);

  // Kept from the deferred-audio work on this branch: play() issues one explicit
  // audio.load() on the first gesture. With ensureAudio above the element is built
  // (and its src set) inside that same gesture, so this is belt-and-braces rather
  // than the thing that starts the fetch — but it stays correct either way.
  const loadedRef = useRef(false);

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
      if (synthRef.current && synthRef.current.handle) synthRef.current.handle.stop();
      synthRef.current = null;
      const ctx = audioCtxRef.current;
      if (ctx) {
        try {
          ctx.close();
        } catch {
          /* no-op */
        }
        audioCtxRef.current = null;
      }
    };
  }, []);

  // Build the AudioContext + analyser + gain once (shared by the mp3 and a world's synth track) and resume the context.
  // Returns the context (null without Web Audio). Safe to call again.
  const ensureGraph = useCallback(() => {
    try {
      if (!audioCtxRef.current) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        audioCtxRef.current = new AC();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      if (!gainRef.current) {
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        // Low smoothing keeps percussive transients sharp frame-to-frame, which
        // the spectral-flux onset detection in useBeatSync relies on.
        analyser.smoothingTimeConstant = 0.2;
        const gain = ctx.createGain();
        gain.gain.value = mutedRef.current ? 0 : volumeRef.current;
        gain.connect(ctx.destination);
        analyserRef.current = analyser;
        gainRef.current = gain;
        freqRef.current = new Uint8Array(analyser.frequencyBinCount);
      }
      return ctx;
    } catch {
      return null;
    }
  }, []);

  // Wire the mp3 element into the graph (a MediaElementSource can only be created once per element): the analyser is
  // a pre-gain tap (full amplitude); the gain feeds the speakers.
  const ensureAnalyser = useCallback(() => {
    try {
      const audio = audioRef.current;
      if (!audio) return;
      const ctx = ensureGraph();
      if (!ctx) return;
      if (!sourceRef.current) {
        const source = ctx.createMediaElementSource(audio);
        source.connect(analyserRef.current);
        source.connect(gainRef.current);
        // The element is now full-volume; the gain node owns loudness.
        audio.volume = 1;
        sourceRef.current = source;
      }
    } catch {
      // Analysis is optional - never let it break playback.
    }
  }, [ensureGraph]);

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
    // ASCENSION WORLD: a painted world plays its synthesized track instead of the mp3 (never fetched for it)
    const world = currentWorld();
    if (world && world.music) {
      const ctx = ensureGraph();
      if (ctx) {
        if (audioRef.current) {
          try { audioRef.current.pause(); } catch { /* no-op */ }
        }
        applyVolume();
        if (!synthRef.current || synthRef.current.track !== world.music) {
          stopSynth();
          const mine = { track: world.music, handle: null };
          synthRef.current = mine;
          import('../audio/worldMusic.js').then((m) => {
            if (synthRef.current === mine) mine.handle = m.startWorldMusic(ctx, [analyserRef.current, gainRef.current], world.music);
          }).catch(() => {});
        }
        playingRef.current = true;
        setIsPlaying(true);
        return;
      }
    }
    stopSynth();
    // Creates the element on the first call — this is the gesture that both allows
    // playback AND is the first moment the bytes are actually wanted.
    const audio = ensureAudio();
    if (!audio) return;
    // First gesture: start fetching the track now (preload='none' deferred it from mount).
    if (!loadedRef.current) {
      loadedRef.current = true;
      try {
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
      playingRef.current = true;
      setIsPlaying(true);
    } catch {
      // Autoplay blocked (no gesture yet) - stay silent and try again later.
      playingRef.current = false;
      setIsPlaying(false);
    }
  }, [ensureAudio, ensureAnalyser, ensureGraph, applyVolume, stopSynth]);

  const pause = useCallback(() => {
    stopSynth();
    playingRef.current = false;
    const audio = audioRef.current;
    if (!audio) {
      setIsPlaying(false);
      return;
    }
    try {
      audio.pause();
    } catch {
      /* no-op */
    }
    setIsPlaying(false);
  }, [stopSynth]);

  // After an ascension the world changes mid-session (theme/worlds.js announceWorld): a playing track switches.
  useEffect(() => {
    const onWorld = () => { if (playingRef.current) play(); };
    window.addEventListener('taw:world', onWorld);
    return () => window.removeEventListener('taw:world', onWorld);
  }, [play]);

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
    }
  }, [applyVolume, play]);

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
