/**
 * Rules H1, H2, H3 and 22, and `bandMotion` for rule M: the Lab's list pages (plan PR 9; the home
 * and section pages redesigned to one list, Aahil, 1 Dec). Lane module for scripts/check-lab.mjs
 * (API.md §11). Ported from the mockup's checker (`prototype/lab-v2b/check.mjs`, H1–H3 and 22) onto
 * real routes and the DOM hooks below.
 *
 *   H1  the home: his name (the Name slot), a link to every shown section, then one list: every
 *       published top-level entry once, newest first under its year (`timeline()`), each row its
 *       entry's subtitle exactly when it has one, its section linked, its chapters or notes under
 *       it. The empty Lab: no list, the note. Checked at 390 and 1440 in Lab Dark and cream, and
 *       once on the fixture's home.
 *   H2  the home's own words hold no time words and nothing counts progress. An entry's own words,
 *       its title and its subtitle, are the entry's, not the page's.
 *   H3  section pages: the same list for the section alone (`timeline(entries, section)`), every
 *       entry of the section listed once, chapters and notes with their titles; "All" back home and
 *       this section marked among the section links; their own words hold no time words and count
 *       no progress. And the other list pages: the index lists every entry by year and its kind
 *       filter works (and is linkable); a tag page lists its entries; the glossary holds every term
 *       at `#t-<id>`.
 *   22  the fixture (`LAB_FIXTURE=kinds`): its new section appears (on the home and as a page),
 *       every kind's entry renders its template with one lead on the first screen, the index lists
 *       the fixture's entries and offers the experiment kind; an empty section (fx-empty, and
 *       Experiments, which holds nothing in either build) never appears. Then the instruments'
 *       half, from instruments.mjs: `leadChecks(ctx)` (every lead working) and `haggleChecks(ctx)`
 *       (the haggle runs its spec).
 *
 * `bandMotion(ctx)` is rule M's (previews.mjs calls it): the home's band reveal. The home has had no
 * bands since it became one list, so it holds nothing and says so.
 *
 * The DOM hooks (API.md §5, plus the list pages'):
 *   [data-lists="home|section|index|tag|glossary"]   the page's list content
 *   [data-list-head]               a list page's head; on the home and a section page its `nav`
 *                                  holds `a[data-section-link="<id>"]`, the current one `aria-current`
 *   [data-timeline] [data-year="<yyyy>"] li[data-row="<id>"]
 *                                  the home's and a section's list; in a row `a[data-row-title]`,
 *                                  `[data-row-sub]` (the subtitle), `[data-row-kids]` (its chapters or
 *                                  notes, each an `a[data-row-title]`), `a[data-row-section="<id>"]`
 *   a[data-row-title]              a row's title link, `data-preview="entry:<id>"`
 *   [data-index] [data-kind-filter] button[data-filter="<kind|all>"][aria-pressed]
 *   [data-years] [data-year], li[data-kind]
 *   [data-term="<id>"]#t-<id>      a glossary term
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { haggleChecks, leadChecks } from './instruments.mjs'
import { builtRoutes, collector, openPage, sleep } from './layout.mjs'

/** Words that date a page: the home and sections must read the same in a month (mockup H2, H3). */
const TIME_WORDS =
  /\b(now|currently|current|this (week|month|year)|latest work|just|ago|today|tonight|yesterday|recently|lately|so far|streak|in progress|still going|newest|up to date|soon)\b/i
const PROGRESS = /\b\d+ of \d+\b/


/**
 * What the loaders say each list page should hold, for one build: the default set, or the fixture
 * (`LAB_FIXTURE=kinds`, in a child process, since the loaders memoise the active set).
 */
