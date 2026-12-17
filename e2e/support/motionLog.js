// e2e/support/motionLog.js — records every animation that MOVES something while the in-game REDUCE MOTION toggle is on.
// A per-frame sampler over document.getAnimations() (CSS animations, CSS transitions and WAAPI alike) records each animation
// that is RUNNING, lasts > 0 ms and whose keyframes change transform / translate / scale / rotate. Opacity, colour and
// clip fades are allowed and not recorded. Pooled effects that are created paused never count until they actually play.
// installMotionLog(page) turns reduce motion on and installs the sampler (before goto); readMotionLog(page) returns
// [{ kind, name, el, ms, props, n }] aggregated by kind + name + element.
export async function installMotionLog(page, { reduce = true } = {}) {
  await page.addInitScript((reduce) => {
    try { localStorage.setItem('taw.reduceMotion', reduce ? '1' : '0'); } catch { /* storage blocked */ }
    const MOVE = ['transform', 'translate', 'scale', 'rotate'];
    const log = new Map();
    const seen = new WeakSet();
    window.__motionLog = log;
    const who = (el) => {
      if (!el || !el.tagName) return '?';
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
      let p = el.parentElement; let anc = '';
      for (let i = 0; i < 3 && p && !anc; i += 1, p = p.parentElement) if (typeof p.className === 'string' && p.className.trim()) anc = p.className.trim().split(/\s+/)[0];
      return `${anc ? `${anc} > ` : ''}${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}`;
    };
    const moves = (a) => {
      if (a.transitionProperty) return MOVE.includes(a.transitionProperty) ? [a.transitionProperty] : [];
      const frames = a.effect.getKeyframes();
      const vals = {};
      for (const f of frames) for (const k of Object.keys(f)) if (MOVE.includes(k)) (vals[k] = vals[k] || new Set()).add(String(f[k]).replace(/\s+/g, ' ').trim());
      return Object.entries(vals).filter(([, v]) => v.size > 1 || frames.length === 1).map(([k]) => k);
    };
    const tick = () => {
      try {
        for (const a of document.getAnimations()) {
          if (a.playState !== 'running' || seen.has(a)) continue;
          seen.add(a);
          const t = a.effect && a.effect.getComputedTiming();
          const ms = !t ? 0 : t.activeDuration === Infinity ? 1e9 : t.activeDuration;
          if (!(ms > 0)) continue;
          const props = moves(a);
          if (!props.length) continue;
          const kind = a.transitionProperty ? 'transition' : a.animationName ? 'css' : 'waapi';
          const name = a.animationName || a.transitionProperty || a.id || '';
          const key = `${kind}|${name}|${who(a.effect.target)}`;
          const e = log.get(key) || { kind, name, el: who(a.effect.target), ms: 0, props: props.join(','), n: 0 };
          e.n += 1; e.ms = Math.max(e.ms, Math.round(ms));
          log.set(key, e);
        }
      } catch { /* a detached target */ }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, reduce);
}

export const readMotionLog = (page) => page.evaluate(() => [...(window.__motionLog || new Map()).values()]);
export const clearMotionLog = (page) => page.evaluate(() => window.__motionLog && window.__motionLog.clear());
