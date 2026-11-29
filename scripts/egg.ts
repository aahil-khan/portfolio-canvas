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

import { validateEggManifest, type EggClip, type EggManifest } from '../lib/lab/egg/manifest.ts'
import {
  LIMIT_DB,
  LIMIT_FLOOR_DB,
  OPUS_KBPS,
  RATE,
  TRUE_PEAK,
  applyFlags as applyFlagEdit,
  envelopeOf,
  makeupGain,
  moveClip,
  orphans,
  round,
  splitCaption,
  targetLufs,
  trimPoints,
  type FlagEdit,
} from '../lib/lab/egg/ops.ts'
import { open, parseKey, seal, sealedId } from '../lib/lab/egg/seal.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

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
  for (const f of orphans(fs.readdirSync(dir), m)) fs.unlinkSync(path.join(dir, f))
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

function partsOf(caption: string, at: string | true | undefined, shift: number) {
  const r = splitCaption(caption, typeof at === 'string' ? at.split(',').map(Number) : undefined, shift)
  return 'error' in r ? die(r.error) : r
}

function applyFlags(c: EggClip, flags: Flags, shift = 0): void {
  const edit: FlagEdit = {}
  if (flags.loud) edit.loud = true
  if (flags['no-loud']) edit.loud = false
  if (flags.finale) edit.finale = true
  if (flags['no-finale']) edit.finale = false
  if (flags.effect === 'none' || flags.effect === 'blow') edit.effect = flags.effect
  else if (flags.effect) die(`--effect ${flags.effect}: the one effect is "blow"`)
  if (typeof flags['blow-from'] === 'string') edit.blowFrom = Number(flags['blow-from'])
  const r = applyFlagEdit(c, edit, shift)
  if ('error' in r) die(`${r.error} (pass --blow-from <seconds>)`)
  else if (r.found !== undefined) process.stdout.write(`  the blow starts at ${r.found}s (found in the envelope)\n`)
}

function add(dir: string, key: Buffer, m: EggManifest, file: string, flags: Flags): void {
  if (!fs.existsSync(file)) die(`no file ${file}`)
  if (typeof flags.caption !== 'string') die('add needs --caption "…"')
  const loud = flags.loud === true
  const kbps = typeof flags.kbps === 'string' ? Number(flags.kbps) : OPUS_KBPS
  const src = loudness(file)
  const gain = targetLufs(loud) - src.lufs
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
    if (out.tp <= TRUE_PEAK || limit < LIMIT_FLOOR_DB) break
    limit -= 0.5
  }
  if (out.tp > TRUE_PEAK) die(`the encoded clip peaks at ${out.tp} dBTP, over ${TRUE_PEAK}`)
  const pcm = decode(opus)
  const sealed = seal(opus, key)
  const id = sealedId(sealed)
  const clip: EggClip = {
    id,
    ...partsOf(flags.caption as string, flags.at, start),
    duration: round(pcm.length / RATE),
    envelope: envelopeOf(pcm),
  }
  const gain2 = makeupGain(targetLufs(loud), out.lufs)
  if (gain2 !== undefined) clip.gain = gain2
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
      moveClip(m, index(m, a), index(m, b))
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
