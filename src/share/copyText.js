// share/copyText.js — put text on the clipboard: the async Clipboard API where it works, else the old hidden-textarea
// execCommand('copy') (an http page, an older browser, a denied permission). Resolves true only when a copy happened, so a
// button never says COPIED for a copy that failed (dec12: SAT's "Copied!" showed either way).
export async function copyText(text) {
  const s = String(text ?? '');
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(s);
      return true;
    }
  } catch {
    /* denied / unavailable — try the old way */
  }
  return legacyCopy(s);
}

function legacyCopy(s) {
  if (typeof document === 'undefined' || !document.body || typeof document.execCommand !== 'function') return false;
  const ta = document.createElement('textarea');
  ta.value = s;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none';
  const prev = document.activeElement;
  document.body.appendChild(ta);
  let ok = false;
  try {
    ta.select();
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  try { if (prev && prev.focus) prev.focus({ preventScroll: true }); } catch { /* gone */ }
  return !!ok;
}
