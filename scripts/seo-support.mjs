import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('../public/', import.meta.url))
await mkdir(path.join(root, 'site'), { recursive: true })
const origin = 'https://accionesud.site'
const publicPaths = ['/', '/aprender/velas-japonesas', '/aprender/ordenes-de-mercado-y-limite', '/aprender/trading-con-dinero-virtual']
const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + publicPaths.map(route => `  <url><loc>${origin}${route}</loc><lastmod>2026-11-26</lastmod></url>`).join('\n') + '\n</urlset>\n'
await writeFile(path.join(root, 'sitemap.xml'), sitemap)
await writeFile(path.join(root, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`)

// Same-origin navigation preserves legacy reset links and Stripe return URLs.
// This script is public, has no analytics, and never transmits session or token data.
await writeFile(path.join(root, 'site/app-entry.js'), `(() => {
  if (location.pathname !== '/') return;
  const reset = location.hash.startsWith('#password-reset');
  const billing = new URLSearchParams(location.search).get('billing');
  if (reset || billing === 'success' || billing === 'cancel') {
    location.replace('/app' + location.search + location.hash);
  }
})();\n`)

await writeFile(path.join(root, '404.html'), `<!doctype html>
<html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Página no encontrada | Acciones UD</title><link rel="icon" href="/acciones-ud.svg"><style>body{margin:0;background:#101010;color:#faf5e9;font:18px/1.65 system-ui,sans-serif;min-height:100vh;display:grid;place-items:center}main{max-width:40rem;padding:2rem}p{color:#c9c4b9}a{color:#e5be59;display:inline-block;padding:.8rem 0;margin-right:2rem}a:focus-visible{outline:2px solid #e5be59;outline-offset:5px}h1{font-family:Georgia,serif;font-size:clamp(2rem,6vw,4rem);line-height:1.1}</style></head><body><main><p>ACCIONES UD · 404</p><h1>Esta página no está aquí.</h1><p>Encuentra el simulador y las guías de práctica desde nuestra página de inicio.</p><nav aria-label="Volver al sitio"><a href="/">Ir al inicio</a><a href="/app">Acceder a mi espacio</a></nav></main></body></html>\n`)
console.log('SEO support: robots, sitemap, entry bridge and 404 generated.')