const EXPECT = `
const root = process.argv.at(-1)
const c = await import(new URL('lib/lab/content.ts', root).href)
const l = await import(new URL('lib/lab/lists.ts', root).href)
const lab = c.getLab()
const out = lab.entries.filter((e) => !e.draft && e.published !== null)
const sectionRoutes = c.routes().filter((r) => r.kind === 'section').map((r) => r.section)
const tl = (section) => l.timeline(lab.entries, section).map((y) => ({
  year: y.year,
  rows: y.rows.map((r) => ({ id: r.entry.id, section: r.entry.section, subtitle: r.entry.subtitle ?? null, kids: r.kids.map((k) => k.id) })),
}))
console.log(JSON.stringify({
  copy: lab.copy,
  timeline: tl(),
  shown: lab.sections.filter((s) => sectionRoutes.includes(s.id)).map((s) => s.id),
  published: out.length,
  routes: c.routes(),
  sections: lab.sections.map((s) => ({
    id: s.id, title: s.title, shown: sectionRoutes.includes(s.id),
    all: out.filter((e) => e.section === s.id).map((e) => e.id),
    timeline: tl(s.id),
  })),
  entries: out.map((e) => ({ id: e.id, kind: e.kind, section: e.section, tags: e.tags ?? [] })),
  terms: lab.terms.map((t) => t.id),
  tags: lab.tags.map((t) => t.id),
}))
`
const expectCache = new Map()
function expected(root, fixture = false) {
  const key = `${root}|${fixture}`
  if (!expectCache.has(key)) {
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', EXPECT, pathToFileURL(root + path.sep).href], {
      cwd: root,
      env: { ...process.env, LAB_FIXTURE: fixture ? 'kinds' : '' },
      encoding: 'utf8',
    })
    if (r.status !== 0) throw new Error(`reading the loaders${fixture ? ' with the fixture' : ''} failed: ${r.stderr.slice(0, 400)}`)
    expectCache.set(key, JSON.parse(r.stdout))
  }
  return expectCache.get(key)
}

/** A page on the fixture server, with the same viewport rules as `openPage`. */
async function openFixture(ctx, p, { width = 1440, height = 900, query = '' } = {}) {
  const phone = width < 600
  const o = await ctx.page(null, { viewport: { width, height }, isMobile: phone, hasTouch: phone })
  const res = await o.page.goto(ctx.fixtureBase + p + (query ? `?${query}` : ''), { waitUntil: 'networkidle' })
  return { ...o, status: res?.status() ?? null }
}

// ---------------------------------------------------------------------------------------------
// In-page reads
// ---------------------------------------------------------------------------------------------

/** The home's or a section page's head and list, and its own words (not its entries'). */
function READ_LIST() {
  const root = document.querySelector('[data-lists]')
  const idOf = (a) => (a?.dataset.preview || '').replace(/^entry:/, '')
  const years = [...document.querySelectorAll('[data-timeline] [data-year]')].map((y) => ({
    year: y.dataset.year,
    rows: [...y.querySelectorAll('li[data-row]')].map((li) => {
      const sec = li.querySelector('a[data-row-section]')
      return {
        id: li.dataset.row,
        title: idOf([...li.querySelectorAll('a[data-row-title]')].find((a) => !a.closest('[data-row-kids]'))),
        subtitle: li.querySelector('[data-row-sub]')?.textContent.trim() ?? null,
        kids: [...li.querySelectorAll('[data-row-kids] a[data-row-title]')].map(idOf),
        section: sec ? { id: sec.dataset.rowSection, href: sec.getAttribute('href') } : null,
      }
    }),
  }))
  const nav = [...document.querySelectorAll('[data-list-head] nav a')].map((a) => ({ href: a.getAttribute('href'), section: a.dataset.sectionLink ?? null, current: a.getAttribute('aria-current') }))
  // the page's own words: everything in its list content but its entries' (titles, subtitles)
  let words = ''
  if (root) {
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let n; (n = tw.nextNode()); ) if (!n.parentElement.closest('[data-row-title],[data-row-sub],script,style')) words += ' ' + n.data
    for (const el of root.querySelectorAll('[aria-label]')) if (!el.closest('[data-row-title]')) words += ' ' + el.getAttribute('aria-label')
  }
  return {
    lists: root?.dataset.lists ?? null,
    name: !!document.querySelector('[data-list-head] h1 [data-name]'),
    years,
    rowIds: [...(root?.querySelectorAll('a[data-row-title]') ?? [])].map(idOf),
    nav,
    note: !!root?.querySelector('.lab-note'),
    words,
    counters: root ? root.querySelectorAll('progress, [role="progressbar"], meter').length : 0,
  }
}

function READ_INDEX() {
  const shown = [...document.querySelectorAll('[data-years] li[data-kind]')].filter((li) => !li.hidden && li.closest('[data-year]') && !li.closest('[data-year]').hidden)
  return {
    rows: shown.map((li) => ({ id: li.querySelector('a[data-row-title]')?.dataset.preview.replace(/^entry:/, ''), kind: li.dataset.kind, year: li.closest('[data-year]').dataset.year })),
    years: [...document.querySelectorAll('[data-year]')].map((y) => ({ year: y.dataset.year, hidden: y.hidden })),
    filters: [...document.querySelectorAll('[data-kind-filter] button[data-filter]')].map((b) => ({ k: b.dataset.filter, on: b.getAttribute('aria-pressed') === 'true' })),
    search: location.search,
  }
}

