/**
 * Rule X: Share. Lane module for scripts/check-lab.mjs (API.md §5 and §11; decision 7 as revised
 * on 27 and 30 Nov: the actions themselves, no menu, icons in the rail and nothing after the text;
 * DIRECTION, "Link copied" 140ms, back after 1.8s).
 *
 * On every entry:
 *   - at 1440 and 390: no `[data-share="end"]`, and no `[data-share]` after `[data-body-end]` outside
 *     `[data-rail]`; at 390 no `[data-share]` shows anywhere;
 *   - at 1440, with and without `navigator.share`, exactly one `[data-share="rail"]` inside
 *     `[data-rail]`: one row, visible without pressing anything, of icon controls
 *     `button[data-share-copy]`, `a[data-share-x]`, `a[data-share-linkedin]` and
 *     `a[data-share-email]` (the links carrying the canonical URL, email a `mailto:`), and
 *     `button[data-share-native]` exactly when the browser has `navigator.share`;
 *   - each control has an `aria-label`, an icon (`svg`), is at least 32 × 32px, and holds a `[data-tip]`
 *     tooltip saying its `aria-label`, hidden until hovered and shown by hovering (X's is tried);
 *   - no menu: no `[data-share-menu]`, nothing `aria-expanded`;
 *   - Share… calls `navigator.share` once, with a title and the canonical URL (`SITE_URL` + path);
 *   - Copy link is labelled `copy.shareCopy`, writes the canonical URL (clipboard stubbed), shows
 *     `copy.shareCopied` at ~1.0s and stops showing it 1.5–2.4s after it showed.
 */

import { builtRoutes, collector, labCopy, openPage, pool, siteUrl } from './layout.mjs'

// Each init script is serialized on its own, so each carries its own clipboard stub.
function stubShare() {
  window.__copied = []
  const writeText = async (t) => {
    window.__copied.push(String(t))
  }
  try {
    if (navigator.clipboard) Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: writeText })
    else Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get: () => ({ writeText }) })
  } catch {
    /* fine */
  }
  window.__shareCalls = []
  Object.defineProperty(Navigator.prototype, 'share', {
    configurable: true,
    writable: true,
    value: function share(d) {
      window.__shareCalls.push(JSON.parse(JSON.stringify(d ?? {})))
      return Promise.resolve()
    },
  })
  Object.defineProperty(Navigator.prototype, 'canShare', { configurable: true, writable: true, value: () => true })
}

function noShare() {
  window.__copied = []
  const writeText = async (t) => {
    window.__copied.push(String(t))
  }
  try {
    if (navigator.clipboard) Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: writeText })
    else Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get: () => ({ writeText }) })
  } catch {
    /* fine */
  }
  try {
    delete Navigator.prototype.share
    delete Navigator.prototype.canShare
  } catch {
    /* fine */
  }
}

function LAYOUT() {
  const L = window.__lc
  const end = document.querySelector('[data-body-end]')
  const docTop = (el) => el.getBoundingClientRect().top + scrollY
  const all = [...document.querySelectorAll('[data-share]')]
  const r = all.filter((x) => x.getAttribute('data-share') === 'rail')
  const CONTROLS = ['button[data-share-copy]', 'a[data-share-x]', 'a[data-share-linkedin]', 'a[data-share-email]', 'button[data-share-native]']
  const row = (root) => {
    const controls = []
    for (const sel of CONTROLS) {
      const el = root.querySelector(sel)
      if (!el) continue
      const b = el.getBoundingClientRect()
      const tip = el.querySelector('[data-tip]')
      // the tooltip's words at rest: for Copy link, its first (resting) word
      const tipText = tip ? (tip.querySelector(':scope > span > span') ?? tip).textContent.trim() : null
      controls.push({
        sel,
        shown: L.visible(el) && b.width > 0,
        w: Math.round(b.width),
        h: Math.round(b.height),
        label: el.getAttribute('aria-label') ?? '',
        icon: !!el.querySelector('svg'),
        tipText,
        tipShown: tip ? L.visible(tip) && L.opacity(tip) > 0.5 : null,
        href: el.getAttribute('href'),
      })
    }
    const get = (sel) => controls.find((c) => c.sel === sel && c.shown) ?? null
    return {
      controls,
      copy: !!get('button[data-share-copy]'),
      x: get('a[data-share-x]')?.href ?? null,
      linkedin: get('a[data-share-linkedin]')?.href ?? null,
      email: get('a[data-share-email]')?.href ?? null,
      native: root.querySelectorAll('button[data-share-native]').length,
      menu: root.querySelectorAll('[data-share-menu], [aria-expanded]').length,
    }
  }
  return {
    end: all.filter((x) => x.getAttribute('data-share') === 'end').length,
    afterText: end ? all.filter((x) => !x.closest('[data-rail]') && docTop(x) >= docTop(end) - 1).length : 0,
    shown: all.filter((x) => L.visible(x) && x.getClientRects().length > 0).map((x) => x.getAttribute('data-share')),
    rail: r.length,
    railInRail: r.every((x) => !!x.closest('[data-rail]')),
    row: r[0] ? row(r[0]) : null,
  }
}

