import { FILES, LAB_STUDY_DIR, type ContentSet, type FileId } from '../../content/schema/index.ts'
import { GitConflict, type Git, type LogEntry, type TreeEntry } from './github.ts'
import { blockedByTree, checkPath, EGGS_DIR, fieldPathOf, isBodyPath, isEggPhoto, isEggPhotoPath, repoPathOf } from './paths.ts'
import { sortLabCopy, validateSet } from './rules.ts'
import type { Issue } from './schema.ts'
import { IMAGE_KINDS, sniff } from './sniff.ts'

/**
 * What the editor can do to the repo: read the content, save a file, upload a picture, list and
 * revert recent edits. Every write is exactly one commit on `main`, and every write that would
 * leave the content invalid is refused before it is committed — so the build that follows a save
 * cannot fail on content.
 */

export const TRAILER = 'Edited-via: /edit'
/** `eggs` is the one private folder: `content/eggs/`, never under `public/` (`paths.ts`). */
export const UPLOAD_DIRS = ['work', 'archive', 'pfp', 'logos', 'eggs'] as const
export const MAX_IMAGE = 5 * 1024 * 1024
export const MAX_PDF = 10 * 1024 * 1024
/** One Lab body. The longest demo essay is under 30 KB. */
export const MAX_BODY = 256 * 1024
/** One JSON file, as written. */
export const MAX_JSON = 512 * 1024
/** Files in one save: a whole Lab's bodies, renamed at once, with room to spare. */
export const MAX_FILES = 200

export interface Loaded {
  head: string
  files: Record<FileId, { sha: string; data: unknown }>
  /** The real Lab set's bodies, by repo path: `content/lab/<section>/<slug>.md`. */
  bodies: Record<string, { sha: string; text: string }>
  /** The real set's study boards, by entry id. Read for validation; not edited here. */
  studies: Record<string, unknown>
  /**
   * Every file a file field can name, as the content writes it: each file under public/
   * (`/work/a.webp`), and the photos in content/eggs/ (`/eggs/a.jpeg`), which no URL serves.
   */
  publicFiles: string[]
}

const dec = new TextDecoder()
const enc = new TextEncoder()
const label = (id: FileId) => FILES.find((f) => f.id === id)!.label
const withTrailer = (message: string) => `${message.trim()}\n\n${TRAILER}`
const subject = (message: string) => message.split('\n')[0]

async function snapshot(git: Git) {
  const head = await git.head()
  const entries = await git.tree(head.tree)
  const byPath = new Map<string, TreeEntry>(entries.map((e) => [e.path, e]))
  const publicFiles = entries.flatMap((e) => (e.type === 'blob' ? (fieldPathOf(e.path) ?? []) : []))
  return { head, byPath, publicFiles }
}

/** A plain file: never a symlink or a submodule, which `/edit` neither reads nor writes through. */
const plain = (e: TreeEntry) => e.type === 'blob' && (!e.mode || e.mode.startsWith('100'))

async function readAll(git: Git, byPath: Map<string, TreeEntry>) {
  const files = {} as Loaded['files']
  const bodies: Loaded['bodies'] = {}
  const studies: Loaded['studies'] = {}
  const studyRe = new RegExp(`^${LAB_STUDY_DIR}/[a-z0-9][a-z0-9-]*\\.json$`)
  await Promise.all([
    ...FILES.map(async (f) => {
      const e = byPath.get(f.path)
      if (!e || !plain(e)) throw new Error(`${f.path} is missing from the repository`)
      files[f.id] = { sha: e.sha, data: JSON.parse(dec.decode(await git.blob(e.sha))) }
    }),
    ...[...byPath.values()]
      .filter((e) => plain(e) && isBodyPath(e.path))
      .map(async (e) => {
        bodies[e.path] = { sha: e.sha, text: dec.decode(await git.blob(e.sha)) }
      }),
    ...[...byPath.values()]
      .filter((e) => plain(e) && studyRe.test(e.path))
      .map(async (e) => {
        const data = JSON.parse(dec.decode(await git.blob(e.sha))) as { id?: string }
        studies[data.id || e.path.slice(LAB_STUDY_DIR.length + 1, -5)] = data
      }),
  ])
  return { files, bodies, studies }
}

type All = Awaited<ReturnType<typeof readAll>>

