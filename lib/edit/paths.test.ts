import assert from 'node:assert/strict'
import { test } from 'node:test'

import { bodyPath, loadSet } from '../lab/content.ts'
import { checkPath, labBodyPath } from './paths.ts'

test('the editor places every body where the loaders read it (the demo set, through both rules)', () => {
  const demo = loadSet('demo')
  const byId = new Map(demo.lab.entries.map((e) => [e.id, e as never]))
  assert.ok(demo.lab.entries.length > 5)
  for (const e of demo.lab.entries)
    assert.equal(labBodyPath(e as never, byId).replace(/^content\/lab\//, ''), bodyPath(e, byId))
})

test('the allowlist: the listed JSON and the real set\'s bodies; the egg only for the egg', () => {
  const ok = (p: string, o?: { egg: boolean }) => checkPath(p, o).ok
  assert.ok(ok('content/data/lab.json'))
  assert.ok(ok('content/data/profile.json'))
  assert.ok(ok('content/lab/bench/first.md'))
  assert.ok(ok('content/lab/bench/shop/ch-01.md'))
  assert.ok(!ok('content/lab/a/b/c/d.md'))
  assert.ok(!ok('content/lab/first.md'))
  assert.ok(!ok('content/data/lab-unfurls.json'))
  assert.ok(!ok('content/data/studies/x.json'))
  assert.ok(!ok('content/lab/egg/one.bin'))
  assert.ok(ok('content/lab/egg/one.bin', { egg: true }))
  assert.ok(!ok('content/lab/egg/../one.bin', { egg: true }))
  assert.ok(!ok('content/lab/egg/x.md', { egg: true }))
  assert.ok(ok('content/lab/egg/manifest.bin', { egg: true }))
  assert.ok(!ok('content/lab/egg/manifest.bin'))
})

test('the egg has no plaintext path: manifest.json is refused, even for the egg', () => {
  assert.ok(!checkPath('content/lab/egg/manifest.json', { egg: true }).ok)
  assert.ok(!checkPath('content/lab/egg/manifest.json').ok)
  assert.ok(!checkPath('content/lab/egg/captions.txt', { egg: true }).ok)
})
