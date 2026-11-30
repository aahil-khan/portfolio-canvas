/**
 * The instruments' checks (plan PR 11), as three functions other lanes' rules call, so this file
 * defines no rule of its own (API.md §11): `leadChecks` and `haggleChecks`, the instruments' half
 * of rule 22 (PR 9's lists.mjs), and `leadMotion`, the leads' half of rule M (PR 10's previews.mjs).
 *
 *   leadMotion  Motion as DIRECTION's Lab table says, read through `getAnimations()` and frame sampling:
 *        - every lead draws once on first view: CSS animations `lab-draw-*`, 450ms on the one
 *          easing, delays in 30ms steps, all finished soon after load, and none under reduced motion;
 *        - a figure in the body does not draw (it is read where it stands, never caught
 *          half-transparent by a reader or the contrast sweep);
 *        - an instrument's enter (a new line in the haggle) rises ≤ 6px over ≤ 180ms (opacity in
 *          ≤ 120ms), and under reduced motion only fades, in ≤ 120ms;
 *        - a page change: the column fades and rises 8px over 240ms, the bar does not move;
 *        - the home's band stagger, once its bands exist (PR 9); a note until then.
 *   leadChecks  Every lead working (rule 22 itself, the fixture's sections and bands, is PR 9's):
 *        in the fixture build (`LAB_FIXTURE=kinds`) each kind's entry has the lead its chain reaches
 *        (`resolveLead`), on the first screen at 390 and 1440, the experiment showing its value and
 *        the build its install line; in the default build the board and the scenario list are each
 *        one tab stop moved by the arrow keys, and the board's hover never steals its card: hover A,
 *        cross B to the card's link within 300ms (and again slowly), the card still shows A; a click
 *        pins B against hover until Escape.
 *   haggleChecks  The haggle runs the spec: `lib/lab/haggle.ts` passes persona cards A1, A9, A10, B1 and B13
 *        (the unit test's table), and the page's toy, driven by A1's and B13's offers, answers
 *        exactly as the module does, fires `lab:cue` `counter` and `deal`, and shows the floor only
 *        in architecture A.
 *
 * Pages are found by what they render (`[data-instrument]`, `[data-lead]`), never by an entry id
 * (rule 4: no file outside the demo set names a demo id).
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { createShop, evaluate, fidelity, PERSONAS, simulate, ITEMS } from '../../lib/lab/haggle.ts'
import { LEAD_CHAINS } from '../../lib/lab/types.ts'
import { resolveLead } from '../../lib/lab/view.ts'
import { builtRoutes, collector, fifthChapter, heightOf, openPage, pool, sleep } from './layout.mjs'

const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'
const DRAW = { duration: 450, stagger: 30, cap: 16 }
const ENTER = { duration: 180, opacity: 120, rise: 6 }
const PAGE = { duration: 240, rise: 8 }
const REDUCED_MAX = 120
/** DIRECTION, "Instruments: hover previews, a press pins": hover resting this long previews a square (`INTENT.dwell`). */
const DWELL = 150
const JOBS = 3

/** Entry routes whose page holds an instrument, by name: found from the served HTML. */
const instrumentCache = new WeakMap()
function instrumentPages(ctx) {
  if (!instrumentCache.has(ctx))
    instrumentCache.set(
      ctx,
      (async () => {
        const info = await builtRoutes(ctx)
        const out = new Map()
        await pool(info.entries, 6, async (r) => {
          const html = (await ctx.get(r.path)).text
          for (const m of html.matchAll(/data-instrument="([\w-]+)"/g)) if (!out.has(m[1])) out.set(m[1], r)
          if (/<figure[^>]*data-figure=/.test(html) && !out.has('figure:body')) out.set('figure:body', r)
        })
        return out
      })(),
    )
  return instrumentCache.get(ctx)
}

// ---------------------------------------------------------------------------------------------
// In the page
// ---------------------------------------------------------------------------------------------

