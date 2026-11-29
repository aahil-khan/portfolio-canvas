/**
 * What `npm run egg` and the egg panel in `/edit` share: the levels a clip is brought to, how dead
 * air is found, how a clip's envelope is measured, how a caption in parts is read, how the flags
 * are set, and which sealed files a manifest leaves behind. One copy, so the two ways of adding a
 * recording cannot drift apart.
 *
 * Plain TypeScript, no Node imports: the script runs it in Node and the panel runs it in the
 * browser, on samples it decoded there.
 */
import { ENVELOPE_HZ, ID_RE, detectBlowFrom, type CaptionPart, type EggClip, type EggManifest } from './manifest.ts'

/** Everything is measured and encoded at 48 kHz mono, Opus's own rate. */
export const RATE = 48000
/** Recordings 1–9 (DIRECTION.md, "Levels"). */
export const QUIET_LUFS = -20
/** The loud ones, 10–13, which keep their own distortion. */
export const LOUD_LUFS = -11
/** The limiter's first ceiling, dBFS, before the encode. Opus adds to it, so the result is measured. */
export const LIMIT_DB = -1.5
/** No clip leaves here peaking over this, dBTP. */
export const TRUE_PEAK = -1
/** The ceiling comes down 0.5 dB at a time, and no further than this. */
export const LIMIT_FLOOR_DB = -12
export const OPUS_KBPS = 32
/** The make-up gain the player may add, dB (`EggClip.gain`). */
export const GAIN_MAX = 6

export const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d

export const targetLufs = (loud: boolean) => (loud ? LOUD_LUFS : QUIET_LUFS)

/** RMS per frame of `hz` frames a second. */
export function frames(x: Float32Array, hz: number, rate = RATE): number[] {
  const hop = Math.round(rate / hz)
  const out: number[] = []
  for (let s = 0; s < x.length; s += hop) {
    let sum = 0
    const e = Math.min(x.length, s + hop)
    for (let i = s; i < e; i++) sum += x[i] * x[i]
    out.push(Math.sqrt(sum / Math.max(1, e - s)))
  }
  return out
}

/**
 * Dead air at the ends: frames within 8 dB of the recording's own noise floor (its quietest
 * tenth), or 45 dB under its loudest; nothing when the loudest is not 16 dB over that floor. Pads
 * keep breaths and tails whole: his inhale on 12 sits 20 dB over the floor, so it stays.
 * Seconds into the source.
 */
export function trimPoints(x: Float32Array, rate = RATE): { start: number; end: number } {
  const f = frames(x, 100, rate)
  const dur = x.length / rate
  if (!f.length) return { start: 0, end: dur }
  const sorted = [...f].sort((a, b) => a - b)
  const noise = sorted[Math.floor(sorted.length / 10)]
  let peak = 0
  for (const v of f) if (v > peak) peak = v
  // a recording with no quiet stretch (a tone, a clip already trimmed) has no dead air to cut
  if (peak < noise * 10 ** (16 / 20)) return { start: 0, end: dur }
  const floor = Math.max(peak * 10 ** (-45 / 20), noise * 10 ** (8 / 20))
  const first = Math.max(0, f.findIndex((v) => v > floor))
  let last = f.length - 1
  while (last > 0 && f[last] <= floor) last--
  return { start: Math.max(0, first / 100 - 0.08), end: Math.min(dur, (last + 1) / 100 + 0.15) }
}

/** The clip's loudness, 0–1 of its own peak, `ENVELOPE_HZ` values a second: the manifest's `envelope`. */
export function envelopeOf(pcm: Float32Array, rate = RATE): number[] {
  const env = frames(pcm, ENVELOPE_HZ, rate)
  let peak = 0
  for (const v of env) if (v > peak) peak = v
  return env.map((v) => round(v / (peak || 1)))
}

/**
 * The make-up gain the player adds when the true-peak ceiling left a clip short of its target:
 * only when it is more than 1 LU short, at most `GAIN_MAX`, to a tenth of a dB.
 */
export function makeupGain(target: number, measured: number): number | undefined {
  const short = target - measured
  return short > 1 ? round(Math.min(GAIN_MAX, short), 1) : undefined
}

/**
 * A caption, whole or in parts. Parts are written with " | " between them, and `at` gives where
 * each part after the first starts, in seconds of the source; `shift` (the trim at the start)
 * moves them into the clip as stored. Returns an error to show instead of throwing, so the script
 * and the panel each say it their own way.
 */
export function splitCaption(caption: string, at: readonly number[] | undefined, shift = 0): { caption: string; parts?: CaptionPart[] } | { error: string } {
  const texts = caption.split(/\s+\|\s+/).map((s) => s.trim()).filter(Boolean)
  if (texts.length < 2) {
    if (at?.length) return { error: 'the times need a caption in parts, " | " between them' }
    return { caption: texts.join(' ') }
  }
  if (!at) return { error: `a caption in ${texts.length} parts needs ${texts.length - 1} times` }
  const times = at.map((t) => round(t - shift))
  if (times.length !== texts.length - 1 || times.some((t) => !Number.isFinite(t))) return { error: `${times.length} times for ${texts.length - 1} later parts` }
  return { caption: texts.join(' '), parts: texts.map((text, i) => ({ at: i ? times[i - 1] : 0, text })) }
}

/** The flags a clip carries, as an edit: `undefined` leaves one as it is. */
export interface FlagEdit {
  loud?: boolean
  finale?: boolean
  /** `'none'` takes the blow (and where it starts) off. */
  effect?: 'blow' | 'none'
  /** Seconds into the clip as stored, less `shift`. */
  blowFrom?: number
}

/**
 * Sets a clip's flags in place. A blow with no start is given the one found in its envelope.
 * Returns an error, or null; `found` is set when the blow's start was found rather than given.
 */
export function applyFlags(c: EggClip, f: FlagEdit, shift = 0): { error: string } | { found?: number } {
  if (f.loud === true) c.loud = true
  if (f.loud === false) delete c.loud
  if (f.finale === true) c.finale = true
  if (f.finale === false) delete c.finale
  if (f.effect === 'none') {
    delete c.effect
    delete c.blowFrom
  } else if (f.effect === 'blow') c.effect = 'blow'
  else if (f.effect !== undefined) return { error: `effect "${f.effect}": the one effect is "blow"` }
  if (f.blowFrom !== undefined && f.effect !== 'none') c.blowFrom = round(f.blowFrom - shift)
  if (c.effect === 'blow' && c.blowFrom === undefined) {
    const found = detectBlowFrom(c.envelope)
    if (found === null) return { error: 'no blow found in the envelope: give where it starts, in seconds' }
    c.blowFrom = found
    return { found }
  }
  return {}
}

/** A clip's sealed file, by repo path or by file name. */
export const clipFile = (id: string) => `${id}.bin`
export const isClipFile = (name: string) => /^[0-9a-f]{32}\.bin$/.test(name) && ID_RE.test(name.slice(0, 32))

/** The sealed clips in `names` (file names) that no row of `m` names any more: they go with the save. */
export function orphans(names: readonly string[], m: EggManifest): string[] {
  const keep = new Set(m.clips.map((c) => clipFile(c.id)))
  return names.filter((n) => isClipFile(n) && !keep.has(n))
}

/** Moves the clip at `from` to `to` (0-based), in place. */
export function moveClip(m: EggManifest, from: number, to: number): void {
  const [c] = m.clips.splice(from, 1)
  m.clips.splice(to, 0, c)
}
