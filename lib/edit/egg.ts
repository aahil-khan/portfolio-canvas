import { validateEggManifest, CAPTION_PARTS_MAX, ID_RE, type CaptionPart, type EggClip, type EggManifest } from '../lab/egg/manifest.ts'
import { applyFlags, clipFile, orphans, round } from '../lab/egg/ops.ts'
import { open, parseKey, seal, sealedId } from '../lab/egg/seal.ts'
import { oggOpusDuration, wavDuration } from './egg-file.ts'
import { GitConflict, type Git, type TreeEntry } from './github.ts'
import { EGG_DIR, blockedByTree, checkPath } from './paths.ts'
import { AUDIO_KINDS, sniff, type Sniffed } from './sniff.ts'

/**
 * The name egg's recordings, edited at `/edit` (the panel in `components/edit/egg.tsx`): listed,
 * played, added, removed, reordered, captioned and flagged, over what is on `main` right now.
 *
 * The repo is public, so nothing here ever writes plaintext: the manifest is sealed again under
 * `LAB_EGG_KEY` on every save and each clip is sealed as it arrives, and one save is one commit
 * holding only `content/lab/egg/*.bin` (paths.ts allows those only with `{ egg: true }`, which
 * only this module passes). A manifest that fails `validateEggManifest` is refused before any
 * commit, as the build would refuse it. A clip no row names any more is deleted in the same
 * commit, as `npm run egg` deletes it. Commit messages are fixed, never a caption.
 *
 * Nothing here logs. Errors that reach the route's `console.error` carry no caption and no audio.
 */

export const EGG_MANIFEST = `${EGG_DIR}/manifest.bin`
/** One upload. A minute of Opus at 32 kbps is 240 KB; this leaves room for WAV and phone files. */
export const MAX_AUDIO = 5 * 1024 * 1024
/** A save's JSON: thirteen clips' worth of captions and flags is under 10 KB. */
export const MAX_EGG_JSON = 64 * 1024
export const MAX_CLIPS = 60
/** The measured duration may differ from the file's own by this much, seconds. */
const DURATION_SLACK = 0.1

export const EGG_MESSAGES = {
  add: 'Easter egg: add a recording',
  revise: 'Easter egg: edit the recordings',
} as const

