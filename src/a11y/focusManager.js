// a11y/focusManager.js — keyboard focus for EVERY popup, in one place (dec12, the PC keyboard pass). Each popup is already an
// `[aria-modal="true"]` element; this module gives all of them the same three behaviours instead of each component growing its own:
//   1. FOCUS IN   — a popup the player just OPENED (Enter / Space / a press on a control, within OPEN_MS) gets focus inside it,
//                   unless its own code already put it there. A popup that opens on its own (patch notes, a tutorial, a reward)
//                   never takes focus: menu typing (every key = XP) must not land a Space on its button.
//   2. TAB STAYS  — Tab / Shift+Tab wrap inside the topmost visible popup instead of running out to the page behind (or off the
//                   page into the browser chrome). `data-focus-free` opts a popup out (the spotlight tutorial points at a tile
//                   OUTSIDE itself).
//   3. FOCUS BACK — when that popup closes, focus returns to the control that opened it. A full-screen popup unmounts the menu
//                   behind it, so the opener is found again by its label when the menu comes back.
// Cost: letter keys never reach any of this (only Tab / Enter / Space keydowns and pointerdowns are looked at); the
// MutationObserver only queries the DOM within OPEN_MS of an activation or while a popup it owns is open; layout is read only
// on a Tab press or when a popup opens/closes — never per frame, never per typed letter.

const MODAL = '[aria-modal="true"]';
const FOCUSABLE = [
  'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])', 'select:not([disabled])',
  'textarea:not([disabled])', '[tabindex]:not([tabindex="-1"])', '[contenteditable="true"]',
].join(',');
const OPENER = 'button, [role="button"], a[href], [role="tab"], [role="menuitem"], summary';
const OPEN_MS = 1500;
const FIND_FRAMES = 90; // ~1.5 s to find a re-mounted opener after a popup closes (a sheet animates out; the menu re-mounts)

let act = { el: null, key: null, at: 0 }; // the last control the player activated
const owned = new Map(); // popup element -> { opener, key }
let installed = false;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function keyOf(el) {
  if (!el) return null;
  const label = el.getAttribute('aria-label');
  const cls = String(el.className || '').split(/\s+/).filter(Boolean).slice(0, 3).join('.');
  const text = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  return { label, cls, text, tag: el.tagName };
}

function findByKey(k) {
  if (!k) return null;
  if (k.label) {
    for (const el of document.querySelectorAll(`[aria-label]`)) if (el.getAttribute('aria-label') === k.label && el.tagName === k.tag) return el;
  }
  if (k.cls) {
    try {
      for (const el of document.querySelectorAll(`${k.tag.toLowerCase()}.${k.cls.split('.').map((c) => CSS.escape(c)).join('.')}`)) {
        if ((el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40) === k.text) return el;
      }
    } catch { /* an odd class name */ }
  }
  return null;
}

function visible(el) {
  if (!el || !el.isConnected) return false;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.display !== 'none';
}

function focusables(root) {
  return [...root.querySelectorAll(FOCUSABLE)].filter((el) => !el.closest('[inert]') && visible(el));
}

/** The topmost open popup that keeps Tab inside it (last in document order — portals mount later). */
function topModal() {
  const all = [...document.querySelectorAll(MODAL)].filter((m) => !m.hasAttribute('data-focus-free') && visible(m));
  return all.length ? all[all.length - 1] : null;
}

function focusEl(el) {
  try { el.focus({ preventScroll: true }); } catch { /* detached */ }
}

function focusInto(m) {
  if (!m.isConnected || m.contains(document.activeElement)) return;
  const pick = m.querySelector('[autofocus], [data-autofocus]') || (m.hasAttribute('tabindex') ? m : focusables(m)[0]);
  if (pick) focusEl(pick);
  else { m.setAttribute('tabindex', '-1'); focusEl(m); }
}

function onActivate(e) {
  if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
  const t = e.target && e.target.closest ? e.target.closest(OPENER) : null;
  if (!t) return;
  act = { el: t, key: keyOf(t), at: now() };
}

function onTab(e) {
  if (e.key !== 'Tab' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const m = topModal();
  if (!m) return;
  const list = focusables(m);
  const a = document.activeElement;
  if (!list.length) { e.preventDefault(); focusInto(m); return; }
  const first = list[0];
  const last = list[list.length - 1];
  if (!m.contains(a)) { e.preventDefault(); focusEl(e.shiftKey ? last : first); return; }
  if (!e.shiftKey && a === last) { e.preventDefault(); focusEl(first); }
  else if (e.shiftKey && (a === first || a === m)) { e.preventDefault(); focusEl(last); }
}

function restore(rec) {
  const ae = document.activeElement;
  // the player has already moved on (another popup, a field) — leave them there
  if (ae && ae !== document.body && ae.isConnected && ae !== document.documentElement) return;
  if (rec.opener && rec.opener.isConnected && visible(rec.opener)) { focusEl(rec.opener); return; }
  let n = 0;
  const look = () => {
    const cur = document.activeElement;
    if (cur && cur !== document.body && cur !== document.documentElement) return; // something else took focus
    const el = findByKey(rec.key);
    if (el && visible(el)) { focusEl(el); return; }
    if (++n < FIND_FRAMES) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

function onMutations(muts) {
  const fresh = act.el && now() - act.at < OPEN_MS;
  if (fresh) {
    for (const mu of muts) {
      for (const n of mu.addedNodes) {
        if (n.nodeType !== 1) continue;
        const found = n.matches(MODAL) ? [n] : [...n.querySelectorAll(MODAL)];
        for (const m of found) {
          if (owned.has(m) || m.contains(act.el)) continue;
          owned.set(m, { opener: act.el, key: act.key });
          // two frames: the popup's own effects (an autofocus, a ref.focus()) run first and win
          requestAnimationFrame(() => requestAnimationFrame(() => focusInto(m)));
        }
      }
    }
  }
  if (!owned.size) return;
  for (const [m, rec] of owned) {
    if (m.isConnected) continue;
    owned.delete(m);
    requestAnimationFrame(() => restore(rec));
  }
}

// LAZY (dec13, payload budget): main.jsx imports this chunk on the first Tab / Enter / Space keydown or pointerdown
// (a11y/focusManagerLoad.js), and hands over the event that triggered it, so that first activation still counts as the
// opener. A popup it opened may already be mounted by the time the chunk lands: it is adopted here, like a fresh mount.
export function installFocusManager(seed) {
  if (installed || typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  installed = true;
  document.addEventListener('keydown', onActivate, true);
  document.addEventListener('pointerdown', onActivate, true);
  document.addEventListener('keydown', onTab);
  new MutationObserver(onMutations).observe(document.body, { childList: true, subtree: true });
  if (seed && seed.target) {
    onActivate(seed);
    if (act.el && seed.timeStamp) act.at = seed.timeStamp; // its own time, not the chunk's arrival
    if (seed.type === 'keydown' && seed.key === 'Tab') {
      const m = topModal();
      if (m && !m.contains(document.activeElement) && !m.hasAttribute('data-focus-free')) focusInto(m); // the Tab this chunk missed
    }
    if (act.el && now() - act.at < OPEN_MS) {
      for (const m of document.querySelectorAll(MODAL)) {
        if (owned.has(m) || m.contains(act.el)) continue;
        owned.set(m, { opener: act.el, key: act.key });
        requestAnimationFrame(() => requestAnimationFrame(() => focusInto(m)));
      }
    }
  }
}
