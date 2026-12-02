import './style.css'
import layers from 'lucide-static/icons/layers.svg?raw'
import play from 'lucide-static/icons/play.svg?raw'
import download from 'lucide-static/icons/download.svg?raw'
import link from 'lucide-static/icons/link.svg?raw'
import clipboard from 'lucide-static/icons/clipboard.svg?raw'
import search from 'lucide-static/icons/search.svg?raw'
import film from 'lucide-static/icons/film.svg?raw'
import archive from 'lucide-static/icons/archive.svg?raw'
import inbox from 'lucide-static/icons/inbox.svg?raw'
import info from 'lucide-static/icons/info.svg?raw'

const icons = { layers, play, download, link, clipboard, search, film, archive, inbox, info }
for (const element of document.querySelectorAll('[data-icon]')) {
  element.innerHTML = icons[element.dataset.icon]
  element.setAttribute('aria-hidden', 'true')
}

const byId = id => document.getElementById(id)
const links = byId('links')
const queue = byId('queue')
const find = byId('find')
const zip = byId('zip')
let files = []
let batch = null
const zipLimit = 256 * 1024 * 1024
const linkTokens = () => links.value.trim().split(/\s+/).filter(Boolean)

function postId(value) {
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) return null
    if (!/^(?:(?:www|mobile)\.)?(?:twitter\.com|x\.com)$/i.test(url.hostname)) return null
    return url.pathname.match(/^\/(?:[\w]+|i\/web)\/status\/([1-9]\d{0,18})(?:\/|$)/)?.[1] ?? null
  } catch {
    return null
  }
}

function showNote(id, message = '') {
  const element = byId(id)
  element.textContent = message
  element.hidden = !message
}

function updateCount() {
  const count = linkTokens().length
  byId('link-count').textContent = `${count} ${count === 1 ? 'link' : 'links'}`
}

function isMp4(value) {
  try {
    const url = new URL(value)
    return url.origin === 'https://video.twimg.com' && !url.username && !url.password && url.pathname.endsWith('.mp4')
  } catch {
    return false
  }
}

async function lookup(id) {
  try {
    const response = await fetch(`https://api.fxtwitter.com/2/status/${id}`, {
      credentials: 'omit',
      signal: AbortSignal.timeout(12_000),
    })
    if (response.status === 404 || response.status === 401 || response.status === 403) return { error: 'Post unavailable.' }
    if (response.status === 429) return { error: 'FxTwitter rate limit reached. Try again later.' }
    if (!response.ok) return { error: 'FxTwitter lookup failed. Try again later.' }
    const { status: post } = await response.json()
    if (!post) return { error: 'Post unavailable.' }
    if (post.possibly_sensitive) return { error: 'X marked this post as sensitive.' }
    const videos = (post.media?.videos ?? []).flatMap(video => {
      const best = (video.formats ?? [])
        .filter(format => format.container === 'mp4' && isMp4(format.url))
        .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0]
      const url = best?.url ?? video.url
      return isMp4(url) ? [url] : []
    })
    return videos.length ? { videos } : { error: 'No downloadable video attached.' }
  } catch {
    return { error: 'Could not read this post from FxTwitter. Try again later.' }
  }
}

function save(blob, filename) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

async function getVideo(file) {
  let response
  try {
    response = await fetch(file.url, {
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      headers: { Range: 'bytes=0-' },
      signal: AbortSignal.timeout(185_000),
    })
  } catch {
    throw new Error('Could not download this video from X.')
  }
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`X could not serve this video (HTTP ${response.status}).`)
  }
  if (!response.headers.get('content-type')?.startsWith('video/mp4')) {
    await response.body?.cancel()
    throw new Error('X did not return an MP4 for this video.')
  }
  return response
}

function renderRow(id, detail, file) {
  const row = document.createElement('div')
  row.className = 'queue-row'
  const label = document.createElement('div')
  label.className = 'min-w-0'
  const post = document.createElement('a')
  post.href = `https://x.com/i/status/${id}`
  post.target = '_blank'
  post.rel = 'noopener noreferrer'
  post.className = 'break-all text-xs font-extrabold hover:text-violet'
  post.textContent = `Post ${id}`
  const status = document.createElement('p')
  status.className = 'text-xs text-muted'
  status.textContent = detail
  label.append(post, status)
  row.append(label)
  if (file) {
    const button = document.createElement('button')
    button.className = 'secondary'
    button.innerHTML = `${download} <span>Save MP4</span>`
    button.addEventListener('click', async () => {
      button.disabled = true
      status.textContent = 'Downloading…'
      try {
        save(await (await getVideo(file)).blob(), file.name)
        status.textContent = 'Download sent to browser'
      } catch (error) {
        status.textContent = `${error.message} `
        const direct = document.createElement('a')
        direct.href = file.url
        direct.target = '_blank'
        direct.rel = 'noopener noreferrer'
        direct.className = 'font-bold text-violet underline'
        direct.textContent = 'Open MP4 on X'
        status.append(direct)
      } finally {
        button.disabled = false
      }
    })
    row.append(button)
  }
  queue.append(row)
}

