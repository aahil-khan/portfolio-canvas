/**
 * `/agents` and `/colophon`: the two site pages whose prose is Markdown (`content/pages/*.md`), and
 * the data their generated blocks are made of. Plan `plan-the-real-lab`, PR 15.
 *
 * The page (`app/agents`, `app/colophon`) renders the prose through the Lab's Markdown pipeline,
 * and its `.md` twin (`markdown-twin.ts`) writes the same prose out again. Neither types a word of
 * its own: the prose is the `.md` file, the labels are `content/data/lab.json` → `copy`
 * (`agents*`, `colophon*`), and the blocks below are built from data, so the page and its twin
 * cannot say different things.
 *
 * A block stands in the prose as `::figure{of="<block>"}`, the pipeline's one leaf directive. Each
 * page may use only the blocks `PAGES` lists for it; anything else fails the build.
 *
 * Credits are read, not remembered: every library is one `package.json` lists, and its version and
 * licence are the `version` and `license` fields of the package that is installed.
 *
 * Plain TypeScript with relative `.ts` imports, so Node's tests load it as the app does.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import credits from '../../content/pages/credits.json' with { type: 'json' }
import profileData from '../../content/data/profile.json' with { type: 'json' }
import { SITE_URL } from '../site.ts'
import { fill } from './view.ts'

type Copy = Record<string, string>

/** The repo root: from this file when Node runs it in place, from the cwd when it is bundled. */
const ROOT = (() => {
  try {
    const here = fileURLToPath(import.meta.url)
    if (here.endsWith(path.join('lib', 'lab', 'pages.ts'))) return path.resolve(path.dirname(here), '../..')
  } catch {
    /* bundled: import.meta.url is not a file */
  }
  return process.cwd()
})()

export const BLOCKS = ['endpoints', 'fetch', 'cite', 'fonts', 'libraries'] as const
export type Block = (typeof BLOCKS)[number]

export const PAGES = {
  agents: { path: '/agents', blocks: ['endpoints', 'fetch', 'cite'] },
  colophon: { path: '/colophon', blocks: ['fonts', 'libraries', 'cite'] },
} as const satisfies Record<string, { path: string; blocks: readonly Block[] }>
export type PageName = keyof typeof PAGES

/** Where the plain-text versions are served (the route handlers under `app/`). */
export const LLMS_PATH = '/llms.txt'
export const LLMS_FULL_PATH = '/llms-full.txt'
export const FEED_PATH = '/feed.xml'

/** The `.md` twin of a page: `/` is `/index.md`, anything else its own path plus `.md`. */
export function twinPath(pagePath: string): string {
  return pagePath === '/' ? '/index.md' : `${pagePath.replace(/\/$/, '')}.md`
}

/** The page a twin's path segments (after the rewrite to `/md/…`) stand for. */
export function pagePathOf(segments: readonly string[]): string {
  return segments.length === 1 && segments[0] === 'index' ? '/' : `/${segments.join('/')}`
}

/** An absolute URL on the canonical host. */
export function absUrl(p: string): string {
  return p === '/' ? SITE_URL : `${SITE_URL}${p}`
}

// ---------- the page ----------

export interface PageHead {
  path: string
  title: string
  /** The eyebrow over the title. */
  meta: string
  /** The paragraph under the title, and the page's description. */
  lede: string
}

export function pageHead(name: PageName, copy: Copy): PageHead {
  const need = (k: string) => {
    if (typeof copy[k] !== 'string') throw new Error(`content/data/lab.json has no copy.${k}`)
    return copy[k]
  }
  return { path: PAGES[name].path, title: need(`${name}Title`), meta: need(`${name}Meta`), lede: need(`${name}Lede`) }
}

const FIGURE = /^::figure\{of="([^"]*)"\}\s*$/gm

