/**
 * The egg's audio files, as bytes: an Ogg Opus stream built from the browser's encoded packets
 * (WebCodecs hands over bare Opus packets, with no container), a 16-bit WAV for a browser that
 * cannot encode Opus, and, on the server, how long each kind says it is, so the duration the
 * panel measured is held to the file it sent.
 *
 * Plain TypeScript, no imports: the panel and the server both load it.
 */

// ---------- Ogg (RFC 3533) and Opus in Ogg (RFC 7845) ----------

/** Ogg's CRC-32: polynomial 0x04C11DB7, not reflected, starting at 0. */
const CRC = (() => {
  const t = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let r = i << 24
    for (let j = 0; j < 8; j++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1
    t[i] = r >>> 0
  }
  return t
})()
function crc32(b: Uint8Array): number {
  let c = 0
  for (const x of b) c = ((c << 8) ^ CRC[((c >>> 24) ^ x) & 0xff]) >>> 0
  return c
}

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))
const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

function page(packets: Uint8Array[], granule: bigint, serial: number, seq: number, flags: number): Uint8Array {
  const lacing: number[] = []
  for (const p of packets) {
    for (let n = p.length; ; n -= 255) {
      lacing.push(Math.min(255, n))
      if (n < 255) break
    }
  }
  const head = new Uint8Array(27 + lacing.length)
  const v = new DataView(head.buffer)
  head.set(ascii('OggS'), 0)
  head[4] = 0
  head[5] = flags
  v.setBigInt64(6, granule, true)
  v.setUint32(14, serial, true)
  v.setUint32(18, seq, true)
  head[26] = lacing.length
  head.set(lacing, 27)
  const out = concat([head, ...packets])
  new DataView(out.buffer).setUint32(22, crc32(out), true)
  return out
}

/** The Opus identification header: version 1, mono, `preSkip`, 48 kHz input, no gain, family 0. */
export function opusHead(preSkip: number, rate = 48000): Uint8Array {
  const b = new Uint8Array(19)
  const v = new DataView(b.buffer)
  b.set(ascii('OpusHead'), 0)
  b[8] = 1
  b[9] = 1
  v.setUint16(10, preSkip, true)
  v.setUint32(12, rate, true)
  return b
}

function opusTags(): Uint8Array {
  const vendor = ascii('portfolio-canvas /edit')
  const b = new Uint8Array(8 + 4 + vendor.length + 4)
  const v = new DataView(b.buffer)
  b.set(ascii('OpusTags'), 0)
  v.setUint32(8, vendor.length, true)
  b.set(vendor, 12)
  return b
}

/**
 * An Ogg Opus file from mono Opus packets. `samples` is the length of the audio at 48 kHz, which
 * the last page's granule carries, so a player stops exactly there rather than at the end of the
 * last 20 ms frame. Pages hold about a second each.
 */
export function muxOggOpus(packets: { data: Uint8Array; samples: number }[], preSkip: number, samples: number, serial = 0x45474731): Uint8Array {
  const pages = [page([opusHead(preSkip)], BigInt(0), serial, 0, 0x02), page([opusTags()], BigInt(0), serial, 1, 0)]
  let seq = 2
  let granule = BigInt(preSkip)
  const end = BigInt(preSkip + samples)
  for (let i = 0; i < packets.length; ) {
    const batch: Uint8Array[] = []
    let segs = 0
    while (i < packets.length && batch.length < 50) {
      const need = Math.floor(packets[i].data.length / 255) + 1
      if (segs + need > 255) break
      batch.push(packets[i].data)
      granule += BigInt(packets[i].samples)
      segs += need
      i++
    }
    const last = i >= packets.length
    pages.push(page(batch, last ? end : granule < end ? granule : end, serial, seq++, last ? 0x04 : 0))
  }
  return concat(pages)
}

/**
 * How long an Ogg Opus file plays, seconds: its last page's granule, less the pre-skip. Every
 * page's checksum is held, so a file cut short or altered on the way is refused. Null when it is
 * not a whole, mono-or-stereo Ogg Opus stream.
 */
export function oggOpusDuration(b: Uint8Array): number | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let at = 0
  let preSkip = -1
  let last = BigInt(-1)
  let first = true
  let ended = false
  while (at < b.length) {
    if (ended || at + 27 > b.length || v.getUint32(at, false) !== 0x4f676753) return null
    const n = b[at + 26]
    if (at + 27 + n > b.length) return null
    let body = 0
    for (let i = 0; i < n; i++) body += b[at + 27 + i]
    const size = 27 + n + body
    if (at + size > b.length) return null
    const pg = b.slice(at, at + size)
    const want = new DataView(pg.buffer).getUint32(22, true)
    pg.fill(0, 22, 26)
    if (crc32(pg) !== want) return null
    if (first) {
      const p = at + 27 + n
      if (body < 19 || String.fromCharCode(...b.subarray(p, p + 8)) !== 'OpusHead' || b[p + 9] < 1 || b[p + 9] > 2) return null
      preSkip = v.getUint16(p + 10, true)
      first = false
    }
    const g = v.getBigInt64(at + 6, true)
    if (g >= BigInt(0)) last = g
    if (b[at + 5] & 0x04) ended = true
    at += size
  }
  if (preSkip < 0 || last < BigInt(preSkip)) return null
  return Number(last - BigInt(preSkip)) / 48000
}

// ---------- WAV ----------

/** Mono 16-bit PCM WAV. */
export function wavPcm16(x: Float32Array, rate: number): Uint8Array {
  const b = new Uint8Array(44 + x.length * 2)
  const v = new DataView(b.buffer)
  b.set(ascii('RIFF'), 0)
  v.setUint32(4, 36 + x.length * 2, true)
  b.set(ascii('WAVEfmt '), 8)
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  b.set(ascii('data'), 36)
  v.setUint32(40, x.length * 2, true)
  for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), true)
  return b
}

/** How long a PCM WAV plays, seconds, from its `fmt ` and `data` chunks. Null when either is missing or overruns the file. */
export function wavDuration(b: Uint8Array): number | null {
  if (b.length < 12) return null
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let byteRate = 0
  for (let at = 12; at + 8 <= b.length; ) {
    const id = String.fromCharCode(...b.subarray(at, at + 4))
    const size = v.getUint32(at + 4, true)
    if (id === 'fmt ' && size >= 16 && at + 24 <= b.length) byteRate = v.getUint32(at + 16, true)
    if (id === 'data') return byteRate && at + 8 + size <= b.length ? size / byteRate : null
    at += 8 + size + (size & 1)
  }
  return null
}
