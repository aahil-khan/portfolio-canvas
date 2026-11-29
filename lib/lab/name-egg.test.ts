import assert from 'node:assert/strict'
import { test } from 'node:test'

import { CLIP_QUIET_MS, FOUND_QUIET_MS, PRESSES, RESET_MS, press, startState, type EggState } from './name-egg.ts'

const run = (n: number, clips: number, s: EggState = startState(), step = 300) => {
  const events = []
  let t = 1000
  for (let i = 0; i < n; i++) {
    const r = press(s, t, clips)
    s = r.state
    events.push(r.event)
    t += step
  }
  return { s, events }
}

test('no clips: the egg is off, presses count for nothing', () => {
  const { s, events } = run(25, 0)
  assert.ok(events.every((e) => e.kind === 'off'))
  assert.equal(s.found, false)
  assert.equal(s.count, 0)
})

test('nine presses do not find it, the tenth does', () => {
  const nine = run(PRESSES - 1, 5)
  assert.equal(nine.s.found, false)
  assert.ok(nine.events.every((e) => e.kind !== 'found'))
  const ten = run(PRESSES, 5)
  assert.equal(ten.s.found, true)
  assert.deepEqual(ten.events.at(-1), { kind: 'found' })
})

test('presses one to nine only count: nothing to show before the find', () => {
  const { events } = run(PRESSES - 1, 5)
  events.forEach((e, i) => assert.deepEqual(e, { kind: 'count', count: i + 1 }))
})

test('a pause of more than four seconds starts the count again', () => {
  let s = run(8, 5).s
  s = press(s, s.last + RESET_MS + 1, 5).state
  assert.equal(s.count, 1)
  assert.equal(s.found, false)
})

test('once found, presses play the clips in order and wrap round', () => {
  let s = startState(true)
  const played = []
  for (let i = 0; i < 7; i++) {
    const r = press(s, i * CLIP_QUIET_MS, 3)
    s = r.state
    assert.equal(r.event.kind, 'play')
    if (r.event.kind === 'play') played.push(r.event.index)
  }
  assert.deepEqual(played, [0, 1, 2, 0, 1, 2, 0])
})

test('the press that finds it plays nothing; the next plays the first clip', () => {
  const { s } = run(PRESSES, 4)
  const r = press(s, s.last + FOUND_QUIET_MS, 4)
  assert.deepEqual(r.event, { kind: 'play', index: 0 })
})

test('a stale next index beyond a shorter list wraps into it', () => {
  const r = press(startState(true, 7), 0, 3)
  assert.deepEqual(r.event, { kind: 'play', index: 1 })
})

test('thirteen fast presses: the find, and nothing after it', () => {
  const { s, events } = run(13, 5, startState(), 80)
  assert.deepEqual(events.slice(PRESSES - 1).map((e) => e.kind), ['found', 'ignored', 'ignored', 'ignored'])
  // ignored presses do not stretch the window, nor move the next clip
  assert.deepEqual(press(s, 1000 + 9 * 80 + FOUND_QUIET_MS, 5).event, { kind: 'play', index: 0 })
})

test('a double press advances by one clip', () => {
  const first = press(startState(true), 5000, 5)
  const second = press(first.state, 5000 + CLIP_QUIET_MS - 1, 5)
  assert.deepEqual(second.event, { kind: 'ignored' })
  assert.deepEqual(press(second.state, 5000 + CLIP_QUIET_MS, 5).event, { kind: 'play', index: 1 })
})
