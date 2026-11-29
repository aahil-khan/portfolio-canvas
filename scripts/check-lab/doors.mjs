/**
 * Rule DR: the doors into the Lab are present exactly when `labPublic` (plan PR 16). Lane module
 * for scripts/check-lab.mjs (API.md §11).
 *
 * The doors: "Lab" in `/`'s nav and phone drawer, the From the Lab band after Work, For AI agents
 * in `/`'s footer, the Lab window in the canvas's Words folder (with the surface it becomes,
 * `[data-door-veil]`), Back to the desk in the Lab's bar, and "How it was built" on a project page
 * whose build is in the Lab. Every one asks `lib/lab/doors.ts`, which asks `labPublic`.
 *
 * Hidden (`public: false`):
 *   - neither `/`, `/canvas`, `/work` nor any `/work/<slug>` has an `href` into /lab, and none
 *     carries a door's markup: the nav route, the band, the footer's agents link, the window, the
 *     surface or the project line.
 *
 * Public:
 *   - `/` has "Lab" in the nav, a route to /lab between Work and Contact; the band, with at least
 *     one entry and one section, every link in it answering 200; For AI agents in the footer;
 *   - the band works with JavaScript off, at 390 and 1440: laid out, visible, every entry a link;
 *   - every project page's "How it was built" answers 200 (a note says how many have one);
 *   - on the canvas at 1440, the Words folder holds the Lab tile; its window lists entries; its
 *     front-page link opens /lab, which shows Back to the desk; Back returns to /canvas with the
 *     same cards open and the same camera, the surface gone, nothing left hidden, `lab.from`
 *     cleared, and no page error. Once with motion, once under reduced motion.
 */

