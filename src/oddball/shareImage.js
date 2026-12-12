// oddball/shareImage.js — the ODDBALL daily share card as a PNG (1080x1080), for the native share sheet / a saved
// image. Spoiler-free like the text: the day, one square per prompt in its TIER colour, the score, the streak, the
// link — never a prompt or an answer. The picture is the card's own pixel scene (cannon, hero, volcano) with the score
// on it. `total` = the FIRST answers' distance in metres, like the text share.
import { DAILY_COUNT as PROMPTS, shareLink } from './engine.js';
import { ODDBALL_ART } from './art.js';
import { MODE_NAME } from './name.js';
import { formatNum } from '../format.js';

const W = 1080;
const H = 1080;

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function strokeText(ctx, text, x, y, fill, stroke = 12) {
  ctx.lineJoin = 'round';
  ctx.lineWidth = stroke;
  ctx.strokeStyle = '#140826';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/** Render the card; resolves to a PNG Blob (or null where canvas is unavailable). */
export async function renderShareImage({ dayNumber, rows = [], total = 0, streak = 0, origin } = {}) {
  if (typeof document === 'undefined') return null;
  try {
    if (document.fonts && document.fonts.load) await document.fonts.load("80px 'Jersey 10'");
  } catch {
    /* font unavailable — the fallback face still draws */
  }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // the scene, edge to edge (640x960 art drawn at 1080 wide; its sky sits behind the title, its grass behind the score)
  ctx.fillStyle = '#0db5c0';
  ctx.fillRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = false;
  const [bg, hero] = await Promise.all([loadImage(ODDBALL_ART.bg), loadImage(ODDBALL_ART.hero)]);
  if (bg) ctx.drawImage(bg, 0, 120, 640, 640, 0, 0, W, H);
  if (hero) ctx.drawImage(hero, 0, 120, 640, 640, 150, 185, 900, 900);

  ctx.textBaseline = 'alphabetic';
  const font = (px) => { ctx.font = `400 ${px}px 'Jersey 10', 'Space Mono', monospace`; };
  // every line FITS its width (dec12): a 7-digit distance, a long host in the link or the wider fallback face shrink the
  // line instead of running off the card. Measured once per line at render — never on a hot path.
  const fit = (text, px, maxW, min = Math.round(px * 0.4)) => {
    let size = px;
    font(size);
    while (size > min && ctx.measureText(text).width > maxW) { size -= 2; font(size); }
    return size;
  };
  ctx.textAlign = 'left';
  fit(MODE_NAME, 190, W - 96);
  strokeText(ctx, MODE_NAME, 48, 170, '#FFE94A', 22);
  fit(`#${dayNumber}`, 80, W - 108);
  strokeText(ctx, `#${dayNumber}`, 54, 250, '#fff', 14);

  // the score panel: distance, one square per prompt, streak, link
  ctx.fillStyle = '#140826';
  ctx.fillRect(40, 720, 1000, 320);
  ctx.textAlign = 'center';
  fit(`${formatNum(total)} m`, 170, 940);
  ctx.fillStyle = '#FFE94A';
  ctx.fillText(`${formatNum(total)} m`, W / 2, 850);
  const size = 70;
  const gap = 14;
  const x0 = (W - (PROMPTS * size + (PROMPTS - 1) * gap)) / 2;
  for (let i = 0; i < PROMPTS; i++) {
    const r = rows[i];
    ctx.fillStyle = r && r.tier ? r.tier.color : '#4a3a66';
    ctx.fillRect(x0 + i * (size + gap), 878, size, size);
  }
  ctx.fillStyle = '#fff';
  const link = shareLink(origin).replace(/^https?:\/\//, '').replace(/\?.*$/, '');
  let foot = streak >= 2 ? `${streak}-day streak · ${link}` : link;
  fit(foot, 54, 940, 36); // 36px at 1080 stays readable once a feed shrinks the card to ~400px
  if (ctx.measureText(foot).width > 940) { foot = link; fit(foot, 54, 940, 36); } // still too long: the link wins
  ctx.fillText(foot, W / 2, 1012);

  return new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), 'image/png');
    } catch {
      resolve(null);
    }
  });
}
