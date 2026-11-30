import assert from 'node:assert/strict'
import { test } from 'node:test'

import { INTENT } from '../../motion/tokens.ts'
import { inSafeTriangle, inTriangle, Intent, MAX_STACK, type Opened, type Rect } from './intent.ts'

/** A fake clock and timer queue, and a host that records what the machine asked for. */
function rig(rects: Record<number, Rect> = {}) {
  let now = 0
  let seq = 0
  const timers = new Map<number, { at: number; fn: () => void }>()
  const log: string[] = []
  const opened: Opened<string>[] = []
  const machine = new Intent<string>({
    now: () => now,
    schedule: (fn, ms) => {
      const id = ++seq
      timers.set(id, { at: now + ms, fn })
      return id
    },
    cancel: (h) => {
      timers.delete(h as number)
    },
    open: (o) => {
      opened.length = o.level
      opened.push({ ...o })
      log.push(`${now} open ${o.trigger}@${o.level} ${o.via}`)
    },
    close: (level) => {
      opened.length = level
      log.push(`${now} close ${level}`)
    },
    rectOf: (level) => rects[level] ?? null,
  })
  /** Advances the clock to `t`, firing every timer due on the way, in order. */
  const to = (t: number) => {
    for (;;) {
      const due = [...timers.entries()].filter(([, x]) => x.at <= t).sort((a, b) => a[1].at - b[1].at)[0]
      if (!due) break
      timers.delete(due[0])
      now = due[1].at
      due[1].fn()
    }
    now = t
  }
  return { machine, log, opened, to, get now() { return now } }
}

/** The one hover delay, 500ms. */
const O = INTENT.open
/** The close delay, 220ms. */
const C = INTENT.close

test('every hover waits 500ms; leaving before that opens nothing', () => {
  assert.equal(O, 500)
  const r = rig()
  r.machine.enter('a', 0, 'hover')
  r.to(O - 1)
  assert.deepEqual(r.log, [])
  r.to(O)
  assert.deepEqual(r.log, [`${O} open a@0 hover`])

  const q = rig()
  q.machine.enter('a', 0, 'hover')
  q.to(O - 100)
  q.machine.leave('a', { x: 0, y: 0 })
  q.machine.at(-1, { x: 50, y: 50 })
  q.to(5000)
  assert.deepEqual(q.log, [])
})

test('no faster follow-up: the next link waits 500ms while a window is open, and just after one closed', () => {
  const r = rig()
  r.machine.enter('a', 0, 'hover')
  r.to(O)
  // straight onto the next link, a still open
  r.machine.leave('a', null)
  r.machine.at(-1, null)
  r.machine.enter('b', 0, 'hover')
  r.to(O + C) // a closes after the pointer left it; b is still waiting
  assert.deepEqual(r.log, [`${O} open a@0 hover`, `${O + C} close 0`])
  r.to(O + O - 1)
  assert.equal(r.opened.length, 0)
  r.to(O + O)
  assert.equal(r.log.at(-1), `${O + O} open b@0 hover`)

  // b closes; a link entered a moment later waits the whole 500ms too
  r.machine.leave('b', null)
  r.machine.at(-1, null)
  r.to(O + O + C)
  assert.equal(r.log.at(-1), `${O + O + C} close 0`)
  const t = r.now + 50
  r.to(t)
  r.machine.enter('c', 0, 'hover')
  r.to(t + O - 1)
  assert.equal(r.opened.length, 0)
  r.to(t + O)
  assert.equal(r.log.at(-1), `${t + O} open c@0 hover`)
})

test('moving across a paragraph of links, resting on none for 500ms, opens nothing', () => {
  const r = rig()
  let t = 0
  for (const k of ['a', 'b', 'c', 'd', 'e', 'f']) {
    r.machine.enter(k, 0, 'hover', t)
    t += 120
    r.to(t)
    r.machine.leave(k, { x: t, y: 0 })
    r.machine.at(-1, { x: t, y: 0 })
  }
  r.to(t + 2000)
  assert.deepEqual(r.log, [])
})

test('a tap or a click opens at once', () => {
  const r = rig()
  r.machine.press('a', 0, 'tap')
  assert.deepEqual(r.log, ['0 open a@0 tap'])
  r.machine.press('b', 0, 'click')
  assert.deepEqual(r.log.at(-1), '0 open b@0 click')
})