/** Brings the rail's share row on screen (through Lenis when it runs). */
async function REVEAL() {
  const L = window.__lc
  const el = document.querySelector('[data-share="rail"] [data-share-row]')
  if (!el) return false
  L.scrollToY(Math.round(0.3 * innerHeight))
  await L.frames(300)
  return true
}

const strip = (u) => String(u ?? '').replace(/\/$/, '')

export default {
  id: 'X',
  title: 'Share: icon buttons (Copy link, X, LinkedIn, email; Share… only with navigator.share) in one row in the rail, each named and with a tooltip, no menu, none after the text; "Link copied" returns after 1.8s',
  needs: ['server', 'browser'],
  async run(ctx) {
    const info = await builtRoutes(ctx)
    if (info.notBuilt) return { notBuilt: info.notBuilt }
    const c = collector(['X'])
    for (const m of info.missing) c.fail('X', m)
    const copy = labCopy(ctx.root)
    const SITE = siteUrl(ctx.root)
    const look = ctx.looks[0]
    const widths = [390, 1440].filter((w) => ctx.widths.some((x) => x.width === w))
    const jobs = info.entries.flatMap((route) => widths.flatMap((width) => (width >= 1200 ? [{ route, width, native: true }, { route, width, native: false }] : [{ route, width, native: false }])))
    let built = 0
    await pool(jobs, 2, async ({ route, width, native }) => {
      const canonical = SITE + route.path
      const tag = `${route.path} @${width}${width >= 1200 ? ` ${native ? 'with' : 'without'} navigator.share` : ''}`
      const o = await openPage(ctx, route.path, {
        width,
        query: look.query,
        init: [native ? stubShare : noShare],
        contextOptions: { permissions: ['clipboard-read', 'clipboard-write'] },
      })
      const p = o.page
      try {
        const lay = await p.evaluate(LAYOUT)
        // nothing after the text, at any width
        if (lay.end) c.fail('X', `${tag}: ${lay.end} [data-share="end"]; Share is in the rail only`)
        if (lay.afterText) c.fail('X', `${tag}: ${lay.afterText} [data-share] after [data-body-end] outside the rail`)
        if (width < 1200) {
          if (lay.rail) built += 1
          if (lay.shown.length) c.fail('X', `${tag}: a Share block shows (${lay.shown.join(', ')}); below 1200px there is none`)
          return
        }
        if (!lay.rail) return c.fail('X', `${tag}: no [data-share="rail"] on the page`)
        built += 1
        if (lay.rail !== 1) c.fail('X', `${tag}: ${lay.rail} [data-share="rail"]; exactly one from 1200px`)
        if (!lay.railInRail) c.fail('X', `${tag}: a [data-share="rail"] outside [data-rail]`)
        const carries = (href) => !!href && (href.includes(encodeURIComponent(canonical)) || href.includes(canonical))
        const t = `${tag} rail`
        if (!(await p.evaluate(REVEAL))) return c.fail('X', `${t}: no [data-share-row]`)
        const row = (await p.evaluate(LAYOUT)).row
        if (!row) return
        if (!row.copy) c.fail('X', `${t}: no visible button[data-share-copy]`)
        if (!carries(row.x)) c.fail('X', `${t}: a[data-share-x] is "${row.x}", not shown with the canonical URL`)
        if (!carries(row.linkedin)) c.fail('X', `${t}: a[data-share-linkedin] is "${row.linkedin}", not shown with the canonical URL`)
        if (!row.email?.startsWith('mailto:') || !carries(row.email)) c.fail('X', `${t}: a[data-share-email] is "${row.email}", not a shown mailto: with the canonical URL`)
        if (row.menu) c.fail('X', `${t}: ${row.menu} menu part(s) ([data-share-menu] or aria-expanded); the actions show directly`)
        if (row.native !== (native ? 1 : 0)) c.fail('X', `${t}: ${row.native} button[data-share-native] ${native ? 'with' : 'without'} navigator.share; want ${native ? 1 : 0}`)
        // icons, named, at least 32px, each with a tooltip saying its name, hidden at rest
        for (const k of row.controls.filter((x) => x.shown)) {
          if (!k.label) c.fail('X', `${t}: ${k.sel} has no aria-label`)
          if (!k.icon) c.fail('X', `${t}: ${k.sel} has no icon (svg)`)
          if (k.w < 32 || k.h < 32) c.fail('X', `${t}: ${k.sel} is ${k.w}×${k.h}px, under 32×32`)
          if (k.tipText == null) c.fail('X', `${t}: ${k.sel} has no [data-tip] tooltip`)
          else if (k.tipText !== k.label) c.fail('X', `${t}: ${k.sel}'s tooltip says "${k.tipText}", its aria-label "${k.label}"`)
          if (k.tipShown) c.fail('X', `${t}: ${k.sel}'s tooltip shows before anything hovers or focuses it`)
        }
        if (row.x) {
          const xl = p.locator('[data-share="rail"] a[data-share-x]').first()
          await xl.hover()
          await p.waitForTimeout(650)
          const tip = await xl.evaluate((el) => {
            const tp = el.querySelector('[data-tip]')
            return { text: window.__lc.visibleText(tp), label: el.getAttribute('aria-label') }
          })
          if (tip.text !== tip.label) c.fail('X', `${t}: hovering X shows a tooltip reading "${tip.text}", not its name "${tip.label}"`)
          await p.mouse.move(0, 0)
        }
        if (native && row.native) {
          await p.evaluate(() => (window.__shareCalls = []))
          await p.locator('[data-share="rail"] button[data-share-native]').first().click()
          await p.waitForTimeout(200)
          const calls = await p.evaluate(() => window.__shareCalls)
          if (calls.length !== 1) c.fail('X', `${t}: navigator.share was called ${calls.length} times, not once`)
          else {
            if (strip(calls[0].url) !== strip(canonical)) c.fail('X', `${t}: navigator.share got url "${calls[0].url}", not ${canonical}`)
            if (!calls[0].title || typeof calls[0].title !== 'string') c.fail('X', `${t}: navigator.share got no title`)
          }
        }
        // Copy link, once per page
        if (native || !row.copy) return
        const sel = '[data-share="rail"] button[data-share-copy]'
        const cp = p.locator(sel).first()
        const label = await cp.getAttribute('aria-label')
        if (label !== copy.shareCopy) c.fail('X', `${t}: the copy button is labelled "${label}", not copy.shareCopy ("${copy.shareCopy}")`)
        await p.evaluate(() => (window.__copied = []))
        const t0 = Date.now()
        await cp.click()
        // The 1.8s hold starts once the clipboard write resolves, not when the click was sent: timed
        // from the click, a loaded machine's click and clipboard latency ate the margin. So the return
        // is timed from the moment "Link copied" shows: gone after ≥ 1.5s and by 2.4s.
        const shows = await p
          .waitForFunction(([s, w]) => window.__lc.visibleText(document.querySelector(s)) === w, [sel, copy.shareCopied], { timeout: 1000, polling: 25 })
          .then(() => Date.now())
          .catch(() => null)
        await p.waitForTimeout(Math.max(0, 1000 - (Date.now() - t0)))
        const mid = await p.evaluate((s) => ({ text: window.__lc.visibleText(document.querySelector(s)), copied: window.__copied }), sel)
        if (mid.copied.at(-1) == null || strip(mid.copied.at(-1)) !== strip(canonical)) c.fail('X', `${t}: Copy link wrote ${JSON.stringify(mid.copied.at(-1) ?? null)}, not ${canonical}`)
        if (mid.text !== copy.shareCopied) c.fail('X', `${t}: ~1.0s after Copy the button shows "${mid.text}", not copy.shareCopied ("${copy.shareCopied}")`)
        if (shows == null) return // it never showed: failed at ~1.0s above
        const back = await p
          .waitForFunction(([s, w]) => window.__lc.visibleText(document.querySelector(s)) !== w, [sel, copy.shareCopied], { timeout: Math.max(1, 2400 - (Date.now() - shows)), polling: 25 })
          .then(() => Date.now() - shows)
          .catch(() => null)
        if (back == null) c.fail('X', `${t}: ~2.4s after "Link copied" showed the button still shows it`)
        else if (back < 1500) c.fail('X', `${t}: "Link copied" went back after ${back}ms, not ~1.8s`)
      } catch (e) {
        c.fail('X', `${tag}: threw ${e.message.split('\n')[0]}`)
      } finally {
        await o.close()
      }
    })
    if (!built && !c.map.get('X').fail.some((f) => !/no \[data-share="rail"\] on the page/.test(f))) return { notBuilt: 'no entry page renders [data-share] yet' }
    c.note('X', `${jobs.length} loads; canonical origin ${SITE}`)
    return c.result('X')
  },
}
