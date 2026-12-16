import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import reduceMotionScope from './scripts/postcss-reduce-motion.js'
import { MODE_NAME, MODE_PATH } from './src/oddball/name.js'

// VERCEL STATIC PARITY (dev + preview). THE DIVERGENCE THIS CLOSES: on Vercel the FILESYSTEM is
// matched BEFORE `rewrites`, so `/chain` serves `public/chain/index.html` (the SEO landing page) and
// the SPA never sees that path. Vite's dev/preview servers do the opposite — an extensionless path
// goes straight to the SPA fallback — so `/chain` rendered the GAME locally and the LANDING PAGE in
// production. That is not a cosmetic difference: it is why `e2e/router.spec.js` asserted `/chain ->
// chain view` and stayed green for a route that could not possibly work in production. A green suite
// proved nothing because the suite was running against different routing rules than the deploy.
//
// This middleware makes the local servers match: an extensionless request whose `<path>/index.html`
// exists on disk is served that file, exactly as Vercel would, and everything else falls through to
// the SPA fallback untouched. It runs in dev and preview only — it emits nothing into the bundle.
// THE OUTPUT FOLDER (dec12): the plugins below write into / serve from the build's RESOLVED outDir — `vite build --outDir x`
// and `vite preview --outDir x` included. Handing them the config's default ('dist') let a build into another folder write its
// route shells into dist/ and a preview of that folder serve dist's stale shell (whose hashed index-*.js was long gone).
export const outDirOf = (config, fallback) => {
  const o = config && config.build && config.build.outDir
  return o ? resolve(config.root || process.cwd(), o) : fallback
}

function vercelStaticParity(rootDirs) {
  const roots = [].concat(rootDirs) // [build output, public]
  const serveIfPresent = (req, res, next) => {
    try {
      const raw = (req.url || '/').split('?')[0].split('#')[0]
      // Decode before any path work, so an encoded traversal (%2e%2e%2f) is seen for what it is.
      let pathname
      try {
        pathname = decodeURIComponent(raw)
      } catch {
        return next() // malformed escape — not ours to serve
      }
      if (pathname === '/') return next()
      // Mirror the vercel.json rewrite's own test EXACTLY: `/((?!.*\.).*)` rejects a dot ANYWHERE
      // in the path, not just a trailing extension. Matching only a trailing extension meant
      // /assets/nope.js and /foo.bar/baz fell through to the SPA locally and 404'd on Vercel —
      // re-introducing, in the middleware written to remove it, the same class of divergence.
      if (pathname.includes('.')) return next()
      const clean = pathname.endsWith('/') ? pathname.slice(0, -1) : pathname
      for (const root of roots) {
        const base = resolve(root)
        // <path>/index.html (a folder), else <path>.html (pageMetaPlugin's shells; Cloudflare Pages serves both).
        const file = ['/index.html', '.html'].map((end) => resolve(base, '.' + clean + end)).find((f) => f.startsWith(base) && existsSync(f))
        if (!file) continue // never serves outside the root, whatever the request said
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.end(readFileSync(file))
        return
      }
      next()
    } catch {
      next() // never take the dev server down over this
    }
  }
  return {
    name: 'vercel-static-parity',
    apply: 'serve',
    configureServer(server) {
      // Dev: `public/` is the static root, and this must run BEFORE vite's SPA fallback.
      server.middlewares.use((req, res, next) => serveIfPresent(req, res, next))
    },
    configurePreviewServer(server) {
      // preview: the folder actually being previewed (--outDir included) stands in for the default build output
      roots.splice(0, 1, outDirOf(server.config, roots[0]))
      server.middlewares.use((req, res, next) => serveIfPresent(req, res, next))
    },
  }
}

