// e2e/support/hiddenTab.js — a HIDDEN-TAB emulation for one page, plus the meters the hidden-tab audit reads.
//
// Headless Chromium never hides a page (a second tab in front still reports 'visible' and runs every
// frame), so the hidden state is emulated in the page itself, the way a real background tab behaves:
//   - document.hidden / visibilityState report hidden, and 'visibilitychange' fires on both edges;
//   - requestAnimationFrame callbacks are HELD while hidden and all run in the first frame back
//     (Chrome runs no frames for a hidden tab, then flushes the pending callbacks);
//   - setTimeout / setInterval scheduled while hidden wait at least 1 s (Chrome's background-tab
//     throttling; intervals re-check on every tick, so a 100 ms interval runs once a second while hidden).
// The meters: every Element.animate() call, every Web Audio source started (oscillator / buffer),
// and every <audio>/<video> element that has been played (window.__ht.media), with timestamps.

export async function installHiddenTab(page) {
  await page.addInitScript(() => {
    const ht = { hidden: false, hideAt: 0, showAt: 0, anims: [], sfx: [], media: new Set(), heldRaf: 0 };
    window.__ht = ht;
    const now = () => performance.now();

    const docProto = Document.prototype;
    const realHidden = Object.getOwnPropertyDescriptor(docProto, 'hidden');
    const realVis = Object.getOwnPropertyDescriptor(docProto, 'visibilityState');
    Object.defineProperty(docProto, 'hidden', { configurable: true, get() { return ht.hidden || realHidden.get.call(this); } });
    Object.defineProperty(docProto, 'visibilityState', { configurable: true, get() { return ht.hidden ? 'hidden' : realVis.get.call(this); } });

    // rAF: held while hidden
    const realRaf = window.requestAnimationFrame.bind(window);
    const realCancel = window.cancelAnimationFrame.bind(window);
    const held = new Map();
    let fakeId = 1e9;
    window.requestAnimationFrame = (cb) => {
      if (!ht.hidden) return realRaf(cb);
      const id = fakeId++;
      held.set(id, cb);
      return id;
    };
    window.cancelAnimationFrame = (id) => { if (held.has(id)) held.delete(id); else realCancel(id); };

    // timers: >= 1 s while hidden
    const realST = window.setTimeout.bind(window);
    const realCT = window.clearTimeout.bind(window);
    const slow = (ms) => (ht.hidden ? Math.max(1000, Number(ms) || 0) : ms);
    window.setTimeout = (fn, ms, ...a) => realST(fn, slow(ms), ...a);
    const intervals = new Map();
    let iid = 2e9;
    window.setInterval = (fn, ms, ...a) => {
      const id = iid++;
      const loop = () => {
        intervals.set(id, realST(() => {
          if (!intervals.has(id)) return;
          loop();
          if (typeof fn === 'function') fn(...a);
        }, slow(ms)));
      };
      loop();
      return id;
    };
    window.clearInterval = (id) => { const t = intervals.get(id); if (t != null) realCT(t); intervals.delete(id); };

    // meters
    const realAnimate = Element.prototype.animate;
    Element.prototype.animate = function (...a) {
      ht.anims.push(now());
      return realAnimate.apply(this, a);
    };
    for (const C of [window.AudioContext, window.webkitAudioContext].filter(Boolean)) {
      for (const k of ['createOscillator', 'createBufferSource']) {
        const real = C.prototype[k];
        C.prototype[k] = function (...a) {
          const node = real.apply(this, a);
          const start = node.start.bind(node);
          node.start = (...s) => { ht.sfx.push(now()); return start(...s); };
          return node;
        };
      }
    }
    const realPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...a) { ht.media.add(this); return realPlay.apply(this, a); };

    ht.hide = () => {
      ht.hidden = true;
      ht.hideAt = now();
      document.dispatchEvent(new Event('visibilitychange'));
    };
    ht.show = () => {
      ht.hidden = false;
      ht.showAt = now();
      document.dispatchEvent(new Event('visibilitychange'));
      const cbs = [...held.values()];
      held.clear();
      ht.heldRaf = cbs.length;
      realRaf((t) => cbs.forEach((cb) => { try { cb(t); } catch (e) { setTimeout(() => { throw e; }); } }));
    };
    // a playing media element, audible (the music's loudness is a gain node, so `muted` is the switch)
    ht.playing = () => [...ht.media].filter((m) => !m.paused && !m.muted).length;
    ht.count = (list, from, to) => list.filter((t) => t >= from && t < to).length;
  });
}

/** Hide the page for `ms`, then show it; returns what happened while hidden and in the first 300 ms back. */
export async function hiddenFor(page, ms) {
  const before = await page.evaluate(() => {
    const ht = window.__ht;
    const t = performance.now();
    // a baseline: the busiest 300 ms window of the second before hiding
    const base = Math.max(...[0, 1, 2, 3].map((i) => ht.count(ht.anims, t - 1200 + i * 300, t - 900 + i * 300)));
    const playing = ht.playing();
    ht.hide();
    return { base, playing };
  });
  await page.waitForTimeout(Math.min(ms, 1500));
  const early = await page.evaluate(() => window.__ht.playing());
  if (ms > 1500) await page.waitForTimeout(ms - 1500);
  const hiddenNow = await page.evaluate(() => {
    const ht = window.__ht;
    const t = performance.now();
    return { playing: ht.playing(), sfx: ht.count(ht.sfx, ht.hideAt, t), anims: ht.count(ht.anims, ht.hideAt, t) };
  });
  await page.evaluate(() => window.__ht.show());
  await page.waitForTimeout(1500);
  const back = await page.evaluate(() => {
    const ht = window.__ht;
    return {
      heldRaf: ht.heldRaf,
      anims300: ht.count(ht.anims, ht.showAt, ht.showAt + 300),
      sfx300: ht.count(ht.sfx, ht.showAt, ht.showAt + 300),
      playing: ht.playing(),
    };
  });
  return { musicBefore: before.playing, musicHidden: Math.max(early, hiddenNow.playing), musicBack: back.playing, sfxHidden: hiddenNow.sfx, animsHidden: hiddenNow.anims, baseAnims300: before.base, burstAnims300: back.anims300, burstSfx300: back.sfx300, heldRaf: back.heldRaf };
}