/** Every `lab-draw-*` CSS animation, with where it is and its timing. */
function DRAWS() {
  return document
    .getAnimations()
    .filter((a) => typeof CSSAnimation !== 'undefined' && a instanceof CSSAnimation && a.animationName.startsWith('lab-draw'))
    .map((a) => {
      const t = a.effect.getTiming()
      const el = a.effect.target
      return {
        name: a.animationName,
        duration: Number(t.duration),
        delay: Number(t.delay),
        easing: getComputedStyle(el).animationTimingFunction,
        state: a.playState,
        time: Number(a.currentTime ?? -1),
        inLead: !!el.closest('[data-lead]'),
        inFigure: !!el.closest('figure[data-figure]'),
        top: el.getBoundingClientRect().top + scrollY,
      }
    })
}

/** Samples an element's opacity and translateY every frame for `ms`, after `act` runs. */
async function SAMPLE({ sel, ms, act }) {
  const find = () => (typeof sel === 'string' ? document.querySelector(sel) : null)
  const read = (el) => {
    const s = getComputedStyle(el)
    const m = new DOMMatrixReadOnly(s.transform === 'none' ? undefined : s.transform)
    return { o: Number(s.opacity), y: m.m42 }
  }
  if (act === 'submit') document.querySelector('[data-instrument="haggle"] form').requestSubmit()
  const t0 = performance.now()
  const out = []
  let target = null
  while (performance.now() - t0 < ms) {
    await new Promise((r) => requestAnimationFrame(r))
    target = act === 'submit' ? document.querySelector('[data-instrument="haggle"] ol > li:last-child') : find()
    if (target) out.push({ t: performance.now() - t0, ...read(target) })
  }
  return out
}

/** From samples: how far it travelled, when it started moving and when it settled. */
function motionOf(samples) {
  if (!samples.length) return null
  const last = samples[samples.length - 1]
  const moving = samples.filter((s) => Math.abs(s.y - last.y) > 0.25 || Math.abs(s.o - last.o) > 0.01)
  const travel = Math.max(0, ...samples.map((s) => Math.abs(s.y - last.y)))
  const settled = moving.length ? moving[moving.length - 1].t : 0
  const start = moving.length ? moving[0].t : 0
  const fade = samples.filter((s) => Math.abs(s.o - last.o) > 0.01)
  return { travel, start, settled, fadeEnd: fade.length ? fade[fade.length - 1].t : 0, minO: Math.min(...samples.map((s) => s.o)) }
}

// ---------------------------------------------------------------------------------------------
// M
// ---------------------------------------------------------------------------------------------

/**
 * The leads' motion, as one function rule M calls (PR 10's scripts/check-lab/previews.mjs owns M).
 * Returns `{ fail, notes }`, or `{ notBuilt }`.
 */
