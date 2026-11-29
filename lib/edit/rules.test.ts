import { test } from 'node:test'
import assert from 'node:assert/strict'

import { sortLabCopy, validateNameClips, validateSet } from './rules.ts'
import type { ContentSet } from '../../content/schema/index.ts'
import { fixture } from './test-fixture.ts'

const FILES = new Set(['/work/p1-1.webp', '/cv.pdf', '/logos/py.svg'])
const exists = (p: string) => FILES.has(p)
const run = (set: ContentSet) => validateSet(set, exists)
const messages = (set: ContentSet) => run(set).map((i) => `${i.path}: ${i.message}`).join('\n')

test('the fixture is valid', () => {
  assert.deepEqual(run(fixture()), [])
})

test('a duplicate project slug is reported', () => {
  const s = fixture()
  const p = (s.projects as object[])[0]
  s.projects = [p, { ...p }]
  assert.match(messages(s), /duplicate slug "p1"/)
})

test('every item sharing a slug is flagged, so the one you just edited shows it too', () => {
  const s = fixture()
  const p = (s.projects as object[])[0]
  s.projects = [p, { ...p }]
  const paths = run(s).filter((i) => /duplicate/.test(i.message)).map((i) => i.path)
  assert.deepEqual(paths, ['projects[0].slug', 'projects[1].slug'])
})

test('a stack entry with no tool on the shelf names the project', () => {
  const s = fixture()
  ;(s.projects as { stack: string[] }[])[0].stack = ['Nope']
  assert.match(messages(s), /"p1" lists stack "Nope"/)
})

test('removing a tool still named by a job is caught', () => {
  const s = fixture()
  s.stack = [{ label: 'Languages', tools: [{ name: 'Go' }] }]
  assert.match(messages(s), /"j1" lists stack "Python"/)
})

test('an image that is not in public/ is reported', () => {
  const s = fixture()
  ;(s.projects as { images: string[] }[])[0].images = ['/work/missing.webp']
  assert.match(messages(s), /file not found .*\/work\/missing\.webp/)
})

test('an archive picture with a caption is checked for existence too', () => {
  const s = fixture()
  s.archive = [{ id: 'a1', kind: 'built', title: 'T', when: 'now', images: [{ src: '/archive/x.jpeg', caption: 'c' }] }]
  assert.match(messages(s), /archive\/x\.jpeg/)
})

test('the "Al Powered" typo is forbidden', () => {
  const s = fixture()
  ;(s.experience as { jobs: { highlights: string[] }[] }).jobs[0].highlights = ['Al Powered search']
  assert.match(messages(s), /capital i/)
})

test('a derived stat must name something that can be derived', () => {
  const s = fixture()
  ;(s.profile as { headlineStats: object[] }).headlineStats = [{ derived: 'x', label: 'x' }]
  assert.notEqual(run(s).length, 0)
})

test('a stat needs either a value or a derivation, not both or neither', () => {
  const s = fixture()
  ;(s.profile as { headlineStats: object[] }).headlineStats = [{ label: 'x' }, { value: '1', derived: 'wins', label: 'y' }]
  assert.equal(run(s).length, 2)
})

test('a schema error is reported with the file as the path prefix', () => {
  const s = fixture()
  ;(s.projects as { kind: string }[])[0].kind = 'Hobby'
  assert.match(messages(s), /^projects\[0\]\.kind:/m)
})

test('a relative project link is rejected', () => {
  const s = fixture()
  ;(s.projects as { links: { label: string; href: string }[] }[])[0].links = [{ label: 'Demo', href: 'example.com' }]
  assert.notEqual(run(s).length, 0)
})

/*
 * The code reads these as always-present strings. Clearing one in /edit must keep the key, or
 * TypeScript fails the build on a perfectly valid edit — which is how 5e66428 broke deploys.
 */
test('profile availability may be cleared but not removed', () => {
  const s = fixture()
  const p = (s.profile as { profile: Record<string, unknown> }).profile
  p.availability = ''
  assert.deepEqual(run(s), [])
  delete p.availability
  assert.match(messages(s), /availability/)
})