test('closing takes 220ms, and re-entry cancels it', () => {
  const r = rig()
  r.machine.enter('a', 0, 'hover')
  r.to(O)
  r.machine.leave('a', null)
  r.machine.at(-1, null)
  r.to(O + 200)
  r.machine.at(0, null) // onto the window
  r.to(2000)
  assert.equal(r.opened.length, 1)
  r.machine.at(-1, null) // off it again
  r.to(2219)
  assert.equal(r.opened.length, 1)
  r.to(2220)
  assert.equal(r.opened.length, 0)

  // back onto the link itself also cancels
  const q = rig()
  q.machine.enter('a', 0, 'hover')
  q.to(O)
  q.machine.leave('a', null)
  q.machine.at(-1, null)
  q.to(O + 100)
  q.machine.enter('a', 0, 'hover')
  q.machine.at(0, null)
  q.to(5000)
  assert.equal(q.opened.length, 1)
})

test('moving through the safe triangle keeps the window; stopping in it closes 220ms after the last move', () => {
  // the link's bottom at y=100, the window below it from y=108
  const win: Rect = { left: 100, top: 108, right: 560, bottom: 500 }
  const r = rig({ 0: win })
  r.machine.enter('a', 0, 'hover')
  r.to(O)
  r.machine.leave('a', { x: 120, y: 100 })
  // the diagonal toward the window's far corner, one move every 100ms, over 2s of slow travel
  for (let i = 1; i <= 20; i++) {
    r.to(O + i * 100)
    // y stays above the window's top until the last step: still in the gap, never on the window
    r.machine.at(-1, { x: 120 + i * 2, y: 100 + i * 0.35 })
  }
  assert.equal(r.opened.length, 1, 'a slow move through the triangle never closes')
  r.machine.at(0, { x: 160, y: 120 }) // arrived
  r.to(10_000)
  assert.equal(r.opened.length, 1)

  // a move out of the triangle (back up and away) lets it close
  const q = rig({ 0: win })
  q.machine.enter('a', 0, 'hover')
  q.to(O)
  q.machine.leave('a', { x: 120, y: 100 })
  q.machine.at(-1, { x: 121, y: 101 })
  q.to(O + 50)
  q.machine.at(-1, { x: 120, y: 40 })
  q.to(O + 50 + C + 1)
  assert.equal(q.opened.length, 0)
})

test('the triangle geometry', () => {
  assert.ok(inTriangle({ x: 1, y: 1 }, { x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 4 }))
  assert.ok(!inTriangle({ x: 3, y: 3 }, { x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 4 }))
  const win = { left: 100, top: 200, right: 500, bottom: 600 }
  // below the point: the triangle to the window's top corners
  assert.ok(inSafeTriangle({ x: 300, y: 150 }, { x: 300, y: 100 }, win))
  assert.ok(!inSafeTriangle({ x: 50, y: 110 }, { x: 300, y: 100 }, win))
  // above the point (a window placed above its link)
  assert.ok(inSafeTriangle({ x: 300, y: 650 }, { x: 300, y: 700 }, win))
  assert.ok(!inSafeTriangle({ x: 300, y: 750 }, { x: 300, y: 700 }, win))
  // jitter at the point itself counts
  assert.ok(inSafeTriangle({ x: 302, y: 97 }, { x: 300, y: 100 }, win))
  // the bridge: the strip between the link and the window, as wide as the window
  const under = { left: 100, top: 108, right: 560, bottom: 500 }
  assert.ok(inSafeTriangle({ x: 540, y: 103 }, { x: 110, y: 100 }, under))
  assert.ok(!inSafeTriangle({ x: 580, y: 103 }, { x: 110, y: 100 }, under))
  assert.ok(!inSafeTriangle({ x: 300, y: 90 }, { x: 110, y: 100 }, under))
})