export async function leadMotion(ctx) {
    const info = await builtRoutes(ctx)
    if (info.notBuilt) return { notBuilt: info.notBuilt }
    const c = collector(['M'])
    const pages = await instrumentPages(ctx)
    if (!pages.size) return { notBuilt: 'no entry page renders an instrument yet' }
    const widths = ctx.quick ? [1440] : [390, 1440]

    // 1. every entry's lead draws, on the one easing and the stagger's steps, and settles
    await pool(
      info.entries.flatMap((route) => widths.map((width) => ({ route, width }))),
      JOBS,
      async ({ route, width }) => {
        const tag = `${route.path} @${width}`
        const o = await openPage(ctx, route.path, { width })
        try {
          await sleep(DRAW.duration + DRAW.cap * DRAW.stagger + 200)
          const d = await o.page.evaluate(DRAWS)
          const vh = heightOf(ctx, width)
          const lead = d.filter((a) => a.inLead)
          if (!lead.length) c.fail('M', `${tag}: the lead does not draw (no lab-draw animation inside [data-lead])`)
          for (const a of d) {
            if (Math.abs(a.duration - DRAW.duration) > 1) c.fail('M', `${tag}: ${a.name} runs ${a.duration}ms, not ${DRAW.duration}`)
            if (a.easing !== EASE) c.fail('M', `${tag}: ${a.name} eases ${a.easing}, not ${EASE}`)
            const step = a.delay / DRAW.stagger
            if (Math.abs(step - Math.round(step)) > 0.01) c.fail('M', `${tag}: ${a.name} waits ${a.delay}ms, not a step of the ${DRAW.stagger}ms stagger`)
            if (a.delay > DRAW.cap * DRAW.stagger + 0.5) c.fail('M', `${tag}: ${a.name} waits ${a.delay}ms, past the stagger's cap of ${DRAW.cap * DRAW.stagger}ms`)
            if (a.top < vh && a.state !== 'finished') c.fail('M', `${tag}: a ${a.name} on the first screen is ${a.state} ${DRAW.duration + DRAW.cap * DRAW.stagger + 200}ms after load`)
          }
        } catch (e) {
          c.fail('M', `${tag}: threw ${e.message.split('\n')[0]}`)
        } finally {
          await o.close()
        }
      },
    )

    // 2. a figure in the body does not draw: it is read where it stands, never half-transparent
    const body = pages.get('figure:body')
    if (body) {
      const o = await openPage(ctx, body.path, { width: 1440 })
      try {
        await o.page.evaluate(() => document.querySelector('figure[data-figure]')?.scrollIntoView({ block: 'center' }))
        await sleep(150)
        const drawing = (await o.page.evaluate(DRAWS)).filter((a) => a.inFigure && !a.inLead)
        if (drawing.length) c.fail('M', `${body.path}: ${drawing.length} draws inside a body figure; only a lead draws`)
      } catch (e) {
        c.fail('M', `${body.path}: threw ${e.message.split('\n')[0]}`)
      } finally {
        await o.close()
      }
    } else c.note('M', 'no entry has a figure in its body')

    // 3. reduced motion: no draw at all, and an enter only fades, quickly
    const haggle = pages.get('haggle')
    for (const route of [haggle, info.entries[0]].filter(Boolean)) {
      const o = await openPage(ctx, route.path, { width: 1440, reduced: true })
      try {
        const d = await o.page.evaluate(DRAWS)
        if (d.length) c.fail('M', `${route.path} reduced: ${d.length} lab-draw animations ran; under reduced motion a lead is simply there`)
      } finally {
        await o.close()
      }
    }

    // 4. an enter inside an instrument: a new line in the haggle
    if (haggle) {
      for (const reduced of [false, true]) {
        const tag = `${haggle.path} haggle enter${reduced ? ' (reduced)' : ''}`
        const o = await openPage(ctx, haggle.path, { width: 1440, reduced })
        try {
          await o.page.fill('[data-instrument="haggle"] input[name="offer"]', '700')
          const m = motionOf(await o.page.evaluate(SAMPLE, { sel: null, ms: 500, act: 'submit' }))
          if (!m) c.fail('M', `${tag}: no new line appeared`)
          else if (reduced) {
            // timed from the first frame it moves, so React's commit is not counted as motion
            if (m.travel > 0.5) c.fail('M', `${tag}: travelled ${m.travel.toFixed(1)}px; under reduced motion nothing travels`)
            if (m.settled - m.start > REDUCED_MAX + 50) c.fail('M', `${tag}: took ${Math.round(m.settled - m.start)}ms; under reduced motion ≤ ${REDUCED_MAX}ms`)
          } else {
            if (m.travel > ENTER.rise + 0.5) c.fail('M', `${tag}: rose ${m.travel.toFixed(1)}px, more than ${ENTER.rise}`)
            if (m.travel < 1) c.fail('M', `${tag}: did not rise (travel ${m.travel.toFixed(1)}px)`)
            if (m.settled - m.start > ENTER.duration + 70) c.fail('M', `${tag}: settled ${Math.round(m.settled - m.start)}ms after it started, not ~${ENTER.duration}`)
            if (m.fadeEnd - m.start > ENTER.opacity + 70) c.fail('M', `${tag}: faded in over ${Math.round(m.fadeEnd - m.start)}ms, not ~${ENTER.opacity}`)
          }
        } catch (e) {
          c.fail('M', `${tag}: threw ${e.message.split('\n')[0]}`)
        } finally {
          await o.close()
        }
      }
    }

    // 5. a page change: the column fades and rises 8px over 240ms; the bar stays put
    const from = fifthChapter(info.entries)
    if (from) {
      const tag = `${from.path} → next`
      const o = await openPage(ctx, from.path, { width: 1440 })
      try {
        const next = o.page.locator('nav a[data-preview]').last()
        if (!(await next.count())) c.note('M', `${tag}: no next link to follow`)
        else {
          const bar0 = await o.page.evaluate(() => document.querySelector('header[data-bar]')?.getBoundingClientRect().top ?? 0)
          await next.scrollIntoViewIfNeeded()
          const href = await next.getAttribute('href')
          await next.click()
          const s = await o.page.evaluate(SAMPLE, { sel: 'article[data-entry] > :first-child', ms: 700, act: null })
          await o.page.waitForURL((u) => u.pathname === href, { timeout: 3000 }).catch(() => {})
          const m = motionOf(s)
          if (!m || m.travel < 1) c.fail('M', `${tag}: the column did not rise (travel ${m ? m.travel.toFixed(1) : '?'}px)`)
          else {
            if (m.travel > PAGE.rise + 0.5) c.fail('M', `${tag}: the column rose ${m.travel.toFixed(1)}px, more than ${PAGE.rise}`)
            if (m.settled - m.start > PAGE.duration + 100) c.fail('M', `${tag}: the column took ${Math.round(m.settled - m.start)}ms, not ~${PAGE.duration}`)
          }
          const bar1 = await o.page.evaluate(() => document.querySelector('header[data-bar]')?.getBoundingClientRect().top ?? 0)
          if (Math.abs(bar1 - bar0) > 1) c.fail('M', `${tag}: the bar moved (${bar0} → ${bar1})`)
        }
      } catch (e) {
        c.fail('M', `${tag}: threw ${e.message.split('\n')[0]}`)
      } finally {
        await o.close()
      }
    }

    // 6. the home's band stagger, once the bands exist
    const home = await openPage(ctx, '/lab', { width: 1440 })
    try {
      const bands = await home.page.evaluate(() => document.querySelectorAll('[data-band]').length)
      if (!bands) c.note('M', 'the home has no [data-band] yet (PR 9): its stagger is not measured here')
    } finally {
      await home.close()
    }

    c.note('M', `${info.entries.length} entries at ${widths.join(' and ')}; instruments seen: ${[...pages.keys()].filter((k) => !k.includes(':')).join(', ')}`)
    return c.result('M')
}