// ---------------------------------------------------------------------------------------------
// H1, H2: the home; H3: section pages
// ---------------------------------------------------------------------------------------------

/**
 * One list against the loaders' `timeline()`: the years and rows in order, each row's subtitle,
 * its chapters or notes, and its section link (on the home only). Failures go to `id`.
 */
function judgeTimeline(c, id, tag, h, want, { home }) {
  const got = h.years.map((y) => `${y.year}: ${y.rows.map((r) => r.id).join(', ')}`).join(' | ')
  const exp = want.map((y) => `${y.year}: ${y.rows.map((r) => r.id).join(', ')}`).join(' | ')
  if (got !== exp) {
    c.fail(id, `${tag}: the list reads ${got || 'nothing'}; want every top-level entry newest first under its year: ${exp}`)
    return
  }
  const wantRows = new Map(want.flatMap((y) => y.rows).map((r) => [r.id, r]))
  for (const r of h.years.flatMap((y) => y.rows)) {
    const w = wantRows.get(r.id)
    if (r.title !== r.id) c.fail(id, `${tag}: the ${r.id} row's title links to ${r.title || 'nothing'}`)
    if ((r.subtitle ?? null) !== w.subtitle) c.fail(id, `${tag}: the ${r.id} row's subtitle reads ${JSON.stringify(r.subtitle)}; want ${JSON.stringify(w.subtitle)}`)
    if (r.kids.join() !== w.kids.join()) c.fail(id, `${tag}: under ${r.id}: ${r.kids.join(', ') || 'nothing'}; want ${w.kids.join(', ') || 'nothing'}`)
    if (home && (r.section?.id !== w.section || r.section?.href !== `/lab/${w.section}`)) c.fail(id, `${tag}: the ${r.id} row's section link is ${JSON.stringify(r.section)}; want ${w.section} to /lab/${w.section}`)
    if (!home && r.section) c.fail(id, `${tag}: the ${r.id} row names its section on its own section's page`)
  }
}

function judgeWords(c, id, tag, h, whose) {
  const tw = h.words.match(TIME_WORDS)
  if (tw) c.fail(id, `${tag}: the time word "${tw[0]}" in the ${whose} own words`)
  const pg = h.words.match(PROGRESS)
  if (pg || h.counters) c.fail(id, `${tag}: something counts progress (${pg ? `"${pg[0]}"` : `${h.counters} progress element(s)`})`)
}

function judgeHome(c, tag, h, want) {
  if (h.lists !== 'home') {
    c.fail('H1', `${tag}: no [data-lists="home"]`)
    return
  }
  if (!h.name) c.fail('H1', `${tag}: his name (the Name slot, [data-name]) is not in the head`)
  const links = h.nav.map((a) => a.href)
  const wantLinks = want.shown.map((id) => `/lab/${id}`)
  if (links.join() !== wantLinks.join()) c.fail('H1', `${tag}: the head links ${links.join(', ') || 'nothing'}; want every shown section: ${wantLinks.join(', ')}`)
  if (h.nav.some((a) => a.current)) c.fail('H1', `${tag}: a section link is marked current on the home`)
  judgeTimeline(c, 'H1', tag, h, want.timeline, { home: true })
  judgeWords(c, 'H2', tag, h, "home's")
}

