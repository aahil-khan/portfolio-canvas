/**
 * `npm run egg`: the name egg's recordings, edited without ever writing one in the clear.
 *
 *   npm run egg -- list
 *   npm run egg -- add <file> --caption "…" [--at 4.66,7.62] [--loud] [--effect blow [--blow-from 1.3]] [--finale] [--kbps 48]
 *   npm run egg -- remove <n>
 *   npm run egg -- move <n> <m>
 *   npm run egg -- caption <n> "…" [--at 4.66,7.62]
 *   npm run egg -- flags <n> [--loud | --no-loud] [--effect blow | --effect none] [--blow-from 1.3] [--finale | --no-finale]
 *
 * `add` encodes the file to Ogg Opus (mono, 32 kbps, 48 with --kbps), levels it (−20 LUFS, or −11
 * with --loud, which keeps the recording's own distortion: a gain and a true-peak limiter at
 * −1 dBTP, never a compressor), trims only dead air at the ends, measures its envelope, seals it
 * with AES-256-GCM under LAB_EGG_KEY into `content/lab/egg/<hash>.bin`, and rewrites the sealed
 * manifest. A caption in parts is written with " | " between them and `--at` giving where each
 * part after the first starts. `add` takes times in the source file's seconds; `caption` and
 * `flags` take them in the clip as stored (`list` prints them). The blow's start is found in the
 * envelope when `--blow-from` is left out.
 *
 * The key comes from LAB_EGG_KEY, else `.env.local`. `--fixture` works on the check's fixture
 * (`content/lab/fixture/egg/`) with its public test key instead. Every write is validated by
 * `validateEggManifest`, the same rule the route and the build hold, before anything is written.
 *
 * Needs ffmpeg and ffprobe on PATH.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { ENVELOPE_HZ, detectBlowFrom, validateEggManifest, type CaptionPart, type EggClip, type EggManifest } from '../lib/lab/egg/manifest.ts'
import { open, parseKey, seal, sealedId } from '../lib/lab/egg/seal.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const RATE = 48000
const QUIET_LUFS = -20
const LOUD_LUFS = -11
/** The limiter's first ceiling, dBFS, before the encode. Opus adds to it, so the result is measured. */
const LIMIT_DB = -1.5
/** No clip leaves here peaking over this, dBTP. */
const TRUE_PEAK = -1

type Flags = Record<string, string | true>
function parse(argv: string[]): { pos: string[]; flags: Flags } {
  const pos: string[] = []
  const flags: Flags = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) {
      pos.push(a)
      continue
    }
    const k = a.slice(2)
    const v = argv[i + 1]
    if (v !== undefined && !v.startsWith('--') && !['loud', 'no-loud', 'finale', 'no-finale', 'fixture'].includes(k)) {
      flags[k] = v
      i++
    } else flags[k] = true
  }
  return { pos, flags }
}

const die = (msg: string): never => {
  process.stderr.write(`egg: ${msg}\n`)
  process.exit(1)
}

function readKey(fixture: boolean): Buffer {
  if (fixture) return parseKey(fs.readFileSync(path.join(ROOT, 'content/lab/fixture/egg/fixture-key.txt'), 'utf8')) ?? die('the fixture key is unreadable')
  let raw = process.env.LAB_EGG_KEY
  if (!raw) {
    const env = path.join(ROOT, '.env.local')
    if (fs.existsSync(env)) raw = /^\s*LAB_EGG_KEY\s*=\s*"?([^"\n]*)"?\s*$/m.exec(fs.readFileSync(env, 'utf8'))?.[1]
  }
  return parseKey(raw) ?? die('no LAB_EGG_KEY (32 bytes, base64) in the environment or .env.local')
}

const dirOf = (fixture: boolean) => path.join(ROOT, fixture ? 'content/lab/fixture/egg' : 'content/lab/egg')

function load(dir: string, key: Buffer): EggManifest {
  const f = path.join(dir, 'manifest.bin')
  if (!fs.existsSync(f)) return { v: 1, clips: [] }
  return JSON.parse(open(fs.readFileSync(f), key).toString('utf8')) as EggManifest
}

function save(dir: string, key: Buffer, m: EggManifest, { pendingFinale = false } = {}): void {
  const issues = validateEggManifest(m, { pendingFinale })
  if (issues.length) die(`not written, the manifest would be invalid:\n  ${issues.map((i) => `${i.at} ${i.message}`).join('\n  ')}`)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'manifest.bin'), seal(Buffer.from(JSON.stringify(m)), key))
  // a clip no row names any more goes with it
  const keep = new Set(m.clips.map((c) => `${c.id}.bin`))
  for (const f of fs.readdirSync(dir)) if (/^[0-9a-f]{32}\.bin$/.test(f) && !keep.has(f)) fs.unlinkSync(path.join(dir, f))
}