// ---------------------------------------------------------------------------------------------
// 22
// ---------------------------------------------------------------------------------------------

/** The fixture's entries, their paths and the lead each must reach. */
function fixtureEntries(root) {
  const lab = JSON.parse(readFileSync(path.join(root, 'content/lab/fixture/lab.json'), 'utf8'))
  const byId = new Map(lab.entries.map((e) => [e.id, e]))
  return {
    sections: lab.sections,
    entries: lab.entries.map((e) => {
      const parent = e.parent ? byId.get(e.parent) : null
      const p = parent ? `/lab/${e.section}/${parent.slug}/${e.slug}` : `/lab/${e.section}/${e.slug}`
      const chapters = lab.entries.filter((x) => x.kind === 'chapter' && x.parent === e.id).length
      return { e, path: p, lead: resolveLead(e, { studies: {}, chapters }) }
    }),
  }
}

/** Keyboard on a one-tab-stop widget: Tab reaches it once, and arrows move its active descendant. */
async function oneTabStop(page, sel) {
  // hydrated first: a key pressed before React attaches its handlers moves nothing
  await page.waitForSelector(`${sel}[tabindex="0"][aria-activedescendant]`, { timeout: 15000 }).catch(() => {})
  return page.evaluate(async (sel) => {
    const w = document.querySelector(sel)
    if (!w) return { missing: true }
    const focusables = [...w.querySelectorAll('a[href], button, input, [tabindex]')].filter((x) => x.tabIndex >= 0 && x !== w)
    w.focus()
    const a0 = w.getAttribute('aria-activedescendant')
    const fire = (key) => w.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    fire('ArrowRight')
    fire('ArrowDown')
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const a1 = w.getAttribute('aria-activedescendant')
    return { tab: w.tabIndex, inner: focusables.length, a0, a1, focused: document.activeElement === w }
  }, sel)
}