// feat/offline — the service worker. Default build only (a portal iframe embed must not register a
// SW). Precaches the shell + EVERY hashed asset, which includes the solo/SAT word data (they ship as
// dynamic-import JS chunks), so CHAIN / FUSE / SAT play fully offline from the FIRST visit.
//
// NEVER SERVE A STALE BUILD: every precached asset is content-hashed and stored WITH A REVISION, so a
// new deploy produces a new precache manifest; registerType 'autoUpdate' + skipWaiting + clientsClaim
// make the new SW take over immediately, and cleanupOutdatedCaches evicts the previous build's cache.
// The swap is ATOMIC — a client is never left on an old index.html that points at deleted asset
// hashes; it serves one consistent build until it updates to the next, whole. navigateFallback serves
// the precached index.html for offline navigations (any route/deep-link), so the SPA boots offline.
function pwaPlugin() {
  return VitePWA({
    registerType: 'autoUpdate',
    // 'script-defer' (dec12 cold load): the default put a SYNC <script src=registerSW.js> in <head>, which held the
    // boot shell in <body> until it came back — a 0.6 s revalidation round trip on a slow link, every return visit.
    // false (dec16): no registerSW.js at all - src/lib/swRegister.js registers from the app, and on a FIRST visit only once
    // the app has settled (the precache's ~250 KB of mascot art no longer races the Word Bomb chunks on a slow link).
    injectRegister: false,
    manifest: false, // keep the existing hand-authored public/manifest.json
    workbox: {
      // avif/webp ARE the mascot now, so they must precache alongside the png. <picture>
      // picks a source by declared TYPE, not by availability, and does NOT fall back when
      // the chosen one fails to fetch — so an offline client that had only the png cached
      // would ask for the avif, get nothing, and render no mascot at all.
      // mp3 stays OUT on purpose: precaching would pull the 1.6MB track in the background
      // with no user gesture, which is exactly what this branch removed.
      // PRECACHE DIET (nov27, Vercel CDN bill): this used to be '**/*.{js,css,html,svg,png,avif,webp,ico,woff2}',
      // which made EVERY first-time visitor's worker download all ~1,570 files (every lazy chunk + all of
      // cast/anim, shop, gear art) in the background, and re-download every changed chunk after EACH deploy.
      // That was ~6M CDN requests/month against a 1M flat-rate tier, for files most visitors never open.
      // Now only the app shell is precached; everything else is fetched on demand (browser HTTP cache).
      globPatterns: ['assets/index-*.{js,css}', 'fonts/*.woff2', '*.{avif,webp,ico}'],
      // NETWORK-FIRST HTML (Andy oct8: "people's updates still load after waiting a while or refreshing").
      // With `navigateFallback: '/index.html'` every navigation was answered from the PRECACHE — the previous
      // deploy's index.html, pointing at the previous deploy's hashed bundle — and the new build only appeared
      // after the new worker had downloaded its whole precache (MBs of js/png/avif), activated, and the page
      // reloaded. That is the "wait a while". Now index.html is NOT precached and navigations go to the network
      // first (3 s timeout, then the last cached copy for offline), so the FIRST load after a deploy already
      // runs the new bundle — the hashed assets are fetched straight from Vercel because the old precache has
      // never seen them. The worker still updates in the background for the asset cache. The five SEO landing
      // pages are real files and go network-first too, exactly as Vercel serves them.
      globIgnores: ['**/sitemap.xml', '**/robots.txt', '**/*.html'],
      navigateFallback: null,
      runtimeCaching: [
        {
          urlPattern: ({ request }) => request.mode === 'navigate',
          handler: 'NetworkFirst',
          options: { cacheName: 'taw-pages', networkTimeoutSeconds: 3, cacheableResponse: { statuses: [0, 200] } },
        },
        // No runtime rule for chunks/art: vercel.json already serves them `immutable, max-age=1y`, so the
        // browser HTTP cache keeps them for repeat visits with zero extra CDN requests. A CacheFirst rule
        // here would only duplicate that and hide the fetches from the page (breaks the load-state e2e).
      ],
      cleanupOutdatedCaches: true,
      clientsClaim: true,
      skipWaiting: true,
      maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // fit the ~1.9MB accept-ext word chunk
    },
    // Dev: don't enable the SW while running `vite` (it interferes with HMR); build/preview only.
    devOptions: { enabled: false },
  })
}

// The canonical list of indexed pages. `lastmod` is stamped with the BUILD date at
// generate time (see sitemapPlugin) so it never goes stale — every deploy refreshes
// it automatically. This replaces the old hand-maintained public/sitemap.xml, whose
// dates froze the day it was written.
const SITEMAP_URLS = [
  { loc: 'https://typeaword.com/', changefreq: 'weekly', priority: '1.0' },
  { loc: 'https://typeaword.com/word-bomb/', changefreq: 'monthly', priority: '0.8' },
  { loc: 'https://typeaword.com/category-blitz/', changefreq: 'monthly', priority: '0.8' },
  { loc: `https://typeaword.com${MODE_PATH}`, changefreq: 'daily', priority: '0.8' },
  { loc: 'https://typeaword.com/sat-rush/', changefreq: 'monthly', priority: '0.8' },
  { loc: 'https://typeaword.com/chain/', changefreq: 'monthly', priority: '0.8' },
  { loc: 'https://typeaword.com/fuse/', changefreq: 'monthly', priority: '0.8' },
  { loc: 'https://typeaword.com/privacy/', changefreq: 'yearly', priority: '0.2' },
  { loc: 'https://typeaword.com/terms/', changefreq: 'yearly', priority: '0.2' },
]

