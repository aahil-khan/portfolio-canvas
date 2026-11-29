/**
 * The Lab's save, through the route's own guard and handler, over the fake GitHub: what plan PR 14
 * asks of it (one commit for the JSON and the `.md`, a Lab rule refused with its path, a write
 * outside the allowlist refused, a bad Origin refused), and each of the allowlist's refusals.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { FILES, type ContentSet } from '../../content/schema/index.ts'
import { DEMO_CONTENT } from '../lab/visibility.ts'
import { fakeGit, type FakeGit } from './fake-github.ts'
import { putFiles } from './handlers.ts'
import { editRoute } from './route.ts'
import { load } from './service.ts'
import { COOKIE, seal } from './session.ts'
import { FIXTURE_FILES, withLab } from './test-fixture.ts'

const SECRET = 's'.repeat(40)
const ORIGIN = 'https://site.example'
Object.assign(process.env, {
  EDIT_GITHUB_APP_CLIENT_ID: 'Iv1.abc',
  EDIT_GITHUB_APP_CLIENT_SECRET: 'shh',
  EDIT_SESSION_SECRET: SECRET,
  EDIT_ALLOWED_USER_ID: '42',
  EDIT_ORIGIN: ORIGIN,
})
delete process.env.EDIT_DEV_FAKE

const enc = new TextEncoder()
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])

function seeded(set: ContentSet = withLab(), modes: Record<string, string> = {}): FakeGit {
  const files: Record<string, Uint8Array> = {}
  for (const f of FILES) files[f.path] = enc.encode(JSON.stringify(set[f.id], null, 2) + '\n')
  for (const [p, t] of Object.entries(set.bodies ?? {})) files[p] = enc.encode(t)
  for (const p of FIXTURE_FILES) files[`public${p}`] = PNG
  for (const p of Object.keys(modes)) files[p] ??= enc.encode('../../app/page.tsx')
  return fakeGit(files, { modes })
}

async function put(git: FakeGit, body: unknown, { origin = ORIGIN }: { origin?: string | null } = {}) {
  const cookie = await seal({ token: 't', userId: 42, login: 'a', exp: Date.now() + 60_000 }, SECRET)
  const headers: Record<string, string> = { cookie: `${COOKIE}=${cookie}`, 'content-type': 'application/json' }
  if (origin) headers.origin = origin
  const req = new Request(`${ORIGIN}/api/edit/content`, { method: 'PUT', headers, body: JSON.stringify(body) })
  const res = await editRoute(true, putFiles, () => git)(req, undefined)
  return { status: res.status, body: (await res.json()) as { ok: boolean; message: string; path?: string; issues?: { path: string; message: string; file?: string }[]; commit?: string } }
}

const json = (v: unknown) => JSON.stringify(v, null, 2) + '\n'

/** The lab.json change and new body for one more note, which links to the first entry. */
async function newNote(git: FakeGit, body = 'The second one builds on [[first|the first note]].\n') {
  const l = await load(git)
  const lab = structuredClone(l.files.lab.data) as { entries: object[] }
  lab.entries.push({ id: 'second', slug: 'second', section: 'bench', kind: 'note', title: 'Second note', published: '2026-11-02', keyLine: 'Builds on the first.' })
  return [
    { path: 'content/data/lab.json', content: json(lab), sha: l.files.lab.sha },
    { path: 'content/lab/bench/second.md', content: body, sha: null },
  ]
}

test('a new note with a body and a [[link]] saves as one commit holding the JSON and the .md', async () => {
  const git = seeded()
  const before = git.commits()
  const r = await put(git, { files: await newNote(git), message: 'Add the second note' })
  assert.equal(r.status, 200, r.body.message)
  assert.equal(git.commits(), before + 1)
  assert.match(git.lastMessage(), /^Add the second note\n\nEdited-via: \/edit$/)
  assert.match(git.read('content/data/lab.json'), /"id": "second"/)
  assert.equal(git.read('content/lab/bench/second.md'), 'The second one builds on [[first|the first note]].\n')
  const diff = await git.diff((await git.head()).commit)
  assert.deepEqual(diff.files.map((f) => f.path).sort(), ['content/data/lab.json', 'content/lab/bench/second.md'])
})

test('a save that breaks a Lab rule is refused with its path, and nothing is committed', async () => {
  const git = seeded()
  const before = git.commits()
  const r = await put(git, { files: await newNote(git, 'This links to [[nowhere|an entry that does not exist]].\n') })
  assert.equal(r.status, 422)
  const issue = r.body.issues?.find((i) => /names no entry/.test(i.message))
  assert.ok(issue, JSON.stringify(r.body))
  assert.equal(issue.path, 'lab.bodies.second')
  assert.equal(issue.file, 'content/lab/bench/second.md')
  assert.match(issue.message, /rule L/)
  assert.equal(git.commits(), before)
})

test('a body no entry owns is refused, so a rename has to move its body', async () => {
  const git = seeded()
  const r = await put(git, { files: [{ path: 'content/lab/bench/stray.md', content: 'Nobody reads me.\n', sha: null }] })
  assert.equal(r.status, 422)
  assert.ok(r.body.issues?.some((i) => i.file === 'content/lab/bench/stray.md' && /belongs to no entry/.test(i.message)))
})