const setOf = ({ files, bodies, studies }: All): ContentSet => ({
  ...(Object.fromEntries(FILES.map((f) => [f.id, files[f.id].data])) as Record<FileId, unknown>),
  bodies: Object.fromEntries(Object.entries(bodies).map(([p, b]) => [p, b.text])),
  studies,
})

const serialise = (data: unknown) => enc.encode(JSON.stringify(data, null, 2) + '\n')

export async function load(git: Git): Promise<Loaded> {
  const { head, byPath, publicFiles } = await snapshot(git)
  return { head: head.commit, ...(await readAll(git, byPath)), publicFiles }
}

export type SaveResult =
  | { ok: true; commit: string }
  | { ok: false; status: 409 | 422; issues?: Issue[]; message: string }

const CONFLICT = 'This changed somewhere else since you opened it. Reload to get the latest, then redo your edit.'

export async function save(git: Git, id: FileId, data: unknown, baseSha: string, message: string): Promise<SaveResult> {
  const { head, byPath, publicFiles } = await snapshot(git)
  const file = FILES.find((f) => f.id === id)!
  if (file.readOnly) return { ok: false, status: 422, message: `${file.label} is not edited here` }
  if (byPath.get(file.path)?.sha !== baseSha) return { ok: false, status: 409, message: CONFLICT }

  const all = await readAll(git, byPath)
  const files = all.files
  if (id === 'lab') data = sortLabCopy(data)
  const set = { ...setOf(all), [id]: data }
  const known = new Set(publicFiles)
  const issues = validateSet(set, (p) => known.has(p))
  if (issues.length) return { ok: false, status: 422, issues, message: `${issues.length} problem(s) to fix first` }

  // nothing changed: no empty commit, and so no rebuild for nothing
  const bytes = serialise(data)
  if (JSON.stringify(files[id].data) === JSON.stringify(data)) return { ok: true, commit: head.commit }

  try {
    const commit = await git.commit(head.commit, head.tree, [{ path: file.path, content: bytes }], withTrailer(message || `Edit ${label(id)}`))
    return { ok: true, commit }
  } catch (e) {
    if (e instanceof GitConflict) return { ok: false, status: 409, message: CONFLICT }
    throw e
  }
}

/** One file in a multi-file save: its new text (`null` deletes it), and the blob sha it started from (`null`: it did not exist). */
export interface FileChange {
  path: string
  content: string | null
  sha: string | null
}

export type SaveFilesResult =
  | { ok: true; commit: string }
  | { ok: false; status: 400 | 409 | 413 | 422; message: string; path?: string; issues?: Issue[] }

const bad = (status: 400 | 413, path: string, message: string): SaveFilesResult => ({ ok: false, status, path, message: `${path}: ${message}` })

/**
 * Several files in one commit: the Lab's JSON and its bodies together, so a new note and its
 * words, or a renamed entry and its moved body, land at once or not at all.
 *
 * Every path must pass `checkPath` (the allowlist) and must not run through a symlink, a
 * submodule or a file in the tree; every file has a size limit; every sha must still be the one on
 * the branch. Then the whole set, with every change applied, must pass `validateSet`, the build's
 * own rules. JSON is parsed and written back in the repo's format, so a save never churns it.
 */
