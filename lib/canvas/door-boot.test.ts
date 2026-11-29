import assert from 'node:assert/strict'
import { test } from 'node:test'

import { DOOR_NAME, OPT_IN_CSS, REVEAL, doorBootScript } from './door-boot.ts'

/**
 * The door's boot script runs as a string in every page's <head>, where a broken escape is a
 * syntax error nobody sees until Back to the desk silently stops showing. So it is run here, against
 * a fake document, in each case it decides.
 */
function boot({ path, referrer = '', from = 'desk', vt = true, mobile = false }: { path: string; referrer?: string; from?: string | null; vt?: boolean; mobile?: boolean }) {
  const attrs = new Map<string, string>()
  const head: { id: string; textContent: string }[] = []
  const timers: (() => void)[] = []
  const html = {
    dataset: mobile ? { mobile: '1' } : {},
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    getAttribute: (k: string) => attrs.get(k) ?? null,
    hasAttribute: (k: string) => attrs.has(k),
    removeAttribute: (k: string) => attrs.delete(k),
  }
  const document: Record<string, unknown> = {
    documentElement: html,
    referrer,
    head: { appendChild: (el: { id: string; textContent: string }) => head.push(el) },
    createElement: () => ({ id: '', textContent: '' }),
  }
  if (vt) document.startViewTransition = () => {}
  const listeners: Record<string, (e: unknown) => void> = {}
  const win: Record<string, unknown> = {}
  const run = new Function('document', 'location', 'sessionStorage', 'setTimeout', 'URL', 'addEventListener', 'window', doorBootScript)
  run(
    document,
    { pathname: path, origin: 'https://aahil-khan.xyz' },
    { getItem: (k: string) => (k === 'lab.from' ? from : null) },
    (f: () => void) => timers.push(f),
    URL,
    (type: string, f: (e: unknown) => void) => (listeners[type] = f),
    win,
  )
  return { attrs, head, timers, listeners, win }
}

const site = (p: string) => `https://aahil-khan.xyz${p}`

test('the boot script is valid JavaScript', () => {
  assert.doesNotThrow(() => new Function(doorBootScript))
  assert.equal(DOOR_NAME, 'lab-door')
})

test('a Lab page entered through the door shows Back to the desk and opts in', () => {
  const { attrs, head } = boot({ path: '/lab/some-section', referrer: site('/canvas') })
  assert.equal(attrs.get('data-from'), 'desk')
  assert.equal(attrs.get('data-door'), 'in')
  assert.equal(head[0]?.textContent, OPT_IN_CSS)
})

test('a Lab page reached otherwise shows Back to the desk only, and animates nothing', () => {
  const { attrs, head } = boot({ path: '/lab', referrer: site('/') })
  assert.equal(attrs.get('data-from'), 'desk')
  assert.equal(attrs.has('data-door'), false)
  assert.equal(head.length, 0)
})

test('without lab.from nothing happens anywhere', () => {
  for (const path of ['/lab', '/canvas', '/']) {
    const { attrs, head } = boot({ path, referrer: site(path === '/canvas' ? '/lab' : '/canvas'), from: null })
    assert.equal(attrs.size, 0)
    assert.equal(head.length, 0)
  }
})

test('the canvas, back from a Lab page, is covered until restored, and never for good', () => {
  const { attrs, head, timers, listeners, win } = boot({ path: '/canvas', referrer: site('/lab/some-section/some-entry') })
  assert.equal(attrs.get('data-door'), 'back')
  assert.equal(head.length, 1)
  // the arriving crossfade is kept, so the shrink waits for it rather than being skipped
  const finished = Promise.resolve()
  listeners.pagereveal?.({ viewTransition: { finished } })
  assert.equal(win[REVEAL], finished)
  timers.forEach((t) => t())
  assert.equal(attrs.has('data-door'), false)
})

test('the canvas skips the door on a phone, without View Transitions, or from elsewhere', () => {
  assert.equal(boot({ path: '/canvas', referrer: site('/lab'), mobile: true }).attrs.size, 0)
  assert.equal(boot({ path: '/canvas', referrer: site('/lab'), vt: false }).attrs.size, 0)
  assert.equal(boot({ path: '/canvas', referrer: site('/laboratory') }).attrs.size, 0)
  assert.equal(boot({ path: '/canvas', referrer: 'https://elsewhere.example/lab' }).attrs.size, 0)
})