test('a stack of three: a link inside window i opens i + 1; no fourth; Esc closes the top only', () => {
  const r = rig()
  r.machine.enter('a', 0, 'hover')
  r.to(O)
  r.machine.at(0, null)
  r.machine.enter('b', 1, 'hover')
  r.to(2 * O)
  r.machine.at(1, null)
  r.machine.enter('c', 2, 'hover')
  r.to(3 * O)
  r.machine.at(2, null)
  assert.deepEqual(r.opened.map((o) => `${o.trigger}@${o.level}`), ['a@0', 'b@1', 'c@2'])
  r.machine.enter('d', MAX_STACK, 'hover')
  r.to(10 * O)
  assert.equal(r.opened.length, 3)

  assert.equal(r.machine.escape()?.trigger, 'c')
  assert.deepEqual(r.opened.map((o) => o.trigger), ['a', 'b'])
  assert.equal(r.machine.escape()?.trigger, 'b')
  assert.equal(r.machine.escape()?.trigger, 'a')
  assert.equal(r.machine.escape(), null)
})

test('a press inside a lower window closes the ones above it; on the page, all of them', () => {
  const r = rig()
  r.machine.press('a', 0, 'click')
  r.machine.press('b', 1, 'click')
  r.machine.press('c', 2, 'click')
  r.machine.down(0)
  assert.deepEqual(r.opened.map((o) => o.trigger), ['a'])
  r.machine.down(-1)
  assert.equal(r.opened.length, 0)
})

test('hovering the page leaves tap-, click- and focus-opened windows alone', () => {
  const r = rig()
  r.machine.press('a', 0, 'tap')
  r.machine.at(-1, null)
  r.to(5000)
  assert.equal(r.opened.length, 1)

  const q = rig()
  q.machine.enter('a', 0, 'focus')
  q.to(O)
  q.machine.at(-1, null)
  q.to(5000)
  assert.equal(q.opened.length, 1)
  q.machine.blur()
  q.to(5219)
  assert.equal(q.opened.length, 1)
  q.to(5220)
  assert.equal(q.opened.length, 0)
})

test('focus coming back into the stack cancels a focus close', () => {
  const r = rig()
  r.machine.enter('a', 0, 'focus')
  r.to(O)
  r.machine.blur()
  r.to(O + 100)
  r.machine.focusKept()
  r.to(5000)
  assert.equal(r.opened.length, 1)
})

test('a hover-opened window above a pinned one closes alone when the pointer goes back down', () => {
  const r = rig()
  r.machine.press('a', 0, 'click')
  r.machine.enter('b', 1, 'hover')
  r.to(O)
  assert.equal(r.opened.length, 2)
  r.machine.leave('b', null)
  r.machine.at(0, null)
  r.to(O + C)
  assert.deepEqual(r.opened.map((o) => o.trigger), ['a'])
})

test('a pending open for a window whose parent has closed is dropped', () => {
  const r = rig()
  r.machine.press('a', 0, 'click')
  r.machine.enter('b', 1, 'hover')
  r.machine.closeFrom(0)
  r.to(1000)
  assert.equal(r.opened.length, 0)
})

test('links crossed on the way through the triangle do not open', () => {
  const win: Rect = { left: 100, top: 108, right: 560, bottom: 500 }
  const r = rig({ 0: win })
  r.machine.enter('a', 0, 'hover')
  r.to(O)
  r.machine.leave('a', { x: 120, y: 100 })
  // over another link on the way, inside the triangle, still moving, for longer than the delay
  r.machine.at(-1, { x: 140, y: 104 })
  r.machine.enter('b', 0, 'hover')
  for (let i = 1; i <= 7; i++) {
    r.to(O + i * 100)
    r.machine.at(-1, { x: 140 + i, y: 104 + i * 0.2 })
  }
  assert.deepEqual(r.opened.map((o) => o.trigger), ['a'])
  // off the triangle, the same link opens as usual, after its own 500ms
  const t = r.now
  r.machine.at(-1, { x: 140, y: 20 })
  r.machine.enter('b', 0, 'hover')
  r.to(t + O - 1)
  assert.notDeepEqual(r.opened.map((o) => o.trigger), ['b'])
  r.to(t + O)
  assert.deepEqual(r.opened.map((o) => o.trigger), ['b'])
})

