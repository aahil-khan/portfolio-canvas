/**
 * Rule AG: `llms.txt`, `llms-full.txt` and a `.md` twin for every sitemap URL. Lane module for
 * scripts/check-lab.mjs (API.md §11; plan PR 15).
 *
 *   - `/llms.txt` follows llmstxt.org: one H1 first, then a blockquote, then `##` sections whose
 *     lines are all `- [name](url)` links (optionally `: notes`), every URL absolute on the site.
 *   - Every URL in the sitemap has a twin at its own address plus `.md` (`/index.md` for `/`) that
 *     answers `200 text/markdown`, starts with an H1, names the page as canonical in a `Link`
 *     header, and has only absolute links. Every such page names its twin in a
 *     `<link rel="alternate" type="text/markdown">`.
 *   - `/llms-full.txt` holds every twin's title.
 *   - Hidden Lab (`labPublic` false): neither file and no twin names a /lab URL, and a Lab page's
 *     twin does not exist (404). Public: every Lab route has a twin. Listed (`labListed`: public
 *     with the real set): `llms.txt` lists every Lab route. Public with the demo set: the twins
 *     answer, but neither file names a /lab URL, so no agent's map carries a demo entry.
 *   - `/agents` and `/colophon` are in the sitemap, answer 200, link nowhere into a hidden Lab, and
 *     their twins carry every heading the page shows: the same data, not a second copy.
 *
 * `SITE_PAGES` is the list of site pages the other lanes add to their routes (rules 14, 16, J).
 */
import { twinPath } from '../../lib/lab/pages.ts'
import { siteUrl } from './layout.mjs'

/** The public site pages PR 15 adds, which rules 14, 16 and J check beside the Lab's routes. */
export const SITE_PAGES = ['/agents', '/colophon']

