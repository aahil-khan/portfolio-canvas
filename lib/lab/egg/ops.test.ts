import { test } from 'node:test'
import assert from 'node:assert/strict'

import type { EggClip } from './manifest.ts'
import { applyFlags, envelopeOf, makeupGain, moveClip, orphans, splitCaption, trimPoints } from './ops.ts'

const RATE = 48000
const clip = (over: Partial<EggClip> = {}): EggClip => ({ id: 'a'.repeat(32), caption: 'x', duration: 1, envelope: [0, 1, 0], ...over })

test('trimPoints cuts dead air at the ends and keeps a pad either side', () => {
  const x = new Float32Array(RATE * 3)
  for (let i = 0; i < x.length; i++) x[i] = (Math.random() - 0.5) * 0.0005
  for (let i = RATE; i < RATE * 2; i++) x[i] = 0.3 * Math.sin((2 * Math.PI * 300 * i) / RATE)
  const { start, end } = trimPoints(x)
  assert.ok(Math.abs(start - 0.92) < 0.02, String(start))
  assert.ok(Math.abs(end - 2.15) < 0.02, String(end))
  // a tone with no quiet stretch is left whole
  assert.deepEqual(trimPoints(Float32Array.from({ length: RATE }, (_, i) => Math.sin(i / 10))), { start: 0, end: 1 })
})

test('envelopeOf is 25 levels a second, 0–1 of the clip’s own peak', () => {
  const x = Float32Array.from({ length: RATE }, (_, i) => (i < RATE / 2 ? 0.1 : 0.4) * Math.sin(i / 5))
  const e = envelopeOf(x)
  assert.equal(e.length, 25)
  assert.equal(Math.max(...e), 1)
  assert.ok(e[0] > 0.2 && e[0] < 0.3)
})

test('makeupGain only past 1 LU short, at most 6 dB', () => {
  assert.equal(makeupGain(-11, -11.5), undefined)
  assert.equal(makeupGain(-11, -14.4), 3.4)
  assert.equal(makeupGain(-11, -30), 6)
})

test('splitCaption reads " | " parts with their times, shifted by the trim', () => {
  assert.deepEqual(splitCaption('Just one', undefined), { caption: 'Just one' })
  assert.deepEqual(splitCaption('One | two', [1.5], 0.5), { caption: 'One two', parts: [{ at: 0, text: 'One' }, { at: 1, text: 'two' }] })
  assert.ok('error' in splitCaption('One | two', undefined))
  assert.ok('error' in splitCaption('One', [1]))
  assert.ok('error' in splitCaption('One | two | three', [1]))
})

test('applyFlags sets and clears each flag, and finds a blow’s start in its envelope', () => {
  const c = clip()
  applyFlags(c, { loud: true, finale: true })
  assert.equal(c.loud, true)
  assert.equal(c.finale, true)
  applyFlags(c, { loud: false, finale: false })
  assert.equal(c.loud, undefined)
  assert.equal(c.finale, undefined)
  const blow = clip({ duration: 3, envelope: [...new Array(30).fill(0.05), ...new Array(30).fill(0.9), 0.1] })
  const r = applyFlags(blow, { effect: 'blow' })
  assert.deepEqual(r, { found: 1.2 })
  assert.equal(blow.blowFrom, 1.2)
  applyFlags(blow, { effect: 'none' })
  assert.equal(blow.effect, undefined)
  assert.equal(blow.blowFrom, undefined)
  assert.ok('error' in applyFlags(clip({ envelope: new Array(40).fill(0.5) }), { effect: 'blow' }))
  assert.equal(applyFlags(clip(), { effect: 'blow', blowFrom: 0.4 }) && clip().blowFrom, undefined)
})

test('orphans are the sealed clips no row names; the manifest and other files are never among them', () => {
  const a = 'a'.repeat(32)
  const b = 'b'.repeat(32)
  assert.deepEqual(orphans([`${a}.bin`, `${b}.bin`, 'manifest.bin', 'notes.txt', '../x.bin'], { v: 1, clips: [clip({ id: a })] }), [`${b}.bin`])
})

test('moveClip moves in place', () => {
  const m = { v: 1 as const, clips: ['1', '2', '3'].map((n) => clip({ id: n.repeat(32) })) }
  moveClip(m, 0, 2)
  assert.deepEqual(m.clips.map((c) => c.id[0]), ['2', '3', '1'])
})