// DAILY BLITZ ANSWERS (api/daily-answers.js): /daily/answers + one page per finished day since launch. The build
// date bounds the range; the newest days are picked up by the next deploy (the evergreen /daily/answers covers them).
const DAILY_ANSWERS_LAUNCH = 295 // = answers.js LAUNCH_DAY (2026-10-22)
function dailyAnswerUrls(nowMs = Date.now()) {
  const latest = Math.floor((nowMs - 12 * 3600000 - Date.UTC(2026, 0, 1)) / 86400000) // = answers.js latestPublishedDay
  const out = [{ loc: 'https://typeaword.com/daily/answers', changefreq: 'daily', priority: '0.7' }]
  for (let n = latest; n >= DAILY_ANSWERS_LAUNCH; n--) out.push({ loc: `https://typeaword.com/daily/${n}`, changefreq: 'weekly', priority: '0.5' })
  return out
}

export function renderSitemap(lastmod) {
  const urls = [...SITEMAP_URLS, ...dailyAnswerUrls()].map(
    (u) =>
      `  <url>\n` +
      `    <loc>${u.loc}</loc>\n` +
      `    <lastmod>${lastmod}</lastmod>\n` +
      `    <changefreq>${u.changefreq}</changefreq>\n` +
      `    <priority>${u.priority}</priority>\n` +
      `  </url>`
  ).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
}

// Emit dist/sitemap.xml at build time with today's date as <lastmod>. Skipped for
// the portal build (an isolated iframe embed that isn't crawled, so it needs no
// sitemap). Runs after the bundle is written so nothing overwrites it.
export function sitemapPlugin(defaultOutDir) {
  let outDir = defaultOutDir
  return {
    name: 'generate-sitemap',
    apply: 'build',
    configResolved(config) { outDir = outDirOf(config, defaultOutDir) },
    writeBundle() {
      const lastmod = new Date().toISOString().slice(0, 10) // YYYY-MM-DD (build date)
      writeFileSync(resolve(outDir, 'sitemap.xml'), renderSitemap(lastmod))
    },
  }
}

