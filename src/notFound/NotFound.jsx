// NotFound.jsx — the house NOT FOUND view (dec12 live sweep #12). main.jsx mounts it in place of the arcade when
// knownPath.js does not recognise the address. Two ways out: PLAY (straight into a Word Bomb round) and MENU.
// Plain links (a full load), so the arcade boots fresh at a real route — nothing of App is downloaded here.
import { useEffect } from 'react';
import '../components/kit/tokens.css';
import './NotFound.css';

export default function NotFound() {
  useEffect(() => {
    const prev = document.title;
    document.title = 'Not found · TYPE A WORD';
    // never let a search engine index the miss as a page of the site
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex';
    document.head.appendChild(robots);
    return () => { document.title = prev; robots.remove(); };
  }, []);
  let path = '/';
  try { path = decodeURIComponent(window.location.pathname); } catch { path = window.location.pathname; }
  return (
    <main className="nf" data-testid="not-found">
      <section className="nf-card" aria-labelledby="nf-title">
        <img className="nf-buddy" src="/wb/player-pink.webp" alt="" width="256" height="256" />
        <h1 id="nf-title" className="nf-title">NOT FOUND</h1>
        <p className="nf-line">NO PAGE LIVES AT <span className="nf-path">{path}</span></p>
        <nav className="nf-actions" aria-label="Where to go">
          <a className="nf-btn nf-btn--play" href="/word-bomb/play" data-testid="not-found-play">PLAY</a>
          <a className="nf-btn nf-btn--menu" href="/" data-testid="not-found-menu">MENU</a>
        </nav>
      </section>
    </main>
  );
}