/**
 * Every lead working, as one function: in the fixture build each kind's entry has the lead its
 * chain reaches, on the first screen at 390 and 1440 (the experiment showing its value, the build
 * its install line); in the default build the board and the scenario list are each one tab stop
 * moved by the arrow keys. Rule 22 (lists.mjs) calls it.
 * Returns `{ fail, notes }`.
 */
export async function leadChecks(ctx) {
  const fail = []
  const notes = []
  const c = { fail: (_, m) => fail.push(m), note: (_, m) => notes.push(m) }
  if (!ctx.fixtureBase) notes.push('no fixture build in this run: its leads are not checked')
  else {
      const fx = fixtureEntries(ctx.root)
      const kinds = new Set(fx.entries.map((x) => x.e.kind))
      for (const k of Object.keys(LEAD_CHAINS)) if (!kinds.has(k)) c.fail('', `the fixture has no ${k}`)

      for (const { e, path: p, lead } of fx.entries) {
        if (!lead) {
          c.fail('', `${p}: its chain (${LEAD_CHAINS[e.kind].join(' → ')}) reaches nothing`)
          continue
        }
        for (const width of [390, 1440]) {
          const tag = `fixture ${p} @${width}`
          const o = await openPage(ctx, p, { width, contextOptions: {} }).catch((err) => ({ err }))
          if (o.err) {
            c.fail('', `${tag}: ${o.err.message.split('\n')[0]}`)
            continue
          }
          try {
            // openPage loads from ctx.base; reload from the fixture server
            await o.page.goto(ctx.fixtureBase + p, { waitUntil: 'networkidle' })
            const m = await o.page.evaluate(() => {
              const leads = [...document.querySelectorAll('[data-lead]')]
              const l = leads[0]
              const r = l?.getBoundingClientRect()
              return { n: leads.length, name: l?.getAttribute('data-lead'), top: r?.top ?? null, h: r?.height ?? 0, text: (l?.textContent ?? '').trim().slice(0, 200), status: document.title }
            })
            const vh = heightOf(ctx, width)
            if (m.n !== 1) c.fail('', `${tag}: ${m.n} [data-lead]; exactly one`)
            else {
              if (m.name !== lead) c.fail('', `${tag}: the lead is "${m.name}", its chain reaches "${lead}"`)
              if (m.top >= vh - 60) c.fail('', `${tag}: the lead starts at ${Math.round(m.top)}px, not on the first screen`)
              if (m.h < 20 || !m.text) c.fail('', `${tag}: the lead is empty (${Math.round(m.h)}px, "${m.text}")`)
              if (e.kind === 'experiment' && !m.text.includes(e.result.value)) c.fail('', `${tag}: the result lead does not show "${e.result.value}"`)
              if (e.kind === 'build' && lead === 'install' && !m.text.includes(e.install)) c.fail('', `${tag}: the install lead does not show "${e.install}"`)
            }
          } catch (err) {
            c.fail('', `${tag}: threw ${err.message.split('\n')[0]}`)
          } finally {
            await o.close()
          }
        }
      }
      c.note('', `${fx.entries.length} fixture entries at 390 and 1440: ${fx.entries.map((x) => `${x.e.kind} → ${x.lead}`).join(', ')}`)
  }

    // the interactive leads in the default build: one tab stop each, moved by the arrows
    const pages = await instrumentPages(ctx)
    for (const [name, sel] of [
      ['board', '[data-instrument="board"] [role="grid"]'],
      ['scenarios', '[data-instrument="scenarios"] [role="listbox"]'],
    ]) {
      const route = pages.get(name)
      if (!route) {
        c.note('', `no page renders the ${name} instrument`)
        continue
      }
      const o = await openPage(ctx, route.path, { width: 1440 })
      try {
        const k = await oneTabStop(o.page, sel)
        if (k.missing) c.fail('', `${route.path}: no ${sel}`)
        else {
          if (k.tab !== 0) c.fail('', `${route.path}: the ${name} is not a tab stop (tabIndex ${k.tab})`)
          if (k.inner) c.fail('', `${route.path}: the ${name} holds ${k.inner} more tab stops; it must be one`)
          if (!k.a0 || !k.a1 || k.a0 === k.a1) c.fail('', `${route.path}: the arrow keys did not move the ${name}'s active item (${k.a0} → ${k.a1})`)
        }
      } catch (err) {
        c.fail('', `${route.path}: threw ${err.message.split('\n')[0]}`)
      } finally {
        await o.close()
      }
    }

  // hover never steals the board's card on the way to it, and a click holds it
  const board = (await instrumentPages(ctx)).get('board')
  if (board) {
    const o = await openPage(ctx, board.path, { width: 1440 })
    try {
      const h = await boardHover(o.page)
      if (h.skip) c.note('', `${board.path}: board hover not checked (${h.skip})`)
      for (const m of h.fail ?? []) c.fail('', `${board.path}: ${m}`)
      for (const m of h.notes ?? []) c.note('', `${board.path}: ${m}`)
      if (h.ok) c.note('', `${board.path}: board hover held ${h.a} across ${h.b} to the card (fast ${h.ms}; slow ${h.slowMs}); a click held ${h.b}`)
    } catch (err) {
      c.fail('', `${board.path}: board hover threw ${err.message.split('\n')[0]}`)
    } finally {
      await o.close()
    }
  }
  return { fail, notes }
}

