import { FILES, LAB_BODY_DIR } from '../../content/schema/index.ts'

/**
 * Which repo paths `/edit` may write, and nothing else.
 *
 *   - the editable JSON in `FILES` (never a `readOnly` one);
 *   - a Lab body: `content/lab/<section>/<slug>.md` or `content/lab/<section>/<parent>/<slug>.md`,
 *     every segment an id (lowercase letters, digits, dashes), never under `demo/`, `fixture/` or
 *     `egg/`, and never `content/lab/API.md`, which is one level up and so never matches;
 *   - `content/lab/egg/*.bin` (the clips and `manifest.bin`, all ciphertext), only when the egg
 *     module asks (`{ egg: true }`).
 *
 * Uploads are not saves and never come through `checkPath`: the server names every uploaded file
 * (`service.ts`), under `public/` or, for the portrait egg's photo, `content/eggs/`
 * (`isEggPhotoPath`). A save naming an `content/eggs/` path is refused like anything else.
 *
 * Each refusal is named, so a test can hold each one. The checks before the shape are not
 * redundant with it: they are what a path that slipped past a looser shape would hit first, and
 * they keep the reason honest ("climbs out with ..") rather than "not allowed".
 *
 * Plain TypeScript, no Node imports, so the editor's client can use the body path rule too.
 */

export type PathKind = 'json' | 'body' | 'egg'
export type PathCheck = { ok: true; kind: PathKind } | { ok: false; reason: string }

/** An id, as `validateLab` holds sections, slugs and entries to (rule L). */
const SEG = '[a-z0-9][a-z0-9-]{0,63}'
const BODY = new RegExp(`^${LAB_BODY_DIR}/${SEG}(?:/${SEG})?/${SEG}\\.md$`)
/** Directories beside the bodies that are not the real set's (API.md, `RESERVED_IDS`), and the egg. */
const NOT_BODIES = new Set(['demo', 'fixture', 'egg'])
export const EGG_DIR = `${LAB_BODY_DIR}/egg`
/**
 * Ciphertext only: each clip and the manifest are `.bin`. The repo is public, so captions, order
 * and names are never committed in the clear, and no plaintext path here is ever writable.
 */
const EGG = new RegExp(`^${EGG_DIR}/(?:[a-z0-9][a-z0-9-]{0,63}|manifest)\\.bin$`)

/**
 * The portrait egg's photo (Aahil, 29 Nov: Brave Search found the last one). Never under
 * `public/`, so no static URL answers it; only `app/api/portrait-egg` serves it, and only ten taps
 * in. A file field holds it as `/eggs/<file>`, which `repoPathOf` places in `content/eggs/`. The
 * server names it as it names every upload (`<slug>-<n>.<kind>`); nothing else there is readable.
 */
export const EGGS_DIR = 'content/eggs'
export const EGGS_PREFIX = '/eggs/'
const EGG_PHOTO = /^\/eggs\/[a-z0-9][a-z0-9-]{0,63}\.(?:png|jpeg|webp)$/

/** Is this a file field's value for a photo in `content/eggs/`? The only shape such a value has. */
export const isEggPhoto = (p: unknown): p is string => typeof p === 'string' && EGG_PHOTO.test(p)

/** Is this the repo path of a photo in `content/eggs/`? (What an upload may write and a revert may undo.) */
export const isEggPhotoPath = (p: string): boolean => p.startsWith(`${EGGS_DIR}/`) && isEggPhoto(EGGS_PREFIX + p.slice(EGGS_DIR.length + 1))

/**
 * Where a file field's value lives in the repo: `/eggs/<file>` in `content/eggs/`, every other
 * value under `public/`, as the site references it.
 */
export const repoPathOf = (p: string): string => (p.startsWith(EGGS_PREFIX) ? `${EGGS_DIR}/${p.slice(EGGS_PREFIX.length)}` : `public${p}`)

/** The reverse: a repo path's file field value, or null for a path no file field can name. */
export function fieldPathOf(repoPath: string): string | null {
  if (repoPath.startsWith('public/')) return repoPath.slice(6)
  return isEggPhotoPath(repoPath) ? EGGS_PREFIX + repoPath.slice(EGGS_DIR.length + 1) : null
}

const WRITABLE_JSON = new Set(FILES.filter((f) => !f.readOnly).map((f) => f.path))

export function checkPath(p: unknown, { egg = false }: { egg?: boolean } = {}): PathCheck {
  if (typeof p !== 'string' || !p) return { ok: false, reason: 'no path' }
  if (p.length > 200) return { ok: false, reason: 'path too long' }
  if (p.includes('\0')) return { ok: false, reason: 'NUL in path' }
  if (p.includes('\\')) return { ok: false, reason: 'backslash in path' }
  if (p.startsWith('/') || /^[a-z]:/i.test(p)) return { ok: false, reason: 'absolute path' }
  const segs = p.split('/')
  if (segs.includes('..')) return { ok: false, reason: 'path climbs out with ..' }
  if (segs.some((s) => s === '' || s === '.')) return { ok: false, reason: 'empty or . segment in path' }
  if (/[\u0000-\u001f\u007f]/.test(p)) return { ok: false, reason: 'control character in path' }

  if (WRITABLE_JSON.has(p as never)) return { ok: true, kind: 'json' }
  if (p.startsWith(`${EGGS_DIR}/`)) return { ok: false, reason: "the portrait egg's photo is written only by an upload" }
  if (EGG.test(p)) return egg ? { ok: true, kind: 'egg' } : { ok: false, reason: 'the easter egg is written only by its own panel' }
  if (BODY.test(p) && !NOT_BODIES.has(segs[2])) return { ok: true, kind: 'body' }
  return { ok: false, reason: 'outside what /edit may write' }
}

/** Is this repo path one of the real set's bodies? (What `load` reads and the orphan rule checks.) */
export const isBodyPath = (p: string) => {
  const c = checkPath(p)
  return c.ok && c.kind === 'body'
}

interface EntryLike {
  id: string
  slug: string
  section: string
  parent?: string
}

/**
 * An entry's body file, as `bodyPath` in `lib/lab/content.ts` places it (a test holds the two
 * together): `content/lab/<section>/[<parent slug>/]<slug>.md`. Here so the editor's client can
 * place a body without loading Lab code.
 */
export function labBodyPath(e: EntryLike, byId: ReadonlyMap<string, EntryLike>): string {
  const parent = e.parent ? byId.get(e.parent) : undefined
  return [LAB_BODY_DIR, e.section, ...(parent ? [parent.slug] : []), `${e.slug}.md`].join('/')
}

/** The tree modes `/edit` refuses to write through: a symlink, and a submodule. */
export const LINK_MODES = new Set(['120000', '160000'])

/**
 * Whether writing `p` would go through a symlink, a submodule or a file already in the tree: the
 * path itself, or any directory above it. The git API would follow none of these the way a
 * reader expects, so a write never touches one.
 */
export function blockedByTree(p: string, modeOf: (path: string) => { mode?: string; type: string } | undefined): string | null {
  const segs = p.split('/')
  for (let i = 1; i <= segs.length; i++) {
    const at = segs.slice(0, i).join('/')
    const e = modeOf(at)
    if (!e) continue
    if (e.mode && LINK_MODES.has(e.mode)) return `${at} is a symlink or submodule`
    if (i < segs.length && e.type === 'blob') return `${at} is a file, not a folder`
  }
  return null
}
