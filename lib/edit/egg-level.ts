/**
 * The levelling `npm run egg` does with ffmpeg, done in the browser for the egg panel, since
 * Vercel's functions have no ffmpeg: integrated loudness (ITU-R BS.1770-4 / EBU R128, as ffmpeg's
 * `ebur128`), true peak (4× oversampled, as `ebur128=peak=true`), and a peak limiter (as
 * `alimiter`: a gain and a ceiling, never a compressor, so a loud recording keeps its distortion).
 *
 * Every function takes mono samples at 48 kHz (`RATE`), which is what the panel decodes to.
 * Plain TypeScript with no imports beyond the shared constants, so Node's tests hold it.
 */
import { RATE } from '../lab/egg/ops.ts'

const db = (x: number) => 20 * Math.log10(x)
export const fromDb = (d: number) => 10 ** (d / 20)

/** One biquad, direct form I, run over `x` into a new array. */
function biquad(x: Float32Array, b: readonly number[], a: readonly number[]): Float32Array {
  const y = new Float32Array(x.length)
  let x1 = 0
  let x2 = 0
  let y1 = 0
  let y2 = 0
  for (let i = 0; i < x.length; i++) {
    const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2
    x2 = x1
    x1 = x[i]
    y2 = y1
    y1 = v
    y[i] = v
  }
  return y
}

/** BS.1770's K-weighting at 48 kHz: the head's shelf, then the RLB high-pass. */
export function kWeight(x: Float32Array): Float32Array {
  const shelf = biquad(x, [1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585])
  return biquad(shelf, [1, -2, 1], [1, -1.99004745483398, 0.99007225036621])
}

/**
 * Integrated loudness, LUFS: 400 ms blocks every 100 ms, gated at −70 LUFS and then 10 LU under
 * the mean of what passed. −Infinity for silence or anything shorter than one block.
 */
export function integratedLufs(x: Float32Array, rate = RATE): number {
  const k = kWeight(x)
  const block = Math.round(0.4 * rate)
  const hop = Math.round(0.1 * rate)
  const z: number[] = []
  for (let s = 0; s + block <= k.length; s += hop) {
    let sum = 0
    for (let i = s; i < s + block; i++) sum += k[i] * k[i]
    z.push(sum / block)
  }
  const lufs = (ms: number) => -0.691 + 10 * Math.log10(ms)
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
  const abs = z.filter((v) => lufs(v) > -70)
  if (!abs.length) return -Infinity
  const rel = lufs(mean(abs)) - 10
  const gated = abs.filter((v) => lufs(v) > rel)
  return gated.length ? lufs(mean(gated)) : -Infinity
}

/** The 4× interpolator: a Hann-windowed sinc, 24 taps a phase, which lands within 0.1 dB of ffmpeg's `ebur128` on noise at full scale (the test holds it). */
const TAPS = 24
const PHASES = 4
const FIR: Float32Array[] = Array.from({ length: PHASES }, (_, p) => {
  const h = new Float32Array(TAPS)
  for (let t = 0; t < TAPS; t++) {
    // the position of tap t, in input samples, relative to the output point
    const n = t - TAPS / 2 + 1 - p / PHASES
    const sinc = n === 0 ? 1 : Math.sin(Math.PI * n) / (Math.PI * n)
    const w = 0.5 * (1 + Math.cos((Math.PI * n) / (TAPS / 2 + 1)))
    h[t] = sinc * w
  }
  const sum = h.reduce((a, b) => a + b, 0)
  return h.map((v) => v / sum)
})

/** True peak, dBTP: the largest sample of the signal upsampled 4×. −Infinity for silence. */
export function truePeakDb(x: Float32Array): number {
  let peak = 0
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i])
    if (a > peak) peak = a
    for (let p = 1; p < PHASES; p++) {
      const h = FIR[p]
      let v = 0
      for (let t = 0; t < TAPS; t++) {
        const j = i + t - TAPS / 2 + 1
        if (j >= 0 && j < x.length) v += h[t] * x[j]
      }
      const av = Math.abs(v)
      if (av > peak) peak = av
    }
  }
  return peak ? db(peak) : -Infinity
}

/**
 * `x` times `gainDb`, with every sample held under `ceilingDb`: the gain each sample needs, its
 * minimum over ±1 ms (the attack, ffmpeg's `attack=1`), smoothed over the same window so it never
 * steps, then let back up no faster than a 60 ms release. Offline, so the look-ahead is free.
 */
export function limit(x: Float32Array, gainDb: number, ceilingDb: number, rate = RATE): Float32Array {
  const g = fromDb(gainDb)
  const ceil = fromDb(ceilingDb)
  const n = x.length
  const need = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const a = Math.abs(x[i] * g)
    need[i] = a > ceil ? ceil / a : 1
  }
  const w = Math.max(1, Math.round(0.001 * rate))
  // the minimum over [i − w, i + w], with a monotonic queue
  const lo = new Float32Array(n)
  const q = new Int32Array(n)
  let head = 0
  let tail = 0
  let next = 0
  for (let i = 0; i < n; i++) {
    while (next < n && next <= i + w) {
      while (tail > head && need[q[tail - 1]] >= need[next]) tail--
      q[tail++] = next++
    }
    while (q[head] < i - w) head++
    lo[i] = need[q[head]]
  }
  // the mean of that over the same window: at a peak every value it averages is already under
  // what the peak needs, so the ceiling holds, and the gain ramps over 2 ms instead of stepping
  const out = new Float32Array(n)
  let acc = 0
  for (let i = 0; i < Math.min(n, w); i++) acc += lo[i]
  const release = 1 - Math.exp(-1 / (0.06 * rate))
  let prev = 1
  for (let i = 0; i < n; i++) {
    if (i + w < n) acc += lo[i + w]
    if (i - w - 1 >= 0) acc -= lo[i - w - 1]
    const span = Math.min(n - 1, i + w) - Math.max(0, i - w) + 1
    const smooth = acc / span
    // down at once, up by the release
    const gain = smooth < prev ? smooth : Math.min(smooth, prev + (1 - prev) * release)
    prev = gain
    out[i] = x[i] * g * gain
  }
  return out
}

/** Samples `start`–`end` seconds of `x`. */
export const cut = (x: Float32Array, start: number, end: number, rate = RATE) => x.slice(Math.max(0, Math.round(start * rate)), Math.min(x.length, Math.round(end * rate)))
