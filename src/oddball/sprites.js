// oddball/sprites.js — any hero, as a 34px pixel sprite. The world is pixel art and the player flies as THEIR equipped
// hero, so the painted cast PNG is cropped to its ink, box-sampled down once and given a hard edge (no half-clear
// pixels). Done once per image and kept for the session.
import { castSrc } from '../cast/cast.js';

export const HERO_H = 34;
const WORK = 170; // draw at 5x, then average 5x5 blocks: an even pixel grid with no shimmer
const cache = new Map();

export function loadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`no image ${src}`));
    img.src = src;
  });
}

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** The box around a picture's solid pixels. */
function inkBox(data, w, h) {
  let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 128) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** A one-pixel ink edge, so every hero reads on every land; a lone stray pixel (a paint drip) is dropped. */
function outline(src, ctx) {
  const { width: w, height: h, data } = src;
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 0;
  const near = (x, y) => solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (solid(x, y) && !near(x, y)) data[(y * w + x) * 4 + 3] = 0;
  const out = ctx.createImageData(w + 2, h + 2);
  for (let y = -1; y <= h; y++) {
    for (let x = -1; x <= w; x++) {
      const o = ((y + 1) * (w + 2) + x + 1) * 4;
      if (solid(x, y)) out.data.set(data.subarray((y * w + x) * 4, (y * w + x) * 4 + 4), o);
      else if (near(x, y)) out.data.set([20, 8, 38, 255], o);
    }
  }
  return out;
}

function pixelate(img, height) {
  const first = canvasOf(192, Math.max(1, Math.round((192 * img.naturalHeight) / img.naturalWidth)));
  const fg = first.getContext('2d', { willReadFrequently: true });
  fg.imageSmoothingQuality = 'high';
  fg.drawImage(img, 0, 0, first.width, first.height);
  const box = inkBox(fg.getImageData(0, 0, first.width, first.height).data, first.width, first.height);
  if (!box) return null;
  const k = img.naturalWidth / first.width;
  const f = Math.round(WORK / height);
  const w = Math.max(1, Math.round((box.w * height) / box.h));
  const big = canvasOf(w * f, height * f);
  const bg = big.getContext('2d', { willReadFrequently: true });
  bg.imageSmoothingQuality = 'high';
  bg.drawImage(img, box.x * k, box.y * k, box.w * k, box.h * k, 0, 0, big.width, big.height);
  const src = bg.getImageData(0, 0, big.width, big.height).data;
  const out = canvasOf(w + 2, height + 2);
  const og = out.getContext('2d');
  const px = og.createImageData(w, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (let j = 0; j < f; j++) {
        for (let i = 0; i < f; i++) {
          const o = ((y * f + j) * big.width + x * f + i) * 4;
          const al = src[o + 3];
          r += src[o] * al; g += src[o + 1] * al; b += src[o + 2] * al; a += al;
        }
      }
      const o = (y * w + x) * 4;
      if (a / (f * f) > 120) {
        px.data[o] = r / a; px.data[o + 1] = g / a; px.data[o + 2] = b / a; px.data[o + 3] = 255;
      }
    }
  }
  og.putImageData(outline(px, og), 0, 0);
  return { img: out, w: out.width, h: out.height };
}

/** One pose of a hero as a sprite ({ img, w, h }), or null if the picture will not load. */
export function heroSprite(heroId, pose = 'hero') {
  const src = castSrc(heroId, pose);
  if (!cache.has(src)) {
    cache.set(src, loadImg(src).then((img) => pixelate(img, HERO_H)).catch(() => {
      cache.delete(src);
      return null;
    }));
  }
  return cache.get(src);
}
