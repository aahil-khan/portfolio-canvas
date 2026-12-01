/**
 * The `.md` twin of every page, `llms.txt` and `llms-full.txt` (plan `plan-the-real-lab`, PR 15).
 *
 *   twinPaths()        every page that has a twin: the sitemap's pages, in its order
 *   twinOf(path)       a page's twin, Markdown with absolute links; null for a page with none
 *   llmsTxt()          the map, in the llmstxt.org format: an H1, a blockquote, then sections of links
 *   llmsFullTxt()      every twin, one after another
 *
 * Every twin is generated from the data the page renders, never written by hand: the front page and
 * the work pages from `content/data/*.json`, `/agents` and `/colophon` from `content/pages/*.md` and
 * their blocks (`pages.ts`), the Lab from its loaders (`content.ts`). Links are absolute on
 * `SITE_URL`, so a twin read out of context still points somewhere.
 *
 * **The Lab stays out while it is hidden** (`labPublic`, `visibility.ts`): no twin, no line in
 * either file. Its twins answer once it is public, but `llms.txt` and `llms-full.txt` list it only
 * once it shows the real set too (`labListed`): the demo set never reaches an agent's map.
 * `labTwin()` is exported on its own so the tests can hold its output either way.
 *
 * Plain TypeScript with relative `.ts` imports, so Node's tests load it as the route handlers do.
 */
import experienceData from '../../content/data/experience.json' with { type: 'json' }
import profileData from '../../content/data/profile.json' with { type: 'json' }
import projectsData from '../../content/data/projects.json' with { type: 'json' }
import siteData from '../../content/data/site.json' with { type: 'json' }
import stackData from '../../content/data/stack.json' with { type: 'json' }
import writingData from '../../content/data/writing.json' with { type: 'json' }
import { mobile } from '../../content/mobile.ts'
import { SITE_URL } from '../site.ts'
import * as active from './content.ts'
import type { LabApi } from './content.ts'
import {
  absUrl,
  citation,
  endpoints,
  fetchExample,
  fonts,
  libraries,
  LLMS_FULL_PATH,
  packagesLine,
  pageHead,
  pageSource,
  PAGES,
  twinPath,
  type Block,
  type PageName,
} from './pages.ts'
import { timeline } from './lists.ts'
import { plainInline } from './text.ts'
import type { Entry, EndingKind, LabRoute } from './types.ts'
import { fill, kindWords } from './view.ts'
import { labListed, labPublic } from './visibility.ts'

type Copy = Record<string, string>

const profile = profileData.profile
const site = siteData
const projects = [...projectsData].sort((a, b) => b.year - a.year)
const { jobs, education, awards } = experienceData

const activeLab: LabApi = active

// ---------- Markdown helpers ----------

/** Root-relative links and images in Markdown, made absolute on `SITE_URL`. */
export function absolute(md: string): string {
  return md.replace(/(\]\()\/(?!\/)([^)\s]*)/g, (_, open: string, rest: string) => `${open}${absUrl(`/${rest}`)}`)
}

const link = (words: string, p: string) => `[${words}](${absUrl(p)})`
const blocks = (...parts: (string | false | null | undefined)[]) => parts.filter((x): x is string => !!x && x.trim() !== '').join('\n\n')
const list = (items: readonly string[]) => items.map((x) => `- ${x}`).join('\n')
const quote = (text: string) => text.split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n')
/** The head every twin starts with: the title, what the page is, and where the page itself is. */
const head = (copy: Copy, title: string, lede: string | undefined, pagePath: string) =>
  blocks(`# ${title}`, lede && quote(lede), fill(copy.agentsTwinCanonical, { url: absUrl(pagePath) }))

// ---------- the site's pages ----------

