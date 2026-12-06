import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createApi } from './api.js'

const dist = new URL('../dist/', import.meta.url)
const port = Number(process.env.SKILL_DASHBOARD_PORT ?? 4173)
const host = '127.0.0.1'
const shutdown = new AbortController()
const api = createApi({ signal: shutdown.signal })
const types = { js: 'text/javascript', css: 'text/css', png: 'image/png', woff2: 'font/woff2', woff: 'font/woff', otf: 'font/otf' }
try {
  await readFile(new URL('index.html', dist))
} catch {
  console.error('Build the dashboard with npm run build before starting it.')
  process.exit(1)
}

const server = createServer((req, res) => {
  if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/u.test(req.headers.host ?? '')) {
    res.writeHead(403).end()
    return
  }
  void api(req, res, async () => {
    const pathname = new URL(req.url, `http://${host}`).pathname
    const asset = pathname.match(/^\/assets\/([\w.-]+\.(js|css|png|woff2?|otf))$/u)
    if ((!asset && pathname !== '/') || !['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(404).end()
      return
    }
    try {
      const content = await readFile(new URL(asset ? `assets/${asset[1]}` : 'index.html', dist))
      res.writeHead(200, {
        'Content-Type': asset ? types[asset[2]] : 'text/html; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
        'Cache-Control': asset ? 'public, max-age=31536000, immutable' : 'no-cache',
      })
      res.end(req.method === 'HEAD' ? undefined : content)
    } catch {
      res.writeHead(404).end()
    }
  })
})

server.listen(port, host, () => console.log(`Tree of Skills is running at http://${host}:${server.address().port}`))

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    shutdown.abort()
    server.close()
  })
}
