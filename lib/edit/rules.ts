import { LAB_FILES, NAME_CLIP_DIR, NAME_CLIP_TYPES, nameClipsField, type ContentSet } from '../../content/schema/index.ts'
import { validateLab, type LabIssue } from '../lab/rules.ts'
import type { Entry, Lab } from '../lab/types.ts'
import { isBodyPath, labBodyPath } from './paths.ts'
import { check, type Issue } from './schema.ts'
import { validateSite } from './site-rules.ts'

/**
 * Every rule the editable content must pass: the site's own (`validateSite`) and the Lab's
 * (`validateLab`, over the real set), as one pure function, so it is one set of rules in three
 * places: `next build` (`content/validate.ts`), every `/edit` save before it commits, and
 * `npm run content:check`. The demo set is not editable at `/edit`; the build and
 * `content:check` still hold it to `validateLab` through `validateLabSets`.
 *
 * Server and Node only: the editor's client runs `validateSite` as you type and asks the preview
 * route for the Lab's issues, so no Lab code ships to `/edit`.
 */

export { validateSite }

/**
 * `lab.json` with `copy`'s keys in code-unit order (`Array.sort`). PRs that each add copy then
 * add it in different places, instead of all at the end, where every pair of them conflicts.
 * Everything that writes `lab.json`'s copy goes through this.
 */
export function sortLabCopy<T>(lab: T): T {
  const copy = (lab as { copy?: unknown } | null)?.copy
  if (!copy || typeof copy !== 'object' || Array.isArray(copy)) return lab
  return { ...lab, copy: Object.fromEntries(Object.entries(copy).sort(([a], [b]) => (a < b ? -1 : 1))) }
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const arr = <T = Obj>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])

const fileOf = (id: (typeof LAB_FILES)[number]['id']) => LAB_FILES.find((f) => f.id === id)!.path

/** `content/data/lab.json`'s own keys, around the content `validateLab` reads. */
const LAB_KEYS: Record<string, 'bool' | 'obj' | 'list'> = { public: 'bool', demo: 'bool', copy: 'obj', sections: 'list', tags: 'list', entries: 'list', nameClips: 'list' }
/** Keys `lab.json` may leave out. `nameClips` is held by `validateNameClips`. */
const LAB_OPTIONAL = new Set(['nameClips'])

function labFileIssues(v: unknown): Issue[] {
  const file = fileOf('lab')
  if (!v || typeof v !== 'object' || Array.isArray(v)) return [{ path: 'lab', message: 'lab.json must be a group of fields', file }]
  const out: Issue[] = []
  for (const [k, kind] of Object.entries(LAB_KEYS)) {
    const x = (v as Obj)[k]
    if (x === undefined && LAB_OPTIONAL.has(k)) continue
    const ok = kind === 'bool' ? typeof x === 'boolean' : kind === 'list' ? Array.isArray(x) : !!x && typeof x === 'object' && !Array.isArray(x)
    if (!ok) out.push({ path: `lab.${k}`, message: `${k} must be ${kind === 'bool' ? 'on or off' : kind === 'list' ? 'a list' : 'a group of fields'}`, file })
  }
  for (const k of Object.keys(v)) if (!(k in LAB_KEYS)) out.push({ path: `lab.${k}`, message: `unknown field "${k}"`, file })
  return out
}

/** The real set, as `validateLab` reads it, from a content set. */
export function labOf(set: Partial<ContentSet>): { lab: Lab; bodies: Record<string, string>; bodyFiles: Record<string, string> } {
  const file = obj(set.lab)
  const entries = arr<Entry>(file.entries)
  const lab: Lab = {
    copy: obj(file.copy) as Record<string, string>,
    sections: arr(file.sections) as unknown as Lab['sections'],
    tags: arr(file.tags) as unknown as Lab['tags'],
    entries,
    terms: arr(set.labTerms) as unknown as Lab['terms'],
    figures: obj(set.labFigures) as Lab['figures'],
    unfurls: obj(set.labUnfurls) as Lab['unfurls'],
    studies: obj(set.studies) as Lab['studies'],
  }
  const byId = new Map(entries.map((e) => [e.id, e as unknown as { id: string; slug: string; section: string; parent?: string }]))
  const bodies: Record<string, string> = {}
  const bodyFiles: Record<string, string> = {}
  for (const e of byId.values()) {
    const p = labBodyPath(e, byId)
    bodyFiles[e.id] = p
    const text = set.bodies?.[p]
    if (typeof text === 'string') bodies[e.id] = text
  }
  return { lab, bodies, bodyFiles }
}

