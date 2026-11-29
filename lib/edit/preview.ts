import 'server-only'

import { Fragment, isValidElement, type ReactElement, type ReactNode } from 'react'
import { jsx } from 'react/jsx-runtime'

import type { ContentSet } from '../../content/schema/index.ts'
import { createLab } from '../lab/content.ts'
import { renderBody } from '../lab/markdown/pipeline.ts'
import type { Entry } from '../lab/types.ts'
import { readBody } from './handlers.ts'
import { json } from './respond.ts'
import { labOf, validateLabPart, type Validated } from './rules.ts'

/**
 * The body preview at `/edit`: a draft body through the Lab's own pipeline (`renderBody`, the
 * function every entry page renders with), on the server, so the editor ships no unified code.
 *
 * The React tree it returns is written out as HTML here, by an allowlist: only the tags and
 * attributes a body can produce survive, every text and attribute value is escaped, and a link or
 * image can only point where a body may (`http(s)`, `mailto`, a `/path` or a `#heading`). Raw
 * HTML in a body is already text by then (the pipeline turns it into the characters typed); the
 * allowlist is the second lock, and `/edit`'s nonce CSP the third.
 *
 * With it, the Lab's issues for the draft set as it stands (`validateLabPart`), so the editor can
 * show them as you type without running Lab code in the browser.
 */

const TAGS = new Set([
  'p', 'a', 'em', 'strong', 'del', 'code', 'pre', 'span', 'mark', 'sup', 'sub', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'blockquote', 'hr', 'br', 'img', 'figure', 'figcaption', 'aside', 'table', 'thead', 'tbody',
  'tr', 'th', 'td', 'div',
])
const VOID = new Set(['hr', 'br', 'img'])
const ATTRS = new Set(['href', 'src', 'alt', 'width', 'height', 'id', 'title', 'loading', 'decoding', 'aria-label', 'align', 'start'])
/** `/\\host` is read by browsers as `//host`, so a path may start with neither `//` nor `/\\`. */
const SAFE_URL = /^(?:https?:\/\/|mailto:|\/(?![/\\])|#)/i
const SAFE_SRC = /^\/(?![/\\])/

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const kebab = (k: string) => (k.startsWith('--') ? k : k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`))

function attrs(props: Record<string, unknown>): string {
  let out = ''
  for (const [k0, v] of Object.entries(props)) {
    if (k0 === 'children' || v === undefined || v === null || v === false) continue
    const k = k0 === 'className' ? 'class' : k0 === 'ariaLabel' ? 'aria-label' : k0
    if (k === 'style' && typeof v === 'object') {
      const css = Object.entries(v as Record<string, unknown>)
        .filter(([sk, sv]) => /^-{0,2}[a-zA-Z][\w-]*$/.test(sk) && (typeof sv === 'string' || typeof sv === 'number') && !/[;{}<>\\"']|url\s*\(|expression|image|@import/i.test(String(sv)))
        .map(([sk, sv]) => `${kebab(sk)}:${sv}`)
        .join(';')
      if (css) out += ` style="${esc(css)}"`
      continue
    }
    if (k === 'class') {
      out += ` class="${esc(Array.isArray(v) ? v.join(' ') : String(v))}"`
      continue
    }
    if (!ATTRS.has(k) && !/^data-[a-z][a-z-]*$/.test(k)) continue
    const s = v === true ? '' : String(v)
    if (k === 'href' && !SAFE_URL.test(s)) continue
    if (k === 'src' && !SAFE_SRC.test(s)) continue
    out += ` ${k}="${esc(s)}"`
  }
  return out
}

/** The React tree `renderBody` returns, as HTML, by the allowlist above. */
export function toHtml(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return esc(String(node))
  if (Array.isArray(node)) return node.map(toHtml).join('')
  if (!isValidElement(node)) return ''
  const el = node as ReactElement<Record<string, unknown> & { children?: ReactNode }>
  if (el.type === Fragment) return toHtml(el.props.children)
  if (typeof el.type === 'function') return toHtml((el.type as (p: unknown) => ReactNode)(el.props))
  if (typeof el.type !== 'string') return ''
  const tag = el.type
  const inner = toHtml(el.props.children)
  if (!TAGS.has(tag)) return inner
  if (VOID.has(tag)) return `<${tag}${attrs(el.props)}>`
  return `<${tag}${attrs(el.props)}>${inner}</${tag}>`
}

export interface PreviewResult extends Validated {
  /** The body, rendered; absent when there is no entry to render or it would not render. */
  html?: string
  /** Why it would not render: what the build would fail on for this body. */
  error?: string
}

export async function preview(
  set: Partial<ContentSet>,
  publicFiles: readonly string[],
  entryId: string | null,
  figureLabel: string,
): Promise<PreviewResult> {
  const known = new Set(publicFiles)
  const checked = validateLabPart(set, (p) => known.has(p))
  if (!entryId) return checked
  const { lab, bodies } = labOf(set)
  const e = lab.entries.find((x) => x.id === entryId) as Entry | undefined
  if (!e) return checked
  const api = createLab(lab, bodies)
  const byId = new Map(lab.entries.map((x) => [x.id, x]))
  const terms = new Set(lab.terms.map((t) => t.id))
  const tags = new Set(lab.tags.map((t) => t.id))
  try {
    const tree = await renderBody(bodies[e.id] ?? '', {
      entryHref: (id) => {
        const t = byId.get(id)
        return t && !t.draft && t.published ? api.pathOf(t) : null
      },
      termHref: (id) => (terms.has(id) ? `/lab/glossary#t-${id}` : null),
      tagHref: (id) => (tags.has(id) ? `/lab/tags/${id}` : null),
      refs: e.refs ?? {},
      components: { figure: ({ of }) => jsx('figure', { 'data-figure': of, children: `${figureLabel} ${of}` }) },
    })
    return { ...checked, html: toHtml(tree) }
  } catch (err) {
    return { ...checked, error: (err as Error).message }
  }
}