links.addEventListener('input', updateCount)
byId('paste').addEventListener('click', async () => {
  try {
    const value = await navigator.clipboard.readText()
    if (value.trim()) links.value = [links.value.trim(), value.trim()].filter(Boolean).join('\n')
    updateCount()
    showNote('form-note')
  } catch {
    showNote('form-note', 'Use your keyboard or the paste menu to enter links.')
  }
  links.focus()
})

byId('links-form').addEventListener('submit', async event => {
  event.preventDefault()
  const tokens = linkTokens()
  const valid = tokens.map(postId).filter(Boolean)
  const ids = [...new Set(valid)]
  if (!ids.length || ids.length > 100) {
    showNote('form-note', ids.length ? 'Use up to 100 unique post links per batch.' : 'Enter at least one valid X or Twitter post link.')
    links.focus()
    return
  }
  const ignored = []
  if (tokens.length > valid.length) ignored.push(`${tokens.length - valid.length} invalid`)
  if (valid.length > ids.length) ignored.push(`${valid.length - ids.length} duplicate`)
  find.disabled = true
  find.lastElementChild.textContent = 'Finding videos…'
  zip.disabled = true
  showNote('form-note', ignored.length ? `Links skipped: ${ignored.join(', ')}.` : '')
  showNote('download-note')

  try {
    files = []
    queue.replaceChildren()
    byId('empty').hidden = true
    const count = byId('queue-count')
    for (let offset = 0; offset < ids.length; offset += 5) {
      const group = ids.slice(offset, offset + 5)
      count.textContent = `Looking up ${offset + 1}–${offset + group.length} of ${ids.length} posts…`
      const results = await Promise.all(group.map(lookup))
      for (const [position, id] of group.entries()) {
        const result = results[position]
        if (result.error) {
          renderRow(id, result.error)
          continue
        }
        for (const [index, url] of result.videos.entries()) {
          const file = { url, name: `x-${id}${index ? `-${index + 1}` : ''}.mp4` }
          files.push(file)
          renderRow(id, result.videos.length === 1 ? 'MP4 video' : `MP4 video ${index + 1}`, file)
        }
      }
    }
    byId('queue-count').textContent = `${files.length} ${files.length === 1 ? 'video' : 'videos'} ready`
  } catch (error) {
    showNote('form-note', error.message)
  } finally {
    find.disabled = false
    find.lastElementChild.textContent = 'Find videos'
    zip.disabled = !files.length || Boolean(batch)
  }
})

zip.addEventListener('click', async () => {
  batch = [...files]
  zip.disabled = true
  let bytes = 0
  let failures = 0
  let added = 0
  let limitReached = false
  try {
    const { default: JSZip } = await import('jszip')
    const archive = new JSZip()
    for (const [index, file] of batch.entries()) {
      showNote('download-note', `Downloading ${index + 1} of ${batch.length}…`)
      const chunks = []
      let size = 0
      try {
        const response = await getVideo(file)
        const reader = response.body.getReader()
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          size += value.byteLength
          if (bytes + size > zipLimit) {
            limitReached = true
            await reader.cancel()
            break
          }
          chunks.push(value)
        }
        if (limitReached) break
        archive.file(file.name, await new Blob(chunks).arrayBuffer())
        bytes += size
        added++
      } catch {
        failures++
      }
    }
    if (added) save(await archive.generateAsync({ type: 'blob', streamFiles: true }), 'BulkTwitterDL-videos.zip')
    const messages = [added ? `ZIP sent to browser with ${added} ${added === 1 ? 'video' : 'videos'}.` : 'No ZIP was created.']
    if (failures) messages.push(`${failures} failed to download.`)
    if (limitReached) messages.push('The batch reached the 256 MB ZIP limit. Save the remaining videos individually.')
    showNote('download-note', messages.join(' '))
  } catch {
    showNote('download-note', 'Could not create the ZIP. Try saving the videos individually.')
  } finally {
    batch = null
    zip.disabled = !files.length || find.disabled
  }
})

updateCount()