export const MIME: Record<string, string> = { ogg: 'audio/ogg', wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4' }

const dec = new TextDecoder()
const enc = new TextEncoder()

export const eggKey = (env: Record<string, string | undefined> = process.env) => parseKey(env.LAB_EGG_KEY)

/** What the panel opens with. `base` is the manifest's blob sha (null: there is none yet), sent back with every save. */
export type EggState =
  | { ok: true; key: false }
  | { ok: true; key: true; broken: string }
  | { ok: true; key: true; base: string | null; clips: EggClip[]; issues: { at: string; message: string }[] }

export type EggSaveResult = { ok: true; commit: string; base: string | null; id?: string } | { ok: false; status: 400 | 409 | 413 | 415 | 422 | 503; message: string; issues?: { at: string; message: string }[] }

const plain = (e: TreeEntry | undefined) => !!e && e.type === 'blob' && (!e.mode || e.mode.startsWith('100'))
const CONFLICT = 'The recordings changed somewhere else since you opened them. Reload, then redo your edit.'
const NO_KEY = 'The server has no LAB_EGG_KEY, so the recordings cannot be opened or written here.'
const BROKEN = 'LAB_EGG_KEY does not open the manifest on main. Nothing can be saved until it does.'

async function snapshot(git: Git) {
  const head = await git.head()
  const byPath = new Map((await git.tree(head.tree)).map((e) => [e.path, e]))
  return { head, byPath }
}

/** The manifest as it is on `main`: its sha, and the manifest, or `broken` when the key does not open it. */
async function current(git: Git, key: Buffer, byPath: Map<string, TreeEntry>): Promise<{ base: string | null; manifest: EggManifest } | { broken: string }> {
  const e = byPath.get(EGG_MANIFEST)
  if (!e) return { base: null, manifest: { v: 1, clips: [] } }
  if (!plain(e)) return { broken: `${EGG_MANIFEST} is not a plain file` }
  try {
    const m = JSON.parse(dec.decode(open(await git.blob(e.sha), key))) as EggManifest
    if (!m || !Array.isArray(m.clips)) return { broken: BROKEN }
    return { base: e.sha, manifest: m }
  } catch {
    return { broken: BROKEN }
  }
}

export async function loadEgg(git: Git, key: Buffer | null): Promise<EggState> {
  if (!key) return { ok: true, key: false }
  const { byPath } = await snapshot(git)
  const c = await current(git, key, byPath)
  if ('broken' in c) return { ok: true, key: true, broken: c.broken }
  return { ok: true, key: true, base: c.base, clips: c.manifest.clips, issues: validateEggManifest(c.manifest) }
}

/** One clip's audio, decrypted, and its type: only a clip the manifest on `main` names. */
export async function eggClip(git: Git, key: Buffer | null, id: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (!key || !ID_RE.test(id)) return null
  const { byPath } = await snapshot(git)
  const c = await current(git, key, byPath)
  if ('broken' in c || !c.manifest.clips.some((x) => x.id === id)) return null
  const e = byPath.get(`${EGG_DIR}/${clipFile(id)}`)
  if (!plain(e)) return null
  try {
    const bytes = new Uint8Array(open(await git.blob(e!.sha), key))
    const kind = sniff(bytes)
    return kind && AUDIO_KINDS.has(kind) ? { bytes, type: MIME[kind] } : null
  } catch {
    return null
  }
}

/**
 * Seals `m` and commits it with `adds`, deleting every sealed clip it no longer names, in one
 * commit on top of `head`. Every path is held to the allowlist and the tree first.
 */
async function commitEgg(git: Git, key: Buffer, snap: Awaited<ReturnType<typeof snapshot>>, m: EggManifest, adds: { path: string; content: Uint8Array }[], message: string): Promise<EggSaveResult> {
  const issues = validateEggManifest(m)
  if (issues.length) return { ok: false, status: 422, issues, message: `The recordings would be invalid: ${issues[0].at} ${issues[0].message}` }
  const inDir = [...snap.byPath.keys()].filter((p) => p.startsWith(`${EGG_DIR}/`) && !p.slice(EGG_DIR.length + 1).includes('/')).map((p) => p.slice(EGG_DIR.length + 1))
  const sealedManifest = seal(enc.encode(JSON.stringify(m)), key)
  const writes: { path: string; content: Uint8Array | null }[] = [
    ...adds,
    { path: EGG_MANIFEST, content: new Uint8Array(sealedManifest) },
    ...orphans(inDir, m).map((f) => ({ path: `${EGG_DIR}/${f}`, content: null })),
  ]
  for (const w of writes) {
    const ok = checkPath(w.path, { egg: true })
    if (!ok.ok || ok.kind !== 'egg') return { ok: false, status: 400, message: `${w.path}: ${ok.ok ? 'not an egg file' : ok.reason}` }
    const blocked = blockedByTree(w.path, (p) => snap.byPath.get(p))
    if (blocked) return { ok: false, status: 400, message: `${w.path}: refused: ${blocked}` }
    if (w.content && w.content.length > 6 * 1024 * 1024) return { ok: false, status: 413, message: `${w.path}: too big` }
  }
  try {
    const commit = await git.commit(snap.head.commit, snap.head.tree, writes, `${message}\n\nEdited-via: /edit`)
    // the manifest's new blob sha, so the panel can save again without a reload
    const after = (await git.tree((await git.head()).tree)).find((e) => e.path === EGG_MANIFEST)
    return { ok: true, commit, base: after?.sha ?? null }
  } catch (e) {
    if (e instanceof GitConflict) return { ok: false, status: 409, message: CONFLICT }
    throw e
  }
}

/** What a save may say about a clip. Its duration, envelope and gain stay as measured. */
export interface ClipEdit {
  id: string
  caption: string
  parts?: CaptionPart[]
  loud?: boolean
  effect?: 'blow'
  blowFrom?: number
  finale?: boolean
}

/** JSON with every object's keys in order, so two manifests that say the same compare equal. */
const canonical = (x: unknown): string =>
  JSON.stringify(x, (_k, v) => (isObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v))

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)