async function home(ctx, c) {
  const want = expected(ctx.root)
  if (!want.timeline.length) {
    // the empty Lab: the head and the note, no list
    const o = await openPage(ctx, '/lab', { width: 1440 })
    try {
      const h = await o.page.evaluate(READ_LIST)
      if (h.years.length || h.rowIds.length) c.fail('H1', `/lab: the empty Lab lists ${h.rowIds.length} rows`)
      if (!h.note) c.fail('H1', '/lab: the empty Lab shows no note')
      c.note('H1', 'the empty Lab: head and note only')
    } finally {
      await o.close()
    }
    return
  }
  const looks = ctx.looks.filter((l) => /theme=(lab-dark|cream)\b/.test(l.query))
  for (const look of looks.length ? looks : ctx.looks.slice(0, 1))
    for (const width of [390, 1440]) {
      const tag = `/lab @${width} ${look.name}`
      const o = await openPage(ctx, '/lab', { width, query: look.query })
      try {
        if (o.status !== 200) {
          c.fail('H1', `${tag}: answered ${o.status}`)
          continue
        }
        judgeHome(c, tag, await o.page.evaluate(READ_LIST), want)
      } finally {
        await o.close()
      }
    }
  if (ctx.fixtureBase) {
    const fx = expected(ctx.root, true)
    const o = await openFixture(ctx, '/lab')
    try {
      judgeHome(c, '/lab @1440 fixture', await o.page.evaluate(READ_LIST), fx)
    } finally {
      await o.close()
    }
  }
  const rows = want.timeline.flatMap((y) => y.rows)
  c.note('H1', `one list: ${rows.length} top-level entries in ${want.timeline.map((y) => y.year).join(', ')}; ${rows.filter((r) => r.subtitle).length} with a subtitle`)
}

async function sections(ctx, c) {
  const want = expected(ctx.root)
  const shown = want.sections.filter((s) => s.shown)
  for (const s of want.sections.filter((x) => !x.shown)) {
    const res = await ctx.get(`/lab/${s.id}`)
    if (res.status !== 404) c.fail('H3', `/lab/${s.id}: a section with no top-level entry answered ${res.status}, want 404`)
  }
  for (const s of shown)
    for (const width of [390, 1440]) {
      const tag = `/lab/${s.id} @${width}`
      const o = await openPage(ctx, `/lab/${s.id}`, { width, query: ctx.looks[0].query })
      try {
        if (o.status !== 200) {
          c.fail('H3', `${tag}: answered ${o.status}`)
          continue
        }
        const h = await o.page.evaluate(READ_LIST)
        if (h.lists !== 'section') c.fail('H3', `${tag}: no [data-lists="section"]`)
        judgeWords(c, 'H3', tag, h, "section's")
        const cur = h.nav.filter((a) => a.current === 'page')
        if (h.nav[0]?.href !== '/lab') c.fail('H3', `${tag}: the head's links begin with ${h.nav[0]?.href ?? 'nothing'}; want "All", to /lab`)
        if (cur.length !== 1 || cur[0].href !== `/lab/${s.id}`) c.fail('H3', `${tag}: the links mark ${cur.map((a) => a.href).join(', ') || 'nothing'} as current; want /lab/${s.id} alone`)
        judgeTimeline(c, 'H3', tag, h, s.timeline, { home: false })
        const listed = [...h.rowIds].sort()
        const all = [...s.all].sort()
        if (listed.join() !== all.join()) c.fail('H3', `${tag}: the list holds ${h.rowIds.length} entries (${listed.join(', ')}); want every entry of the section once (${all.join(', ')})`)
      } finally {
        await o.close()
      }
    }
  c.note('H3', `sections: ${shown.map((s) => s.id).join(', ')}; ${want.sections.length - shown.length} empty, each 404`)
}