export async function saveFiles(git: Git, changes: unknown, message: string): Promise<SaveFilesResult> {
  if (!Array.isArray(changes) || !changes.length) return { ok: false, status: 400, message: 'Nothing to save' }
  if (changes.length > MAX_FILES) return { ok: false, status: 413, message: `At most ${MAX_FILES} files in one save` }
  const seen = new Set<string>()
  const parsed: { path: string; kind: 'json' | 'body'; data?: unknown; text: string | null; sha: string | null }[] = []
  for (const c of changes as Partial<FileChange>[]) {
    const where = typeof c?.path === 'string' ? c.path.slice(0, 200) : String(c?.path)
    const ok = checkPath(c?.path)
    if (!ok.ok) return bad(400, where, ok.reason)
    if (ok.kind === 'egg') return bad(400, where, 'the easter egg is written only by its own panel')
    const path = c.path as string
    if (seen.has(path)) return bad(400, path, 'listed twice')
    seen.add(path)
    if (c.sha !== null && typeof c.sha !== 'string') return bad(400, path, 'missing the sha it started from')
    if (c.content === null) {
      if (ok.kind !== 'body') return bad(400, path, 'only a Lab body can be deleted')
      parsed.push({ path, kind: 'body', text: null, sha: c.sha })
      continue
    }
    if (typeof c.content !== 'string') return bad(400, path, 'content must be text')
    const size = enc.encode(c.content).length
    if (ok.kind === 'body') {
      if (size > MAX_BODY) return bad(413, path, `too big: a body is at most ${MAX_BODY / 1024} KB`)
      parsed.push({ path, kind: 'body', text: c.content.replace(/\r\n?/g, '\n'), sha: c.sha })
    } else {
      if (size > MAX_JSON) return bad(413, path, `too big: a file is at most ${MAX_JSON / 1024} KB`)
      let data: unknown
      try {
        data = JSON.parse(c.content)
      } catch {
        return bad(400, path, 'not valid JSON')
      }
      parsed.push({ path, kind: 'json', data, text: null, sha: c.sha })
    }
  }

  const { head, byPath, publicFiles } = await snapshot(git)
  for (const c of parsed) {
    const blocked = blockedByTree(c.path, (p) => byPath.get(p))
    if (blocked) return bad(400, c.path, `refused: ${blocked}`)
    if ((byPath.get(c.path)?.sha ?? null) !== c.sha) return { ok: false, status: 409, path: c.path, message: CONFLICT }
  }

  const all = await readAll(git, byPath)
  const set = setOf(all)
  const bodies = { ...set.bodies }
  const writes: { path: string; content: Uint8Array | null }[] = []
  for (const c of parsed) {
    if (c.kind === 'json') {
      const f = FILES.find((x) => x.path === c.path)!
      if (f.id === 'lab') c.data = sortLabCopy(c.data)
      set[f.id] = c.data
      if (JSON.stringify(all.files[f.id].data) !== JSON.stringify(c.data)) writes.push({ path: c.path, content: serialise(c.data) })
    } else if (c.text === null) {
      if (c.path in bodies) writes.push({ path: c.path, content: null })
      delete bodies[c.path]
    } else {
      if (bodies[c.path] !== c.text) writes.push({ path: c.path, content: enc.encode(c.text) })
      bodies[c.path] = c.text
    }
  }
  set.bodies = bodies

  const known = new Set(publicFiles)
  const issues = validateSet(set, (p) => known.has(p))
  if (issues.length) return { ok: false, status: 422, issues, message: `${issues.length} problem(s) to fix first: ${issues[0].file ?? issues[0].path}` }
  if (!writes.length) return { ok: true, commit: head.commit }

  try {
    const commit = await git.commit(head.commit, head.tree, writes, withTrailer(message || `Edit ${describe(writes.map((w) => w.path))}`))
    return { ok: true, commit }
  } catch (e) {
    if (e instanceof GitConflict) return { ok: false, status: 409, message: CONFLICT }
    throw e
  }
}

/** "the Lab", "Profile and the Lab": what a commit's default subject says it touched. */
function describe(paths: string[]): string {
  const names = new Set<string>()
  for (const p of paths) names.add(FILES.find((f) => f.path === p && f.group === 'site')?.label ?? 'the Lab')
  return [...names].join(' and ')
}

export type UploadTarget = { dir: string; slug: string } | { resume: true }
export type UploadResult = { ok: true; path: string; commit: string } | { ok: false; status: 409 | 413 | 415 | 400; message: string }

/** The server names every file. What the browser called it never reaches the path. */
export function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/, '') || 'file'
  )
}