// ROUTE LINK CARDS (oct22 launch polish): crawlers (Reddit, Discord, iMessage, X) never run JS, so the link
// card for typeaword.com/daily comes from the HTML the server sends. /daily is an SPA route, so it cannot have a
// hand-written public/daily/index.html (that would shadow the app — routeShadow.test.js); instead the build
// writes dist/daily/index.html = the built app shell (same hashed assets, same boot) with /daily's own title,
// description, canonical, og:* and twitter:* tags. Vercel matches the filesystem before the SPA rewrite, so
// /daily (and /daily?s=share) serve this copy; vercelStaticParity does the same under vite preview.
// LONGSHOT took over both old modes' addresses (dec10), so /daily, /miner and /oddball carry ITS card and name /longshot
// as the canonical page: an old shared link must not preview a mode that no longer exists.
// /longshot and /oddball are written as <name>.html, which Cloudflare Pages serves at the bare address with no redirect.
// /daily and /miner stay folders: browsers already hold their 308 to the trailing slash, and turning it round would loop.
const MODE_CARD = {
  canonical: MODE_PATH,
  title: `${MODE_NAME} — name what nobody else would | TYPE A WORD`,
  ogTitle: MODE_NAME,
  description: `Name something nobody else would and get fired out of a cannon. The rarer your answer, the further you fly. Six prompts a day, or play friends. Free.`,
  image: 'https://typeaword.com/og-longshot.png',
  imageAlt: `${MODE_NAME}: a hero fired out of a cannon`,
}
export const PAGE_METAS = [
  { path: MODE_PATH, file: `${MODE_PATH.slice(1)}.html`, ...MODE_CARD },
  { path: '/oddball', file: 'oddball.html', ...MODE_CARD },
  { path: '/miner', file: 'miner/index.html', ...MODE_CARD },
  { path: '/daily', file: 'daily/index.html', ...MODE_CARD },
]
export function withPageMeta(html, m) {
  const url = `https://typeaword.com${m.canonical}`
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
  const set = (re, val) => {
    if (!re.test(html)) throw new Error(`withPageMeta: no match for ${re}`)
    html = html.replace(re, (_, pre, post) => `${pre}${esc(val)}${post}`)
  }
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(m.title)}</title>`)
  set(/(<meta name="description" content=")[^"]*(")/, m.description)
  set(/(<link rel="canonical" href=")[^"]*(")/, url)
  set(/(<meta property="og:title" content=")[^"]*(")/, m.ogTitle)
  set(/(<meta property="og:description" content=")[^"]*(")/, m.description)
  set(/(<meta property="og:url" content=")[^"]*(")/, url)
  set(/(<meta property="og:image" content=")[^"]*(")/, m.image)
  set(/(<meta property="og:image:type" content=")[^"]*(")/, /\.jpe?g$/i.test(m.image) ? 'image/jpeg' : 'image/png')
  set(/(<meta property="og:image:alt" content=")[^"]*(")/, m.imageAlt)
  set(/(<meta name="twitter:title" content=")[^"]*(")/, m.ogTitle)
  set(/(<meta name="twitter:description" content=")[^"]*(")/, m.description)
  set(/(<meta name="twitter:image" content=")[^"]*(")/, m.image)
  set(/(<meta name="twitter:image:alt" content=")[^"]*(")/, m.imageAlt)
  return html
}
// Developer notes never ship: dropping them pays for the boot shell in index.html. The main stylesheet stays in <head>: lazy chunks
// append their CSS to <head> too, so moving it later would flip the cascade and let it beat every chunk's rules (it broke the game
// screens' layout when tried). So the shell paints once that sheet has arrived, before any JS has run.
function stripHtmlCommentsPlugin() {
  return {
    name: 'strip-html-comments',
    apply: 'build',
    transformIndexHtml: { order: 'post', handler: (html) => html.replace(/<!--[\s\S]*?-->\s*/g, '') },
  }
}

// FIRST PAINT (dec16, perf/first-paint): the entry stylesheet no longer BLOCKS rendering. On a cold Fast 3G visit it held the
// page white for ~1.9 s, though the only thing that paints before the JS is the boot shell, whose rules are inline in index.html.
// The <link> keeps its place in <head> (so lazy chunks' sheets still come after it: the cascade is unchanged) and loads as
// media=print, flipping to all on load, the same swap the Google Fonts link uses. main.jsx mounts React only once the sheet has
// applied (window.__cssReady), so no screen ever renders unstyled. Build only: dev injects CSS through JS.
export function asyncEntryCssPlugin() {
  return {
    name: 'async-entry-css',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => html.replace(/<link rel="stylesheet"( crossorigin)? href="(\/assets\/index-[^"]+\.css)">/, (_m, co, href) =>
        '<script>__cssReady=new Promise(r=>{__cssDone=r;setTimeout(r,15e3)})</script>'
        + `<link rel="stylesheet"${co || ''} href="${href}" media="print" onload="this.media='all';__cssDone()" onerror="__cssDone()">`),
    },
  }
}

export function pageMetaPlugin(defaultOutDir) {
  let outDir = defaultOutDir
  return {
    name: 'page-meta-shells',
    apply: 'build',
    configResolved(config) { outDir = outDirOf(config, defaultOutDir) },
    closeBundle() {
      const shell = resolve(outDir, 'index.html')
      if (!existsSync(shell)) return
      const html = readFileSync(shell, 'utf8')
      for (const m of PAGE_METAS) {
        const file = resolve(outDir, m.file)
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file, withPageMeta(html, m))
      }
    },
  }
}

// THE REAL 404 (dec13): functions/[[path]].js turns an unknown address's SPA-fallback 200 into a 404. A catch-all
// function would otherwise run on EVERY request (each one a paid Pages Function invocation), so the build writes
// dist/_routes.json: the function runs on "/*" EXCEPT every file type the build ships (/*.js, /*.webp … at any depth)
// and every address the app knows (knownPath.js). What is left is just the unknown pages — and /daily/<n> + /api/*,
// whose own functions must keep running. Cloudflare allows 100 rules; the build fails loudly past that.
function routesPlugin(outDir) {
  return {
    name: 'pages-routes',
    apply: 'build',
    closeBundle: {
      order: 'post',
      async handler() {
        if (!existsSync(outDir)) return
        const { knownExactPaths } = await import('./src/notFound/knownPath.js')
        const { routesFor } = await import('./src/notFound/pagesRoutes.js')
        const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(d, e.name)) : [e.name]))
        const routes = routesFor(walk(outDir), knownExactPaths())
        // THE ROLLBACK NET: every route ever shipped, through THIS table + the real handler. Any 404 fails the build
        // (CI and the deploy build), so a bad routes table or a dropped path never reaches typeaword.com.
        const { checkShippedRoutes } = await import('./src/notFound/everShipped.js')
        const { onRequest } = await import('./functions/[[path]].js')
        const sm = existsSync(resolve(outDir, 'sitemap.xml')) ? readFileSync(resolve(outDir, 'sitemap.xml'), 'utf8') : ''
        const sitemapLocs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
        const bad = await checkShippedRoutes({ routes, onRequest, sitemapLocs })
        if (bad.length) throw new Error(`real 404 would break shipped routes: ${bad.join(', ')}`)
        writeFileSync(resolve(outDir, '_routes.json'), `${JSON.stringify(routes, null, 2)}\n`)
      },
    },
  }
}

// `portal` mode produces an ISOLATED build for iframe embedding on game portals
// (itch.io / Newgrounds / CrazyGames): relative asset paths (base './') so it
// loads from any nested iframe URL, emitted to dist-portal/ so it never touches
// the default dist/. VITE_PORTAL='1' (from .env.portal) drives the skip-intro
// branch in App.jsx.
//
// The DEFAULT build (any non-portal mode, e.g. the `vite build` Vercel runs) is
// UNCHANGED — base '/', outDir 'dist', absolute /assets/ paths. The values set
// here for the default branch are Vite's own defaults, so behavior is identical.
export default defineConfig(({ mode }) => {
  const isPortal = mode === 'portal'
  const outDir = isPortal ? 'dist-portal' : 'dist'
  return {
    plugins: [
      stripHtmlCommentsPlugin(),
      asyncEntryCssPlugin(),
      react(),
      // Dev serves from public/, preview from the build output. `command` is 'serve' for BOTH
      // (vite preview resolves its config with command==='serve'), so it cannot tell them apart —
      // the middleware is handed both roots and takes whichever exists, build output first.
      ...(isPortal ? [] : [vercelStaticParity([outDir, 'public'])]),
      ...(isPortal ? [] : [sitemapPlugin(outDir), pwaPlugin(), pageMetaPlugin(outDir), routesPlugin(outDir)]),
    ],
    base: isPortal ? './' : '/',
    // The v2 kit gallery (src/main.jsx, /?kit=1) — a DEV-ONLY page. ON for the dev server and for a
    // build made with VITE_KIT_GALLERY=1 (playwright.config.js sets it for the e2e build); OFF for every
    // other build, where the constant lets the gallery branch and the kit's lazy chunk compile away.
    define: {
      __KIT_GALLERY__: JSON.stringify(!isPortal && (mode === 'development' || process.env.VITE_KIT_GALLERY === '1')),
    },
    // REDUCE MOTION is an in-game toggle, not the OS setting (managed school Chromebooks force
    // prefers-reduced-motion: reduce). Every @media (prefers-reduced-motion …) block is rewritten at
    // build time onto :root[data-reduce-motion] — see scripts/postcss-reduce-motion.js.
    css: { postcss: { plugins: [reduceMotionScope()] } },
    build: {
      outDir,
      rollupOptions: {
        output: {
          // Split the heavy, stable vendor libs out of the entry chunk (perf/bundle). React and
          // the monitoring libs (Sentry ~100KB, PostHog ~60KB) were bundled INTO the ~600KB
          // entry; isolating them drops the entry well under 450KB, lets each cache across
          // deploys, and lets the browser fetch them in parallel with the entry (HTTP/2), so no
          // route gets slower to interactive. Behaviour is unchanged — only the chunk layout.
          manualChunks(id) {
            // Sentry is only reached through the lazy import of src/lib/sentryLazy.js (perf/
            // first-load). The two-export bridge rides IN the sentry chunk so the dynamic import
            // targets that chunk directly — left to Rollup, the tiny bridge was hoisted into the
            // entry and made @sentry a static boot dependency again.
            if (id.includes('sentryLazy')) return 'sentry'
            if (!id.includes('node_modules')) return undefined
            // @sentry FIRST: '@sentry/react/...' also matches the '/react/' test below, which used
            // to drop parts of Sentry into react-vendor (a BOOT chunk) and drag the rest of the
            // sentry chunk in as its static dependency.
            if (id.includes('@sentry')) return 'sentry'
            if (id.includes('react-dom') || id.includes('/react/') || id.includes('/scheduler/')) return 'react-vendor'
            // posthog is dynamically imported (deferred to idle) so it already lands in its own
            // lazy chunk — no manual rule needed.
            return undefined
          },
        },
      },
    },
  }
})