function homeTwin(copy: Copy): string {
  const { lead, emphasis, tail } = site.headline
  const where = [profile.location, profile.availability || site.openTo].filter(Boolean).join(' · ')
  const job = (j: (typeof jobs)[number]) =>
    blocks(`### ${j.role}, ${j.company}`, [j.period, j.meta?.split(' · ')[1]].filter(Boolean).join(' · '), j.lede, list(j.highlights), j.stack.length ? `*${j.stack.join(' · ')}*` : '')
  const project = (p: (typeof projects)[number]) =>
    blocks(`### ${link(p.name, `/work/${p.slug}`)}`, `${p.year} · ${p.kind}`, p.tagline, p.lede, p.award && `🏆 ${p.award}`)
  return blocks(
    head(copy, profile.name, `${lead} **${emphasis}** ${tail}`, '/'),
    where,
    `## ${site.about.title}`,
    profile.intro,
    ...(profile.notes ?? []),
    `## ${site.skills.title}`,
    list(stackData.map((g) => `**${g.label}:** ${g.tools.map((x) => x.name).join(', ')}`)),
    `## ${site.experience.title}`,
    ...[...jobs].sort((a, b) => b.year - a.year).map(job),
    `## ${site.work.title}`,
    ...projects.map(project),
    `## ${site.credentials.title}`,
    `### ${site.credentials.education}`,
    list(education.map((e) => `**${e.degree}**, ${e.institution}. ${e.detail}`)),
    `### ${site.credentials.awards}`,
    list(awards.map((a) => `**${a.title}**, ${a.event}`)),
    `### ${site.credentials.writing}`,
    list([...writingData].sort((a, b) => b.year - a.year).map((p) => `[${p.title}](${p.href}): ${p.blurb} · ${p.readingTime} · ${p.year}`)),
    `## ${site.closer.title.replace(/\n/g, ' ')}`,
    site.closer.body,
    list([
      `[${profile.email}](mailto:${profile.email})`,
      ...profile.links.filter((l) => l.href.startsWith('http')).map((l) => `[${l.label}](${l.href})`),
      ...(profile.resumePdf ? [link(site.resume.short, profile.resumePdf)] : []),
    ]),
    `## ${site.door.title}`,
    site.door.body,
    site.door.scores,
    site.door.hidden,
    link(site.door.action, '/canvas'),
  )
}

function canvasTwin(copy: Copy): string {
  return blocks(head(copy, `${profile.name} — ${site.desk.tabSuffix}`, mobile.onlyDesktopBody, '/canvas'), site.door.body, site.door.scores, site.door.hidden, site.door.note)
}

function workTwin(copy: Copy): string {
  return blocks(
    head(copy, site.workPage.indexTitle, site.workPage.indexLede, '/work'),
    list(projects.map((p) => `${link(p.name, `/work/${p.slug}`)}: ${p.tagline} (${p.year})`)),
  )
}

function projectTwin(copy: Copy, p: (typeof projects)[number]): string {
  return blocks(
    head(copy, p.name, p.tagline, `/work/${p.slug}`),
    `${p.year} · ${p.kind}`,
    p.award && `🏆 ${p.award}`,
    p.lede,
    `## ${site.workPage.whatItDoes}`,
    list(p.highlights),
    `## ${site.workPage.builtWith}`,
    p.stack.join(', '),
    p.links?.length ? list(p.links.map((l) => `[${l.label}](${l.href})`)) : '',
    p.images?.length ? `## ${site.workPage.shots}` : '',
    ...(p.images ?? []).map((src, i) => `![${p.name} ${i + 1}](${absUrl(src)})`),
  )
}

// ---------- /agents and /colophon ----------

/** A block as Markdown: what the page draws as a window or a list, in words. */
function blockMarkdown(copy: Copy, block: Block, pagePath: string, title: string): string {
  switch (block) {
    case 'endpoints':
      return list(endpoints(copy).map((e) => (e.href ? `${link(e.label, e.href)}: ${e.text}` : `\`${e.label}\`: ${e.text}`)))
    case 'fetch':
      return '```sh\n' + fetchExample(pagePath) + '\n```'
    case 'cite':
      return quote(citation(copy, { title, path: pagePath }))
    case 'fonts':
      return list(fonts().map((f) => `**${f.family}**, ${fill(copy.colophonFontBy, { by: `[${f.by}](${f.url})` })}. ${f.role} ${f.licence}.`))
    case 'libraries':
      return list(
        libraries().map((l) => `**[${l.name}](${l.url})**: ${l.role} \`${packagesLine(l.packages)}\`, ${l.licences.map((x) => (x.url ? `[${x.name}](${x.url})` : x.name)).join(', ')}.`),
      )
  }
}

export function pageTwin(copy: Copy, name: PageName): string {
  const h = pageHead(name, copy)
  const body = pageSource(name).replace(/^::figure\{of="([^"]*)"\}[ \t]*$/gm, (_, b: Block) => blockMarkdown(copy, b, h.path, h.title))
  return absolute(blocks(head(copy, h.title, h.lede, h.path), body.trim()))
}

// ---------- the Lab ----------

const ENDING: Record<EndingKind, string> = { do: 'endingDo', use: 'endingUse', measure: 'endingMeasure' }