export async function upload(git: Git, bytes: Uint8Array, target: UploadTarget, message = ''): Promise<UploadResult> {
  const pdf = 'resume' in target
  if (!pdf && !(UPLOAD_DIRS as readonly string[]).includes(target.dir))
    return { ok: false, status: 400, message: 'Unknown folder' }
  if (bytes.length > (pdf ? MAX_PDF : MAX_IMAGE))
    return { ok: false, status: 413, message: `Too big — the limit is ${pdf ? 10 : 5} MB` }
  const kind = sniff(bytes)
  if (!kind || (pdf ? kind !== 'pdf' : !IMAGE_KINDS.has(kind)))
    return { ok: false, status: 415, message: pdf ? 'That is not a PDF' : 'Only PNG, JPEG or WebP pictures' }

  const { head, byPath, publicFiles } = await snapshot(git)
  let path: string
  if (pdf) {
    const profile = JSON.parse(dec.decode(await git.blob(byPath.get('content/data/profile.json')!.sha)))
    path = profile.profile?.resumePdf || '/resume.pdf'
  } else {
    const slug = slugify(target.slug)
    const re = new RegExp(`^/${target.dir}/${slug}-(\\d+)\\.[a-z]+$`)
    const highest = Math.max(0, ...publicFiles.map((p) => Number(re.exec(p)?.[1] ?? 0)))
    path = `/${target.dir}/${slug}-${highest + 1}.${kind}`
    // the eggs folder takes a photo and nothing else, by exactly the name paths.ts allows
    if (target.dir === 'eggs' && !isEggPhoto(path)) return { ok: false, status: 400, message: 'Unknown folder' }
  }

  try {
    const commit = await git.commit(head.commit, head.tree, [{ path: repoPathOf(path), content: bytes }], withTrailer(message || `Upload ${path}`))
    return { ok: true, path, commit }
  } catch (e) {
    if (e instanceof GitConflict) return { ok: false, status: 409, message: CONFLICT }
    throw e
  }
}

export async function history(git: Git, n = 20): Promise<LogEntry[]> {
  const logs = await Promise.all([git.log('content/data', n), git.log('content/lab', n), git.log('public', n), git.log(EGGS_DIR, n)])
  const seen = new Map<string, LogEntry>()
  for (const c of logs.flat()) seen.set(c.sha, c)
  return [...seen.values()].sort((x, y) => y.date.localeCompare(x.date)).slice(0, n)
}

export type RevertResult = { ok: true; commit: string } | { ok: false; status: 409 | 422; message: string; issues?: Issue[] }

export async function revert(git: Git, sha: string): Promise<RevertResult> {
  const d = await git.diff(sha)
  // the editor only ever undoes content; a commit that also touched code is the laptop's to undo
  const undoable = (p: string) =>
    (p.startsWith('content/data/') && !p.slice(13).includes('/')) || p.startsWith('public/') || isEggPhotoPath(p) || checkPath(p, { egg: true }).ok
  if (d.files.some((f) => !undoable(f.path)))
    return { ok: false, status: 409, message: 'This change also touched code, so it can only be undone from the repo, not here.' }
  const { head, byPath, publicFiles } = await snapshot(git)
  const changes: { path: string; content: Uint8Array | null }[] = []

  for (const f of d.files) {
    const now = byPath.get(f.path)?.sha ?? null
    const then = (await git.blobAt(sha, f.path))?.sha ?? null
    if (now !== then) {
      const [later] = await git.log(f.path, 1)
      return {
        ok: false,
        status: 409,
        message: `${f.path} was changed again later, in "${later ? subject(later.message) : 'a newer commit'}". Revert that one first.`,
      }
    }
    changes.push({ path: f.path, content: f.status === 'added' ? null : ((await git.blobAt(d.parent, f.path))?.bytes ?? null) })
  }

  // validate the content as it would be after the revert, before committing anything
  const set = setOf(await readAll(git, byPath))
  const bodies = { ...set.bodies }
  for (const c of changes) {
    const file = FILES.find((f) => f.path === c.path)
    if (file && c.content) set[file.id] = JSON.parse(dec.decode(c.content))
    if (isBodyPath(c.path)) {
      if (c.content) bodies[c.path] = dec.decode(c.content)
      else delete bodies[c.path]
    }
  }
  set.bodies = bodies
  const after = new Set(publicFiles)
  for (const c of changes) {
    const p = fieldPathOf(c.path)
    if (p) {
      if (c.content) after.add(p)
      else after.delete(p)
    }
  }
  const issues = validateSet(set, (p) => after.has(p))
  if (issues.length)
    return { ok: false, status: 422, issues, message: 'Undoing this would break something that was added since. Edit it by hand instead.' }

  try {
    const commit = await git.commit(head.commit, head.tree, changes, withTrailer(`Revert "${subject(d.message)}"`))
    return { ok: true, commit }
  } catch (e) {
    if (e instanceof GitConflict) return { ok: false, status: 409, message: CONFLICT }
    throw e
  }
}