const LAB_HREF = /href="(?:https?:\/\/[^"/]+)?\/lab(?:[/"?#])/
const DOOR_MARKUP = [
  ['the nav route', /class="nav-route"/],
  ['the From the Lab band', /data-lab-band/],
  ['the footer\'s For AI agents', /class="foot__agents"/],
  ['the Lab window', /data-door-window/],
  ['the door\'s surface', /data-door-veil/],
  ['"How it was built"', /data-lab-door/],
]
const hrefs = (html, re) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&')).filter((h) => re.test(h))

async function workPages(ctx) {
  const index = await ctx.get('/work')
  if (index.status !== 200) return ['/work']
  return ['/work', ...new Set(hrefs(index.text, /^\/work\/[a-z0-9-]+$/))]
}

/** Runs in the page: what the desk shows, as something two visits can compare. */
function deskState() {
  const world = document.getElementById('world')
  const cards = [...document.querySelectorAll('#world [data-card]')]
  let from = null
  try {
    from = sessionStorage.getItem('lab.from')
  } catch {}
  return {
    camera: world?.style.transform ?? '',
    cards: cards.map((c) => c.querySelector('.card__name')?.textContent ?? '').sort(),
    hidden: cards.filter((c) => c.style.visibility === 'hidden').length,
    door: document.documentElement.getAttribute('data-door'),
    veil: (() => {
      const v = document.querySelector('[data-door-veil]')
      return v ? getComputedStyle(v).display : 'absent'
    })(),
    from,
  }
}

async function roundTrip(ctx, reduced, fail) {
  const tag = reduced ? 'under reduced motion' : 'with motion'
  const { page, errors, close } = await ctx.page(null, { viewport: { width: 1440, height: 900 }, reducedMotion: reduced ? 'reduce' : 'no-preference' })
  try {
    const ready = () => page.waitForFunction(() => document.getElementById('world')?.style.opacity === '1' && !document.documentElement.hasAttribute('data-door') && !document.documentElement.hasAttribute('data-door-vt'), null, { timeout: 30000 })
    await page.goto(ctx.base + '/canvas', { waitUntil: 'networkidle' })
    await ready()
    const tile = page.locator('[data-folder-id="words"]')
    if (!(await tile.count())) return fail.push(`canvas ${tag}: no Words folder in the dock`)
    await tile.click()
    const lab = page.locator('[data-app-id="lab"]')
    if (!(await lab.count())) return fail.push(`canvas ${tag}: the Words folder has no Lab tile`)
    await lab.click()
    await page.waitForSelector('[data-card] [data-door-window]', { timeout: 10000 })
    await page.waitForTimeout(700)
    const links = await page.locator('[data-card] [data-door-window] a[data-door-link]').evaluateAll((as) => as.map((a) => a.getAttribute('href')))
    if (!links.includes('/lab')) fail.push(`canvas ${tag}: the Lab window has no link to the Lab's front page`)
    if (!links.some((h) => /^\/lab\/.+/.test(h))) fail.push(`canvas ${tag}: the Lab window lists no entry or section`)
    // move the camera off its opening spot, so "restored" means something
    await page.mouse.move(1300, 120)
    await page.mouse.wheel(0, 240)
    await page.waitForTimeout(700)
    const before = await page.evaluate(deskState)

    // clicked in the page: the camera may have moved the link off screen, and the door listens on the document
    await page.evaluate(() => document.querySelector('[data-card] [data-door-window] a[data-door-link][href="/lab"]').click())
    await page.waitForURL((u) => u.pathname === '/lab', { timeout: 15000 })
    await page.waitForLoadState('networkidle')
    const back = page.locator('a[data-back-desk]:visible')
    if ((await page.evaluate(() => document.documentElement.getAttribute('data-from'))) !== 'desk') fail.push(`/lab ${tag}: arriving from the canvas did not mark data-from="desk"`)
    if ((await back.count()) !== 1) return fail.push(`/lab ${tag}: ${await back.count()} visible Back to the desk links, not 1`)

    await back.click({ noWaitAfter: true })
    await page.waitForURL((u) => u.pathname === '/canvas', { timeout: 15000 })
    await ready()
    await page.waitForTimeout(400)
    const after = await page.evaluate(deskState)
    if (after.camera !== before.camera) fail.push(`canvas ${tag}: the camera came back as ${after.camera}, not ${before.camera}`)
    if (after.cards.join('|') !== before.cards.join('|')) fail.push(`canvas ${tag}: the cards came back as [${after.cards}], not [${before.cards}]`)
    if (after.hidden) fail.push(`canvas ${tag}: ${after.hidden} card(s) left hidden after the door closed`)
    if (after.veil !== 'none') fail.push(`canvas ${tag}: the door's surface still shows (${after.veil})`)
    if (after.from !== null) fail.push(`canvas ${tag}: lab.from is still "${after.from}" back at the desk`)
    for (const e of errors) fail.push(`canvas and Lab ${tag}: page error: ${e.slice(0, 160)}`)
  } finally {
    await close()
  }
}

const doors = {
  id: 'DR',
  title: 'Doors into the Lab exist exactly when labPublic',
  needs: ['server', 'browser'],
  async run(ctx) {
    const fail = []
    const notes = []
    const { labPublic } = ctx.visibility
    const work = await workPages(ctx)

    if (!labPublic) {
      for (const p of ['/', '/canvas', ...work]) {
        const res = await ctx.get(p)
        if (res.status !== 200) {
          fail.push(`${p} answered ${res.status}`)
          continue
        }
        if (LAB_HREF.test(res.text)) fail.push(`${p} links to /lab while the Lab is hidden`)
        for (const [what, re] of DOOR_MARKUP) if (re.test(res.text)) fail.push(`${p} renders ${what} while the Lab is hidden`)
      }
      notes.push(`hidden: no door on /, /canvas or ${work.length} work page(s)`)
      return { fail, notes }
    }

    // `/`: the nav, the band, the footer
    const home = await ctx.get('/')
    if (home.status !== 200) return { fail: [`/ answered ${home.status}`], notes }
    const nav = home.text.match(/<nav>([\s\S]*?)<\/nav>/)?.[1] ?? ''
    const order = [...nav.matchAll(/href="([^"]+)"/g)].map((m) => m[1])
    const at = order.indexOf('/lab')
    if (at < 0) fail.push('/ has no "Lab" in its nav')
    else if (order[at - 1] !== '#work' || order[at + 1] !== '#contact') fail.push(`/'s nav has Lab at [${order}], not between Work and Contact`)
    if (!/class="foot__agents"[^>]*href="\/agents"|href="\/agents"[^>]*class="foot__agents"/.test(home.text)) fail.push('/ has no For AI agents in its footer')
    const band = home.text.match(/<section[^>]*data-lab-band[\s\S]*?<\/section>/)?.[0]
    if (!band) fail.push('/ has no From the Lab band')
    else {
      const rows = hrefs(band, /^\/lab\/.+\/.+/)
      const secs = hrefs(band, /^\/lab\/[^/]+$/)
      if (!rows.length) fail.push('the band lists no entry')
      if (!secs.length) fail.push('the band lists no section')
      if (!hrefs(band, /^\/lab$/).length) fail.push('the band has no way into the Lab\'s front page')
      for (const h of new Set(hrefs(band, /^\/lab/))) {
        const r = await ctx.get(h)
        if (r.status !== 200) fail.push(`the band links to ${h}, which answers ${r.status}`)
      }
      const workAt = home.text.indexOf('id="work"')
      if (workAt < 0 || home.text.indexOf('data-lab-band') < workAt) fail.push('the band is not after Work')
    }

    // the band with JavaScript off
    for (const width of [390, 1440]) {
      const { page, close } = await ctx.page('/', { viewport: { width, height: 900 }, javaScriptEnabled: false })
      try {
        const s = await page.evaluate(() => {
          const b = document.querySelector('[data-lab-band]')
          if (!b) return null
          const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().height > 0
          const rows = [...b.querySelectorAll('.fromlab__row')]
          return { shown: shown(b), rows: rows.length, rowsShown: rows.filter(shown).length, linked: rows.filter((r) => r.getAttribute('href')?.startsWith('/lab/')).length }
        })
        if (!s) fail.push(`/ at ${width} with JS off: no band`)
        else if (!s.shown || s.rows === 0 || s.rowsShown !== s.rows || s.linked !== s.rows) fail.push(`/ at ${width} with JS off: the band shows ${s.rowsShown} of ${s.rows} rows, ${s.linked} linked`)
      } finally {
        await close()
      }
    }

    // project pages
    let lines = 0
    for (const p of work.slice(1)) {
      const res = await ctx.get(p)
      const m = res.text.match(/data-lab-door[^>]*>\s*<a href="([^"]+)"/)
      if (!m) continue
      lines++
      const r = await ctx.get(m[1])
      if (r.status !== 200) fail.push(`${p}'s "How it was built" goes to ${m[1]}, which answers ${r.status}`)
    }
    notes.push(`${lines} of ${work.length - 1} project page(s) link to their build in the Lab`)

    // the canvas window and Back to the desk, both ways
    await roundTrip(ctx, false, fail)
    await roundTrip(ctx, true, fail)
    return { fail, notes }
  },
}

export default doors
