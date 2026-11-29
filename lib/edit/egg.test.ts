/**
 * The egg panel's saves, through the routes' own guard and handlers, over the fake GitHub seeded
 * with the check's fixture clips and their public test key: each add, reorder and remove is one
 * commit of `.bin` files only, every committed blob opens under the key and holds no plaintext,
 * and every refusal (Origin, owner, size, content, manifest, key, a stale base) commits nothing.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

import { validateEggManifest, type EggClip, type EggManifest } from '../lab/egg/manifest.ts'
import { open, parseKey } from '../lab/egg/seal.ts'
import { oggOpusDuration } from './egg-file.ts'
import { getEgg, getEggClip, postEgg, putEgg } from './egg-routes.ts'
import { EGG_MANIFEST, MAX_AUDIO } from './egg.ts'
import { fakeGit, type FakeGit } from './fake-github.ts'
import type { Git } from './github.ts'
import { editRoute } from './route.ts'
import { COOKIE, seal as sealSession } from './session.ts'

const SECRET = 's'.repeat(40)
const ORIGIN = 'https://site.example'
const FIXTURE = 'content/lab/fixture/egg'
const KEY_B64 = fs.readFileSync(`${FIXTURE}/fixture-key.txt`, 'utf8').trim()
const KEY = parseKey(KEY_B64)!
Object.assign(process.env, {
  EDIT_GITHUB_APP_CLIENT_ID: 'Iv1.abc',
  EDIT_GITHUB_APP_CLIENT_SECRET: 'shh',
  EDIT_SESSION_SECRET: SECRET,
  EDIT_ALLOWED_USER_ID: '42',
  EDIT_ORIGIN: ORIGIN,
  LAB_EGG_KEY: KEY_B64,
})
delete process.env.EDIT_DEV_FAKE

const dec = new TextDecoder()
const FIXTURE_MANIFEST = JSON.parse(open(fs.readFileSync(`${FIXTURE}/manifest.bin`), KEY).toString('utf8')) as EggManifest
const CAPTIONS = FIXTURE_MANIFEST.clips.flatMap((c) => [c.caption, ...(c.parts ?? []).map((p) => p.text)])
/** A real Ogg Opus clip, the fixture's first, decrypted. */
const OGG = new Uint8Array(open(fs.readFileSync(`${FIXTURE}/${FIXTURE_MANIFEST.clips[0].id}.bin`), KEY))
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(64).fill(7)])

function seeded(): FakeGit {
  const files: Record<string, Uint8Array> = { 'README.md': new TextEncoder().encode('# hi\n') }
  for (const f of fs.readdirSync(FIXTURE)) if (f.endsWith('.bin')) files[`content/lab/egg/${f}`] = fs.readFileSync(`${FIXTURE}/${f}`)
  return fakeGit(files)
}

type Handler = (git: Git, req: Request) => Promise<Response>
async function call(git: FakeGit, method: string, handler: Handler, body?: BodyInit, { origin = ORIGIN as string | null, user = 42, path = '/api/edit/egg', headers = {} as Record<string, string> } = {}) {
  const cookie = await sealSession({ token: 't', userId: user, login: 'a', exp: Date.now() + 60_000 }, SECRET)
  const h: Record<string, string> = { cookie: `${COOKIE}=${cookie}`, ...headers }
  if (origin) h.origin = origin
  if (typeof body === 'string') h['content-type'] = 'application/json'
  const req = new Request(`${ORIGIN}${path}`, { method, headers: h, body })
  return editRoute(method !== 'GET', handler, () => git)(req, undefined)
}

async function state(git: FakeGit) {
  const r = await call(git, 'GET', getEgg)
  return (await r.json()) as { key: boolean; base: string | null; clips: EggClip[]; broken?: string; issues: unknown[] }
}

function addForm(bytes: Uint8Array, meta: Record<string, unknown>, base: string | null) {
  const form = new FormData()
  form.set('file', new Blob([bytes as BlobPart]), 'anything.mp3')
  form.set('meta', JSON.stringify(meta))
  form.set('base', base ?? '')
  return form
}
const oggMeta = (extra: Record<string, unknown> = {}) => ({ caption: 'A new one', duration: oggOpusDuration(OGG), envelope: [0, 0.5, 1, 0.5, 0], ...extra })

/** The files the last commit touched. */
async function lastDiff(git: FakeGit) {
  return (await git.diff((await git.head()).commit)).files
}

/** The manifest on the fake's head, opened with the key. */
async function headManifest(git: FakeGit): Promise<EggManifest> {
  const e = (await git.tree((await git.head()).tree)).find((x) => x.path === EGG_MANIFEST)!
  return JSON.parse(dec.decode(open(await git.blob(e.sha), KEY)))
}