const ffmpeg = (args: string[], input?: Buffer): Buffer => execFileSync('ffmpeg', ['-v', 'error', ...args], { input, maxBuffer: 1 << 28 })

/** Mono float samples at 48 kHz. */
function decode(file: string | Buffer): Float32Array {
  const buf = typeof file === 'string' ? ffmpeg(['-i', file, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-']) : ffmpeg(['-i', 'pipe:0', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], file)
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)
}

/** Integrated loudness and true peak (EBU R128). */
function loudness(file: string | Buffer): { lufs: number; tp: number } {
  const r = spawnSync('ffmpeg', ['-nostats', '-i', typeof file === 'string' ? file : 'pipe:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'], {
    input: typeof file === 'string' ? undefined : file,
    maxBuffer: 1 << 26,
  })
  const err = r.stderr.toString()
  const summary = err.slice(err.lastIndexOf('Summary'))
  return { lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(summary)?.[1]), tp: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(summary)?.[1]) }
}

/** RMS per frame of `hz` frames a second. */
function frames(x: Float32Array, hz: number): number[] {
  const hop = Math.round(RATE / hz)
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
 * tenth), or 45 dB under its loudest; nothing when the loudest is not 16 dB over that floor. Pads keep breaths and tails whole: his inhale on 12 sits
 * 20 dB over the floor, so it stays.
 */
function trimPoints(x: Float32Array): { start: number; end: number } {
  const f = frames(x, 100)
  const sorted = [...f].sort((a, b) => a - b)
  const noise = sorted[Math.floor(sorted.length / 10)]
  const peak = Math.max(...f)
  // a recording with no quiet stretch (a tone, a clip already trimmed) has no dead air to cut
  if (peak < noise * 10 ** (16 / 20)) return { start: 0, end: x.length / RATE }
  const floor = Math.max(peak * 10 ** (-45 / 20), noise * 10 ** (8 / 20))
  const first = Math.max(0, f.findIndex((v) => v > floor))
  let last = f.length - 1
  while (last > 0 && f[last] <= floor) last--
  const dur = x.length / RATE
  return { start: Math.max(0, first / 100 - 0.08), end: Math.min(dur, (last + 1) / 100 + 0.15) }
}

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d

function partsOf(caption: string, at: string | true | undefined, shift: number): { caption: string; parts?: CaptionPart[] } {
  const texts = caption.split(/\s+\|\s+/).map((s) => s.trim()).filter(Boolean)
  if (texts.length < 2) {
    if (typeof at === 'string') die('--at needs a caption in parts, " | " between them')
    return { caption: texts.join(' ') }
  }
  if (typeof at !== 'string') die(`a caption in ${texts.length} parts needs --at with ${texts.length - 1} times`)
  const times = (at as string).split(',').map((t) => round(Number(t) - shift))
  if (times.length !== texts.length - 1 || times.some((t) => !Number.isFinite(t))) die(`--at gives ${times.length} times for ${texts.length - 1} later parts`)
  return { caption: texts.join(' '), parts: texts.map((text, i) => ({ at: i ? times[i - 1] : 0, text })) }
}

function applyFlags(c: EggClip, flags: Flags, shift = 0): void {
  if (flags.loud) c.loud = true
  if (flags['no-loud']) delete c.loud
  if (flags.finale) c.finale = true
  if (flags['no-finale']) delete c.finale
  if (flags.effect === 'none') {
    delete c.effect
    delete c.blowFrom
  } else if (flags.effect) {
    if (flags.effect !== 'blow') die(`--effect ${flags.effect}: the one effect is "blow"`)
    c.effect = 'blow'
  }
  if (typeof flags['blow-from'] === 'string') c.blowFrom = round(Number(flags['blow-from']) - shift)
  if (c.effect === 'blow' && c.blowFrom === undefined) {
    const found = detectBlowFrom(c.envelope)
    if (found === null) die(`no blow found in the envelope (${c.envelope.join(' ')}): pass --blow-from <seconds>`)
    c.blowFrom = found as number
    process.stdout.write(`  the blow starts at ${c.blowFrom}s (found in the envelope)\n`)
  }
}