async function index(ctx, c) {
  const want = expected(ctx.root)
  const tag = '/lab/index @1440'
  const o = await openPage(ctx, '/lab/index', { width: 1440, query: ctx.looks[0].query })
  try {
    const first = await o.page.evaluate(READ_INDEX)
    if (first.rows.length !== want.published) c.fail('H3', `${tag}: ${first.rows.length} rows; want every entry, ${want.published}`)
    const years = first.years.map((y) => y.year)
    if ([...years].sort().reverse().join() !== years.join()) c.fail('H3', `${tag}: years run ${years.join(', ')}, not newest first`)
    const kinds = [...new Set(want.entries.map((e) => e.kind))]
    if (kinds.length > 1) {
      // wait for the island to answer: the server renders every button, the client wires them
      await o.page.waitForFunction(() => !!document.querySelector('[data-kind-filter] button[aria-pressed="true"]'), null, { timeout: 5000 })
      const k = kinds.includes('build') ? 'build' : kinds[0]
      await o.page.click(`[data-kind-filter] button[data-filter="${k}"]`)
      await sleep(80)
      const f = await o.page.evaluate(READ_INDEX)
      const n = want.entries.filter((e) => e.kind === k).length
      if (f.rows.length !== n || f.rows.some((r) => r.kind !== k)) c.fail('H3', `${tag}: the ${k} filter shows ${f.rows.length} rows (${[...new Set(f.rows.map((r) => r.kind))].join(', ')}); want the ${n} ${k} entries alone`)
      if (!f.filters.find((x) => x.k === k)?.on || f.filters.filter((x) => x.on).length !== 1) c.fail('H3', `${tag}: after choosing ${k}, aria-pressed reads ${JSON.stringify(f.filters)}`)
      if (!new URLSearchParams(f.search).get('kind')) c.fail('H3', `${tag}: the filter leaves no ?kind= in the address`)
      const withRows = new Set(f.rows.map((r) => r.year))
      for (const y of f.years) if (y.hidden === withRows.has(y.year)) c.fail('H3', `${tag}: under the ${k} filter, ${y.year} is ${y.hidden ? 'hidden with rows to show' : 'shown with nothing in it'}`)
      await o.page.click('[data-kind-filter] button[data-filter="all"]')
      await sleep(80)
      const back = await o.page.evaluate(READ_INDEX)
      if (back.rows.length !== want.published) c.fail('H3', `${tag}: Everything shows ${back.rows.length} rows again; want ${want.published}`)
      // a linked filter applies on arrival
      await o.page.goto(`${ctx.base}/lab/index?kind=${k}&${ctx.looks[0].query}`, { waitUntil: 'networkidle' })
      await o.page.waitForFunction((kk) => document.querySelector(`[data-kind-filter] button[data-filter="${kk}"]`)?.getAttribute('aria-pressed') === 'true', k, { timeout: 5000 }).catch(() => {})
      const linked = await o.page.evaluate(READ_INDEX)
      if (linked.rows.length !== n) c.fail('H3', `${tag}: /lab/index?kind=${k} shows ${linked.rows.length} rows; want ${n}`)
    }
  } finally {
    await o.close()
  }
  // with JavaScript off every entry is listed and no filter is offered (rule J covers the rest)
  const off = await ctx.page(null, { viewport: { width: 1440, height: 900 }, javaScriptEnabled: false })
  try {
    await off.page.goto(`${ctx.base}/lab/index?kind=build`, { waitUntil: 'networkidle' })
    const r = await off.page.evaluate(() => ({
      rows: document.querySelectorAll('[data-years] li[data-kind]').length,
      filter: [...document.querySelectorAll('[data-kind-filter] button')].filter((b) => b.getClientRects().length).length,
    }))
    if (r.rows !== want.published) c.fail('H3', `/lab/index without JS: ${r.rows} rows; want every entry, ${want.published}`)
    if (r.filter) c.fail('H3', `/lab/index without JS: ${r.filter} filter buttons shown, which cannot work`)
  } finally {
    await off.close()
  }
}

async function tagsAndTerms(ctx, c) {
  const want = expected(ctx.root)
  const tagRoutes = want.routes.filter((r) => r.kind === 'tag')
  for (const r of tagRoutes) {
    const res = await ctx.get(r.path)
    if (res.status !== 200) {
      c.fail('H3', `${r.path}: answered ${res.status}`)
      continue
    }
    const got = [...res.text.matchAll(/data-preview="entry:([\w-]+)"[^>]*data-row-title/g)].map((m) => m[1]).sort()
    const exp = want.entries.filter((e) => e.tags.includes(r.tag)).map((e) => e.id).sort()
    if (got.join() !== exp.join()) c.fail('H3', `${r.path}: lists ${got.join(', ') || 'nothing'}; want ${exp.join(', ')}`)
  }
  const unused = want.tags.filter((t) => !tagRoutes.some((r) => r.tag === t))
  for (const t of unused) {
    const res = await ctx.get(`/lab/tags/${t}`)
    if (res.status !== 404) c.fail('H3', `/lab/tags/${t}: a tag no entry carries answered ${res.status}, want 404`)
  }
  const g = await ctx.get('/lab/glossary')
  if (g.status !== 200) c.fail('H3', `/lab/glossary: answered ${g.status}`)
  else {
    const ids = [...g.text.matchAll(/id="t-([\w-]+)"[^>]*data-term=/g)].map((m) => m[1])
    const missing = want.terms.filter((t) => !ids.includes(t))
    if (missing.length) c.fail('H3', `/lab/glossary: no #t-<id> for ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? ` and ${missing.length - 6} more` : ''}`)
    if (ids.length !== want.terms.length) c.fail('H3', `/lab/glossary: ${ids.length} terms; want ${want.terms.length}`)
  }
  c.note('H3', `index, ${tagRoutes.length} tag pages and ${want.terms.length} terms`)
}

