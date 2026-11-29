/**
 * What a file actually is, from its first bytes — never from its name or the browser's say-so.
 *
 * Pictures, the résumé PDF, and the audio the name's easter egg plays. SVG is deliberately not
 * one of them: it is XML that can carry script, and served from our own origin that is an XSS,
 * not a picture. Each audio check reads a whole header, so a file cut off inside it is nothing.
 */
export type Sniffed = 'png' | 'jpeg' | 'webp' | 'pdf' | 'wav' | 'ogg' | 'mp3' | 'm4a'

export const IMAGE_KINDS: ReadonlySet<Sniffed> = new Set(['png', 'jpeg', 'webp'])
export const AUDIO_KINDS: ReadonlySet<Sniffed> = new Set(['wav', 'ogg', 'mp3', 'm4a'])

const starts = (b: Uint8Array, sig: number[], at = 0) => b.length >= at + sig.length && sig.every((x, i) => b[at + i] === x)
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))

/** Ogg whose first page carries an Opus identification header (RFC 7845 §5.1). */
function oggOpus(b: Uint8Array): boolean {
  if (!starts(b, ascii('OggS')) || b.length < 27) return false
  const payload = 27 + b[26] // the page header, then its segment table
  return starts(b, ascii('OpusHead'), payload)
}

/** An ID3v2 tag, or a valid MPEG audio frame header at the very start. */
function mp3(b: Uint8Array): boolean {
  if (starts(b, ascii('ID3')) && b.length >= 10) return b[3] >= 2 && b[3] <= 4 && b[4] !== 0xff
  if (b.length < 4 || b[0] !== 0xff || (b[1] & 0xe0) !== 0xe0) return false
  const version = (b[1] >> 3) & 3
  const layer = (b[1] >> 1) & 3
  const bitrate = b[2] >> 4
  const rate = (b[2] >> 2) & 3
  return version !== 1 && layer !== 0 && bitrate !== 0 && bitrate !== 15 && rate !== 3
}

export function sniff(b: Uint8Array): Sniffed | null {
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png'
  if (starts(b, [0xff, 0xd8, 0xff])) return 'jpeg'
  if (starts(b, ascii('RIFF')) && starts(b, ascii('WEBP'), 8)) return 'webp'
  if (starts(b, ascii('%PDF-'))) return 'pdf'
  if (starts(b, ascii('RIFF')) && starts(b, ascii('WAVE'), 8) && starts(b, ascii('fmt '), 12)) return 'wav'
  if (oggOpus(b)) return 'ogg'
  if (starts(b, ascii('ftyp'), 4) && (starts(b, ascii('M4A '), 8) || starts(b, ascii('isom'), 8))) return 'm4a'
  if (mp3(b)) return 'mp3'
  return null
}
