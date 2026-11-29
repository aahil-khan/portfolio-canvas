import assert from 'node:assert/strict'
import { test } from 'node:test'

import { bodyPath, loadSet } from '../lab/content.ts'
import { checkPath, fieldPathOf, isEggPhoto, isEggPhotoPath, labBodyPath, repoPathOf } from './paths.ts'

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

test('the portrait egg\'s photo: content/eggs/, by an upload\'s name, and never through a save', () => {
  assert.equal(repoPathOf('/eggs/meme-1.jpeg'), 'content/eggs/meme-1.jpeg')
  assert.equal(repoPathOf('/pfp/main.jpeg'), 'public/pfp/main.jpeg')
  assert.equal(fieldPathOf('content/eggs/meme-1.webp'), '/eggs/meme-1.webp')
  assert.equal(fieldPathOf('public/work/a.webp'), '/work/a.webp')
  for (const p of ['content/eggs/README.md', 'content/eggs/Meme.jpeg', 'content/eggs/a/b.jpeg', 'content/eggs/x.svg', 'content/data/eggs.json'])
    assert.equal(fieldPathOf(p), null, p)
  assert.ok(isEggPhoto('/eggs/meme-1.png'))
  for (const p of ['/eggs/../x.jpeg', '/eggs/.jpeg', '/eggs/x.gif', '/pfp/x.jpeg', 'eggs/x.jpeg', 3]) assert.ok(!isEggPhoto(p), String(p))
  assert.ok(isEggPhotoPath('content/eggs/meme-1.jpeg'))
  assert.ok(!isEggPhotoPath('public/eggs/meme-1.jpeg'))
  assert.match(String((checkPath('content/eggs/meme-1.jpeg') as { reason?: string }).reason), /only by an upload/)
  assert.ok(!checkPath('content/eggs/meme-1.jpeg', { egg: true }).ok)
  assert.ok(checkPath('content/data/eggs.json').ok)
})

test('the egg has no plaintext path: manifest.json is refused, even for the egg', () => {
  assert.ok(!checkPath('content/lab/egg/manifest.json', { egg: true }).ok)
  assert.ok(!checkPath('content/lab/egg/manifest.json').ok)
  assert.ok(!checkPath('content/lab/egg/captions.txt', { egg: true }).ok)
})
