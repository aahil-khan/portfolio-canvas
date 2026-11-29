/**
 * The name egg's manifest (Aahil, 28 Nov, night): his recordings, their captions, their order and
 * the finale, as data. It is committed only encrypted (`content/lab/egg/manifest.bin`, see
 * `seal.ts`) and reaches a browser only after the tenth press, from `POST /api/lab/egg`.
 *
 * `validateEggManifest` is the one validator. `npm run egg` calls it before it writes, the route
 * calls it before it answers, `content:check` and the build call it, and `/edit` calls it before every save (`lib/edit/egg.ts`).
 *
 * Plain TypeScript with no imports, so Node's tests and the script load it directly, and a client
 * module may import its types and helpers without pulling anything of the server's along.
 */

/** A caption that changes as the clip goes on: `text` shows from `at` seconds. */
export interface CaptionPart {
  at: number
  text: string
}

/** One recording, as stored (encrypted) in the manifest. */
export interface EggClip {
  /** The clip's file: `content/lab/egg/<id>.bin`, the first 32 hex of the ciphertext's SHA-256. */
  id: string
  /** What he says, as a subtitle. The whole line, even when `parts` split it up. */
  caption: string
  /** For a long clip: the caption in parts, by time. The first starts at 0. */
  parts?: CaptionPart[]
  /** Recorded loud on purpose (10–13): the caption shouts and shakes a little with the level. */
  loud?: boolean
  /** The blow-away: while this clip plays, the page is blown off the screen. At most one. */
  effect?: 'blow'
  /** Where the blow starts, in seconds. Optional: `npm run egg` finds it in the envelope. */
  blowFrom?: number
  /** The clip the lone play button plays, right after the blow. When it ends the site goes to /lab. */
  finale?: boolean
  /**
   * Make-up gain in dB, applied by the player as the element's volume, never to the samples: when
   * keeping a clipped recording's encoded true peak under −1 dBTP pulled it under its loudness
   * target (12, the blow, by 3.4 dB), this puts it back. 0–6.
   */
  gain?: number
  /** Length in seconds, after the trim. */
  duration: number
  /** The clip's loudness, 0–1 of its own peak, `ENVELOPE_HZ` values a second. */
  envelope: number[]
}

export interface EggManifest {
  v: 1
  clips: EggClip[]
}

/** What the browser receives: a clip's URL in place of its id. */
export type EggClientClip = Omit<EggClip, 'id'> & { src: string }
export interface EggClientManifest {
  clips: EggClientClip[]
}

export const ENVELOPE_HZ = 25
/** A caption shown whole; one in parts may run longer, since each part shows alone. */
export const CAPTION_MAX = 160
export const CAPTION_PARTS_MAX = 480
export const PART_MAX = 120
export const ID_RE = /^[0-9a-f]{32}$/
/** Where the clips are served, by id. */
export const EGG_ROUTE = '/api/lab/egg'
/** Every egg response carries this (and `noimageindex` on the portrait). */
export const EGG_X_ROBOTS = 'noindex, nofollow, noarchive, nosnippet'

export interface EggIssue {
  at: string
  message: string
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)

/**
 * Everything a manifest must hold. A list without `effect` or `finale` plays straight through and
 * wraps. With them: at most one `blow`, the `finale` right after it, both in range, and a finale
 * only after a blow.
 *
 * `pendingFinale` lets the list end on a blow that has no finale yet: `npm run egg -- add` writes
 * that between adding the blow and adding the finale, and says so. Nothing else passes it, so the
 * build and the route refuse that list.
 */
