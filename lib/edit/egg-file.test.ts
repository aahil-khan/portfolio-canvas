import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

import { open, parseKey } from '../lab/egg/seal.ts'
import { muxOggOpus, oggOpusDuration, wavDuration, wavPcm16 } from './egg-file.ts'
import { sniff } from './sniff.ts'

const FIXTURE = 'content/lab/fixture/egg'
const KEY = parseKey(fs.readFileSync(`${FIXTURE}/fixture-key.txt`, 'utf8'))!
const manifest = JSON.parse(open(fs.readFileSync(`${FIXTURE}/manifest.bin`), KEY).toString('utf8')) as { clips: { id: string; duration: number }[] }
const clip = (i: number) => new Uint8Array(open(fs.readFileSync(`${FIXTURE}/${manifest.clips[i].id}.bin`), KEY))

/** The Opus packets of an Ogg stream, and its pre-skip: what WebCodecs would have handed the panel. */
function demux(b: Uint8Array): { packets: Uint8Array[]; preSkip: number } {
  const packets: Uint8Array[] = []
  let cur: number[] = []
  for (let at = 0; at < b.length; ) {
    const n = b[at + 26]
    const lacing = b.subarray(at + 27, at + 27 + n)
    let p = at + 27 + n
    for (const l of lacing) {
      cur.push(...b.subarray(p, p + l))
      p += l
      if (l < 255) {
        packets.push(Uint8Array.from(cur))
        cur = []
      }
    }
    at = p
  }
  const head = packets.shift()!
  packets.shift() // OpusTags
  return { packets, preSkip: head[10] | (head[11] << 8) }
}

test('a fixture clip (encoded by ffmpeg) reads as long as its manifest says', () => {
  for (const i of [0, 11, 12]) assert.ok(Math.abs(oggOpusDuration(clip(i))! - manifest.clips[i].duration) < 0.02, String(i))
})

test('muxOggOpus rebuilds a stream from bare packets that sniffs as Ogg Opus and plays exactly `samples` long', () => {
  const { packets, preSkip } = demux(clip(11))
  const samples = Math.round(manifest.clips[11].duration * 48000)
  const out = muxOggOpus(packets.map((data) => ({ data, samples: 960 })), preSkip, samples)
  assert.equal(sniff(out), 'ogg')
  assert.equal(oggOpusDuration(out), samples / 48000)
})

test('an Ogg cut short, with a page altered, or with no Opus header is refused', () => {
  const { packets, preSkip } = demux(clip(0))
  const ok = muxOggOpus(packets.map((data) => ({ data, samples: 960 })), preSkip, 40000)
  assert.equal(oggOpusDuration(ok.subarray(0, ok.length - 3)), null)
  const bad = ok.slice()
  bad[bad.length - 1] ^= 1
  assert.equal(oggOpusDuration(bad), null)
  assert.equal(oggOpusDuration(Uint8Array.from([0x4f, 0x67, 0x67, 0x53])), null)
  assert.equal(oggOpusDuration(new Uint8Array()), null)
})

test('wavPcm16 writes a WAV that sniffs and reads back its length; a WAV whose data overruns the file is refused', () => {
  const w = wavPcm16(new Float32Array(24000).fill(0.5), 24000)
  assert.equal(sniff(w), 'wav')
  assert.equal(wavDuration(w), 1)
  assert.equal(wavDuration(w.subarray(0, w.length - 2)), null)
  assert.equal(wavDuration(w.subarray(0, 30)), null)
})