const LAB_URL = /(?:https?:\/\/[^\s<"()]+)?\/lab(?:[/<\s"?#).]|$)/m
const LAB_HREF = /href="(?:https?:\/\/[^"/]+)?\/lab(?:[/"?#])/
const decode = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
/** Markdown links and images whose target is neither absolute, mailto, nor a fragment. */
const relativeLinks = (md) => [...md.replace(/```[\s\S]*?```/g, '').matchAll(/\]\(([^)\s]+)/g)].map((m) => m[1]).filter((u) => !/^(https?:\/\/|mailto:)/.test(u))

/** llmstxt.org, as far as a reader depends on it. */
export function llmsFormat(text, origin) {
  const fail = []
  const lines = text.split('\n')
  const filled = lines.map((l, i) => [l, i]).filter(([l]) => l.trim())
  if (!filled.length) return ['llms.txt is empty']
  if (!/^# \S/.test(filled[0][0])) fail.push(`llms.txt starts "${filled[0][0].slice(0, 40)}", not an H1`)
  if (lines.filter((l) => /^# /.test(l)).length !== 1) fail.push('llms.txt has more than one H1')
  if (!filled[1] || !/^> \S/.test(filled[1][0])) fail.push('llms.txt has no blockquote right after its H1')
  const firstSection = filled.findIndex(([l]) => /^## \S/.test(l))
  if (firstSection < 0) fail.push('llms.txt has no ## sections')
  let links = 0
  let section = null
  for (const [l] of filled.slice(Math.max(firstSection, 0))) {
    if (/^## \S/.test(l)) {
      section = { name: l, n: 0 }
      continue
    }
    if (/^#/.test(l)) {
      fail.push(`llms.txt: a heading other than ## inside the sections: "${l}"`)
      continue
    }
    const m = l.match(/^- \[([^\]]+)\]\((\S+?)\)(?:: (.+))?$/)
    if (!m) {
      fail.push(`llms.txt: a section line that is not a "- [name](url)" link: "${l.slice(0, 60)}"`)
      continue
    }
    links += 1
    if (section) section.n += 1
    if (!m[2].startsWith(`${origin}/`) && m[2] !== origin) fail.push(`llms.txt links ${m[2]}, not an absolute URL on ${origin}`)
  }
  if (!links) fail.push('llms.txt links nothing')
  return fail
}

const agents = {
  id: 'AG',
  title: 'llms.txt in the llmstxt.org format; a .md twin for every sitemap URL, absolute links; the Lab left out while hidden',
  needs: ['server'],
  async run(ctx) {
    const fail = []
    const notes = []
    const { labPublic, labListed } = ctx.visibility
    const origin = siteUrl(ctx.root)
    const pathOf = (u) => (u === origin ? '/' : u.startsWith(`${origin}/`) ? u.slice(origin.length) : null)

    const llms = await ctx.get('/llms.txt')
    if (llms.status === 404) return { notBuilt: 'no /llms.txt yet' }
    if (llms.status !== 200) fail.push(`/llms.txt answered ${llms.status}`)
    else {
      if (!/^text\/(plain|markdown)/.test(llms.headers.get('content-type') ?? '')) fail.push(`/llms.txt is ${llms.headers.get('content-type')}, not text/plain or text/markdown`)
      fail.push(...llmsFormat(llms.text, origin))
      if (!labListed && LAB_URL.test(llms.text)) fail.push(`/llms.txt names a /lab URL while the Lab is ${labPublic ? 'showing the demo set' : 'hidden'}`)
      if (labListed) for (const r of ctx.lab.routes) if (!llms.text.includes(`${origin}${twinPath(r.path)})`)) fail.push(`/llms.txt leaves out the Lab's ${r.path}`)
    }

    const sitemap = await ctx.get('/sitemap.xml')
    if (sitemap.status !== 200) return { fail: [...fail, `/sitemap.xml answered ${sitemap.status}`], notes }
    const urls = [...sitemap.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim())
    const paths = urls.map((u) => {
      const p = pathOf(u)
      if (p === null) fail.push(`the sitemap lists ${u}, which is not on ${origin}`)
      return p
    }).filter((p) => p !== null)
    for (const p of SITE_PAGES) if (!paths.includes(p)) fail.push(`the sitemap leaves out ${p}`)

    const titles = []
    for (const p of paths) {
      const tp = twinPath(p)
      const twin = await ctx.get(tp)
      if (twin.status !== 200) {
        fail.push(`${p}: its twin ${tp} answered ${twin.status}`)
        continue
      }
      const type = twin.headers.get('content-type') ?? ''
      if (!/^text\/markdown/.test(type)) fail.push(`${tp} is ${type}, not text/markdown`)
      const h1 = twin.text.match(/^# (.+)$/m)
      if (!/^# \S/.test(twin.text)) fail.push(`${tp} does not start with an H1`)
      else titles.push([tp, h1[1].trim()])
      const rel = relativeLinks(twin.text)
      if (rel.length) fail.push(`${tp} has ${rel.length} link${rel.length === 1 ? '' : 's'} that are not absolute: ${rel.slice(0, 3).join(', ')}`)
      const canonical = `${origin}${p === '/' ? '' : p}`
      if (!(twin.headers.get('link') ?? '').includes(`<${canonical}>; rel="canonical"`)) fail.push(`${tp} names no canonical ${canonical} in its Link header`)
      if (!labPublic && LAB_URL.test(twin.text)) fail.push(`${tp} names a /lab URL while the Lab is hidden`)

      const page = await ctx.get(p)
      if (page.status !== 200) {
        fail.push(`${p} answered ${page.status}`)
        continue
      }
      const alt = [...page.text.matchAll(/<link[^>]+type="text\/markdown"[^>]*>/g)].map((m) => m[0])
      if (!alt.some((l) => /rel="alternate"/.test(l) && l.includes(`href="${origin}${tp}"`))) fail.push(`${p} has no <link rel="alternate" type="text/markdown" href="${origin}${tp}">`)

      if (SITE_PAGES.includes(p)) {
        if (!labPublic && LAB_HREF.test(page.text)) fail.push(`${p} links to /lab while the Lab is hidden`)
        const main = page.text.match(/<main[\s\S]*<\/main>/)?.[0] ?? ''
        const flat = decode(twin.text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*`>]/g, ''))
        for (const h of [...main.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/g)].map((m) => decode(m[1])))
          if (!flat.includes(h)) fail.push(`${p} shows the heading "${h}", which its twin does not have`)
        for (const para of [...main.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/g)].map((m) => decode(m[1])).filter((x) => x.length > 40))
          if (!flat.includes(para.slice(0, 60))) fail.push(`${p} says "${para.slice(0, 50)}…", which its twin does not`)
      }
    }

    // a hidden Lab has no twins; a public one has one for every route
    const labPaths = ctx.lab.routes.map((r) => r.path)
    const probe = labPublic ? labPaths : ['/lab', ...labPaths.slice(0, 3)]
    for (const p of [...new Set(probe)]) {
      const res = await ctx.get(twinPath(p))
      if (!labPublic && res.status === 200) fail.push(`${twinPath(p)} answers 200 while the Lab is hidden`)
      if (labPublic && res.status !== 200) fail.push(`${twinPath(p)} answered ${res.status}; every Lab route has a twin while the Lab is public`)
    }

    const full = await ctx.get('/llms-full.txt')
    if (full.status !== 200) fail.push(`/llms-full.txt answered ${full.status}`)
    else {
      for (const [tp, title] of titles) if (!full.text.includes(`# ${title}`)) fail.push(`/llms-full.txt leaves out ${tp} ("${title}")`)
      if (!labListed && LAB_URL.test(full.text)) fail.push(`/llms-full.txt names a /lab URL while the Lab is ${labPublic ? 'showing the demo set' : 'hidden'}`)
      if (labListed) for (const r of ctx.lab.routes) if (!full.text.includes(`${origin}${r.path}`)) fail.push(`/llms-full.txt leaves out the Lab's ${r.path}`)
    }

    notes.push(`${paths.length} sitemap URLs, each with its twin; the Lab ${labPublic ? 'public: every route has one' : `hidden: ${probe.length} of its twins checked absent`}`)
    return { fail, notes }
  },
}

export default agents