/** A Lab issue in the editor's terms: its path under `lab.`, its rule, and the file to fix. */
function fromLab(i: LabIssue, bodyFiles: Record<string, string>): Issue {
  const [head, key] = i.path.split(/[.[]/)
  const file =
    head === 'bodies'
      ? (bodyFiles[key] ?? fileOf('lab'))
      : head === 'terms'
        ? fileOf('labTerms')
        : head === 'figures'
          ? fileOf('labFigures')
          : head === 'unfurls'
            ? fileOf('labUnfurls')
            : head === 'studies'
              ? `content/data/studies/${key}.json`
              : fileOf('lab')
  return { path: `lab.${i.path}`, message: `${i.message} (rule ${i.rule})`, file }
}

export interface Validated {
  issues: Issue[]
  /** Reported, never refused: a real link with no unfurl yet (`validateLab`'s `missingUnfurl: 'warn'`). */
  warnings: Issue[]
}

export function validateAll(set: ContentSet, fileExists: (publicPath: string) => boolean): Validated {
  const lab = validateLabPart(set, fileExists)
  return { issues: [...validateSite(set, fileExists), ...lab.issues], warnings: lab.warnings }
}

/** The Lab's half alone: what the preview route reports as you type. */
export function validateLabPart(set: Partial<ContentSet>, fileExists: (publicPath: string) => boolean): Validated {
  const issues: Issue[] = []
  const warnings: Issue[] = []
  if (set.lab === undefined) return { issues, warnings }

  issues.push(...labFileIssues(set.lab))
  for (const [k, v] of Object.entries(obj(obj(set.lab).copy)))
    if (typeof v !== 'string' || !v.trim()) issues.push({ path: `lab.copy.${k}`, message: 'every line of the Lab’s copy is words', file: fileOf('lab') })
  const keys = Object.keys(obj(obj(set.lab).copy))
  const late = keys.find((k, i) => i > 0 && k < keys[i - 1])
  if (late !== undefined)
    issues.push({ path: `lab.copy.${late}`, message: `the Lab’s copy is kept in key order: move ${late} to its sorted place (Array.sort order)`, file: fileOf('lab') })
  if (!Array.isArray(set.labTerms)) issues.push({ path: 'labTerms', message: 'the glossary must be a list', file: fileOf('labTerms') })
  for (const id of ['labFigures', 'labUnfurls'] as const)
    if (set[id] === null || typeof set[id] !== 'object' || Array.isArray(set[id]))
      issues.push({ path: id, message: 'must be a group keyed by id', file: fileOf(id) })

  issues.push(...validateNameClips(obj(set.lab).nameClips, fileExists, 'lab.nameClips').map((i) => ({ ...i, file: fileOf('lab') })))

  const { lab, bodies, bodyFiles } = labOf(set)
  for (const i of validateLab(lab, bodies, fileExists, { missingUnfurl: 'warn' })) (i.warning ? warnings : issues).push(fromLab(i, bodyFiles))

  // a body no entry owns is never shown, and would come back to life on a rename: refuse it
  const owned = new Set(Object.values(bodyFiles))
  for (const p of Object.keys(set.bodies ?? {}))
    if (!isBodyPath(p)) issues.push({ path: 'lab.bodies', message: `${p} is not where a Lab body can live`, file: p })
    else if (!owned.has(p)) issues.push({ path: 'lab.bodies', message: `${p} belongs to no entry: delete it, or give an entry this section and slug`, file: p })
  return { issues, warnings }
}

/** Every refusal, site and Lab: what the build fails on and a save is refused for. */
export function validateSet(set: ContentSet, fileExists: (publicPath: string) => boolean): Issue[] {
  return validateAll(set, fileExists).issues
}

/**
 * `nameClips` in `content/data/lab.json`: his recordings for the easter egg on his name. The
 * schema (`nameClipsField`: the shape, and captions of at most 60 characters), then what it cannot
 * say: each `src` is a file that exists under `public/audio/name/`, of a type every browser plays,
 * and appears once. Run by `validateLabPart` (so the build, `content:check` and every save).
 */
export function validateNameClips(clips: unknown, fileExists: (publicPath: string) => boolean, at = 'nameClips'): Issue[] {
  if (clips === undefined) return []
  const out = check(nameClipsField, clips, at)
  const seen = new Set<string>()
  arr(clips).forEach((c, i) => {
    const src = typeof c.src === 'string' ? c.src : ''
    const p = `${at}[${i}].src`
    if (!src) return
    if (!src.startsWith(NAME_CLIP_DIR) || src.includes('..') || src.slice(NAME_CLIP_DIR.length).includes('/'))
      out.push({ path: p, message: `"${src}" must be a file directly in public${NAME_CLIP_DIR}` })
    else if (!NAME_CLIP_TYPES.some((t) => src.toLowerCase().endsWith(t)))
      out.push({ path: p, message: `"${src}" must be ${NAME_CLIP_TYPES.join(', ')}` })
    else if (!fileExists(src)) out.push({ path: p, message: `no file at public${src}` })
    if (seen.has(src)) out.push({ path: p, message: `"${src}" is listed twice` })
    seen.add(src)
  })
  return out
}