/** Above any real Lab set with every body in it; the save route's own limit. */
const MAX_PREVIEW = 2 * 1024 * 1024

/**
 * `POST /api/edit/preview`, behind the same guard as every editor route (and so a 404 when the
 * editor is off). Body: `{ set: { lab, labTerms, labFigures, labUnfurls, studies, bodies },
 * publicFiles, entry? }`, the draft as the editor holds it. Nothing is read from or written to
 * GitHub, and nothing is logged: the draft goes no further than this function.
 */
export async function postPreview(req: Request, figureLabel: string): Promise<Response> {
  let body: { set?: Partial<ContentSet>; publicFiles?: unknown; entry?: unknown }
  try {
    body = (await readBody(req, MAX_PREVIEW)) as typeof body
  } catch (e) {
    return json({ message: e instanceof RangeError ? 'Too big to preview.' : 'That was not valid JSON.' }, e instanceof RangeError ? 413 : 400)
  }
  const raw = body?.set && typeof body.set === 'object' ? body.set : {}
  const set: Partial<ContentSet> = {
    lab: raw.lab,
    labTerms: raw.labTerms ?? [],
    labFigures: raw.labFigures ?? {},
    labUnfurls: raw.labUnfurls ?? {},
    studies: raw.studies && typeof raw.studies === 'object' ? raw.studies : {},
    bodies: Object.fromEntries(Object.entries(raw.bodies && typeof raw.bodies === 'object' ? raw.bodies : {}).filter(([, v]) => typeof v === 'string')),
  }
  if (set.lab === undefined) return json({ message: 'Nothing to preview.' }, 400)
  const files = Array.isArray(body.publicFiles) ? body.publicFiles.filter((p): p is string => typeof p === 'string') : []
  const entry = typeof body.entry === 'string' ? body.entry : null
  try {
    return json(await preview(set, files, entry, figureLabel))
  } catch {
    // malformed drafts can trip the loaders; the editor shows this rather than a stack
    return json({ issues: [], warnings: [], error: 'This draft cannot be checked yet: fill in the required fields first.' })
  }
}