test('the now footnote may be cleared but not removed', () => {
  const s = fixture()
  const now = s.now as Record<string, unknown>
  delete now.foot
  assert.match(messages(s), /^now\.foot:/m)
})

test('front-page copy keeps every key, even blank ones', () => {
  const s = fixture()
  const site = s.site as Record<string, unknown>
  site.openTo = ''
  assert.deepEqual(run(s), [])
  delete site.openTo
  assert.match(messages(s), /^site\.openTo:/m)
})

test('front-page lists keep at least one entry', () => {
  const s = fixture()
  ;(s.site as { portraitEgg: { answers: string[] } }).portraitEgg.answers = []
  assert.match(messages(s), /^site\.portraitEgg\.answers:/m)
})

test('no headline numbers at all is valid', () => {
  const s = fixture()
  ;(s.profile as { headlineStats: unknown[] }).headlineStats = []
  assert.deepEqual(run(s), [])
})

test('nameClips: a file under public/audio/name/, of a playable type, once each', () => {
  const have = new Set(['/audio/name/hello.opus', '/audio/name/two.mp3'])
  const ok = (p: string) => have.has(p)
  assert.deepEqual(validateNameClips(undefined, ok), [])
  assert.deepEqual(validateNameClips([], ok), [])
  assert.deepEqual(validateNameClips([{ src: '/audio/name/hello.opus', caption: 'Hello' }, { src: '/audio/name/two.mp3', caption: 'Two' }], ok), [])
  const bad = validateNameClips(
    [
      { src: '/audio/name/missing.opus', caption: 'Gone' },
      { src: '/audio/name/hello.wav', caption: 'Wrong type' },
      { src: '/work/hello.opus', caption: 'Wrong place' },
      { src: '/audio/name/../x.opus', caption: 'Escapes' },
      { src: '/audio/name/hello.opus', caption: 'x'.repeat(61) },
      { src: '/audio/name/hello.opus', caption: 'Twice' },
      { caption: 'No file' },
    ],
    ok,
  ).map((i) => `${i.path}: ${i.message}`)
  for (const want of ['[0].src: no file', '[1].src: "/audio/name/hello.wav" must be', '[2].src: "/work/hello.opus" must be a file directly', '[3].src:', '[4].caption', '[5].src: "/audio/name/hello.opus" is listed twice', '[6].src'])
    assert.ok(bad.some((b) => b.includes(want)), `expected an issue at ${want}; got ${bad.join(' | ')}`)
})

test('validateSet holds the Lab too: the fixture with a Lab set is valid, and a Lab break is named by path and file', async () => {
  const { withLab } = await import('./test-fixture.ts')
  assert.deepEqual(run(withLab()), [])
  const s = withLab()
  ;(s.lab as { entries: { tags: string[] }[] }).entries[0].tags = ['nope']
  const i = run(s).find((x) => x.path === 'lab.entries.first.tags')
  assert.ok(i)
  assert.equal(i.file, 'content/data/lab.json')
  const t = withLab()
  t.lab = { ...(t.lab as object), extra: 1 }
  assert.ok(run(t).some((x) => x.path === 'lab.extra'))
})

test('the Lab’s copy must be in key order, and sortLabCopy puts it there without changing it', async () => {
  const { withLab } = await import('./test-fixture.ts')
  const s = withLab()
  const lab = s.lab as { copy: Record<string, string> }
  s.lab = { ...lab, copy: { ...sortLabCopy(lab).copy, aaaAppended: 'Words' } }
  assert.deepEqual(run(s).map((i) => i.path), ['lab.copy.aaaAppended'])
  const sorted = sortLabCopy(s.lab as typeof lab)
  assert.deepEqual(run({ ...s, lab: sorted }), [])
  assert.deepEqual(sorted, s.lab)
})

test('the content on disk passes the same rules a save runs (the real Lab set included)', async () => {
  const { readContentSet } = await import('./disk.ts')
  const { existsSync } = await import('node:fs')
  const path = await import('node:path')
  const root = path.resolve(import.meta.dirname, '../..')
  const { validateAll } = await import('./rules.ts')
  assert.deepEqual(validateAll(readContentSet(root), (p) => existsSync(path.join(root, 'public', p.slice(1)))).issues, [])
})