test('focus landing on a link keeps that link’s own pending open', () => {
  const r = rig()
  r.machine.enter('a', 0, 'focus')
  r.machine.blur('a')
  r.to(O)
  assert.deepEqual(r.opened.map((o) => o.trigger), ['a'])
  const q = rig()
  q.machine.enter('a', 0, 'focus')
  q.machine.blur()
  q.to(3 * O)
  assert.equal(q.opened.length, 0)
})

test('a link the triangle held back opens once its window closes, if the pointer rests on it', () => {
  // a jump straight onto the next link: pointerout reports the new position, so the triangle's
  // start is the link itself, and the over there is "on the way"
  const win: Rect = { left: 100, top: 108, right: 560, bottom: 500 }
  const r = rig({ 0: win })
  r.machine.enter('a', 0, 'hover')
  r.to(O)
  r.machine.leave('a', { x: 300, y: 60 })
  r.machine.at(-1, { x: 300, y: 60 })
  r.machine.enter('b', 0, 'hover')
  r.to(O + C - 1)
  assert.deepEqual(r.opened.map((o) => o.trigger), ['a'])
  r.to(O + C) // a closes; b, still under the pointer, opens after the usual 500ms
  assert.equal(r.opened.length, 0)
  r.to(O + C + O - 1)
  assert.equal(r.opened.length, 0)
  r.to(O + C + O)
  assert.deepEqual(r.opened.map((o) => o.trigger), ['b'])

  // leaving the held link first: nothing opens
  const q = rig({ 0: win })
  q.machine.enter('a', 0, 'hover')
  q.to(O)
  q.machine.leave('a', { x: 300, y: 60 })
  q.machine.at(-1, { x: 300, y: 60 })
  q.machine.enter('b', 0, 'hover')
  q.to(O + 100)
  q.machine.leave('b', { x: 300, y: 62 })
  q.to(5 * O)
  assert.equal(q.opened.length, 0)

  // Esc forgets it too
  const e = rig({ 0: win })
  e.machine.enter('a', 0, 'hover')
  e.to(O)
  e.machine.leave('a', { x: 300, y: 60 })
  e.machine.at(-1, { x: 300, y: 60 })
  e.machine.enter('b', 0, 'hover')
  e.machine.escape()
  e.to(5 * O)
  assert.equal(e.opened.length, 0)
})

test('a held link starts its 500ms as soon as the hand leaves the triangle while still on it', () => {
  const win: Rect = { left: 100, top: 108, right: 560, bottom: 500 }
  const r = rig({ 0: win })
  r.machine.enter('a', 0, 'hover')
  r.to(O)
  r.machine.leave('a', { x: 120, y: 100 })
  r.machine.at(-1, { x: 140, y: 104 })
  r.machine.enter('b', 0, 'hover')
  r.to(O + 50)
  r.machine.at(-1, { x: 60, y: 104 }) // still on b, which runs left out of the triangle
  r.to(O + 50 + C) // a closes on its own account
  assert.equal(r.opened.length, 0)
  r.to(O + 50 + O - 1)
  assert.equal(r.opened.length, 0)
  r.to(O + 50 + O)
  assert.deepEqual(r.opened.map((o) => o.trigger), ['b'])
})

test('the bridge counts only when the hand left through the edge facing the window', () => {
  const under = { left: 100, top: 108, right: 560, bottom: 500 }
  // left through the bottom (y 100, 8px above the window): the strip under the line is on the way
  assert.ok(inSafeTriangle({ x: 400, y: 104 }, { x: 110, y: 100 }, under))
  // left sideways from the middle of the line (y 89): the rest of that line is not
  assert.ok(!inSafeTriangle({ x: 400, y: 92 }, { x: 160, y: 89 }, under))
})

test('an open the host refuses leaves nothing open, and the next waits its 500ms', () => {
  let now = 0
  const timers: { at: number; fn: () => void }[] = []
  const m = new Intent<string>({
    now: () => now,
    schedule: (fn, ms) => timers.push({ at: now + ms, fn }),
    cancel: () => {},
    open: (o) => o.trigger !== 'gone',
    close: () => {},
    rectOf: () => null,
  })
  m.enter('gone', 0, 'hover')
  now = O
  timers.shift()!.fn()
  assert.equal(m.opened.length, 0)
  m.enter('next', 0, 'hover')
  assert.equal(timers.shift()?.at, now + O)
})
