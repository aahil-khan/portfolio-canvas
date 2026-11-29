import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

import { audioAllowed, manifestAllowed, parseRange } from './gate.ts'
import { captionAt, detectBlowFrom, finaleIndex, levelAt, playableIndex, validateEggManifest, type EggClip, type EggManifest } from './manifest.ts'
import { open, parseKey, seal, sealedId } from './seal.ts'

const id = (n: number) => n.toString(16).padStart(32, '0')
const clip = (n: number, extra: Partial<EggClip> = {}): EggClip => ({ id: id(n), caption: `Clip ${n}`, duration: 3, envelope: [0, 0.5, 1, 0.5], ...extra })
const list = (...clips: EggClip[]): EggManifest => ({ v: 1, clips })
const issues = (m: unknown, o?: { pendingFinale?: boolean }) => validateEggManifest(m, o).map((i) => `${i.at} ${i.message}`)

test('a plain list is valid, and so is an empty one', () => {
  assert.deepEqual(issues(list(clip(1), clip(2), clip(3))), [])
  assert.deepEqual(issues(list()), [])
})

test('the blow and the finale: at most one blow, the finale right after it, both in range', () => {
  assert.deepEqual(issues(list(clip(1), clip(2, { effect: 'blow', blowFrom: 1.2 }), clip(3, { finale: true }))), [])
  // two blows
  assert.ok(issues(list(clip(1, { effect: 'blow', blowFrom: 1 }), clip(2, { finale: true }), clip(3, { effect: 'blow', blowFrom: 1 }), clip(4))).some((s) => /2 blow clips/.test(s)))
  // a finale not right after the blow
  assert.ok(issues(list(clip(1, { effect: 'blow', blowFrom: 1 }), clip(2), clip(3, { finale: true }))).some((s) => /right after the blow/.test(s)))
  // a finale with no blow
  assert.ok(issues(list(clip(1), clip(2, { finale: true }))).some((s) => /right after the blow/.test(s)))
  // a blow with no finale, unless `npm run egg -- add` is between the two
  const pending = list(clip(1), clip(2, { effect: 'blow', blowFrom: 1 }))
  assert.ok(issues(pending).some((s) => /no finale/.test(s)))
  assert.deepEqual(issues(pending, { pendingFinale: true }), [])
  // blowFrom out of range, or on a clip that does not blow
  assert.ok(issues(list(clip(1, { effect: 'blow', blowFrom: 2.9 }), clip(2, { finale: true }))).some((s) => /blowFrom is 2.9, outside/.test(s)))
  assert.ok(issues(list(clip(1, { blowFrom: 1 }))).some((s) => /without effect "blow"/.test(s)))
  assert.ok(issues(list(clip(1, { effect: 'blow' }), clip(2, { finale: true }))).some((s) => /blowFrom is missing/.test(s)))
  assert.ok(issues(list(clip(1, { effect: 'gust' as 'blow' }))).some((s) => /the one effect/.test(s)))
})

test('ids, captions, parts and levels', () => {
  const bad = issues(
    list(
      clip(1, { id: 'rec-12' }),
      clip(2, { id: id(2) }),
      clip(3, { id: id(2) }),
      clip(4, { caption: '' }),
      clip(5, { caption: 'x'.repeat(161) }),
      clip(6, { parts: [{ at: 0.5, text: 'late start' }] }),
      clip(7, { parts: [{ at: 0, text: 'a' }, { at: 4, text: 'after the end' }] }),
      clip(8, { envelope: [0, 2] }),
      clip(9, { gain: 9 }),
    ),
  )
  for (const want of ['clips[0].id', 'clips[2].id', 'clips[3].caption', 'clips[4].caption', 'clips[5].parts[0]', 'clips[6].parts[1]', 'clips[7].envelope', 'clips[8].gain'])
    assert.ok(bad.some((b) => b.startsWith(want)), `expected an issue at ${want}; got ${bad.join(' | ')}`)
  // a long caption is fine in parts
  assert.deepEqual(issues(list(clip(1, { caption: 'x'.repeat(300), parts: [{ at: 0, text: 'one' }, { at: 1.5, text: 'two' }] }))), [])
  assert.ok(issues({ v: 2, clips: [] }).some((s) => s.startsWith('manifest.v')))
  assert.ok(issues(null).length)
})

test('a press never plays the finale: that is the lone button', () => {
  const clips = [clip(1), clip(2, { effect: 'blow', blowFrom: 1 }), clip(3, { finale: true })]
  assert.equal(playableIndex(0, clips), 0)
  assert.equal(playableIndex(1, clips), 1)
  assert.equal(playableIndex(2, clips), 1)
  assert.equal(playableIndex(3, clips), 0)
  assert.equal(finaleIndex(clips), 2)
  // without flags it plays straight through and wraps
  const plain = [clip(1), clip(2), clip(3)]
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => playableIndex(i, plain)), [0, 1, 2, 0, 1])
})

test('captions follow along; levels interpolate', () => {
  const c = clip(7, { parts: [{ at: 0, text: 'one' }, { at: 4.66, text: 'two' }, { at: 7.62, text: 'three' }], duration: 15 })
  assert.equal(captionAt(c, 0), 'one')
  assert.equal(captionAt(c, 4.7), 'two')
  assert.equal(captionAt(c, 14), 'three')
  assert.equal(captionAt(clip(1), 2), 'Clip 1')
  const e = clip(1, { envelope: [0, 1] })
  assert.equal(levelAt(e, 0.02), 0.5)
  assert.equal(levelAt(e, 5), 0)
})