/** The page's Markdown, its blocks checked: only the ones `PAGES` lists for it, each one known. */
export function pageSource(name: PageName, root = ROOT): string {
  const md = fs.readFileSync(path.join(root, 'content/pages', `${name}.md`), 'utf8')
  const allowed: readonly string[] = PAGES[name].blocks
  for (const m of md.matchAll(FIGURE)) if (!allowed.includes(m[1])) throw new Error(`content/pages/${name}.md uses ::figure{of="${m[1]}"}; it may use ${allowed.join(', ')}`)
  if (/^#\s/m.test(md)) throw new Error(`content/pages/${name}.md starts its headings at ##: the page's title is its only h1`)
  return md
}

// ---------- the blocks ----------

export interface Endpoint {
  /** What the window's bar says. */
  label: string
  /** Where it links, or null for the pattern (`<any page>.md`). */
  href: string | null
  text: string
}

export function endpoints(copy: Copy): Endpoint[] {
  return [
    { label: LLMS_PATH, href: LLMS_PATH, text: copy.agentsLlms },
    { label: LLMS_FULL_PATH, href: LLMS_FULL_PATH, text: copy.agentsLlmsFull },
    { label: copy.agentsTwinPath, href: null, text: copy.agentsTwin },
    { label: FEED_PATH, href: FEED_PATH, text: copy.agentsFeed },
  ]
}

/** The `curl` line: this page's own twin, on the canonical host. */
export function fetchExample(pagePath: string): string {
  return `curl ${absUrl(twinPath(pagePath))}`
}

/** "Khan, Aahil": the family name first, as a citation lists it. */
export function citedName(name: string = profileData.profile.name): string {
  const parts = name.trim().split(/\s+/)
  return parts.length < 2 ? name : `${parts.at(-1)}, ${parts.slice(0, -1).join(' ')}`
}

/** How to cite a page: its author, title, the site, its address, and the day it was read. */
export function citation(copy: Copy, head: { title: string; path: string }): string {
  return fill(copy.agentsCite, {
    author: citedName(),
    title: head.title,
    site: new URL(SITE_URL).hostname.replace(/^www\./, ''),
    url: absUrl(head.path),
    accessed: copy.agentsCiteAccessed,
  })
}

export interface FontCredit {
  family: string
  by: string
  url: string
  role: string
  licence: string
}

export function fonts(): FontCredit[] {
  return credits.fonts
}

export interface Licence {
  name: string
  url: string | null
}

export interface LibraryCredit {
  name: string
  role: string
  url: string
  /** Each package `package.json` lists, at the version installed. */
  packages: { name: string; version: string }[]
  /** The licences its packages declare, one each. */
  licences: Licence[]
}

/**
 * A package's `license` field as a reader wants it: an SPDX id stays as it is, and a sentence with
 * a link ("Standard 'no charge' license: https://…", "SEE LICENSE AT https://…") becomes its words
 * and that link.
 */
export function readLicence(field: unknown): Licence {
  const raw = typeof field === 'string' ? field.trim() : typeof field === 'object' && field && 'type' in field ? String((field as { type: unknown }).type) : ''
  if (!raw) throw new Error('a credited package declares no licence')
  const url = raw.match(/https?:\/\/\S+?(?=[.,;)]?(?:\s|$))/)?.[0] ?? null
  if (!url) return { name: raw, url: null }
  const words = raw.replace(/^see licen[cs]e (?:at|in)\s*/i, '').replace(url, '').replace(/[\s:.,;-]+$/, '').trim()
  return { name: words, url }
}

export function libraries(root = ROOT): LibraryCredit[] {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
  const pins = { ...pkg.devDependencies, ...pkg.dependencies }
  return credits.libraries.map((lib) => {
    const installed = lib.packages.map((name) => {
      if (!pins[name]) throw new Error(`content/pages/credits.json credits ${name}, which package.json does not list`)
      return JSON.parse(fs.readFileSync(path.join(root, 'node_modules', name, 'package.json'), 'utf8')) as { version: string; license?: unknown; homepage?: string }
    })
    const packages = lib.packages.map((name, i) => ({ name, version: installed[i].version }))
    const licences: Licence[] = []
    for (const l of installed.map((p) => readLicence(p.license))) {
      const same = licences.find((x) => (l.url && x.url === l.url) || x.name === l.name)
      if (!same) licences.push(l)
      else if (!same.name && l.name) same.name = l.name
    }
    for (const l of licences) if (!l.name) l.name = l.url ?? ''
    const home = installed[0].homepage?.replace(/#readme$/, '')
    return { name: lib.name, role: lib.role, url: home || `https://www.npmjs.com/package/${lib.packages[0]}`, packages, licences }
  })
}

/** Every package at its pin: `next 16.4.5`, or `react 19.2.8, react-dom 19.2.8`. */
export function packagesLine(packages: LibraryCredit['packages']): string {
  return packages.map((p) => `${p.name} ${p.version}`).join(', ')
}