test('renaming an entry moves its body in the same commit', async () => {
  const git = seeded()
  const l = await load(git)
  const lab = structuredClone(l.files.lab.data) as { entries: { slug: string }[] }
  lab.entries[0].slug = 'renamed'
  const r = await put(git, {
    files: [
      { path: 'content/data/lab.json', content: json(lab), sha: l.files.lab.sha },
      { path: 'content/lab/bench/renamed.md', content: l.bodies['content/lab/bench/first.md'].text, sha: null },
      { path: 'content/lab/bench/first.md', content: null, sha: l.bodies['content/lab/bench/first.md'].sha },
    ],
  })
  assert.equal(r.status, 200, r.body.message)
  assert.ok(git.has('content/lab/bench/renamed.md'))
  assert.ok(!git.has('content/lab/bench/first.md'))
})

for (const [why, path] of [
  ['code', 'app/page.tsx'],
  ['the contract', 'content/lab/API.md'],
  ['the demo set', `${DEMO_CONTENT}/bench/first.md`],
  ['the fixture', 'content/lab/fixture/x/y.md'],
  ['the read-only unfurls', 'content/data/lab-unfurls.json'],
  ['a file that is not markdown', 'content/lab/bench/first.txt'],
  ['an upper-case segment', 'content/lab/Bench/first.md'],
  ['the egg, from the content route', 'content/lab/egg/manifest.json'],
] as const)
  test(`a write outside the allowlist is refused: ${why}`, async () => {
    const git = seeded()
    const before = git.commits()
    const r = await put(git, { files: [{ path, content: 'x', sha: null }] })
    assert.equal(r.status, 400, JSON.stringify(r.body))
    assert.equal(r.body.path, path)
    assert.equal(git.commits(), before)
  })

for (const [why, path, reason] of [
  ['..', 'content/lab/bench/../../../app/page.md', /climbs out/],
  ['an absolute path', '/content/lab/bench/first.md', /absolute/],
  ['a backslash', 'content\\lab\\bench\\first.md', /backslash/],
  ['NUL', 'content/lab/bench/first.md\u0000.png', /NUL/],
  ['an empty segment', 'content/lab//bench/first.md', /empty/],
] as const)
  test(`a path with ${why} is refused`, async () => {
    const git = seeded()
    const r = await put(git, { files: [{ path, content: 'x', sha: null }] })
    assert.equal(r.status, 400)
    assert.match(r.body.message, reason)
  })

test('a write through a symlinked folder is refused', async () => {
  const git = seeded(withLab(), { 'content/lab/bench': '120000' })
  const before = git.commits()
  const r = await put(git, { files: [{ path: 'content/lab/bench/second.md', content: 'x', sha: null }] })
  assert.equal(r.status, 400)
  assert.match(r.body.message, /symlink/)
  assert.equal(git.commits(), before)
})

test('a write onto a symlink is refused, and load never reads one as a body', async () => {
  const set = withLab()
  const git = seeded(set, { 'content/lab/bench/link.md': '120000' })
  assert.ok(!('content/lab/bench/link.md' in (await load(git)).bodies))
  const r = await put(git, { files: [{ path: 'content/lab/bench/link.md', content: 'x', sha: null }] })
  assert.equal(r.status, 400)
  assert.match(r.body.message, /symlink/)
})

test('a write with a bad Origin, or none, is refused before anything is read', async () => {
  const git = seeded()
  const before = git.commits()
  for (const origin of ['https://evil.example', null]) {
    const r = await put(git, { files: await newNote(git) }, { origin })
    assert.equal(r.status, 403)
  }
  assert.equal(git.commits(), before)
})

test('every write has a size limit: a body, a JSON file, the request, the number of files', async () => {
  const git = seeded()
  const big = 'x'.repeat(257 * 1024)
  const l = await load(git)
  let r = await put(git, { files: [{ path: 'content/lab/bench/first.md', content: big, sha: l.bodies['content/lab/bench/first.md'].sha }] })
  assert.equal(r.status, 413)
  r = await put(git, { files: [{ path: 'content/data/lab-terms.json', content: JSON.stringify([{ pad: 'x'.repeat(513 * 1024) }]), sha: l.files.labTerms.sha }] })
  assert.equal(r.status, 413)
  r = await put(git, { files: [{ path: 'content/lab/bench/first.md', content: 'y'.repeat(2.1 * 1024 * 1024), sha: null }] })
  assert.equal(r.status, 413)
  r = await put(git, { files: Array.from({ length: 201 }, (_, i) => ({ path: `content/lab/bench/n${i}.md`, content: 'x', sha: null })) })
  assert.equal(r.status, 413)
})

test('a stale sha is a conflict, not an overwrite', async () => {
  const git = seeded()
  const l = await load(git)
  const r = await put(git, { files: [{ path: 'content/lab/bench/first.md', content: 'New words with [[t:k|a term]].\n', sha: 'stale' }] })
  assert.equal(r.status, 409)
  assert.equal(git.read('content/lab/bench/first.md'), l.bodies['content/lab/bench/first.md'].text)
})

test('only a body can be deleted', async () => {
  const git = seeded()
  const l = await load(git)
  const r = await put(git, { files: [{ path: 'content/data/lab-terms.json', content: null, sha: l.files.labTerms.sha }] })
  assert.equal(r.status, 400)
})