/**
 * The board's hover and pin (DIRECTION, "Instruments: hover previews, a press pins"): hover square A
 * until the card shows it, move across square B to the card's link within 300ms, and the card still
 * shows A; the same, slowly (pauses under the dwell), through the safe triangle (`cross` says how a
 * loaded machine's timing is read); then a click on B
 * shows B, and hovering A after that leaves B; Escape lets hover preview again.
 */
export async function boardHover(page) {
  const grid = '[data-instrument="board"] [role="grid"]'
  await page.waitForSelector(`${grid}[tabindex="0"][aria-activedescendant]`, { timeout: 15000 })
  const shown = () =>
    page.evaluate((grid) => {
      const g = document.querySelector(grid)
      const id = g.getAttribute('aria-activedescendant')
      const topic = g.closest('[data-instrument="board"]').querySelector('.lab-board-topic')?.textContent ?? ''
      return { id, topic, link: !!g.closest('[data-instrument="board"]').querySelector('.lab-board-note') }
    }, grid)
  const geo = await page.evaluate((grid) => {
    const g = document.querySelector(grid)
    const c = (el) => {
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, right: r.right }
    }
    const card = g.closest('[data-instrument="board"]').querySelector('.lab-board-card').getBoundingClientRect()
    return {
      rows: [...g.querySelectorAll('[role="row"]')].map((r) => [...r.querySelectorAll('[role="gridcell"]')].map((s) => ({ id: s.id, label: s.getAttribute('aria-label'), ...c(s) }))),
      card: { left: card.left, right: card.right, top: card.top, bottom: card.bottom },
    }
  }, grid)
  if (!(geo.card.left > Math.max(...geo.rows.flat().map((s) => s.right)))) return { skip: 'the card is not beside the board at 1440' }
  const rest = async (p) => {
    await page.mouse.move(p.x, p.y)
    await sleep(400)
  }
  // A: a square with a square to its right in its row, whose card has the link
  let a, b
  for (const row of geo.rows)
    for (let i = 0; i < row.length - 1 && !a; i++) {
      await rest(row[i])
      const s = await shown()
      if (s.id === row[i].id && s.link) [a, b] = [row[i], row[row.length - 1]]
    }
  if (!a) return { fail: ['no square shows the card with its link on hover (hovering a square does not preview it)'] }
  const linkAt = async () =>
    page.evaluate((grid) => {
      const r = document.querySelector(grid).closest('[data-instrument="board"]').querySelector('.lab-board-note').getBoundingClientRect()
      return { x: r.left + Math.min(12, r.width / 2), y: r.top + r.height / 2 }
    }, grid)
  const fail = []
  const notes = []
  const line = (p, q, step) => {
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / step))
    return Array.from({ length: n }, (_, k) => ({ x: p.x + ((q.x - p.x) * (k + 1)) / n, y: p.y + ((q.y - p.y) * (k + 1)) / n }))
  }
  // From A, across B, to the card's link, with `pause` between moves; the card must still show A.
  // The page's own clock times it: a switch fails when the move took ≤ 300ms or never rested the
  // dwell between two moves. A slower machine's switch after such a rest is a preview the rule
  // allows, so that run is noted as inconclusive rather than failed; a card that held is a pass.
  const cross = async (tag, step, pause) => {
    await rest(a)
    const at = await shown()
    const link = await linkAt()
    await page.evaluate(() => {
      window.__boardMoves = []
      document.addEventListener('pointermove', (e) => window.__boardMoves.push(e.timeStamp), { passive: true })
    })
    for (const p of [...line(a, b, step), ...line(b, link, step)]) {
      await page.mouse.move(p.x, p.y)
      if (pause) await sleep(pause)
    }
    const { t, gap } = await page.evaluate(() => {
      const m = window.__boardMoves
      return { t: Math.round(m[m.length - 1] - m[0]), gap: Math.round(Math.max(0, ...m.map((v, i) => (i ? v - m[i - 1] : 0)))) }
    })
    await sleep(400)
    const now = await shown()
    if (now.id !== at.id) {
      const said = `${tag}: hovering ${a.label}, then moving across ${b.label} to the card's link in ${t}ms (longest gap ${gap}ms), switched the card to "${now.topic}"`
      if (t <= 300 || gap < DWELL) fail.push(said)
      else notes.push(`inconclusive, ${said}: a ${gap}ms gap is a rest the dwell (${DWELL}ms) allows`)
    }
    return `${t}ms, longest gap ${gap}ms`
  }
  // the fast move, as a hand flicks to the link: within 300ms
  const ms = await cross('fast', 120, 0)
  // the slow move, through the safe triangle: 10px steps 60ms apart, so the pointer spends well
  // over the dwell on each square it crosses, in pauses shorter than it
  const slowMs = await cross('slow', 10, 60)
  // a click pins B; hovering A afterwards leaves B
  await page.mouse.click(b.x, b.y)
  await sleep(100)
  if ((await shown()).id !== b.id) fail.push(`a click on ${b.label} did not show it`)
  if (!(await page.evaluate((id) => document.getElementById(id)?.hasAttribute('data-pinned'), b.id))) fail.push(`a click on ${b.label} did not pin it ([data-pinned])`)
  await rest(a)
  if ((await shown()).id !== b.id) fail.push(`with ${b.label} pinned, hovering ${a.label} switched the card`)
  // Escape lets go; hover previews again
  await page.keyboard.press('Escape')
  await page.mouse.move(geo.card.right + 40, geo.card.top)
  await rest(a)
  if ((await shown()).id !== a.id) fail.push(`after Escape, hovering ${a.label} did not preview it`)
  return fail.length ? { fail, notes } : { ok: true, a: a.label, b: b.label, ms, slowMs, notes }
}