const edits = (clips: EggClip[]) => clips.map(({ id, caption, parts, loud, effect, blowFrom, finale }) => ({ id, caption, parts, loud, effect, blowFrom, finale }))

test('the owner sees the recordings decrypted, with the base to save against', async () => {
  const s = await state(seeded())
  assert.equal(s.key, true)
  assert.equal(s.clips.length, 13)
  assert.deepEqual(s.clips.map((c) => c.caption), FIXTURE_MANIFEST.clips.map((c) => c.caption))
  assert.deepEqual(s.issues, [])
  assert.ok(s.base)
})

test('a recording plays for the owner, with its type and ranges; an id the manifest does not name is a 404', async () => {
  const git = seeded()
  const id = FIXTURE_MANIFEST.clips[0].id
  const r = await call(git, 'GET', (g, req) => getEggClip(g, req, id), undefined, { path: `/api/edit/egg/${id}` })
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('content-type'), 'audio/ogg')
  assert.equal(r.headers.get('cache-control'), 'no-store')
  assert.match(r.headers.get('x-robots-tag') ?? '', /noindex/)
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), OGG)
  const part = await call(git, 'GET', (g, req) => getEggClip(g, req, id), undefined, { headers: { range: 'bytes=0-9' } })
  assert.equal(part.status, 206)
  assert.equal((await part.arrayBuffer()).byteLength, 10)
  const none = await call(git, 'GET', (g, req) => getEggClip(g, req, 'f'.repeat(32)))
  assert.equal(none.status, 404)
  const notId = await call(git, 'GET', (g, req) => getEggClip(g, req, '../manifest'))
  assert.equal(notId.status, 404)
})

test('adding a recording is one commit holding only .bin files: the sealed clip and the manifest', async () => {
  const git = seeded()
  const { base } = await state(git)
  const before = git.commits()
  const r = await call(git, 'POST', postEgg, addForm(OGG, oggMeta({ loud: true, gain: 2 }), base))
  const body = (await r.json()) as { ok: boolean; id: string; message?: string }
  assert.equal(r.status, 200, body.message)
  assert.equal(git.commits(), before + 1)
  const files = await lastDiff(git)
  assert.deepEqual(files.map((f) => f.path).sort(), [`content/lab/egg/${body.id}.bin`, EGG_MANIFEST].sort())
  assert.ok(files.every((f) => /^content\/lab\/egg\/[a-z0-9]+\.bin$/.test(f.path)))
  const m = await headManifest(git)
  assert.equal(m.clips.length, 14)
  assert.deepEqual(validateEggManifest(m), [])
  const added = m.clips[13]
  assert.equal(added.id, body.id)
  assert.equal(added.caption, 'A new one')
  assert.equal(added.loud, true)
  assert.equal(added.gain, 2)
  // the sealed file opens to exactly the bytes uploaded
  assert.deepEqual(new Uint8Array(open(git.readBytes(`content/lab/egg/${body.id}.bin`), KEY)), OGG)
  assert.equal(git.lastMessage(), 'Easter egg: add a recording\n\nEdited-via: /edit')
})

test('reordering is one commit rewriting only the manifest; removing one deletes its sealed file in the same commit', async () => {
  const git = seeded()
  let s = await state(git)
  const order = [s.clips[2], s.clips[0], s.clips[1], ...s.clips.slice(3)]
  let r = await call(git, 'PUT', putEgg, JSON.stringify({ base: s.base, clips: edits(order) }))
  assert.equal(r.status, 200, ((await r.json()) as { message?: string }).message)
  assert.deepEqual((await lastDiff(git)).map((f) => f.path), [EGG_MANIFEST])
  assert.deepEqual((await headManifest(git)).clips.map((c) => c.id), order.map((c) => c.id))

  s = await state(git)
  const gone = s.clips[1]
  const before = git.commits()
  r = await call(git, 'PUT', putEgg, JSON.stringify({ base: s.base, clips: edits(s.clips.filter((c) => c.id !== gone.id)) }))
  assert.equal(r.status, 200)
  assert.equal(git.commits(), before + 1)
  const files = await lastDiff(git)
  assert.deepEqual(files.map((f) => `${f.status} ${f.path}`).sort(), [`modified ${EGG_MANIFEST}`, `removed content/lab/egg/${gone.id}.bin`].sort())
  assert.equal(git.has(`content/lab/egg/${gone.id}.bin`), false)
  assert.equal((await headManifest(git)).clips.length, 12)
})

