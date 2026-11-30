import assert from 'node:assert/strict'
import { test } from 'node:test'

import { isOut, NEW_TAB, newTab } from './new-tab.ts'

test('an absolute http(s) href is a link out; a path, a heading, mailto and nothing are not', () => {
  for (const h of ['https://example.com', 'http://example.com/x?y#z', 'HTTPS://EXAMPLE.COM']) assert.ok(isOut(h), h)
  for (const h of ['/lab', '/lab/bench/tool', '#ref-a', 'mailto:a@b.c', '', null, undefined, 'javascript:alert(1)']) assert.ok(!isOut(h), String(h))
})

test('a resolved href is a link out only when its origin differs', () => {
  const origin = 'https://site.test'
  assert.ok(!isOut('https://site.test/lab/glossary#t-x', origin))
  assert.ok(isOut('https://other.test/', origin))
  // another port or scheme is another origin
  assert.ok(isOut('https://site.test:8443/', origin))
  assert.ok(isOut('http://site.test/', origin))
  assert.ok(!isOut('https://[bad', origin))
})

test('newTab spreads target and rel for a link out, nothing for a link here', () => {
  assert.deepEqual(newTab('https://example.com'), { target: '_blank', rel: 'noopener noreferrer' })
  assert.equal(newTab('https://example.com'), NEW_TAB)
  assert.deepEqual(newTab('/lab'), {})
  assert.deepEqual(newTab('https://site.test/lab', 'https://site.test'), {})
  assert.match(NEW_TAB.rel, /\bnoopener\b/)
})
