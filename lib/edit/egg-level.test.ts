import { test } from 'node:test'
import assert from 'node:assert/strict'

import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { cut, integratedLufs, limit, truePeakDb } from './egg-level.ts'

const RATE = 48000
const sine = (amp: number, hz: number, secs: number, phase = 0) => Float32Array.from({ length: Math.round(secs * RATE) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / RATE + phase))
const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)

test('loudness follows BS.1770: a 997 Hz sine at full scale is −3.01 LUFS, and 20 dB down is 20 LU down', () => {
  assert.ok(Math.abs(integratedLufs(sine(1, 997, 3)) - -3.01) < 0.05, String(integratedLufs(sine(1, 997, 3))))
  assert.ok(Math.abs(integratedLufs(sine(0.1, 997, 3)) - -23.01) < 0.05)
})

test('loudness gates out silence: a tone with silence after it reads as the tone', () => {
  const x = new Float32Array(RATE * 6)
  x.set(sine(0.1, 997, 3))
  // the blocks that straddle the end pass the relative gate too, so a little under the tone alone
  assert.ok(Math.abs(integratedLufs(x) - -23.01) < 0.5, String(integratedLufs(x)))
  assert.equal(integratedLufs(new Float32Array(RATE * 2)), -Infinity)
  assert.equal(integratedLufs(new Float32Array(100)), -Infinity)
})

test('true peak finds the peak between samples: a quarter-rate sine sampled at 45° peaks 3 dB over its samples', () => {
  const x = sine(0.5, RATE / 4, 0.1, Math.PI / 4)
  const samplePeak = 20 * Math.log10(peak(x))
  const tp = truePeakDb(x)
  assert.ok(samplePeak < -8.9, String(samplePeak))
  assert.ok(Math.abs(tp - 20 * Math.log10(0.5)) < 0.3, String(tp))
  assert.equal(truePeakDb(new Float32Array(10)), -Infinity)
})

test('the limiter holds every sample under its ceiling, and leaves a quiet signal as the plain gain', () => {
  const loud = sine(0.9, 440, 1)
  const out = limit(loud, 6, -1.5)
  assert.ok(20 * Math.log10(peak(out)) <= -1.5 + 1e-6)
  // a burst: the gain comes down before it, not after
  const burst = new Float32Array(RATE)
  burst.set(sine(0.05, 440, 0.4))
  burst.set(sine(1, 440, 0.1), RATE / 2)
  assert.ok(20 * Math.log10(peak(limit(burst, 3, -1))) <= -1 + 1e-6)
  const quiet = sine(0.1, 440, 0.5)
  const q = limit(quiet, 6, -1)
  for (let i = 0; i < q.length; i += 997) assert.ok(Math.abs(q[i] - quiet[i] * 10 ** (6 / 20)) < 1e-6)
})

test('cut takes seconds', () => {
  assert.equal(cut(new Float32Array(RATE), 0.25, 0.5).length, RATE / 4)
  assert.equal(cut(new Float32Array(RATE), -1, 9).length, RATE)
})

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0

test('loudness and true peak agree with ffmpeg’s ebur128, which `npm run egg` levels by, to 0.1', { skip: !hasFfmpeg && 'no ffmpeg here' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'egg-level-'))
  try {
    for (const [name, src] of [
      ['pink', 'anoisesrc=d=4:c=pink:r=48000:a=0.3:seed=7'],
      ['speechy', 'sine=f=220:d=3:r=48000,volume=0.4,tremolo=f=3:d=0.9'],
      ['hot', 'anoisesrc=d=2:c=white:r=48000:a=0.9:seed=7'],
    ]) {
      const f = path.join(dir, `${name}.wav`)
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', src, '-ac', '1', '-c:a', 'pcm_f32le', f])
      const err = spawnSync('ffmpeg', ['-nostats', '-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-']).stderr.toString()
      const sum = err.slice(err.lastIndexOf('Summary'))
      const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(sum)?.[1])
      const tp = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(sum)?.[1])
      const b = fs.readFileSync(f)
      // pcm_f32le WAV from ffmpeg: the samples follow the 'data' chunk header
      const at = b.indexOf('data') + 8
      const x = new Float32Array(b.buffer.slice(b.byteOffset + at, b.byteOffset + b.length - ((b.length - at) % 4)))
      assert.ok(Math.abs(integratedLufs(x) - lufs) <= 0.1, `${name}: ${integratedLufs(x)} vs ${lufs}`)
      assert.ok(Math.abs(truePeakDb(x) - tp) <= 0.1, `${name}: ${truePeakDb(x)} vs ${tp}`)
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