test('captions, parts and flags are saved; duration, envelope and gain stay as measured, whatever is sent', async () => {
  const git = seeded()
  const s = await state(git)
  const clips = edits(s.clips) as Record<string, unknown>[]
  clips[0] = { ...clips[0], caption: 'Hello there', loud: true, duration: 50, envelope: [1], gain: 6 }
  clips[1] = { ...clips[1], caption: '', parts: [{ at: 0, text: 'One' }, { at: 0.4, text: 'two' }] }
  const r = await call(git, 'PUT', putEgg, JSON.stringify({ base: s.base, clips }))
  assert.equal(r.status, 200)
  const m = await headManifest(git)
  assert.equal(m.clips[0].caption, 'Hello there')
  assert.equal(m.clips[0].loud, true)
  assert.equal(m.clips[0].duration, s.clips[0].duration)
  assert.deepEqual(m.clips[0].envelope, s.clips[0].envelope)
  assert.equal(m.clips[0].gain, undefined)
  assert.equal(m.clips[1].caption, 'One two')
  assert.deepEqual(m.clips[1].parts, [{ at: 0, text: 'One' }, { at: 0.4, text: 'two' }])
  // the blow keeps where it starts, and loses it with the effect
  assert.equal(m.clips[11].blowFrom, s.clips[11].blowFrom)
})

test('a manifest that fails validateEggManifest is refused before any commit', async () => {
  const git = seeded()
  const s = await state(git)
  const before = git.commits()
  // the finale moved away from the blow
  const moved = edits([s.clips[12], ...s.clips.slice(0, 12)])
  let r = await call(git, 'PUT', putEgg, JSON.stringify({ base: s.base, clips: moved }))
  assert.equal(r.status, 422)
  assert.match(((await r.json()) as { message: string }).message, /finale/)
  // a blow with no finale after it
  const noFinale = edits(s.clips).map((c) => ({ ...c, finale: false }))
  r = await call(git, 'PUT', putEgg, JSON.stringify({ base: s.base, clips: noFinale }))
  assert.equal(r.status, 422)
  // an empty caption
  r = await call(git, 'PUT', putEgg, JSON.stringify({ base: s.base, clips: edits(s.clips).map((c, i) => (i ? c : { ...c, caption: ' ' })) }))
  assert.equal(r.status, 422)
  // a clip that is not on main
  r = await call(git, 'PUT', putEgg, JSON.stringify({ base: s.base, clips: [...edits(s.clips), { id: 'a'.repeat(32), caption: 'x' }] }))
  assert.equal(r.status, 409)
  // an added clip with a bad envelope
  r = await call(git, 'POST', postEgg, addForm(OGG, oggMeta({ envelope: [2] }), s.base))
  assert.equal(r.status, 422)
  assert.equal(git.commits(), before)
})

test('a bad Origin, a missing one, a signed-out request and someone other than the owner are refused, and nothing is committed', async () => {
  const git = seeded()
  const s = await state(git)
  const before = git.commits()
  const put = () => JSON.stringify({ base: s.base, clips: edits(s.clips.slice(1)) })
  assert.equal((await call(git, 'PUT', putEgg, put(), { origin: 'https://evil.example' })).status, 403)
  assert.equal((await call(git, 'PUT', putEgg, put(), { origin: null })).status, 403)
  assert.equal((await call(git, 'POST', postEgg, addForm(OGG, oggMeta(), s.base), { origin: 'https://evil.example' })).status, 403)
  assert.equal((await call(git, 'PUT', putEgg, put(), { user: 7 })).status, 403)
  assert.equal((await call(git, 'POST', postEgg, addForm(OGG, oggMeta(), s.base), { user: 7 })).status, 403)
  assert.equal((await call(git, 'GET', getEgg, undefined, { user: 7 })).status, 403)
  const id = s.clips[0].id
  assert.equal((await call(git, 'GET', (g, req) => getEggClip(g, req, id), undefined, { user: 7 })).status, 403)
  const anon = await editRoute(false, getEgg, () => git)(new Request(`${ORIGIN}/api/edit/egg`), undefined)
  assert.equal(anon.status, 401)
  assert.equal(git.commits(), before)
})

test('an upload over 5 MB is refused, by its header and by its bytes', async () => {
  const git = seeded()
  const { base } = await state(git)
  const before = git.commits()
  const big = new Uint8Array(MAX_AUDIO + 1)
  big.set(OGG)
  let r = await call(git, 'POST', postEgg, addForm(big, oggMeta(), base))
  assert.equal(r.status, 413)
  // a Content-Length that lies is no way past it: the body is counted as it is read
  const form = addForm(big, oggMeta(), base)
  const req = new Request(`${ORIGIN}/api/edit/egg`, { method: 'POST', body: form })
  const stream = req.body!
  const cookie = await sealSession({ token: 't', userId: 42, login: 'a', exp: Date.now() + 60_000 }, SECRET)
  r = await editRoute(true, postEgg, () => git)(
    new Request(`${ORIGIN}/api/edit/egg`, { method: 'POST', body: stream, headers: { cookie: `${COOKIE}=${cookie}`, origin: ORIGIN, 'content-type': req.headers.get('content-type')!, 'content-length': '10' }, duplex: 'half' } as RequestInit),
    undefined,
  )
  assert.equal(r.status, 413)
  assert.equal(git.commits(), before)
})

