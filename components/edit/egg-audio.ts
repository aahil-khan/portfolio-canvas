/**
 * What `npm run egg -- add` does with ffmpeg, done in the browser before the upload, because
 * Vercel's functions have no ffmpeg: decode the file (any format the browser plays), trim dead
 * air, level it (−20 LUFS, or −11 for a loud one) through a true-peak limiter, encode it to Ogg
 * Opus at 32 kbps (WebCodecs, then `muxOggOpus`), decode what was encoded and measure it again,
 * bringing the ceiling down until the encoded clip peaks at or under −1 dBTP, exactly as the
 * script's loop does. The trim, the envelope, the make-up gain and every level are the script's
 * own (`lib/lab/egg/ops.ts`); the measuring is `lib/edit/egg-level.ts`, which a test holds to
 * ffmpeg's.
 *
 * A browser with no Opus encoder (WebCodecs) gets a 24 kHz 16-bit WAV instead, levelled the same
 * way: about 48 KB a second, so a minute is under the 5 MB limit. The server takes either.
 *
 * Nothing here leaves the page but the bytes and the numbers `prepare` returns.
 */
import { muxOggOpus, wavPcm16 } from '@/lib/edit/egg-file'
import { cut, integratedLufs, limit, truePeakDb } from '@/lib/edit/egg-level'
import { LIMIT_DB, LIMIT_FLOOR_DB, OPUS_KBPS, RATE, TRUE_PEAK, envelopeOf, makeupGain, round, targetLufs, trimPoints } from '@/lib/lab/egg/ops'

/** A source file larger than this is not a phone recording of a few seconds. */
export const MAX_SOURCE = 50 * 1024 * 1024
export const MAX_SECONDS = 60
const WAV_RATE = 24000

export type Step = 'decode' | 'level' | 'encode'

export interface Prepared {
  bytes: Uint8Array
  kind: 'ogg' | 'wav'
  duration: number
  envelope: number[]
  gain?: number
  /** For the panel to show what happened, as the script prints it. */
  report: { fromLufs: number; toLufs: number; truePeak: number; ceiling: number; trimmed: number; bytes: number }
}

export class PrepareError extends Error {
  readonly code: 'tooBig' | 'undecodable' | 'silent' | 'tooLong' | 'peak'
  constructor(code: PrepareError['code']) {
    super(code)
    this.code = code
  }
}

/** Mono samples at 48 kHz, whatever the file's rate and channels. */
async function decode(bytes: ArrayBuffer): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, 1, RATE)
  const ab = await ctx.decodeAudioData(bytes)
  const out = new Float32Array(ab.length)
  for (let ch = 0; ch < ab.numberOfChannels; ch++) {
    const d = ab.getChannelData(ch)
    for (let i = 0; i < d.length; i++) out[i] += d[i] / ab.numberOfChannels
  }
  return out
}

const OPUS_CONFIG = {
  codec: 'opus',
  sampleRate: RATE,
  numberOfChannels: 1,
  bitrate: OPUS_KBPS * 1000,
  bitrateMode: 'variable',
  opus: { application: 'audio', frameDuration: 20000 },
} as AudioEncoderConfig

export async function canEncodeOpus(): Promise<boolean> {
  try {
    return typeof AudioEncoder !== 'undefined' && !!(await AudioEncoder.isConfigSupported(OPUS_CONFIG)).supported
  } catch {
    return false
  }
}

/** Ogg Opus, mono, 32 kbps VBR, the script's settings. */
async function encodeOpus(x: Float32Array): Promise<Uint8Array> {
  const packets: { data: Uint8Array; samples: number }[] = []
  // libopus's look-ahead at 48 kHz; the encoder's own header says, when it gives one
  let preSkip = 312
  let failed: unknown = null
  const enc = new AudioEncoder({
    output(chunk, meta) {
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      packets.push({ data, samples: Math.round(((chunk.duration ?? 20000) * RATE) / 1e6) })
      const d = meta?.decoderConfig?.description
      if (d) {
        const h = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d as ArrayBuffer)
        if (h.length >= 12 && String.fromCharCode(...h.subarray(0, 8)) === 'OpusHead') preSkip = h[10] | (h[11] << 8)
      }
    },
    error(e) {
      failed = e
    },
  })
  enc.configure(OPUS_CONFIG)
  // the look-ahead and the last frame padded out with silence, so every real sample is encoded;
  // the last page's granule then cuts playback at exactly x.length
  const padded = new Float32Array(x.length + 312 + 960)
  padded.set(x)
  for (let s = 0; s < padded.length; s += RATE) {
    const part = padded.slice(s, Math.min(padded.length, s + RATE))
    enc.encode(new AudioData({ format: 'f32', sampleRate: RATE, numberOfChannels: 1, numberOfFrames: part.length, timestamp: Math.round((s * 1e6) / RATE), data: part }))
  }
  await enc.flush()
  enc.close()
  if (failed) throw failed
  return muxOggOpus(packets, preSkip, x.length)
}

/** 24 kHz 16-bit WAV, for a browser with no Opus encoder. */
async function encodeWav(x: Float32Array): Promise<Uint8Array> {
  const ctx = new OfflineAudioContext(1, Math.ceil((x.length * WAV_RATE) / RATE), WAV_RATE)
  const buf = ctx.createBuffer(1, x.length, RATE)
  buf.copyToChannel(x as Float32Array<ArrayBuffer>, 0)
  const src = ctx.createBufferSource()
  src.buffer = buf
  src.connect(ctx.destination)
  src.start()
  return wavPcm16((await ctx.startRendering()).getChannelData(0), WAV_RATE)
}

export async function prepare(file: File, loud: boolean, onStep: (s: Step) => void): Promise<Prepared> {
  if (file.size > MAX_SOURCE) throw new PrepareError('tooBig')
  onStep('decode')
  let x: Float32Array
  try {
    x = await decode(await file.arrayBuffer())
  } catch {
    throw new PrepareError('undecodable')
  }
  const fromLufs = integratedLufs(x)
  if (!Number.isFinite(fromLufs)) throw new PrepareError('silent')
  const { start, end } = trimPoints(x)
  const y = cut(x, start, end)
  if (y.length / RATE > MAX_SECONDS) throw new PrepareError('tooLong')

  onStep('level')
  const target = targetLufs(loud)
  const opus = await canEncodeOpus()
  let ceiling = LIMIT_DB
  for (;;) {
    const levelled = limit(y, target - fromLufs, ceiling)
    if (ceiling === LIMIT_DB) onStep('encode')
    const bytes = opus ? await encodeOpus(levelled) : await encodeWav(levelled)
    // measure what will play: the encoded clip decoded again, as the script measures it
    let heard = levelled
    try {
      heard = await decode(bytes.slice().buffer)
    } catch {
      // a browser that cannot decode what it encoded: the levelled samples are the nearest measure
    }
    const tp = truePeakDb(heard)
    if (tp <= TRUE_PEAK || ceiling < LIMIT_FLOOR_DB) {
      if (tp > TRUE_PEAK) throw new PrepareError('peak')
      const toLufs = integratedLufs(heard)
      const duration = round(opus ? levelled.length / RATE : heard.length / RATE)
      return {
        bytes,
        kind: opus ? 'ogg' : 'wav',
        duration,
        envelope: envelopeOf(heard),
        gain: makeupGain(target, toLufs),
        report: { fromLufs: round(fromLufs, 1), toLufs: round(toLufs, 1), truePeak: round(tp, 1), ceiling, trimmed: round(start), bytes: bytes.length },
      }
    }
    ceiling -= 0.5
  }
}
