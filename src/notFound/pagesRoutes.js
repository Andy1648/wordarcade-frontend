// pagesRoutes.js — dist/_routes.json for Cloudflare Pages (see vite.config.js routesPlugin + functions/[[path]].js). Pure.
export function routesFor(files, knownPaths) {
  const exts = [...new Set(files.map((f) => (f.match(/\.([a-z0-9]{1,8})$/i) || [])[1]).filter(Boolean).map((e) => e.toLowerCase()))].sort()
  const keepFn = (q) => q === '/daily/answers' || /^\/daily\/\d/.test(q) || /^\/api(\/|$)/.test(q)
  const pages = []
  for (const k of knownPaths) {
    if (keepFn(k)) continue
    pages.push(k)
    if (k !== '/') pages.push(`${k}/`)
  }
  const exclude = [...new Set([...exts.map((e) => `/*.${e}`), ...pages, '/room/*'])]
  const routes = { version: 1, include: ['/*'], exclude }
  if (routes.include.length + exclude.length > 100) throw new Error(`_routes.json: ${routes.include.length + exclude.length} rules (Cloudflare allows 100)`)
  return routes
}
