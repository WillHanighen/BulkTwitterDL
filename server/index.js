import { createServer } from 'node:http'
import { createHash, timingSafeEqual } from 'node:crypto'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const { X_BEARER_TOKEN, ALLOWED_ORIGIN, RESOLVER_KEY, HOST = '127.0.0.1', PORT = 8787 } = process.env
const digest = value => createHash('sha256').update(value).digest()
const accessKey = RESOLVER_KEY && digest(RESOLVER_KEY)
const idPattern = /^[1-9]\d{0,18}$/

function mediaUrl(value) {
  try {
    const url = new URL(value)
    if (url.origin === 'https://video.twimg.com' && !url.username && !url.password && url.pathname.endsWith('.mp4')) return url
  } catch {
    return null
  }
  return null
}

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(body))
}

createServer(async (request, response) => {
  const origin = request.headers.origin
  response.setHeader('Vary', 'Origin')
  if (origin === ALLOWED_ORIGIN && origin) {
    response.setHeader('Access-Control-Allow-Origin', origin)
    response.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
    response.setHeader('Access-Control-Allow-Headers', 'X-Resolver-Key')
  }

  try {
    const url = new URL(request.url, 'http://localhost')
    if (!['/api/videos', '/api/media'].includes(url.pathname)) return json(response, 404, { error: 'Route not found.' })
    if (request.method === 'OPTIONS') {
      response.writeHead(204).end()
      return
    }
    if (request.method !== 'GET') return json(response, 405, { error: 'Use GET.' })
    if (accessKey && !timingSafeEqual(accessKey, digest(request.headers['x-resolver-key'] ?? ''))) {
      return json(response, 401, { error: 'Check the resolver access key in Settings.' })
    }

    if (url.pathname === '/api/media') {
      const source = mediaUrl(url.searchParams.get('url'))
      if (!source) return json(response, 400, { error: 'Invalid X video URL.' })
      const upstream = await fetch(source, { signal: AbortSignal.timeout(180_000), redirect: 'error' })
      if (!upstream.ok || !upstream.body) return json(response, 502, { error: 'X could not serve this video.' })
      response.setHeader('Content-Type', 'video/mp4')
      const length = upstream.headers.get('content-length')
      if (length && !upstream.headers.has('content-encoding')) response.setHeader('Content-Length', length)
      await pipeline(Readable.fromWeb(upstream.body), response)
      return
    }

    const ids = [...new Set((url.searchParams.get('ids') ?? '').split(','))]
    if (ids.length > 100 || !ids.every(id => idPattern.test(id))) {
      return json(response, 400, { error: 'Send between 1 and 100 valid post IDs.' })
    }
    if (!X_BEARER_TOKEN) return json(response, 503, { error: 'Set X_BEARER_TOKEN on the resolver.' })

    const query = new URLSearchParams({
      ids: ids.join(','),
      expansions: 'attachments.media_keys',
      'media.fields': 'variants',
      'tweet.fields': 'possibly_sensitive',
    })
    const upstream = await fetch(`https://api.x.com/2/tweets?${query}`, {
      headers: { Authorization: `Bearer ${X_BEARER_TOKEN}` },
      signal: AbortSignal.timeout(30_000),
      redirect: 'error',
    })
    if (!upstream.ok) {
      const errors = {
        401: 'X rejected the resolver’s API token.',
        402: 'Check the resolver’s X API credits.',
        403: 'The resolver’s X account cannot look up posts.',
        429: 'X rate limit reached. Try again later.',
      }
      return json(response, 502, { error: errors[upstream.status] ?? `X lookup failed (HTTP ${upstream.status}).` })
    }

    const payload = await upstream.json()
    const posts = new Map((payload.data ?? []).map(post => [post.id, post]))
    const media = new Map((payload.includes?.media ?? []).map(item => [item.media_key, item]))
    const results = ids.map(id => {
      const post = posts.get(id)
      if (!post) return { id, error: 'Post unavailable.' }
      if (post.possibly_sensitive) return { id, error: 'X marked this post as sensitive.' }
      const videos = (post.attachments?.media_keys ?? []).flatMap(key => {
        const variants = media.get(key)?.variants ?? []
        const best = variants.filter(variant => variant.content_type === 'video/mp4' && mediaUrl(variant.url))
          .sort((a, b) => (b.bit_rate ?? 0) - (a.bit_rate ?? 0))[0]
        return best ? [best.url] : []
      })
      return videos.length ? { id, videos } : { id, error: 'No downloadable video attached.' }
    })
    json(response, 200, { results })
  } catch {
    if (response.headersSent) response.destroy()
    else json(response, 502, { error: 'The resolver could not reach X. Try again.' })
  }
}).listen(Number(PORT), HOST, () => {
  console.log(`Clipstack resolver listening on ${HOST}:${PORT}`)
})
