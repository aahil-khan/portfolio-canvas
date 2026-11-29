/**
 * Who may reach the name egg's routes, as pure functions over request headers, so they are tested
 * without a server. The routes answer anyone else with a plain 404, the same as a path that does
 * not exist, so a probe learns nothing.
 *
 * Plain TypeScript with no imports.
 */

type Headers = { get(name: string): string | null }

/** The host the request was made to, as the browser saw it. */
const hostOf = (h: Headers): string | null => (h.get('x-forwarded-host') ?? h.get('host'))?.split(',')[0].trim().toLowerCase() || null

const sameHost = (url: string | null, h: Headers): boolean => {
  if (!url) return false
  const host = hostOf(h)
  try {
    return !!host && new URL(url).host.toLowerCase() === host
  } catch {
    return false
  }
}

/** The manifest: only a POST whose `Origin` is this site. */
export const manifestAllowed = (method: string, h: Headers): boolean => method === 'POST' && sameHost(h.get('origin'), h)

/**
 * A clip: only what an `<audio>` element asks for (`Sec-Fetch-Dest: audio`, or `empty` for a
 * fetch), or, from a browser that sends no fetch metadata, a same-origin Referer. A link opened in
 * a tab is a `document` and is refused; so is anything from another site.
 */
export function audioAllowed(h: Headers): boolean {
  const site = h.get('sec-fetch-site')
  if (site && site !== 'same-origin') return false
  const dest = h.get('sec-fetch-dest')
  if (dest) return dest === 'audio' || dest === 'empty'
  return sameHost(h.get('referer'), h)
}

/** A single `bytes=` range over `size` bytes, or null for none. Media elements on Safari need these. */
export function parseRange(header: string | null, size: number): { start: number; end: number } | 'bad' | null {
  if (!header) return null
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m || (m[1] === '' && m[2] === '')) return 'bad'
  let start: number
  let end: number
  if (m[1] === '') {
    start = Math.max(0, size - Number(m[2]))
    end = size - 1
  } else {
    start = Number(m[1])
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1)
  }
  if (start > end || start >= size) return 'bad'
  return { start, end }
}