function add(dir: string, key: Buffer, m: EggManifest, file: string, flags: Flags): void {
  if (!fs.existsSync(file)) die(`no file ${file}`)
  if (typeof flags.caption !== 'string') die('add needs --caption "…"')
  const loud = flags.loud === true
  const kbps = typeof flags.kbps === 'string' ? Number(flags.kbps) : 32
  const src = loudness(file)
  const gain = (loud ? LOUD_LUFS : QUIET_LUFS) - src.lufs
  const { start, end } = trimPoints(decode(file))
  // Opus overshoots a limiter on clipped audio, so the ceiling comes down until the encoded clip's
  // own true peak is at or under −1 dBTP
  let limit = LIMIT_DB
  let opus: Buffer
  let out: { lufs: number; tp: number }
  for (;;) {
    opus = ffmpeg([
      '-ss', String(start), '-to', String(end), '-i', file,
      '-af', `volume=${gain.toFixed(2)}dB,aresample=${RATE * 4},alimiter=limit=${(10 ** (limit / 20)).toFixed(4)}:attack=1:release=60:level=false,aresample=${RATE}`,
      '-ac', '1', '-c:a', 'libopus', '-b:a', `${kbps}k`, '-vbr', 'on', '-application', 'audio', '-map_metadata', '-1', '-f', 'ogg', '-',
    ])
    out = loudness(opus)
    if (out.tp <= TRUE_PEAK || limit < -12) break
    limit -= 0.5
  }
  if (out.tp > TRUE_PEAK) die(`the encoded clip peaks at ${out.tp} dBTP, over ${TRUE_PEAK}`)
  const pcm = decode(opus)
  const env = frames(pcm, ENVELOPE_HZ)
  const peak = Math.max(...env) || 1
  const sealed = seal(opus, key)
  const id = sealedId(sealed)
  const clip: EggClip = {
    id,
    ...partsOf(flags.caption as string, flags.at, start),
    duration: round(pcm.length / RATE),
    envelope: env.map((v) => round(v / peak)),
  }
  const short = (loud ? LOUD_LUFS : QUIET_LUFS) - out.lufs
  if (short > 1) clip.gain = round(Math.min(6, short), 1)
  applyFlags(clip, flags, start)
  m.clips.push(clip)
  const pending = clip.effect === 'blow' && !m.clips.some((c) => c.finale)
  save(dir, key, m, { pendingFinale: pending })
  if (pending) process.stdout.write('  a blow needs its finale right after it: add it next (--finale), or the build refuses the list\n')
  fs.writeFileSync(path.join(dir, `${id}.bin`), sealed)
  process.stdout.write(
    `added #${m.clips.length} ${id}: ${round(src.lufs, 1)} → ${round(out.lufs, 1)} LUFS, true peak ${round(out.tp, 1)} dBTP, ` +
      `limiter ${limit} dB${clip.gain ? `, played +${clip.gain} dB` : ''}, trimmed ${round(start)}s at the start, ${clip.duration}s, ${opus.length} bytes at ${kbps} kbps\n`,
  )
}

function list(m: EggManifest): void {
  if (!m.clips.length) return void process.stdout.write('no recordings: the egg is off\n')
  m.clips.forEach((c, i) => {
    const flags = [c.loud && 'loud', c.gain && `+${c.gain} dB`, c.effect === 'blow' && `blow from ${c.blowFrom}s`, c.finale && 'finale'].filter(Boolean).join(', ')
    process.stdout.write(`${String(i + 1).padStart(2)}  ${c.duration.toFixed(2)}s  ${c.id}${flags ? `  [${flags}]` : ''}\n`)
    if (c.parts) for (const p of c.parts) process.stdout.write(`      @${p.at.toFixed(2)}  ${p.text}\n`)
    else process.stdout.write(`      ${c.caption}\n`)
  })
}

function index(m: EggManifest, n: string | undefined): number {
  const i = Number(n) - 1
  if (!Number.isInteger(i) || i < 0 || i >= m.clips.length) die(`no recording #${n} (there are ${m.clips.length})`)
  return i
}

function main(): void {
  const { pos, flags } = parse(process.argv.slice(2))
  const fixture = flags.fixture === true
  const key = readKey(fixture)
  const dir = dirOf(fixture)
  const m = load(dir, key)
  const [cmd, a, b] = pos
  switch (cmd) {
    case 'list':
      return list(m)
    case 'add':
      return add(dir, key, m, a ?? die('add <file>'), flags)
    case 'remove': {
      const [gone] = m.clips.splice(index(m, a), 1)
      save(dir, key, m)
      return void process.stdout.write(`removed #${a} (${gone.caption.slice(0, 40)})\n`)
    }
    case 'move': {
      const from = index(m, a)
      const to = index(m, b)
      const [c] = m.clips.splice(from, 1)
      m.clips.splice(to, 0, c)
      save(dir, key, m)
      return list(m)
    }
    case 'caption': {
      const c = m.clips[index(m, a)]
      if (!b) die('caption <n> "…"')
      const next = partsOf(b, flags.at, 0)
      c.caption = next.caption
      if (next.parts) c.parts = next.parts
      else delete c.parts
      save(dir, key, m)
      return list(m)
    }
    case 'flags': {
      applyFlags(m.clips[index(m, a)], flags)
      save(dir, key, m)
      return list(m)
    }
    default:
      die('usage: npm run egg -- list | add <file> --caption "…" [--loud] [--effect blow --blow-from 1.3] [--finale] | remove <n> | move <n> <m> | caption <n> "…" | flags <n> …')
  }
}

main()