// ---------------------------------------------------------------------------------------------
// bandMotion, for rule M
// ---------------------------------------------------------------------------------------------

/**
 * The home's band reveal, which rule M (previews.mjs) runs. The home has no bands since it became
 * one list (DIRECTION, "The Lab → Home and section pages"), and its rows don't animate in, so there
 * is nothing to hold; it says so rather than passing silently.
 */
export async function bandMotion() {
  return { fail: [], notes: ['the home is one list with no bands, and no rows reveal on scroll: no band motion to hold'] }
}

// ---------------------------------------------------------------------------------------------
// 22: the fixture
// ---------------------------------------------------------------------------------------------

async function fixture(ctx, c) {
  const fx = expected(ctx.root, true)
  const def = expected(ctx.root)
  const fixtureDir = path.join(ctx.root, 'content/lab/fixture/lab.json')
  const raw = JSON.parse(fs.readFileSync(fixtureDir, 'utf8'))
  const fxSections = raw.sections ?? []
  const fxEntries = (raw.entries ?? []).filter((e) => !e.draft && e.published)
  const newSection = fxSections.find((s) => fxEntries.some((e) => e.section === s.id && !e.parent))
  const emptySections = [...fxSections, ...fx.sections].filter((s) => !fx.entries.some((e) => e.section === s.id)).map((s) => s.id)
  const kinds = [...new Set(fxEntries.map((e) => e.kind))]
  for (const k of ['study', 'note', 'series', 'chapter', 'build', 'experiment', 'essay']) if (!kinds.includes(k)) c.fail('22', `the fixture has no ${k} entry`)

  // the new section: rows and a link on the home, and a page; an empty section: none, in either build
  if (!newSection) c.fail('22', 'the fixture adds no section with an entry')
  else {
    if (!fx.shown.includes(newSection.id)) c.fail('22', `the loaders don't show the fixture's ${newSection.id}`)
    const res = await ctx.get(`/lab/${newSection.id}`, { fixture: true })
    if (res.status !== 200) c.fail('22', `/lab/${newSection.id} (fixture): answered ${res.status}`)
    if ((await ctx.get(`/lab/${newSection.id}`)).status !== 404) c.fail('22', `/lab/${newSection.id} answers in the default build`)
  }
  const fxHome = await ctx.get('/lab', { fixture: true })
  const defHome = await ctx.get('/lab')
  if (newSection && !fxHome.text.includes(`data-row-section="${newSection.id}"`)) c.fail('22', `the fixture's home lists nothing from ${newSection.id}`)
  if (newSection && !fxHome.text.includes(`data-section-link="${newSection.id}"`)) c.fail('22', `the fixture's home has no link to ${newSection.id}`)
  for (const id of new Set(emptySections)) {
    for (const [name, page, fixtureBuild] of [['fixture', fxHome, true], ['default', defHome, false]]) {
      if (page.text.includes(`data-section-link="${id}"`)) c.fail('22', `the ${name} home links the empty section ${id}`)
      const res = await ctx.get(`/lab/${id}`, { fixture: fixtureBuild })
      if (res.status !== 404) c.fail('22', `/lab/${id} (${name}): an empty section answered ${res.status}, want 404`)
    }
  }
  if (def.routes.some((r) => r.kind === 'section' && emptySections.includes(r.section))) c.fail('22', 'the default build routes an empty section')

  // every kind's template: one lead, on the first screen, at both sizes, in two looks
  const looks = ctx.looks.filter((l) => /theme=(lab-dark|cream)\b/.test(l.query))
  const entryRoutes = fx.routes.filter((r) => r.kind === 'entry' && fxEntries.some((e) => e.id === r.entry))
  for (const r of entryRoutes)
    for (const look of looks)
      for (const [width, height] of [
        [390, 844],
        [1440, 900],
      ]) {
        const tag = `${r.path} (fixture) @${width} ${look.name}`
        const o = await openFixture(ctx, r.path, { width, height, query: look.query })
        try {
          if (o.status !== 200) {
            c.fail('22', `${tag}: answered ${o.status}`)
            continue
          }
          const m = await o.page.evaluate(() => ({
            leads: [...document.querySelectorAll('[data-lead]')].map((e) => e.getBoundingClientRect().top),
            entry: !!document.querySelector('article[data-entry]'),
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          }))
          if (!m.entry) c.fail('22', `${tag}: no article[data-entry]`)
          if (m.leads.length !== 1) c.fail('22', `${tag}: ${m.leads.length} [data-lead]; exactly one`)
          else if (m.leads[0] >= height - 60) c.fail('22', `${tag}: the lead starts at ${Math.round(m.leads[0])}px, below the first screen`)
          if (m.overflow > 0) c.fail('22', `${tag}: horizontal overflow ${m.overflow}px`)
          for (const e of o.errors) c.fail('22', `${tag}: ${e.slice(0, 160)}`)
        } finally {
          await o.close()
        }
      }

  // the index lists the fixture and offers its kinds
  const idx = await ctx.get('/lab/index', { fixture: true })
  for (const e of fxEntries) if (!idx.text.includes(`data-preview="entry:${e.id}"`)) c.fail('22', `the fixture's index leaves out ${e.id}`)
  if (!idx.text.includes('data-filter="experiment"')) c.fail('22', "the fixture's index offers no experiment filter")
  c.note('22', `fixture: ${entryRoutes.length} entry routes (${kinds.join(', ')}), section ${newSection?.id ?? 'none'}; never shown: ${[...new Set(emptySections)].join(', ')}`)
}