/**
 * The Lab's inline syntax as plain Markdown with absolute links: `[[…]]` to links, `[^key]` to a
 * number by first use (`order`, which the references list follows), `==…==` to its words.
 */
function labInline(api: LabApi): { inline: (s: string) => string; order: string[] } {
  const lab = api.getLab()
  const order: string[] = []
  const entryHref = (id: string) => {
    const x = lab.entries.find((y) => y.id === id)
    return x ? absUrl(api.pathOf(x)) : null
  }
  const inline = (s: string) =>
    s
      .replace(/\[\[(?:(t|tag):)?([\w-]+)\|([^\]]+)\]\]/g, (m, kind: string | undefined, id: string, words: string) => {
        const href = kind === 't' ? absUrl(`/lab/glossary#t-${id}`) : kind === 'tag' ? absUrl(`/lab/tags/${id}`) : entryHref(id)
        return href ? `[${words}](${href})` : words
      })
      .replace(/\[\^([\w-]+)\]/g, (_, key: string) => {
        if (!order.includes(key)) order.push(key)
        return `[${order.indexOf(key) + 1}]`
      })
      .replace(/==([^=]+)==/g, '$1')
      .replace(/!\[([^\]]*)\]\(\s*(\S+?)\s+"w=\d+ h=\d+(?: \| ([^"]+))?"\s*\)/g, (_, alt: string, src: string, caption?: string) => `![${alt}](${src})${caption ? `\n\n*${caption}*` : ''}`)
  return { inline: (x: string) => absolute(inline(x)), order }
}

/** A Lab body as plain Markdown with absolute links. Fenced code is left alone. */
function labBody(api: LabApi, e: Entry, inline: (s: string) => string): string {
  const lab = api.getLab()
  const out: string[] = []
  let fence = false
  let side = false
  for (const line of api.bodyOf(e.id).split('\n')) {
    if (/^(```|~~~)/.test(line)) fence = !fence
    if (fence || /^(```|~~~)/.test(line)) {
      out.push(line)
      continue
    }
    const fig = line.match(/^::figure\{of="([^"]*)"\}\s*$/)
    if (fig) {
      const caption = lab.figures[fig[1]]?.caption
      out.push(caption ? `*${inline(caption)}*` : '')
      continue
    }
    const open = line.match(/^:::side(?:\[(.*)\])?\s*$/)
    if (open) {
      side = true
      out.push(open[1] ? `> **${inline(open[1])}**\n>` : '')
      continue
    }
    if (side && /^:::\s*$/.test(line)) {
      side = false
      continue
    }
    out.push(side ? (line ? `> ${inline(line)}` : '>') : inline(line))
  }
  return absolute(out.join('\n').replace(/\n{3,}/g, '\n\n').trim())
}

/** One entry as a line of a list: its title, linked, and what it is. */
function entryLine(api: LabApi, copy: Copy, e: Entry): string {
  const parent = 'parent' in e && e.parent ? api.getLab().entries.find((x) => x.id === e.parent) : undefined
  const words = e.lede ?? (e.kind === 'essay' ? e.opening : 'keyLine' in e ? e.keyLine : undefined)
  return `${link(plainInline(e.title), api.pathOf(e))}: ${kindWords(copy, e, parent ? plainInline(parent.title) : undefined)}${e.published ? `, ${e.published}` : ''}${e.subtitle ? `. ${e.subtitle}` : ''}${words ? `. ${plainInline(words)}` : ''}`
}

