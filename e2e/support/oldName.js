// e2e/support/oldName.js — page.evaluate(oldNames): every place on screen that still says a name this mode has retired
// (ODDBALL, MINER): text a player reads, the labels a screen reader speaks, placeholders, real link addresses, the tab.
export function oldNames() {
  const OLD = /odd\s*ball|\bminer\b/i;
  const out = [];
  if (OLD.test(document.title)) out.push(`title: ${document.title}`);
  if (OLD.test(window.location.pathname + window.location.search)) out.push(`address: ${window.location.href}`);
  if (OLD.test(document.body.innerText)) out.push(`text: ${document.body.innerText.match(/.{0,30}(odd\s*ball|\bminer\b).{0,30}/i)[0]}`);
  for (const el of document.querySelectorAll('[aria-label],[title],[placeholder],[alt],a[href]')) {
    for (const a of ['aria-label', 'title', 'placeholder', 'alt', 'href']) {
      const v = el.getAttribute(a);
      if (v && OLD.test(v)) out.push(`${a}: ${v}`);
    }
  }
  return out;
}
