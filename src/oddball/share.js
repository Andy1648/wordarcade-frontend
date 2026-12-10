// oddball/share.js — the share sheet where there is one, else the clipboard. file (optional) = async () => Blob, and
// what to call it. Resolves to the word the button shows for a moment ('' = nothing to say).
import { MODE_NAME } from './name.js';

export async function shareOut({ text, url, file = null, name = `${MODE_NAME.toLowerCase()}.png` }) {
  try {
    if (navigator.share) {
      let files = null;
      if (file) {
        try {
          const blob = await file();
          const f = blob && new File([blob], name, { type: 'image/png' });
          if (f && navigator.canShare && navigator.canShare({ files: [f] })) files = [f];
        } catch { /* text alone */ }
      }
      await navigator.share({ text, ...(url ? { url } : {}), ...(files ? { files } : {}) });
      return '';
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return '';
  }
  try {
    await navigator.clipboard.writeText(url || text);
    return 'COPIED';
  } catch {
    return 'COPY FAILED';
  }
}