function entryTwin(api: LabApi, copy: Copy, e: Entry): string {
  const lab = api.getLab()
  const p = api.pathOf(e)
  const parent = 'parent' in e && e.parent ? lab.entries.find((x) => x.id === e.parent) : undefined
  const meta = [
    kindWords(copy, e, parent ? plainInline(parent.title) : undefined),
    e.published && `${copy.written} ${e.published}`,
    e.updated && `${copy.updated} ${e.updated}`,
    fill(copy.readTime, { n: api.readTime(e.id) }),
  ].filter(Boolean)
  const { inline, order: refs } = labInline(api)
  // in reading order, so references number by first use down the page
  const opening = e.kind === 'essay' && e.lede ? inline(e.opening) : ''
  const leadIntro = e.leadIntro ? inline(e.leadIntro) : ''
  const text = labBody(api, e, inline)
  const kids = api.children(e.id)
  const lede = e.lede ?? (e.kind === 'essay' ? e.opening : undefined)
  const keyLine = 'keyLine' in e ? e.keyLine : undefined
  const build = e.kind === 'build' ? e : null
  const ended = e.kind === 'build' || e.kind === 'experiment' ? e : null
  const ending = ended ? inline(ended.ending.text) : ''
  const refList = refs.map((k, i) => {
    const r = e.refs?.[k]
    if (!r) return `${i + 1}. ${k}`
    return `${i + 1}. ${r.url ? `[${r.title}](${r.url})` : r.title}, ${r.site}${r.line ? `. ${r.line}` : ''}`
  })
  const tags = (e.tags ?? []).map((id) => link(lab.tags.find((x) => x.id === id)?.title ?? id, `/lab/tags/${id}`))
  return blocks(
    head(copy, plainInline(e.title), lede && plainInline(lede), p),
    meta.join(' · '),
    opening,
    keyLine && `**${plainInline(keyLine)}**`,
    leadIntro,
    build &&
      list(
        [build.repo && `[${copy.tryRepo}](${build.repo})`, build.live && `[${copy.tryLive}](${build.live})`, build.install && `${copy.tryInstall} \`${build.install}\``].filter(
          (x): x is string => !!x,
        ),
      ),
    text,
    ended && `## ${copy[ENDING[ended.endingKind]]}`,
    ended && `*${copy.endingAsof} ${e.updated ?? e.published}*`,
    ending,
    kids.length ? `## ${e.kind === 'series' ? copy.kidsSeries : copy.kidsStudy}` : '',
    kids.length ? list(kids.map((k) => entryLine(api, copy, k))) : '',
    refList.length ? `## ${copy.refsTitle}` : '',
    refList.join('\n'),
    tags.length ? `${copy.tagsTitle}: ${tags.join(', ')}` : '',
  )
}

/** The home's and a section's list as Markdown: `## <year>`, then each entry with its own under it. */
function timelineBlocks(api: LabApi, copy: Copy, section?: string): string[] {
  return timeline(api.getLab().entries, section).flatMap(({ year, rows }) => [
    `## ${year}`,
    rows.map(({ entry, kids }) => [`- ${entryLine(api, copy, entry)}`, ...kids.map((k) => `  - ${entryLine(api, copy, k)}`)].join('\n')).join('\n'),
  ])
}

