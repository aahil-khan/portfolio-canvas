import { test } from 'node:test'
import assert from 'node:assert/strict'

import { sniff } from './sniff.ts'

const bytes = (...xs: (number | string)[]) =>
  Uint8Array.from(xs.flatMap((x) => (typeof x === 'string' ? [...x].map((c) => c.charCodeAt(0)) : [x])))

test('sniff recognises the four accepted types by their magic bytes', () => {
  assert.equal(sniff(bytes(0x89, 'PNG\r\n', 0x1a, '\n', 0, 0)), 'png')
  assert.equal(sniff(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0)), 'jpeg')
  assert.equal(sniff(bytes('RIFF', 0, 0, 0, 0, 'WEBPVP8 ')), 'webp')
  assert.equal(sniff(bytes('%PDF-1.7\n')), 'pdf')
})

test('sniff refuses SVG, HTML and a RIFF that is neither WebP nor WAVE', () => {
  assert.equal(sniff(bytes('<svg xmlns="http://www.w3.org/2000/svg">')), null)
  assert.equal(sniff(bytes('<!doctype html><script>')), null)
  assert.equal(sniff(bytes('RIFF', 0, 0, 0, 0, 'AVI LIST')), null)
  assert.equal(sniff(bytes()), null)
})

// ---------- audio, for the name's easter egg ----------

const pad = (n: number) => new Array(n).fill(0)
const WAV = bytes('RIFF', 36, 0, 0, 0, 'WAVE', 'fmt ', 16, 0, 0, 0, 1, 0, 1, 0)
/** An Ogg page header with one segment, then the Opus identification header. */
const OPUS = bytes('OggS', 0, 2, ...pad(20), 1, 19, 'OpusHead', 1, 1)
const MP3_ID3 = bytes('ID3', 4, 0, 0, 0, 0, 0, 0)
/** MPEG-1 Layer III, 128 kbps, 44.1 kHz. */
const MP3_FRAME = bytes(0xff, 0xfb, 0x90, 0x64, 0, 0)
const M4A = bytes(0, 0, 0, 0x20, 'ftyp', 'M4A ', 0, 0, 0, 0)
const ISOM = bytes(0, 0, 0, 0x20, 'ftyp', 'isom', 0, 0, 2, 0)

test('sniff recognises the egg’s audio by content: WAV, Ogg/Opus, MP3 (tag or frame), M4A', () => {
  assert.equal(sniff(WAV), 'wav')
  assert.equal(sniff(OPUS), 'ogg')
  assert.equal(sniff(MP3_ID3), 'mp3')
  assert.equal(sniff(MP3_FRAME), 'mp3')
  assert.equal(sniff(M4A), 'm4a')
  assert.equal(sniff(ISOM), 'm4a')
})

test('a PNG renamed to .mp3 is still a PNG: the name never counts', () => {
  assert.equal(sniff(bytes(0x89, 'PNG\r\n', 0x1a, '\n', 0, 0)), 'png')
})

test('a header cut short is nothing', () => {
  assert.equal(sniff(WAV.subarray(0, 11)), null)
  assert.equal(sniff(WAV.subarray(0, 14)), null)
  assert.equal(sniff(OPUS.subarray(0, 30)), null)
  assert.equal(sniff(bytes('OggS')), null)
  assert.equal(sniff(MP3_ID3.subarray(0, 5)), null)
  assert.equal(sniff(MP3_FRAME.subarray(0, 2)), null)
  assert.equal(sniff(M4A.subarray(0, 10)), null)
})

test('look-alikes are refused: Ogg Vorbis, an MP4 of another brand, a bad MPEG frame', () => {
  assert.equal(sniff(bytes('OggS', 0, 2, ...pad(20), 1, 30, 1, 'vorbis')), null)
  assert.equal(sniff(bytes(0, 0, 0, 0x20, 'ftyp', 'qt  ', 0, 0, 0, 0)), null)
  assert.equal(sniff(bytes(0xff, 0xfb, 0xf0, 0x64)), null) // bitrate index 15
  assert.equal(sniff(bytes(0xff, 0xfb, 0x9c, 0x64)), null) // sample rate index 3
})