test('the blow is found in an envelope like recording 12: a quiet inhale, a pause, then the gust', () => {
  const hz = 25
  const inhale = Array.from({ length: 22 }, (_, i) => 0.03 + 0.08 * Math.sin((i / 22) * Math.PI))
  const pause = Array(7).fill(0.01)
  const gust = [1, 0.89, 0.49, 0.19, 0.38, 0.32, 0.34, 0.39, 0.36, 0.35, 0.32, 0.4, 0.36]
  assert.equal(detectBlowFrom([0, 0, ...inhale, ...pause, ...gust], hz), (2 + 22 + 7) / hz)
  assert.equal(detectBlowFrom(Array(60).fill(0.4), hz), null)
})

test('sealing: the file opens with its key only, and its id is its own hash', () => {
  const key = parseKey(Buffer.alloc(32, 7).toString('base64'))!
  const other = parseKey(Buffer.alloc(32, 8).toString('base64'))!
  const plain = Buffer.from('his voice')
  const sealed = seal(plain, key)
  assert.ok(!sealed.includes(plain))
  assert.deepEqual(open(sealed, key), plain)
  assert.throws(() => open(sealed, other))
  assert.throws(() => open(Buffer.from('nope'), key))
  assert.match(sealedId(sealed), /^[0-9a-f]{32}$/)
  assert.notEqual(sealedId(seal(plain, key)), sealedId(sealed), 'a fresh IV each time')
  assert.equal(parseKey(''), null)
  assert.equal(parseKey(Buffer.alloc(16).toString('base64')), null)
})

test('the committed fixture opens with its test key and is a valid list of 13', () => {
  const dir = path.join(import.meta.dirname, '../../../content/lab/fixture/egg')
  const key = parseKey(fs.readFileSync(path.join(dir, 'fixture-key.txt'), 'utf8'))!
  const m = JSON.parse(open(fs.readFileSync(path.join(dir, 'manifest.bin')), key).toString('utf8')) as EggManifest
  assert.deepEqual(issues(m), [])
  assert.equal(m.clips.length, 13)
  for (const c of m.clips) assert.ok(fs.existsSync(path.join(dir, `${c.id}.bin`)), `no file for ${c.id}`)
})

const H = (h: Record<string, string>) => ({ get: (k: string) => h[k.toLowerCase()] ?? null })

test('the manifest answers only a same-origin POST', () => {
  const host = { host: 'aahil.dev' }
  assert.equal(manifestAllowed('POST', H({ ...host, origin: 'https://aahil.dev' })), true)
  assert.equal(manifestAllowed('GET', H({ ...host, origin: 'https://aahil.dev' })), false)
  assert.equal(manifestAllowed('POST', H({ ...host, origin: 'https://evil.example' })), false)
  assert.equal(manifestAllowed('POST', H(host)), false)
  assert.equal(manifestAllowed('POST', H({ host: 'x.vercel.app', 'x-forwarded-host': 'aahil.dev', origin: 'https://aahil.dev' })), true)
})

test('a clip answers an <audio> element, not a tab or another site', () => {
  const host = { host: 'aahil.dev' }
  assert.equal(audioAllowed(H({ ...host, 'sec-fetch-dest': 'audio', 'sec-fetch-site': 'same-origin' })), true)
  assert.equal(audioAllowed(H({ ...host, 'sec-fetch-dest': 'empty', 'sec-fetch-site': 'same-origin' })), true)
  assert.equal(audioAllowed(H({ ...host, 'sec-fetch-dest': 'document', 'sec-fetch-site': 'none' })), false)
  assert.equal(audioAllowed(H({ ...host, 'sec-fetch-dest': 'audio', 'sec-fetch-site': 'cross-site' })), false)
  assert.equal(audioAllowed(H({ ...host, referer: 'https://aahil.dev/lab' })), true)
  assert.equal(audioAllowed(H({ ...host, referer: 'https://evil.example/' })), false)
  assert.equal(audioAllowed(H(host)), false)
})

test('ranges', () => {
  assert.equal(parseRange(null, 100), null)
  assert.deepEqual(parseRange('bytes=0-1', 100), { start: 0, end: 1 })
  assert.deepEqual(parseRange('bytes=10-', 100), { start: 10, end: 99 })
  assert.deepEqual(parseRange('bytes=-10', 100), { start: 90, end: 99 })
  assert.deepEqual(parseRange('bytes=50-500', 100), { start: 50, end: 99 })
  assert.equal(parseRange('bytes=200-', 100), 'bad')
  assert.equal(parseRange('bytes=0-1,5-6', 100), 'bad')
})

test('a clip is served with its own type: Ogg from npm run egg, WAV, MP3 or M4A from /edit', async () => {
  const { audioType } = await import('./store.ts')
  const b = (s: string, ...pre: number[]) => Uint8Array.from([...pre, ...[...s].map((c) => c.charCodeAt(0))])
  assert.equal(audioType(b('OggS')), 'audio/ogg')
  assert.equal(audioType(b('RIFF\0\0\0\0WAVEfmt ')), 'audio/wav')
  assert.equal(audioType(b('ID3\x04')), 'audio/mpeg')
  assert.equal(audioType(Uint8Array.from([0xff, 0xfb, 0x90, 0x64])), 'audio/mpeg')
  assert.equal(audioType(b('\0\0\0\x20ftypM4A ')), 'audio/mp4')
})