// ---------------------------------------------------------------------------------------------
// The rules
// ---------------------------------------------------------------------------------------------

/** True when another lane file defines rule M (PR 10's previews.mjs), which runs bandMotion itself. */
function mElsewhere(root) {
  const dir = path.join(root, 'scripts/check-lab')
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.mjs') && f !== 'lists.mjs')
    .some((f) => /\bid:\s*['"]M['"]/.test(fs.readFileSync(path.join(dir, f), 'utf8')))
}

const IDS = ['H1', 'H2', 'H3', '22']
const cache = new WeakMap()
/** One run for H1, H2 and H3 together, cached per check run like layout.mjs's pass. */
function listsPass(ctx) {
  if (!cache.has(ctx)) {
    cache.set(
      ctx,
      (async () => {
        const c = collector(IDS)
        const info = await builtRoutes(ctx)
        if (info.notBuilt) return { c, notBuilt: info.notBuilt }
        if ((await ctx.get('/lab')).status !== 200) return { c, notBuilt: '/lab does not answer 200' }
        const guard = async (id, fn) => {
          try {
            await fn()
          } catch (e) {
            c.fail(id, `threw: ${e.message.split('\n')[0]}`)
          }
        }
        await guard('H1', () => home(ctx, c))
        await guard('H3', () => sections(ctx, c))
        await guard('H3', () => index(ctx, c))
        await guard('H3', () => tagsAndTerms(ctx, c))
        if (!mElsewhere(ctx.root))
          await guard('H1', async () => {
            const m = await bandMotion(ctx)
            for (const f of m.fail) c.fail('H1', `band motion (rule M's, run here when no file defines M): ${f}`)
            for (const n of m.notes) c.note('H1', n)
          })
        return { c }
      })(),
    )
  }
  return cache.get(ctx)
}

const fromPass = (id, title) => ({
  id,
  title,
  needs: ['server', 'browser'],
  async run(ctx) {
    const { c, notBuilt } = await listsPass(ctx)
    return notBuilt ? { notBuilt } : c.result(id)
  },
})

const rules = [
  fromPass('H1', 'The home: his name, the section links, one list of every top-level entry newest first under its year'),
  fromPass('H2', 'The home: no time words, nothing counting progress'),
  fromPass('H3', 'Section pages: the same list for the section, every entry listed once; the index, tags and glossary'),
  {
    id: '22',
    title: 'Fixture: every kind renders, the new section appears, an empty section never does; every lead works; the haggle runs its spec',
    needs: ['server', 'browser', 'fixture'],
    async run(ctx) {
      const c = collector(['22'])
      const guard = async (what, fn) => {
        try {
          await fn()
        } catch (e) {
          c.fail('22', `${what}threw: ${e.message.split('\n')[0]}`)
        }
      }
      await guard('', () => fixture(ctx, c))
      for (const [what, fn] of [
        ['leads', leadChecks],
        ['haggle', haggleChecks],
      ])
        await guard(`${what}: `, async () => {
          const r = await fn(ctx)
          for (const f of r.fail) c.fail('22', `${what}: ${f}`)
          for (const n of r.notes) c.note('22', `${what}: ${n}`)
        })
      return c.result('22')
    },
  },
]

export default rules