export function validateEggManifest(m: unknown, { pendingFinale = false }: { pendingFinale?: boolean } = {}): EggIssue[] {
  const out: EggIssue[] = []
  const bad = (at: string, message: string) => out.push({ at, message })
  if (!m || typeof m !== 'object') return [{ at: 'manifest', message: 'is not an object' }]
  const { v, clips } = m as Partial<EggManifest>
  if (v !== 1) bad('manifest.v', `is ${JSON.stringify(v)}, want 1`)
  if (!Array.isArray(clips)) return [...out, { at: 'manifest.clips', message: 'is not a list' }]
  const ids = new Set<string>()
  const blows: number[] = []
  const finales: number[] = []
  clips.forEach((c: Partial<EggClip>, i) => {
    const at = `clips[${i}]`
    if (!c || typeof c !== 'object') return bad(at, 'is not an object')
    if (typeof c.id !== 'string' || !ID_RE.test(c.id)) bad(`${at}.id`, 'is not 32 hex characters')
    else if (ids.has(c.id)) bad(`${at}.id`, `${c.id} is listed twice`)
    else ids.add(c.id)
    if (typeof c.caption !== 'string' || !c.caption.trim()) bad(`${at}.caption`, 'is empty')
    else if (c.caption.length > (c.parts ? CAPTION_PARTS_MAX : CAPTION_MAX)) bad(`${at}.caption`, `is ${c.caption.length} characters (at most ${c.parts ? CAPTION_PARTS_MAX : CAPTION_MAX}${c.parts ? '' : '; split it into parts'})`)
    if (!isNum(c.duration) || c.duration <= 0 || c.duration > 60) bad(`${at}.duration`, `is ${c.duration} (want 0–60 s)`)
    if (!Array.isArray(c.envelope) || !c.envelope.length || !c.envelope.every((x) => isNum(x) && x >= 0 && x <= 1)) bad(`${at}.envelope`, 'is not a list of levels 0–1')
    if (c.parts !== undefined) {
      if (!Array.isArray(c.parts) || !c.parts.length) bad(`${at}.parts`, 'is not a list')
      else {
        let last = -1
        c.parts.forEach((p, j) => {
          const pat = `${at}.parts[${j}]`
          if (!p || typeof p.text !== 'string' || !p.text.trim()) return bad(pat, 'has no text')
          if (p.text.length > PART_MAX) bad(pat, `is ${p.text.length} characters (at most ${PART_MAX})`)
          if (!isNum(p.at) || p.at <= last || (j === 0 && p.at !== 0)) bad(pat, `starts at ${p.at}: the first at 0, each after the last`)
          else if (isNum(c.duration) && p.at >= c.duration) bad(pat, `starts at ${p.at}, after the clip ends (${c.duration})`)
          last = isNum(p.at) ? p.at : last
        })
      }
    }
    if (c.gain !== undefined && (!isNum(c.gain) || c.gain < 0 || c.gain > 6)) bad(`${at}.gain`, `is ${c.gain} (want 0–6 dB)`)
    if (c.loud !== undefined && typeof c.loud !== 'boolean') bad(`${at}.loud`, 'is not true or false')
    if (c.effect !== undefined) {
      if (c.effect !== 'blow') bad(`${at}.effect`, `is "${c.effect}" (the one effect is "blow")`)
      else blows.push(i)
    }
    if (c.blowFrom !== undefined) {
      if (c.effect !== 'blow') bad(`${at}.blowFrom`, 'is set on a clip without effect "blow"')
      else if (!isNum(c.blowFrom) || c.blowFrom < 0 || (isNum(c.duration) && c.blowFrom >= c.duration - 0.2)) bad(`${at}.blowFrom`, `is ${c.blowFrom}, outside the clip (${c.duration} s)`)
    } else if (c.effect === 'blow') bad(`${at}.blowFrom`, 'is missing (npm run egg finds it, or pass --blow-from)')
    if (c.finale !== undefined) {
      if (c.finale !== true) bad(`${at}.finale`, 'is set, and not true')
      else finales.push(i)
    }
  })
  if (blows.length > 1) bad('manifest.clips', `has ${blows.length} blow clips (at most one): ${blows.map((i) => i + 1).join(', ')}`)
  if (finales.length > 1) bad('manifest.clips', `has ${finales.length} finales (at most one)`)
  if (blows.length === 1 && finales.length === 0 && !(pendingFinale && blows[0] === clips.length - 1)) bad(`clips[${blows[0]}]`, 'is a blow with no finale after it')
  if (finales.length === 1 && (blows.length !== 1 || finales[0] !== blows[0] + 1)) bad(`clips[${finales[0]}].finale`, 'must come right after the blow clip')
  return out
}

/** The clip a press on the name plays at `index`: never the finale, which is the lone button's. */
export function playableIndex(index: number, clips: readonly Pick<EggClip, 'finale'>[]): number {
  const n = clips.length
  if (!n) return 0
  const i = ((index % n) + n) % n
  return clips[i].finale && i > 0 ? i - 1 : i
}

/** The finale's index, or -1. */
export const finaleIndex = (clips: readonly Pick<EggClip, 'finale'>[]): number => clips.findIndex((c) => c.finale)

/** The caption to show `t` seconds into a clip. */
export function captionAt(clip: Pick<EggClip, 'caption' | 'parts'>, t: number): string {
  if (!clip.parts?.length) return clip.caption
  let text = clip.parts[0].text
  for (const p of clip.parts) if (t >= p.at) text = p.text
  return text
}

/** The clip's level `t` seconds in, 0–1. */
export function levelAt(clip: Pick<EggClip, 'envelope'>, t: number): number {
  const e = clip.envelope
  if (!e.length || t < 0) return 0
  const x = t * ENVELOPE_HZ
  const i = Math.floor(x)
  if (i >= e.length - 1) return i >= e.length ? 0 : e[e.length - 1]
  return e[i] + (e[i + 1] - e[i]) * (x - i)
}

/**
 * Where the blow starts, found in the envelope (`levels` 0–1): the first frame after which the
 * level jumps at least 4× over the quiet just before it and averages there for 0.3 s. His inhale on
 * recording 12 sits around −30 dBFS and the blow at −13 to −5, so the step is plain. Null when
 * there is no such step.
 */
export function detectBlowFrom(levels: readonly number[], hz = ENVELOPE_HZ): number | null {
  const hold = Math.round(0.3 * hz)
  const look = Math.round(0.4 * hz)
  for (let i = look; i < levels.length - hold; i++) {
    const before = Math.max(...levels.slice(i - look, i))
    const after = levels.slice(i, i + hold).reduce((a, b) => a + b, 0) / hold
    if (levels[i] >= 0.2 && after >= 0.25 && after >= 4 * before) return Math.round((i / hz) * 100) / 100
  }
  return null
}
