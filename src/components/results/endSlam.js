// endSlam.js — THE END SLAM PROTOTYPE (dec25 addictiveness audit #3: 'one end-screen moment, the slam first, the receipt second').
// Flag-gated: ?endslam=1 turns it on for the tab, ?endslam=0 off. The app tidies the address bar long before a lazy end card
// loads, so the flag is read from the page's NAVIGATION entry (the URL the tab was opened with) and kept in sessionStorage
// for a reload. Nothing runs at first paint. On: the headline (WIN / #1, NEW BEST / SCORE) and the total own the card, the
// arithmetic waits behind SEE BREAKDOWN and PLAY AGAIN / RESTART takes the focus. Off: nothing changes.
const KEY = 'taw.endslam';

export const END_SLAM = (() => {
  try {
    const nav = performance.getEntriesByType('navigation')[0];
    const q = new URLSearchParams(nav ? new URL(nav.name).search : window.location.search).get('endslam');
    if (q === '1') sessionStorage.setItem(KEY, '1');
    else if (q === '0') sessionStorage.removeItem(KEY);
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
})();