/** A Lab route's twin. Exported for the tests; `twinOf` serves it only while the Lab is public. */
export function labTwin(api: LabApi, route: LabRoute): string {
  const lab = api.getLab()
  const copy = lab.copy
  const published = lab.entries.filter((e) => e.published && !e.draft)
  const newest = (xs: Entry[]) => [...xs].sort((a, b) => (b.published ?? '').localeCompare(a.published ?? ''))
  switch (route.kind) {
    // the home and a section: the page's one list, top-level entries newest first under their
    // year, each entry's chapters or notes under it
    case 'home':
      return blocks(
        head(copy, copy.homeTitle, copy.homeBrand, route.path),
        ...timelineBlocks(api, copy),
        published.length ? '' : copy.homeEmpty,
      )
    case 'section': {
      const s = lab.sections.find((x) => x.id === route.section)!
      return blocks(head(copy, s.title, s.thesis, route.path), ...timelineBlocks(api, copy, s.id))
    }
    case 'entry':
      return entryTwin(api, copy, lab.entries.find((e) => e.id === route.entry)!)
    case 'index': {
      const years = [...new Set(newest(published).map((e) => (e.published ?? '').slice(0, 4)))]
      return blocks(
        head(copy, copy.indexTitle, undefined, route.path),
        ...years.flatMap((y) => [`## ${y}`, list(newest(published.filter((e) => e.published?.startsWith(y))).map((e) => entryLine(api, copy, e)))]),
        published.length ? '' : copy.listsIndexEmpty,
      )
    }
    case 'tag': {
      const tag = lab.tags.find((x) => x.id === route.tag)!
      return blocks(head(copy, tag.title, tag.about, route.path), list(newest(published.filter((e) => e.tags?.includes(tag.id))).map((e) => entryLine(api, copy, e))))
    }
    case 'glossary':
      return blocks(
        head(copy, copy.glossTitle, copy.glossLede, route.path),
        lab.terms.length ? list([...lab.terms].sort((a, b) => a.name.localeCompare(b.name)).map((x) => `**${link(x.name, `/lab/glossary#t-${x.id}`)}**: ${plainInline(x.def)}`)) : copy.listsGlossaryEmpty,
      )
  }
}

// ---------- every twin ----------

/** The site's own pages that have a twin, in the sitemap's order. */
function sitePages(): string[] {
  return ['/', '/canvas', '/work', ...projects.map((p) => `/work/${p.slug}`), PAGES.agents.path, PAGES.colophon.path]
}

/** Every page with a twin. The Lab's routes join only once it is public. */
export function twinPaths(api: LabApi = activeLab, isPublic = labPublic): string[] {
  return [...sitePages(), ...(isPublic ? api.routes().map((r) => r.path) : [])]
}

export function twinOf(pagePath: string, api: LabApi = activeLab, isPublic = labPublic): string | null {
  const copy = api.getLab().copy
  const out = (() => {
    if (pagePath === '/') return homeTwin(copy)
    if (pagePath === '/canvas') return canvasTwin(copy)
    if (pagePath === '/work') return workTwin(copy)
    const project = projects.find((p) => `/work/${p.slug}` === pagePath)
    if (project) return projectTwin(copy, project)
    for (const name of Object.keys(PAGES) as PageName[]) if (PAGES[name].path === pagePath) return pageTwin(copy, name)
    if (!isPublic) return null
    const route = api.routes().find((r) => r.path === pagePath)
    return route ? labTwin(api, route) : null
  })()
  return out === null ? null : `${out.trim()}\n`
}

/** The site's title for an agent: the owner's name and role. */
const siteTitle = () => `${profile.name}: ${profile.role.prefix} ${profile.role.emphasis}`

/** `llms.txt`: the llmstxt.org format. An H1, a blockquote, then sections of links to the twins. */
export function llmsTxt(api: LabApi = activeLab, isPublic = labListed): string {
  const lab = api.getLab()
  const copy = lab.copy
  const twin = (words: string, p: string, notes?: string) => `- [${words}](${absUrl(twinPath(p))})${notes ? `: ${notes}` : ''}`
  const agents = pageHead('agents', copy)
  const colophon = pageHead('colophon', copy)
  const sections: string[] = [
    `## ${copy.agentsLlmsPages}`,
    [
      twin(profile.name, '/', profile.intro),
      twin(`${profile.name} — ${site.desk.tabSuffix}`, '/canvas', mobile.onlyDesktopBody),
      twin(site.workPage.indexTitle, '/work', site.workPage.indexLede),
    ].join('\n'),
    `## ${copy.agentsLlmsWork}`,
    projects.map((p) => twin(p.name, `/work/${p.slug}`, p.tagline)).join('\n'),
  ]
  if (isPublic) {
    const entries = lab.entries.filter((e) => e.published && !e.draft)
    sections.push(
      `## ${copy.agentsLlmsLab}`,
      api
        .routes()
        .map((r) => {
          if (r.kind === 'entry') {
            const e = entries.find((x) => x.id === r.entry)!
            const words = e.lede ?? (e.kind === 'essay' ? e.opening : undefined)
            return twin(plainInline(e.title), r.path, words && plainInline(words))
          }
          if (r.kind === 'section') {
            const s = lab.sections.find((x) => x.id === r.section)!
            return twin(s.title, r.path, s.thesis)
          }
          if (r.kind === 'tag') return twin(lab.tags.find((x) => x.id === r.tag)?.title ?? r.tag, r.path)
          return twin(r.kind === 'home' ? copy.homeTitle : r.kind === 'index' ? copy.indexTitle : copy.glossTitle, r.path)
        })
        .join('\n'),
    )
  }
  sections.push(
    `## ${copy.agentsLlmsAbout}`,
    [twin(agents.title, agents.path, agents.lede), twin(colophon.title, colophon.path, colophon.lede), `- [${LLMS_FULL_PATH.slice(1)}](${absUrl(LLMS_FULL_PATH)}): ${copy.agentsLlmsFull}`].join('\n'),
  )
  return `${blocks(`# ${siteTitle()}`, quote(profile.intro), ...sections)}\n`
}

/** `llms-full.txt`: every twin, in `twinPaths()` order, each under a rule; the Lab's only while listed. */
export function llmsFullTxt(api: LabApi = activeLab, isPublic = labListed): string {
  const parts = twinPaths(api, isPublic).map((p) => twinOf(p, api, isPublic)!.trim())
  return `${blocks(`# ${siteTitle()}`, quote(profile.intro), ...parts.map((x) => `---\n\n${x}`))}\n`
}

export { SITE_URL }
