import assert from 'node:assert/strict'
import { test } from 'node:test'

import { HOVER_GAP_MS, HoverGate, PressClaim, pressableOf } from './cues.ts'

/** A stand-in element: `closest` answers from a list of ancestors, each matching some selectors. */
interface Fake {
  name: string
  matches: string[]
  getAttribute(k: string): string | null
  closest(selector: string): Fake | null
}
function el(name: string, matches: string[], up: Fake[] = [], attrs: Record<string, string> = {}): Fake {
  const self: Fake = {
    name,
    matches,
    getAttribute: (k) => attrs[k] ?? null,
    closest(selector) {
      return [self, ...up].find((x) => x.matches.some((m) => selector.split(', ').includes(m))) ?? null
    },
  }
  return self
}

test('a hover ticks once per element, at most every 80ms', () => {
  const g = new HoverGate<string>()
  assert.equal(g.take('a', 0), true)
  assert.equal(g.take('a', 500), false, 'the same element twice in a row')
  assert.equal(g.take('b', 500 + HOVER_GAP_MS - 1), true, 'a new element after the gap')
  assert.equal(g.take('c', 500 + HOVER_GAP_MS), false, 'inside the gap')
  assert.equal(g.take('c', 600 + HOVER_GAP_MS), true)
})

test('leaving for bare ground lets the same element tick again', () => {
  const g = new HoverGate<string>()
  assert.equal(g.take('a', 0), true)
  g.leave()
  assert.equal(g.take('a', 200), true)
})

test('an element met under a still pointer never ticks, even once the pointer moves inside it', () => {
  const g = new HoverGate<string>()
  g.hold('a')
  assert.equal(g.take('a', 100), false)
  assert.equal(g.take('b', 200), true)
})

test('a specific cue replaces the press\'s click, and only for that press', () => {
  const c = new PressClaim()
  assert.equal(c.clickFor(100), true)
  c.specific(105) // `turn`, dispatched while the press at 100 was handled
  assert.equal(c.clickFor(100), false)
  assert.equal(c.clickFor(400), true, 'the next press clicks again')
})

test('what answers the pointer', () => {
  const link = el('link', ['a[href]'])
  const inLink = el('span', [], [link])
  assert.equal(pressableOf(inLink), link)
  assert.equal(pressableOf(el('p', [])), null)
  assert.equal(pressableOf(null), null)
  assert.equal(pressableOf({}), null)
  const chip = el('chip', ['.lab-chip'])
  assert.equal(pressableOf(chip), chip)
  const tab = el('tab', ['[role="tab"]'])
  assert.equal(pressableOf(tab), tab)
  assert.equal(pressableOf(el('off', ['button'], [], { 'aria-disabled': 'true' })), null)
})

test('his name never answers with a cue', () => {
  const wrap = el('wrap', ['[data-name-wrap]'])
  const name = el('name', ['button', '[data-name]'], [wrap])
  assert.equal(pressableOf(name), null)
})