test('only audio by its content: a renamed PNG, a cut-off Ogg, a damaged page and a wrong duration are refused', async () => {
  const git = seeded()
  const { base } = await state(git)
  const before = git.commits()
  let r = await call(git, 'POST', postEgg, addForm(PNG, oggMeta(), base))
  assert.equal(r.status, 415)
  r = await call(git, 'POST', postEgg, addForm(OGG.subarray(0, 30), oggMeta(), base))
  assert.equal(r.status, 415)
  r = await call(git, 'POST', postEgg, addForm(OGG.subarray(0, OGG.length - 40), oggMeta(), base))
  assert.equal(r.status, 415)
  const damaged = OGG.slice()
  damaged[damaged.length - 5] ^= 0xff
  r = await call(git, 'POST', postEgg, addForm(damaged, oggMeta(), base))
  assert.equal(r.status, 415)
  r = await call(git, 'POST', postEgg, addForm(OGG, oggMeta({ duration: 30 }), base))
  assert.equal(r.status, 400)
  assert.equal(git.commits(), before)
})

test('a stale base is a conflict, and nothing is committed', async () => {
  const git = seeded()
  const s = await state(git)
  assert.equal((await call(git, 'PUT', putEgg, JSON.stringify({ base: s.base, clips: edits(s.clips.slice(1)) }))).status, 200)
  const before = git.commits()
  assert.equal((await call(git, 'PUT', putEgg, JSON.stringify({ base: s.base, clips: edits(s.clips) }))).status, 409)
  assert.equal((await call(git, 'POST', postEgg, addForm(OGG, oggMeta(), s.base))).status, 409)
  assert.equal(git.commits(), before)
})

test('without LAB_EGG_KEY the panel is told so and every write is refused; a key that does not open the manifest writes nothing', async () => {
  const git = seeded()
  const s = await state(git)
  const before = git.commits()
  try {
    delete process.env.LAB_EGG_KEY
    assert.deepEqual(await state(git), { ok: true, key: false })
    assert.equal((await call(git, 'PUT', putEgg, JSON.stringify({ base: s.base, clips: [] }))).status, 503)
    assert.equal((await call(git, 'POST', postEgg, addForm(OGG, oggMeta(), s.base))).status, 503)
    process.env.LAB_EGG_KEY = Buffer.alloc(32, 9).toString('base64')
    const broken = await state(git)
    assert.match(broken.broken ?? '', /does not open/)
    assert.equal('clips' in broken, false)
    // never a fresh manifest over one it cannot read: that would wipe every recording
    assert.equal((await call(git, 'PUT', putEgg, JSON.stringify({ base: s.base, clips: [] }))).status, 409)
    assert.equal((await call(git, 'POST', postEgg, addForm(OGG, oggMeta(), s.base))).status, 409)
  } finally {
    process.env.LAB_EGG_KEY = KEY_B64
  }
  assert.equal(git.commits(), before)
})

test('no plaintext in any committed blob: every egg file opens under the key, and no caption or audio is in the clear', async () => {
  const git = seeded()
  let s = await state(git)
  const secret = 'A caption nobody may read in the repo'
  let r = await call(git, 'POST', postEgg, addForm(OGG, oggMeta({ caption: secret }), s.base))
  assert.equal(r.status, 200)
  s = await state(git)
  r = await call(git, 'PUT', putEgg, JSON.stringify({ base: s.base, clips: edits(s.clips).map((c, i) => (i === 0 ? { ...c, caption: `${secret}, again` } : c)) }))
  assert.equal(r.status, 200)
  const needles = [secret, ...CAPTIONS].map((t) => Buffer.from(t))
  let checked = 0
  for (const sha of git.commitShas()) {
    const d = await git.diff(sha)
    assert.ok(!needles.some((n) => d.message.includes(n.toString())), 'a caption in a commit message')
    for (const e of (await git.tree(`tree:${sha}`)).filter((x) => x.path.startsWith('content/lab/egg/'))) {
      const raw = Buffer.from(await git.blob(e.sha))
      assert.ok(e.path.endsWith('.bin'), `${e.path} is not sealed`)
      assert.equal(raw.subarray(0, 4).toString(), 'EGG1')
      assert.equal(raw.includes(Buffer.from('OggS')), false)
      for (const n of needles) assert.equal(raw.includes(n), false)
      const plain = open(raw, KEY)
      if (e.path === EGG_MANIFEST) assert.deepEqual(validateEggManifest(JSON.parse(plain.toString('utf8'))), [])
      else assert.equal(plain.subarray(0, 4).toString(), 'OggS')
      checked++
    }
  }
  assert.ok(checked > 40)
  const m = await headManifest(git)
  assert.equal(m.clips[0].caption, `${secret}, again`)
})