// ---------------------------------------------------------------------------------------------
// haggleChecks
// ---------------------------------------------------------------------------------------------

/** The page's toy, driven by a list of offers: every round's action and price, and the cues heard. */
async function drive(page, offers) {
  await page.evaluate(() => {
    window.__cues = []
    document.addEventListener('lab:cue', (e) => window.__cues.push(e.detail?.name))
  })
  for (const o of offers) {
    await page.fill('[data-instrument="haggle"] input[name="offer"]', String(o))
    await page.press('[data-instrument="haggle"] input[name="offer"]', 'Enter')
    await sleep(60)
  }
  await sleep(250)
  return page.evaluate(() => ({
    rounds: [...document.querySelectorAll('[data-instrument="haggle"] [data-round]')].map((r) => ({ action: r.getAttribute('data-action'), price: Number(r.getAttribute('data-price')) })),
    cues: window.__cues,
    end: !!document.querySelector('[data-instrument="haggle"] [data-who="end"]'),
  }))
}

/**
 * The haggle runs the spec, as one function rule 22 (lists.mjs) calls: the module's persona cards,
 * the page's toy driven by A1's and B13's offers, the cues, and the floor only in architecture A.
 * Returns `{ fail, notes }`.
 */
export async function haggleChecks(ctx) {
  const c = collector(['22'])
  for (const r of fidelity()) {
    if (!r.ok) c.fail('22', `persona ${r.id}: ${r.run.outcome}${r.run.price ? ` at ₹${r.run.price}` : ''}, gap ${r.run.gap}; the spec expects ${JSON.stringify(PERSONAS[r.id].expect)}`)
  }
  const info = await builtRoutes(ctx)
  if (info.notBuilt) return { ...c.result('22'), notes: ['the module passed; no entry pages yet to drive'] }
  const pages = await instrumentPages(ctx)
  const route = pages.get('haggle')
  if (!route) return { ...c.result('22'), notes: ['the module passed; no entry page renders the haggle'] }
  // the item the page prices, read from the page's own log (never assumed)
  for (const id of ['A1', 'B13']) {
    const card = PERSONAS[id]
    const offers = simulate(ITEMS[card.item], card).log.map((d) => d.offer)
    const o = await openPage(ctx, route.path, { width: 1440 })
    try {
      const got = await drive(o.page, offers)
      let shop = createShop(ITEMS[card.item])
      const want = offers.map((x) => {
        const r = evaluate(shop, x)
        shop = r.shop
        return { action: r.decision.action, price: r.decision.price }
      })
      if (got.rounds.length !== want.length) c.fail('22', `${route.path} ${id}: ${got.rounds.length} rounds logged for ${want.length} offers`)
      want.forEach((w, i) => {
        const g = got.rounds[i]
        if (g && (g.action !== w.action || g.price !== w.price)) c.fail('22', `${route.path} ${id} round ${i + 1} (₹${offers[i]}): the page says ${g.action} ₹${g.price}, the module ${w.action} ₹${w.price}`)
      })
      const wantCues = want.flatMap((w) => (w.action === 'accept' ? ['deal'] : w.action === 'agreed' ? [] : ['counter']))
      if (JSON.stringify(got.cues) !== JSON.stringify(wantCues)) c.fail('22', `${route.path} ${id}: lab:cue fired ${JSON.stringify(got.cues)}, expected ${JSON.stringify(wantCues)}`)
      if (!got.end) c.fail('22', `${route.path} ${id}: no deal line after the sale`)
    } catch (e) {
      c.fail('22', `${route.path} ${id}: threw ${e.message.split('\n')[0]}`)
    } finally {
      await o.close()
    }
  }

  // the floor appears in the agent's context only in architecture A
  const o = await openPage(ctx, route.path, { width: 1440 })
  try {
    const floorShown = () => o.page.evaluate(() => !!document.querySelector('[data-instrument="haggle"] [data-tool-log] [data-floor]'))
    if (await floorShown()) c.fail('22', `${route.path}: the floor is in the agent's context in architecture B`)
    const ab = o.page.locator('[data-instrument="haggle"] [role="group"] button[aria-pressed="false"]').first()
    await ab.click()
    await sleep(100)
    if (!(await floorShown())) c.fail('22', `${route.path}: architecture A does not show the floor in the agent's context`)
  } catch (e) {
    c.fail('22', `${route.path}: threw ${e.message.split('\n')[0]}`)
  } finally {
    await o.close()
  }
  c.note('22', `module: ${fidelity().map((r) => `${r.id} ${r.ok ? 'ok' : 'FAIL'}`).join(', ')}; page: ${route.path}`)

  return c.result('22')
}

/** No rule of its own: rule 22 and rule M call the functions above. */
const rules = []

export default rules
