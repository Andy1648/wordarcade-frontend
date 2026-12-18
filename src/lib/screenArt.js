// screenArt.js — GEARS' ART STARTS ON INTENT TOO (dec18 perf/gears-art-on-intent, Andy "load what's necessary first").
// screenPreload.js already starts a screen's CODE the moment a pointer rests on, presses or focuses its menu button; its art
// waited for that code. Measured at Fast 3G + 4x CPU on an empty cache, the roll screen asked for its chrome (card backs,
// rarity auras, frames, shines, roll FX) ~2.3 s after the click, and its own images finished at 11–12.7 s. Started beside
// the code they finish at ~7.5 s.
//
// GEARS ONLY, on purpose (the experiment, perf/art-on-intent, measured every screen):
//   - SHOP / STATS gained nothing: on a slow link code + art share the pipe, so an earlier start only reorders bytes.
//   - a `low` fetchPriority made it WORSE (SHOP 6.3 → 8.0 s): Chrome held the art behind the code and the screen's own
//     <img>s then waited on those requests. Default priority only.
//   - loading this list lazily (its own chunk) delayed the GEARS frame ~0.6 s, so it lives in the menu bundle (~0.5 KB).
// Not here: the reel's gears (random draws from the live odds — the ROLL button warms the rollable set) and the worn gear.
// Every path must exist in public/ and still be used (screenArt.test.js holds both).
export const SCREEN_ART = {
  gears: [
    '/fx/card-back.svg',
    '/fx/card-back-edge.svg',
    '/fx/gear-aura-legendary.png',
    '/fx/gear-aura-mythic.png',
    '/fx/gear-aura-mythic2.png',
    '/fx/gear-aura-epic.png',
    '/fx/gear-aura-secret.png',
    '/fx/gear-aura-secret2.png',
    '/fx/gear-aura-secret3.png',
    '/fx/frame-mythic.svg',
    '/fx/frame-secret.svg',
    '/fx/shine-rare.svg',
    '/fx/shine-legendary.svg',
    '/fx/shine-mythic.svg',
    '/fx/shine-secret.svg',
    '/fx/sparkle.svg',
    '/fx/burst-ring.svg',
    '/art/rolls/shard.svg',
    '/art/rolls/spark.svg',
    '/art/rolls/blob.svg',
    '/art/rolls/rays.svg',
    '/art/gems/gem.svg',
  ],
};

const started = new Set();
let held = []; // in-flight Images, referenced until they settle

/** Start the fixed art of the screen behind menu button `nav`, once per page. Returns the URLs started. */
export function preloadScreenArt(nav, make = () => (typeof Image === 'undefined' ? null : new Image())) {
  const list = SCREEN_ART[nav];
  if (!list || started.has(nav)) return [];
  started.add(nav);
  const out = [];
  for (const src of list) {
    try {
      const img = make();
      if (!img) break;
      img.decoding = 'async';
      const settle = () => { held = held.filter((h) => h !== img); };
      img.onload = settle;
      img.onerror = settle;
      img.src = src;
      held.push(img);
      out.push(src);
    } catch { /* a head start only */ }
  }
  return out;
}

export const __SCREEN_ART = { started };