/** A clip's editable fields from the request, or an error. Unknown fields are dropped, never kept. */
function readEdit(x: unknown, i: number): ClipEdit | string {
  if (!isObj(x)) return `clips[${i}] is not an object`
  const { id, caption, parts, loud, effect, blowFrom, finale } = x
  if (typeof id !== 'string' || !ID_RE.test(id)) return `clips[${i}].id is not a clip`
  if (typeof caption !== 'string' || caption.length > CAPTION_PARTS_MAX) return `clips[${i}].caption is not a caption`
  if (parts !== undefined && (!Array.isArray(parts) || parts.length > 20 || !parts.every((p) => isObj(p) && typeof p.at === 'number' && typeof p.text === 'string')))
    return `clips[${i}].parts is not a list of parts`
  if (loud !== undefined && typeof loud !== 'boolean') return `clips[${i}].loud is not true or false`
  if (finale !== undefined && typeof finale !== 'boolean') return `clips[${i}].finale is not true or false`
  if (effect !== undefined && effect !== 'blow') return `clips[${i}].effect is not "blow"`
  if (blowFrom !== undefined && (typeof blowFrom !== 'number' || !Number.isFinite(blowFrom))) return `clips[${i}].blowFrom is not a number`
  return {
    id,
    caption,
    ...(parts ? { parts: (parts as CaptionPart[]).map((p) => ({ at: round(p.at), text: p.text })) } : {}),
    ...(loud ? { loud } : {}),
    ...(effect ? { effect } : {}),
    ...(typeof blowFrom === 'number' ? { blowFrom } : {}),
    ...(finale ? { finale } : {}),
  }
}

/** A clip as stored after an edit: what was measured, then what the edit says. */
function revised(old: EggClip, e: ClipEdit): EggClip | string {
  const c: EggClip = { id: old.id, caption: e.caption.trim(), duration: old.duration, envelope: old.envelope, ...(old.gain !== undefined ? { gain: old.gain } : {}) }
  if (e.parts?.length) {
    c.parts = e.parts.map((p) => ({ at: p.at, text: p.text.trim() }))
    c.caption = c.parts.map((p) => p.text).join(' ')
  }
  const r = applyFlags(c, { loud: !!e.loud, finale: !!e.finale, effect: e.effect ?? 'none', blowFrom: e.effect ? e.blowFrom : undefined })
  return 'error' in r ? r.error : c
}

/**
 * The whole list as the panel has it: order, captions and flags, one row per clip kept. A clip on
 * `main` with no row is removed, with its sealed file. One commit.
 */
export async function reviseEgg(git: Git, key: Buffer | null, body: unknown): Promise<EggSaveResult> {
  if (!key) return { ok: false, status: 503, message: NO_KEY }
  if (!isObj(body) || !Array.isArray(body.clips)) return { ok: false, status: 400, message: 'Nothing to save' }
  if (body.clips.length > MAX_CLIPS) return { ok: false, status: 413, message: `At most ${MAX_CLIPS} recordings` }
  const base = body.base === null ? null : typeof body.base === 'string' ? body.base : undefined
  if (base === undefined) return { ok: false, status: 400, message: 'Missing the manifest it started from' }
  const snap = await snapshot(git)
  const c = await current(git, key, snap.byPath)
  if ('broken' in c) return { ok: false, status: 409, message: c.broken }
  if (c.base !== base) return { ok: false, status: 409, message: CONFLICT }
  const byId = new Map(c.manifest.clips.map((x) => [x.id, x]))
  const seen = new Set<string>()
  const clips: EggClip[] = []
  for (const [i, x] of body.clips.entries()) {
    const e = readEdit(x, i)
    if (typeof e === 'string') return { ok: false, status: 400, message: e }
    const old = byId.get(e.id)
    if (!old) return { ok: false, status: 409, message: `clips[${i}] is not one of the recordings on main` }
    if (seen.has(e.id)) return { ok: false, status: 400, message: `clips[${i}] is listed twice` }
    seen.add(e.id)
    const r = revised(old, e)
    if (typeof r === 'string') return { ok: false, status: 422, message: `clips[${i}]: ${r}` }
    clips.push(r)
  }
  const m: EggManifest = { v: 1, clips }
  if (canonical(m) === canonical(c.manifest)) return { ok: true, commit: snap.head.commit, base: c.base }
  return commitEgg(git, key, snap, m, [], EGG_MESSAGES.revise)
}

/** What the panel measured of a new clip in the browser (`components/edit/egg-audio.ts`). */
export interface AddMeta {
  caption: string
  parts?: CaptionPart[]
  loud?: boolean
  duration: number
  envelope: number[]
  gain?: number
}

const audioDuration = (b: Uint8Array, kind: Sniffed) => (kind === 'ogg' ? oggOpusDuration(b) : kind === 'wav' ? wavDuration(b) : undefined)

/**
 * One new recording, sealed and appended to the list, with the manifest, in one commit. The bytes
 * must be audio by their content; an Ogg Opus or WAV file must be whole and as long as the panel
 * says. MP3 and M4A are taken as uploaded (the panel itself always sends Opus, or WAV).
 */
export async function addEggClip(git: Git, key: Buffer | null, bytes: Uint8Array, metaRaw: unknown, base: unknown): Promise<EggSaveResult> {
  if (!key) return { ok: false, status: 503, message: NO_KEY }
  if (bytes.length > MAX_AUDIO) return { ok: false, status: 413, message: `Too big — a recording is at most ${MAX_AUDIO / 1024 / 1024} MB` }
  const kind = sniff(bytes)
  if (!kind || !AUDIO_KINDS.has(kind)) return { ok: false, status: 415, message: 'That is not audio: WAV, Ogg Opus, MP3 or M4A only' }
  if (!isObj(metaRaw)) return { ok: false, status: 400, message: 'Missing what was measured' }
  const { duration, envelope, gain } = metaRaw
  if (typeof duration !== 'number' || !Array.isArray(envelope) || envelope.length > 60 * 25 + 4 || (gain !== undefined && typeof gain !== 'number'))
    return { ok: false, status: 400, message: 'What was measured is not a duration and an envelope' }
  const own = audioDuration(bytes, kind)
  if (own === null) return { ok: false, status: 415, message: `That ${kind.toUpperCase()} file is cut short or damaged` }
  if (own !== undefined && Math.abs(own - duration) > DURATION_SLACK) return { ok: false, status: 400, message: `The file plays ${round(own)} s, not ${duration} s` }
  const b = base === null || base === '' ? null : typeof base === 'string' ? base : undefined
  if (b === undefined) return { ok: false, status: 400, message: 'Missing the manifest it started from' }

  const snap = await snapshot(git)
  const c = await current(git, key, snap.byPath)
  if ('broken' in c) return { ok: false, status: 409, message: c.broken }
  if (c.base !== b) return { ok: false, status: 409, message: CONFLICT }
  if (c.manifest.clips.length >= MAX_CLIPS) return { ok: false, status: 413, message: `At most ${MAX_CLIPS} recordings` }

  const e = readEdit({ ...metaRaw, id: '0'.repeat(32), effect: undefined, blowFrom: undefined, finale: undefined }, c.manifest.clips.length)
  if (typeof e === 'string') return { ok: false, status: 400, message: e }
  const sealed = new Uint8Array(seal(bytes, key))
  const id = sealedId(sealed)
  const clip: EggClip = {
    id,
    caption: e.caption.trim(),
    ...(e.parts?.length ? { parts: e.parts.map((p) => ({ at: p.at, text: p.text.trim() })) } : {}),
    ...(e.loud ? { loud: true } : {}),
    ...(typeof gain === 'number' && gain > 0 ? { gain: round(gain, 1) } : {}),
    duration: round(duration),
    envelope: (envelope as unknown[]).map((v) => (typeof v === 'number' ? round(v) : NaN)),
  }
  if (clip.parts) clip.caption = clip.parts.map((p) => p.text).join(' ')
  const m: EggManifest = { v: 1, clips: [...c.manifest.clips, clip] }
  const r = await commitEgg(git, key, snap, m, [{ path: `${EGG_DIR}/${clipFile(id)}`, content: sealed }], EGG_MESSAGES.add)
  return r.ok ? { ...r, id } : r
}
