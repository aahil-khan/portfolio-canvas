/**
 * Rules N, S, 20, 23, 24, 25 and 26: the name, the Sound menu, the cues and the ambience. Lane
 * module for scripts/check-lab.mjs (API.md §11), plan PR 12. Rule N is the one Aahil settled on
 * 28 Nov, which replaces the plan's "said once per hover":
 *
 *   N   the name (Aahil, 28 Nov): the tooltip shows आहिल · اءحل and no button, and nothing on
 *       load fetches its fonts or anything of the egg. With no LAB_EGG_KEY (the default build)
 *       presses count for nothing, nothing shows, and the egg's routes 404. With the fixture's 13
 *       sealed test clips (`LAB_FIXTURE=kinds`, `content/lab/fixture/egg/`, its public test key):
 *       a GET or a cross-origin POST to the manifest 404s; nothing of the manifest (hashes,
 *       captions) is in the page or any script it loaded before the find; 9 presses don't find it
 *       and the 10th does, and presses 1–9 render nothing extra: after each, the name and its
 *       tooltip are, markup and box, what the default build's are after the same press. Presses
 *       are ignored for 1.5s after the find (13 fast ones go no further than it) and for a
 *       recording's first 600ms (a double press advances by one). The tenth shows the find,
 *       remembered, a trophy, and only then is the manifest fetched; presses after the window
 *       play clips 1–11 in order through one `<audio>`, captions
 *       following along, every clip response noindex, private, inline; the 22nd blows the page
 *       away and leaves exactly one visible control, the play button, where the name was; Escape
 *       and Back each restore the page without a reload, still found; the lone button plays
 *       clip 13 and ends on /lab, whole, at the top, the count started again, the trophy kept.
 *       A returning finder plays at once; a set Mute shows the muted line; a pause starts the
 *       count again; under reduced motion the meter stands still and the blow is a fade.
 *       Plus: never over the name, on screen at 390, Escape, pointer leave, keyboard and touch.
 *   S   the Lab's menu measures the canvas's 292 × 393 (±10%) at 1440 and 390, opening it reflows
 *       nothing, it holds the canvas's six stations, keeps the frame, and its text holds 4.5:1; the
 *       canvas's own menu still measures 292 × 393. One source at a time (30 Nov): a noise picked
 *       over a station stops it, a station over a noise fades it out, and the segmented row marks
 *       the one playing. A cue is heard: a click-opened preview's cue goes through the interface
 *       cue bus and reaches the speakers at ≥ 0.06, metered on the audio thread. With a mouse and
 *       Interface sounds stored on, the menu never opened (1 Dec): no AudioContext before a
 *       gesture; then hovering a body link and clicking a link each reach ≥ 0.06, the click alone;
 *       a page turned from the picker plays `turn`, not the click too; a tap at 390 opens its sheet
 *       with `peek` alone, no hover tick; with Mute on, nothing.
 *   20  no AudioContext and no media on load, on every Lab route; the Lab's cue peaks ≤ 0.08; a
 *       hover-opened preview plays no `peek`, and hovering anything plays the hover tick alone.
 *   23  a stored "on" (interface, ambience, station) never resumes, not even on the first gesture.
 *   24  the open menu never covers the reading column where the rail stands beside it (1440, 1920),
 *       and a press outside closes it at every width; on a phone a pick, a scroll, Esc and a tap
 *       outside each close it; on a desktop a pick does not.
 *   25  a station, then a noise in its place, each survive three soft navigations: the same
 *       `<audio>`, still playing; the same AudioContext, one of it, the noise still sounding.
 *   26  each noise peaks ≤ 0.25 at full level, through a limiter (−12 dB, 8:1), fades in and out
 *       over ≥ 0.5s, and nothing of it is routed through the interface cue bus.
 *
 * Stations are stubbed: every request off the server's origin is answered with a few seconds of
 * silent WAV, so nothing here reaches the internet.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { EGG_ROUTE, EGG_X_ROBOTS as EGG_ROBOTS } from '../../lib/lab/egg/manifest.ts'
import { open, parseKey } from '../../lib/lab/egg/seal.ts'
import { builtRoutes, collector, fifthChapter, openPage, pool, sleep } from './layout.mjs'

const IDS = ['N', 'S', '20', '23', '24', '25', '26']
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

/** The fixture's sealed manifest, opened with its public test key: what the fixture build serves. */
function fixtureEgg() {
  const dir = path.join(ROOT, 'content/lab/fixture/egg')
  const key = parseKey(fs.readFileSync(path.join(dir, 'fixture-key.txt'), 'utf8'))
  return JSON.parse(open(fs.readFileSync(path.join(dir, 'manifest.bin')), key).toString('utf8'))
}

/** Which of `needles` the page's HTML or any script it loaded holds. */
async function LEAKS({ needles }) {
  const texts = [document.documentElement.outerHTML]
  for (const e of performance.getEntriesByType('resource'))
    if (/\.js(\?|$)/.test(new URL(e.name).pathname)) texts.push(await (await fetch(e.name)).text())
  return needles.filter((n) => texts.some((t) => t.includes(n)))
}

/** The page during and after the blow. */
function BLOW_STATE() {
  const vis = (el) => {
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return false
    const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2))
    const y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2))
    const top = document.elementFromPoint(x, y)
    return !!top && (top === el || el.contains(top))
  }
  const controls = [...document.querySelectorAll('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"]), [role="button"]')]
    .filter(vis)
    .map((el) => (el.matches('[data-egg-play]') ? 'egg-play' : el.getAttribute('aria-label') || el.textContent.trim().slice(0, 24) || el.tagName))
  const anims = document.getAnimations()
  const kf = (a) => a.effect?.getKeyframes?.() ?? []
  const travels = anims.filter((a) => a.playState === 'running' && kf(a).some((k) => typeof k.transform === 'string' && k.transform !== 'none' && /translate|rotate/.test(k.transform))).length
  const fading = anims.some((a) => a.playState === 'running' && kf(a).some((k) => k.opacity !== undefined && Number(k.opacity) < 1))
  // text still showing anywhere on screen: a grid of probes, each hitting the ground or the stage's own boxes
  let visibleText = ''
  for (let y = 10; y < innerHeight && !visibleText; y += 37)
    for (let x = 10; x < innerWidth && !visibleText; x += 37) {
      const el = document.elementFromPoint(x, y)
      if (el && !el.closest('[data-egg-stage]') && el.textContent.trim()) visibleText = el.textContent.trim().slice(0, 40)
    }
  const stage = document.querySelector('[data-egg-stage]')
  const btn = document.querySelector('[data-egg-play]')?.getBoundingClientRect()
  const [ox, oy] = (stage?.dataset.origin ?? '').split(',').map(Number)
  return {
    controls,
    travels,
    flying: travels > 0,
    fading,
    visibleText,
    backdrop: !!stage && [stage, ...stage.querySelectorAll('*')].some((el) => getComputedStyle(el).backdropFilter !== 'none'),
    focused: document.activeElement?.matches?.('[data-egg-play]') ?? false,
    button: btn ? { x: btn.left + btn.width / 2, y: btn.top + btn.height / 2 } : null,
    name: Number.isFinite(ox) ? { x: ox, y: oy } : null,
  }
}

/** Is the page whole again: no stage, no blow left on any box, the name where it was? */
function RESTORED() {
  const name = document.querySelector('button[data-name]')
  const r = name?.getBoundingClientRect()
  const top = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null
  const left = document.getAnimations().filter((a) => (a.effect?.getKeyframes?.() ?? []).some((k) => typeof k.transform === 'string' && /rotate\(/.test(k.transform)))
  const why = document.querySelector('[data-egg-stage]') ? 'the stage is still up' : !name ? 'no name' : left.length ? `${left.length} blow animations left` : !(top && name.closest('[data-name-wrap]').contains(top)) ? `the name is covered by ${top?.tagName}.${top?.className}` : ''
  let found = null
  let trophies = null
  try {
    found = localStorage.getItem('lab.nameEgg')
    trophies = localStorage.getItem('canvas.eggs')
  } catch {
    /* none */
  }
  return { whole: !why, why, found, trophies, scrollY: Math.round(scrollY) }
}
const FONTS = '/fonts/lab-name/'
/** The canvas's menu, measured at 1440 × 900 in cream (27 Nov): `.sound__menu[data-open]`. */
// 393 since #82 took the canvas menu's credit row out (it was 417)
const CANVAS_MENU = { w: 292, h: 393 }
const DEV = 'आहिल'
const AR = 'اءحل'

/** Web Audio and media, counted before the page's own scripts run. */
function instrument() {
  const A = (window.__audio = { contexts: 0, ctxs: [], media: 0, mediaSrc: [], gains: [], oscs: [], connects: [], ramps: [], comps: [], taps: new Map() })
  const tagged = new WeakSet()
  /* every oscillator's starting pitch, so a voice can be told by its cue (`__voices`) */
  const pitch = new WeakMap()
  /*
   * The cues the voices made since `from` (an index into `oscs`), told by their starting pitch
   * (`lib/audio.ts`'s table, each note varied by a few cents): the hover tick is A4, the click's
   * upper voice E5 (only the click plays it), `peek` G5, `turn` C4.
   */
  const PITCH = { hover: [400, 470], click: [640, 680], peek: [760, 810], turn: [250, 272] }
  window.__voices = (from) => {
    const fs = A.oscs.slice(from).map((o) => o.f).filter((f) => f > 0)
    const has = (k) => fs.some((f) => f >= PITCH[k][0] && f <= PITCH[k][1])
    return { n: fs.length, hz: fs.map((f) => Math.round(f)), hover: has('hover'), click: has('click'), peek: has('peek'), turn: has('turn') }
  }
  const createOsc = BaseAudioContext.prototype.createOscillator
  BaseAudioContext.prototype.createOscillator = function () {
    const o = createOsc.call(this)
    const rec = { f: 0, at: performance.now() }
    pitch.set(o.frequency, rec)
    A.oscs.push(rec)
    return o
  }
  /*
   * A peak meter on the audio thread, on everything that reaches the speakers: `__meter.reset()`,
   * then `await __meter.read()`. The analyser tap below is read by polling the main thread, which
   * misses a 100ms cue whenever the page is busy (a preview opening), so short sounds are metered
   * here instead. Its module loads when the page makes its AudioContext; what reaches the speakers
   * before then is wired in once it has.
   */
  const PEAK_SRC = `registerProcessor('check-peak', class extends AudioWorkletProcessor {
    constructor() { super(); this.m = 0; this.port.onmessage = (e) => { if (e.data === 'read') this.port.postMessage(this.m); else this.m = 0 } }
    process(ins) { for (const ch of ins[0] || []) for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > this.m) this.m = a } return true }
  })`
  const peakUrl = URL.createObjectURL(new Blob([PEAK_SRC], { type: 'text/javascript' }))
  const M = (window.__meter = {
    node: null,
    pending: [],
    reset() {
      M.node?.port.postMessage('reset')
    },
    /** The loudest sample since the last reset; -1 when there is no meter yet. */
    read: () =>
      new Promise((res) => {
        if (!M.node) return res(-1)
        M.node.port.onmessage = (e) => res(e.data)
        M.node.port.postMessage('read')
      }),
  })
  const Ctx = window.AudioContext
  window.AudioContext = class extends Ctx {
    constructor(...a) {
      super(...a)
      A.contexts += 1
      A.ctxs.push(this)
      this.audioWorklet.addModule(peakUrl).then(() => {
        const n = new AudioWorkletNode(this, 'check-peak')
        const sink = createGain.call(this)
        sink.gain.value = 0
        connect.call(n, sink)
        connect.call(sink, this.destination)
        M.node = n
        for (const x of M.pending.splice(0)) connect.call(x, n)
      })
    }
  }
  const createGain = BaseAudioContext.prototype.createGain
  BaseAudioContext.prototype.createGain = function () {
    const g = createGain.call(this)
    tagged.add(g.gain)
    A.gains.push({ node: g, max: 0, at: performance.now() })
    return g
  }
  const record = (param, v) => {
    if (!tagged.has(param)) return
    const g = A.gains.find((x) => x.node.gain === param)
    if (g) g.max = Math.max(g.max, v)
  }
  for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime']) {
    const orig = AudioParam.prototype[m]
    AudioParam.prototype[m] = function (v, t) {
      record(this, v)
      const o = pitch.get(this)
      if (o && !o.f && m === 'setValueAtTime') o.f = v
      if (m === 'linearRampToValueAtTime' && tagged.has(this)) {
        const c = A.ctxs[A.ctxs.length - 1]
        A.ramps.push({ v, dt: t - (c ? c.currentTime : 0) })
      }
      return orig.apply(this, arguments)
    }
  }
  const createComp = BaseAudioContext.prototype.createDynamicsCompressor
  BaseAudioContext.prototype.createDynamicsCompressor = function () {
    const n = createComp.call(this)
    A.comps.push(n)
    return n
  }
  // every connection, and a tap on whatever reaches the speakers, for peaks
  let tapping = false
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (target) {
    if (!tapping) A.connects.push({ from: this, to: target })
    const out = connect.apply(this, arguments)
    if (!tapping && target instanceof AudioDestinationNode) {
      if (M.node && M.node.context === this.context) connect.call(this, M.node)
      else M.pending.push(this)
      tapping = true
      try {
        let tap = A.taps.get(this.context)
        if (!tap) {
          const an = this.context.createAnalyser()
          an.fftSize = 2048
          const sink = this.context.createGain()
          sink.gain.value = 0
          connect.call(an, sink)
          connect.call(sink, this.context.destination)
          tap = an
          A.taps.set(this.context, tap)
        }
        connect.call(this, tap)
      } finally {
        tapping = false
      }
    }
    return out
  }
  const play = HTMLMediaElement.prototype.play
  HTMLMediaElement.prototype.play = function () {
    A.media += 1
    A.mediaSrc.push(this.currentSrc || this.src)
    return play.apply(this, arguments)
  }
  /** The loudest sample reaching the speakers over `ms`. */
  window.__peak = async (ms = 1500) => {
    const tap = [...A.taps.values()][0]
    if (!tap) return { peak: 0, state: 'none' }
    const buf = new Float32Array(tap.fftSize)
    let peak = 0
    const end = performance.now() + ms
    while (performance.now() < end) {
      tap.getFloatTimeDomainData(buf)
      for (const v of buf) peak = Math.max(peak, Math.abs(v))
      await new Promise((r) => setTimeout(r, 40))
    }
    return { peak, state: A.ctxs[0]?.state ?? 'none' }
  }
}

function storage(items) {
  try {
    for (const [k, v] of Object.entries(items)) localStorage.setItem(k, v)
  } catch {
    /* fine */
  }
}

/** A few seconds of silence, for the stations. */
function silentWav(seconds = 6, rate = 8000) {
  const n = seconds * rate
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0)
  b.writeUInt32LE(36 + n * 2, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate * 2, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(n * 2, 40)
  return b
}
const SILENCE = silentWav(30) // long enough that a station outlasts any rule; a stream never ends

async function stubStations(ctx, context) {
  const origin = new URL(ctx.base).origin
  await context.route(
    (url) => url.origin !== origin,
    (route) => route.fulfill({ status: 200, contentType: 'audio/wav', body: SILENCE }),
  )
}

/** Every same-origin request a page makes, for "nothing fetched on load". */
function requests(page) {
  const list = []
  page.on('request', (r) => list.push(new URL(r.url()).pathname))
  return list
}

/** Names the URL behind a bare "Failed to load resource" console error. */
function missing(page) {
  const list = []
  page.on('response', (r) => r.status() >= 400 && list.push(`${r.status()} ${new URL(r.url()).pathname}`))
  return list
}

/** The page's state of the name, in one read. */
function NAME_STATE() {
  const tip = document.querySelector('[data-name-tip]')
  const name = document.querySelector('button[data-name]')
  const shown = !!tip && !tip.hidden && tip.getBoundingClientRect().width > 0
  const r = (el) => {
    const b = el.getBoundingClientRect()
    return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }
  }
  const hi = tip?.querySelector('[lang="hi"]')
  const ar = tip?.querySelector('[lang="ar"]')
  const sep = hi?.nextElementSibling
  const egg = tip?.querySelector('[data-name-egg]')
  const moving = (root) =>
    !!root &&
    [root, ...root.querySelectorAll('*')].some((el) =>
      el.getAnimations().some((a) => {
        if (a.playState !== 'running') return false
        const kf = a.effect?.getKeyframes?.() ?? []
        return kf.some((k) => Object.keys(k).some((p) => !['offset', 'easing', 'composite', 'computedOffset', 'opacity'].includes(p)))
      }),
    )
  const clip = document.querySelector('audio[data-clip]')
  const bars = egg ? [...egg.querySelectorAll('[aria-hidden="true"] i')] : []
  return {
    shown,
    hasName: !!name,
    line: hi && sep && ar ? `${hi.textContent} ${sep.textContent.trim()} ${ar.textContent}` : '',
    buttons: tip ? tip.querySelectorAll('button, a, [role="button"]').length : -1,
    egg: egg?.dataset.nameEgg ?? null,
    eggText: egg?.textContent.replace(/\s+/g, ' ').trim() ?? '',
    count: tip?.querySelector('[data-name-count]')?.textContent.trim() ?? '',
    moving: moving(egg),
    barHeights: bars.map((i) => Math.round(i.getBoundingClientRect().height)),
    clips: document.querySelectorAll('audio[data-clip]').length,
    clipSrc: clip ? new URL(clip.currentSrc || clip.src, location.href).pathname : null,
    clipDone: clip ? clip.ended || clip.paused : null,
    media: window.__audio.media,
    contexts: window.__audio.contexts,
    tip: tip && shown ? r(tip) : null,
    name: name ? r(name) : null,
    vw: document.documentElement.clientWidth,
    expanded: name?.getAttribute('aria-expanded') ?? null,
    active: document.activeElement?.matches?.('[data-name]') ? 'name' : document.activeElement?.tagName,
    devFont: hi ? getComputedStyle(hi).fontFamily : '',
    devLoaded: [...document.fonts].some((f) => /Lab Name Devanagari/.test(f.family) && f.status === 'loaded'),
    arLoaded: [...document.fonts].some((f) => /Lab Name Arabic/.test(f.family) && f.status === 'loaded'),
    arDir: ar?.getAttribute('dir') ?? null,
    stored: (() => {
      try {
        return { egg: localStorage.getItem('lab.nameEgg'), trophies: localStorage.getItem('canvas.eggs') }
      } catch {
        return {}
      }
    })(),
  }
}

const overlaps = (a, b) => a && b && a.l < b.r - 0.5 && a.r > b.l + 0.5 && a.t < b.b - 0.5 && a.b > b.t + 0.5

/** Contrast of every text in `sel` against its own ground, through layout.mjs's helpers. */
function CONTRAST(sel) {
  const L = window.__lc
  const root = document.querySelector(sel)
  if (!root) return []
  const out = []
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n; (n = tw.nextNode()); ) {
    if (!n.data.trim()) continue
    const el = n.parentElement
    if (!el || !L.visible(el) || el.closest('[aria-hidden="true"]')) continue
    const cs = getComputedStyle(el)
    const fg = L.parse(cs.color)
    const bg = L.bgOf(el)
    const big = parseFloat(cs.fontSize) >= 24
    const ratio = L.ratio(L.over(fg, bg), bg)
    if (ratio < (big ? 3 : 4.5)) out.push(`"${n.data.trim().slice(0, 24)}" ${ratio.toFixed(2)}:1`)
  }
  return out
}

/** The bounding box of an entry's paragraphs: the reading column. */
function COLUMN() {
  // the body's own paragraphs: before [data-body-end], outside the rail and the lead (which may
  // run the width of the column and the rail together)
  const end = document.querySelector('[data-body-end]')
  const ps = [...document.querySelectorAll('article[data-entry] p')].filter(
    (p) =>
      p.getBoundingClientRect().width > 0 &&
      !p.closest('[data-rail], [data-lead]') &&
      (!end || p.compareDocumentPosition(end) & Node.DOCUMENT_POSITION_FOLLOWING),
  )
  if (!ps.length) return null
  // the column is where most of them sit: a figure or an instrument may run wider, by design
  const rs = ps.map((p) => p.getBoundingClientRect())
  const count = new Map()
  for (const r of rs) {
    const k = `${Math.round(r.left)}:${Math.round(r.right)}`
    count.set(k, (count.get(k) ?? 0) + 1)
  }
  const [l, r] = [...count].sort((a, b) => b[1] - a[1])[0][0].split(':').map(Number)
  return { l, r, t: 0, b: innerHeight }
}

function MENU() {
  const m = document.querySelector('[data-sound-menu]')
  if (!m) return { open: false }
  const r = m.getBoundingClientRect()
  const cs = getComputedStyle(m)
  const split = (v) => v.split(/,(?![^(]*\))/).map((x) => x.trim())
  const shadows = cs.boxShadow === 'none' ? [] : split(cs.boxShadow).filter((x) => !/inset/.test(x)).map((x) => x.replace(/rgba?\([^)]*\)|color\([^)]*\)/g, '').trim().split(/\s+/).map(parseFloat))
  return {
    open: r.width > 0,
    rect: { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height },
    stations: m.querySelectorAll('[data-station]').length,
    noises: m.querySelectorAll('[data-noise]').length,
    tabs: [...m.querySelectorAll('[role="tab"]')].map((t) => t.textContent.trim()),
    edge: parseFloat(cs.borderTopWidth),
    hard: shadows.some((n) => (n[0] > 0 || n[1] > 0) && !(n[2] > 0)),
    soft: shadows.some((n) => n[2] > 0),
    backdrop: cs.backdropFilter && cs.backdropFilter !== 'none',
  }
}
const mainBox = () => {
  const m = document.querySelector('main')
  const r = m.getBoundingClientRect()
  const p = document.querySelector('main p, main h1')
  const q = p ? p.getBoundingClientRect() : r
  return [Math.round(r.left), Math.round(r.width), Math.round(q.left), Math.round(q.top + scrollY)]
}

async function openMenu(p) {
  await p.click('button[data-sound]')
  await sleep(300)
}

// ---------------------------------------------------------------------------------------------

/** Presses on the name: a click with a mouse, a tap on a phone. */
async function pressName(p, n, { tap = false, gap = 120 } = {}) {
  for (let i = 0; i < n; i++) {
    if (tap) await p.locator('button[data-name]').tap()
    else await p.locator('button[data-name]').click()
    await sleep(gap)
  }
}

/** The name and its tooltip as devtools would see them: the whole markup, and the tooltip's box. */
function NAME_DOM() {
  const wrap = document.querySelector('[data-name-wrap]')
  const tip = wrap.querySelector('[data-name-tip]')
  const b = tip.getBoundingClientRect()
  return `${tip.hidden ? 'closed' : `${Math.round(b.width)}×${Math.round(b.height)}`} ${wrap.outerHTML}`
}

/** `n` presses, reading the name's DOM after each, once its transitions are over. */
async function pressTrace(p, n, { tap = false } = {}) {
  const out = []
  for (let i = 0; i < n; i++) {
    await pressName(p, 1, { tap, gap: 250 })
    out.push(await p.evaluate(NAME_DOM))
  }
  return out
}

/** Waits for the clip playing now to end (or `ms`), reading the state as it goes. */
async function untilDone(p, ms = 4000) {
  const end = Date.now() + ms
  let s = await p.evaluate(NAME_STATE)
  while (Date.now() < end && !(s.clipDone && s.egg !== 'playing')) {
    await sleep(100)
    s = await p.evaluate(NAME_STATE)
  }
  return s
}

async function ruleN(ctx, info, c) {
  // where the name renders
  const pages = []
  for (const r of info.routes) {
    const res = await ctx.get(r.path)
    if (/class="lab-name"/.test(res.text)) pages.push(r)
  }
  if (!pages.length) {
    c.fail('N', 'no Lab page renders his name (`Name`, API.md §6)')
    return
  }
  const home = pages.find((r) => r.kind === 'home') ?? pages[0]
  c.note('N', `the name renders on ${pages.map((r) => r.path).join(', ')}`)
  const hover = async (p) => {
    await p.locator('button[data-name]').scrollIntoViewIfNeeded()
    const box = await p.locator('button[data-name]').boundingBox()
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 })
    await sleep(450)
    return box
  }

  // ---- the default build: no key, so the egg is off; the tooltip and nothing else, in every look ----
  for (const [what, init] of [['GET', {}], ['a same-origin POST', { method: 'POST', headers: { Origin: new URL(ctx.base).origin } }]]) {
    const res = await fetch(`${ctx.base}${EGG_ROUTE}`, init)
    if (res.status !== 404) c.fail('N', `with no key, ${what} to ${EGG_ROUTE} answered ${res.status} (want 404)`)
  }
  for (const look of ctx.looks) {
    const tag = `${home.path} @1440 ${look.name}`
    const o = await openPage(ctx, home.path, { width: 1440, query: look.query, init: [instrument] })
    const p = o.page
    const reqs = requests(p)
    try {
      const st = () => p.evaluate(NAME_STATE)
      // hydration can trail networkidle on a loaded machine
      await p.waitForSelector('button[data-name]', { timeout: 5000 }).catch(() => {})
      let s = await st()
      if (!s.hasName) {
        c.fail('N', `${tag}: the name is not a button once the page has hydrated`)
        continue
      }
      if (s.shown) c.fail('N', `${tag}: the tooltip is open on arrival`)
      const early = reqs.filter((u) => u.startsWith(FONTS) || u.startsWith(EGG_ROUTE))
      if (early.length) c.fail('N', `${tag}: fetched on load: ${early.join(', ')}`)
      const box = await hover(p)
      s = await st()
      if (!s.shown) c.fail('N', `${tag}: hovering the name did not open the tooltip`)
      if (s.line !== `${DEV} · ${AR}`) c.fail('N', `${tag}: the tooltip reads "${s.line}", want "${DEV} · ${AR}"`)
      if (s.buttons !== 0) c.fail('N', `${tag}: the tooltip holds ${s.buttons} buttons or links (want none)`)
      if (s.arDir !== 'rtl') c.fail('N', `${tag}: the Arabic script is not dir="rtl"`)
      if (overlaps(s.tip, s.name)) c.fail('N', `${tag}: the tooltip covers the name`)
      if (s.tip && (s.tip.l < 0 || s.tip.r > s.vw)) c.fail('N', `${tag}: the tooltip leaves the screen`)
      await p.evaluate(() => document.fonts.ready)
      await sleep(200)
      s = await st()
      if (!s.devLoaded || !s.arLoaded) c.fail('N', `${tag}: the name's fonts did not load on the first open`)
      if (!/Lab Name Devanagari/.test(s.devFont)) c.fail('N', `${tag}: the Devanagari is set in ${s.devFont}`)
      for (const x of await p.evaluate(CONTRAST, '[data-name-tip]')) c.fail('N', `${tag}: the tooltip's text ${x}`)
      // the egg off (this build has no LAB_EGG_KEY): twelve presses count for nothing and show nothing
      await pressName(p, 12)
      s = await st()
      if (s.egg) c.fail('N', `${tag}: with the egg off (no key), presses showed "${s.egg}" (${s.eggText})`)
      if (s.media || s.clips || reqs.some((u) => u.startsWith(EGG_ROUTE))) c.fail('N', `${tag}: with the egg off, presses reached for the egg`)
      if (!s.shown) c.fail('N', `${tag}: the tooltip closed under the presses`)
      // Escape closes; the pointer leaving closes, after its grace
      await p.keyboard.press('Escape')
      await sleep(150)
      if ((await st()).shown) c.fail('N', `${tag}: Escape did not close the tooltip`)
      await p.mouse.move(20, 700, { steps: 2 })
      await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 2 })
      await sleep(300)
      await p.mouse.move(20, 700, { steps: 3 })
      await sleep(600)
      if ((await st()).shown) c.fail('N', `${tag}: the tooltip stayed after the pointer left`)
      if (o.errors.length) c.fail('N', `${tag}: ${o.errors[0].slice(0, 160)}`)
    } catch (e) {
      c.fail('N', `${tag}: threw ${e.message.split('\n')[0]}`)
    } finally {
      await o.close()
    }
  }
  // the keyboard opens it and Escape hands focus back; a phone taps it open and away
  {
    const tag = `${home.path} @1440 keyboard`
    const o = await openPage(ctx, home.path, { width: 1440, init: [instrument] })
    const p = o.page
    try {
      const st = () => p.evaluate(NAME_STATE)
      let reached = false
      for (let i = 0; i < 40 && !reached; i++) {
        await p.keyboard.press('Tab')
        reached = (await st()).active === 'name'
      }
      if (!reached) c.fail('N', `${tag}: Tab never reached the name`)
      else {
        await sleep(250)
        if (!(await st()).shown) c.fail('N', `${tag}: focusing the name did not open the tooltip`)
        await p.keyboard.press('Escape')
        await sleep(150)
        const s = await st()
        if (s.shown) c.fail('N', `${tag}: Escape did not close it`)
        if (s.active !== 'name') c.fail('N', `${tag}: Escape moved focus off the name (${s.active})`)
      }
    } catch (e) {
      c.fail('N', `${tag}: threw ${e.message.split('\n')[0]}`)
    } finally {
      await o.close()
    }
  }
  {
    const tag = `${home.path} @390`
    const o = await openPage(ctx, home.path, { width: 390, init: [instrument] })
    const p = o.page
    try {
      const st = () => p.evaluate(NAME_STATE)
      await p.locator('button[data-name]').scrollIntoViewIfNeeded()
      await p.locator('button[data-name]').tap()
      await sleep(350)
      const s = await st()
      if (!s.shown) c.fail('N', `${tag}: a tap on the name did not open the tooltip`)
      if (s.tip && (s.tip.l < 0 || s.tip.r > s.vw || s.tip.t < 0)) c.fail('N', `${tag}: the tooltip leaves the screen (${Math.round(s.tip.l)}–${Math.round(s.tip.r)} of ${s.vw})`)
      if (overlaps(s.tip, s.name)) c.fail('N', `${tag}: the tooltip covers the name`)
      await p.touchscreen.tap(195, 800)
      await sleep(250)
      if ((await st()).shown) c.fail('N', `${tag}: a tap outside did not close the tooltip`)
    } catch (e) {
      c.fail('N', `${tag}: threw ${e.message.split('\n')[0]}`)
    } finally {
      await o.close()
    }
  }

  // ---- the fixture build: thirteen sealed test clips, the egg, the blow and the finale ----
  if (!ctx.fixtureBase) {
    c.fail('N', 'the egg needs the fixture build (LAB_FIXTURE=kinds), and this run has none')
    return
  }
  const fx = { ...ctx, base: ctx.fixtureBase }
  const egg = fixtureEgg()
  const ids = egg.clips.map((k) => k.id)
  const srcOf = (i) => `${EGG_ROUTE}/${ids[i]}`
  const blowAt = egg.clips.findIndex((k) => k.effect === 'blow')
  const total = egg.clips.length
  if (total !== 13 || blowAt !== 11 || !egg.clips[12].finale) c.fail('N', `the fixture holds ${total} clips, the blow at ${blowAt + 1} (want 13, the blow at 12, the finale at 13)`)

  // the routes answer nothing but the Lab's own requests
  {
    const get = await fetch(`${fx.base}${EGG_ROUTE}`)
    if (get.status !== 404) c.fail('N', `fixture: GET ${EGG_ROUTE} answered ${get.status} (want 404)`)
    const cross = await fetch(`${fx.base}${EGG_ROUTE}`, { method: 'POST', headers: { Origin: 'https://example.com' } })
    if (cross.status !== 404) c.fail('N', `fixture: a cross-origin POST to ${EGG_ROUTE} answered ${cross.status} (want 404)`)
    const bare = await fetch(`${fx.base}${srcOf(0)}`, { headers: { 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Site': 'none' } })
    if (bare.status !== 404) c.fail('N', `fixture: a clip opened as a document answered ${bare.status} (want 404)`)
    const own = await fetch(`${fx.base}${EGG_ROUTE}`, { method: 'POST', headers: { Origin: fx.base } })
    if (own.status !== 200) c.fail('N', `fixture: a same-origin POST to ${EGG_ROUTE} answered ${own.status} (want 200)`)
    for (const [what, res] of [['the manifest', own], ['a 404', get]]) {
      if (res.headers.get('x-robots-tag') !== EGG_ROBOTS) c.fail('N', `fixture: ${what} sends X-Robots-Tag "${res.headers.get('x-robots-tag')}"`)
      if (!/private/.test(res.headers.get('cache-control') ?? '')) c.fail('N', `fixture: ${what} sends Cache-Control "${res.headers.get('cache-control')}"`)
    }
    c.note('N', `fixture routes: GET 404, cross-origin POST 404, a clip as a document 404, same-origin POST 200`)
  }

  for (const width of [1440, 390]) {
    const phone = width < 600
    const tag = `fixture ${home.path} @${width}`
    const o = await openPage(fx, home.path, { width, init: [instrument] })
    const p = o.page
    const reqs = requests(p)
    const audioHeaders = []
    p.on('response', (r) => {
      if (new URL(r.url()).pathname.startsWith(`${EGG_ROUTE}/`)) audioHeaders.push({ status: r.status(), robots: r.headers()['x-robots-tag'], cache: r.headers()['cache-control'], disp: r.headers()['content-disposition'] })
    })
    try {
      const st = () => p.evaluate(NAME_STATE)
      const early = reqs.filter((u) => u.startsWith(FONTS) || u.startsWith(EGG_ROUTE))
      if (early.length) c.fail('N', `${tag}: fetched on load: ${early.join(', ')}`)
      // nothing of the manifest in the page or anything it loaded before the find
      const leaked = await p.evaluate(LEAKS, { needles: [...ids, ...egg.clips.map((k) => k.caption)] })
      if (leaked.length) c.fail('N', `${tag}: before the find, the page holds ${leaked.slice(0, 3).join(', ')}`)
      // presses 1–9: what the default build (no key) shows after the same presses, and nothing else
      const plain = await openPage(ctx, home.path, { width, init: [instrument] })
      let off
      try {
        await plain.page.waitForSelector('button[data-name]', { timeout: 5000 })
        if (!phone) await hover(plain.page)
        off = await pressTrace(plain.page, 9, { tap: phone })
      } finally {
        await plain.close()
      }
      if (!phone) await hover(p)
      const on = await pressTrace(p, 9, { tap: phone })
      const odd = on.findIndex((x, i) => x !== off[i])
      if (odd >= 0) c.fail('N', `${tag}: press ${odd + 1} differs from the egg off: ${on[odd].slice(0, 400)} (off: ${off[odd].slice(0, 400)})`)
      let s = await st()
      if (s.egg) c.fail('N', `${tag}: presses 1–9 show "${s.egg}" (${s.eggText})`)
      if (s.media || s.clips || s.contexts) c.fail('N', `${tag}: presses 1–9 made a sound`)
      if (s.stored.egg === '1') c.fail('N', `${tag}: found after 9 presses`)
      if (reqs.some((u) => u.startsWith(EGG_ROUTE))) c.fail('N', `${tag}: the manifest was fetched before the 10th press`)
      // the tenth: found, obvious, remembered, a trophy, and only now the manifest
      const manifest = p.waitForResponse((r) => new URL(r.url()).pathname === EGG_ROUTE, { timeout: 5000 }).catch(() => null)
      await pressName(p, 1, { tap: phone })
      s = await st()
      if (s.egg !== 'found' || !/Easter egg found/i.test(s.eggText)) c.fail('N', `${tag}: the 10th press shows ${s.egg} "${s.eggText}" (want the find)`)
      if (s.stored.egg !== '1') c.fail('N', `${tag}: the find is not remembered (lab.nameEgg ${s.stored.egg})`)
      if (!String(s.stored.trophies).includes('own-voice')) c.fail('N', `${tag}: the find is not in the canvas's trophies (canvas.eggs ${s.stored.trophies})`)
      const got = await manifest
      if (!got) c.fail('N', `${tag}: the 10th press did not fetch the manifest`)
      else if (got.status() !== 200) c.fail('N', `${tag}: the manifest answered the page ${got.status()}`)
      if (s.media) c.fail('N', `${tag}: a clip played before the first play`)
      if (!phone) for (const x of await p.evaluate(CONTRAST, '[data-name-tip]')) c.fail('N', `${tag} (found): ${x}`)
      await sleep(1600) // past the quiet window after the find
      // presses 11–21 play recordings 1–11, in order, through one <audio>; a press mid-clip hands over
      const order = []
      for (let i = 0; i < blowAt; i++) {
        // the second press is a double: the extra one lands inside the clip's quiet start
        await pressName(p, i === 1 ? 2 : 1, { tap: phone, gap: i === 1 ? 80 : 0 })
        const want = `${i + 1} / ${total}`
        await p.waitForFunction((w) => document.querySelector('[data-name-count]')?.textContent.trim() === w && document.querySelector('[data-name-egg="playing"]'), want, { timeout: 4000 }).catch(() => {})
        s = await st()
        order.push(s.clipSrc)
        if (s.count !== want) c.fail('N', `${tag}: press ${i + 11} shows "${s.count}" (want "${want}")`)
        if (i === 0 && !s.moving) c.fail('N', `${tag}: the meter is still while a clip plays`)
        if (i === 6 && !phone) {
          // a caption in parts follows the clip
          await sleep(650)
          const cap = await p.evaluate(() => document.querySelector('[data-name-caption]')?.textContent ?? '')
          if (cap !== egg.clips[6].parts[1].text) c.fail('N', `${tag}: 0.65s into clip 7 the caption reads "${cap}" (want its second part)`)
        }
        if (i === 9 && !(await p.evaluate(() => document.querySelector('[data-name-caption]')?.hasAttribute('data-loud')))) c.fail('N', `${tag}: clip 10's caption is not marked loud`)
        if (i === 10) {
          const loudText = await p.evaluate(() => document.querySelector('[data-name-caption]')?.textContent ?? '')
          if (loudText !== egg.clips[10].caption) c.fail('N', `${tag}: clip 11 shows "${loudText}"`)
        }
        await sleep(650)
      }
      const want = ids.slice(0, blowAt).map((_, i) => srcOf(i))
      if (order.join() !== want.join()) c.fail('N', `${tag}: played ${order.map((x, i) => (x === want[i] ? i + 1 : `?${x?.slice(-6)}`)).join(', ')} (want 1–${blowAt} in order)`)
      s = await st()
      if (s.clips !== 1) c.fail('N', `${tag}: ${s.clips} <audio> elements for the clips (want one)`)
      if (s.contexts) c.fail('N', `${tag}: the clips started an AudioContext`)
      await untilDone(p)

      // the blow: the page goes, one control stays
      const runBlow = async (label) => {
        await pressName(p, 1, { tap: phone, gap: 0 })
        await p.waitForSelector('[data-egg-stage]', { timeout: 4000 })
        await sleep(egg.clips[blowAt].blowFrom * 1000 + 700)
        const mid = await p.evaluate(BLOW_STATE)
        if (!mid.flying) c.fail('N', `${tag} (${label}): nothing is flying mid-blow`)
        if (mid.backdrop) c.fail('N', `${tag} (${label}): something uses backdrop-filter during the blow`)
        await p.waitForSelector('[data-egg-play]', { timeout: 6000 })
        await sleep(450)
        return p.evaluate(BLOW_STATE)
      }
      let b = await runBlow('first')
      if (b.controls.length !== 1 || b.controls[0] !== 'egg-play') c.fail('N', `${tag}: after the blow ${b.controls.length} controls are visible (${b.controls.join(', ')}), want the play button alone`)
      if (b.visibleText) c.fail('N', `${tag}: after the blow, text is still visible: "${b.visibleText}"`)
      if (!b.focused) c.fail('N', `${tag}: the play button does not take focus`)
      if (b.button && b.name && Math.hypot(b.button.x - b.name.x, b.button.y - b.name.y) > 60) c.fail('N', `${tag}: the play button sits ${Math.round(Math.hypot(b.button.x - b.name.x, b.button.y - b.name.y))}px from where the name was`)
      // Escape restores it, no reload, still found
      const marker = await p.evaluate(() => (window.__eggMarker = Math.random()))
      await p.keyboard.press('Escape')
      await sleep(400)
      let r = await p.evaluate(RESTORED)
      if (!r.whole) c.fail('N', `${tag}: Escape did not restore the page (${r.why})`)
      if ((await p.evaluate(() => window.__eggMarker)) !== marker) c.fail('N', `${tag}: Escape reloaded the page`)
      if (r.found !== '1') c.fail('N', `${tag}: Escape lost the find`)
      // Back restores it too
      b = await runBlow('again')
      await p.goBack()
      await sleep(500)
      r = await p.evaluate(RESTORED)
      if (!r.whole) c.fail('N', `${tag}: Back did not restore the page (${r.why})`)
      if ((await p.evaluate(() => window.__eggMarker)) !== marker) c.fail('N', `${tag}: Back reloaded or left the page`)
      // the finale: the lone button plays 13, then /lab, whole, the count started again
      b = await runBlow('finale')
      const landed = p.waitForEvent('framenavigated', { predicate: (f) => f === p.mainFrame(), timeout: 10000 }).catch(() => null)
      await p.locator('[data-egg-play]').click()
      await p.waitForSelector('[data-egg-caption]', { timeout: 4000 }).catch(() => {})
      await sleep(250)
      const fin = await p.evaluate(() => [...(document.querySelector('[data-egg-caption]')?.children ?? [])].map((e) => e.textContent.trim()).join(' '))
      if (fin !== `${total} / ${total} ${egg.clips[12].caption}`) c.fail('N', `${tag}: the finale shows "${fin}"`)
      const finSrc = await p.evaluate(() => new URL(document.querySelector('audio[data-clip]')?.currentSrc ?? '', location.href).pathname)
      if (finSrc !== srcOf(12)) c.fail('N', `${tag}: the lone button played ${finSrc} (want clip 13)`)
      if (!(await landed)) c.fail('N', `${tag}: the finale did not load a page`)
      else if (new URL(p.url()).pathname !== '/lab') c.fail('N', `${tag}: the finale ended on ${p.url()} (want /lab)`)
      await p.waitForLoadState('networkidle').catch(() => {})
      await sleep(300)
      r = await p.evaluate(RESTORED)
      if (!r.whole) c.fail('N', `${tag}: /lab after the finale is not whole (${r.why})`)
      if (r.scrollY !== 0) c.fail('N', `${tag}: /lab after the finale opens at scrollY ${r.scrollY}`)
      if (r.found !== null) c.fail('N', `${tag}: after the finale the egg is still found (lab.nameEgg ${r.found}); the count should start again`)
      if (!String(r.trophies).includes('own-voice')) c.fail('N', `${tag}: the finale dropped the own-voice trophy`)
      if (!audioHeaders.length) c.fail('N', `${tag}: no clip response was seen`)
      for (const h of audioHeaders) if (h.robots !== EGG_ROBOTS || !/private/.test(h.cache ?? '') || h.disp !== 'inline') { c.fail('N', `${tag}: a clip answered ${h.status} with X-Robots-Tag "${h.robots}", Cache-Control "${h.cache}", Content-Disposition "${h.disp}"`); break }
      if (!phone) c.note('N', `${tag}: ${audioHeaders.length} clip responses, each "${EGG_ROBOTS}", ${audioHeaders[0]?.cache}, inline`)
      if (o.errors.length) c.fail('N', `${tag}: ${o.errors[0].slice(0, 160)}`)
    } catch (e) {
      c.fail('N', `${tag}: threw ${e.message.split('\n')[0]}`)
    } finally {
      await o.close()
    }
  }
  // clicking past ten: 13 fast presses give the find and no further; then one press plays clip 1
  for (const width of [1440, 390]) {
    const tap = width < 600
    const tag = `fixture ${home.path} @${width} fast presses`
    const o = await openPage(fx, home.path, { width, init: [instrument] })
    const p = o.page
    try {
      await p.waitForSelector('button[data-name]', { timeout: 5000 })
      await pressName(p, 13, { tap, gap: 80 })
      let s = await p.evaluate(NAME_STATE)
      // (at most recording 1, should a loaded machine stretch the presses past the window)
      if (!(s.egg === 'found' || s.count === `1 / ${total}`) || s.media > 1) c.fail('N', `${tag}: 13 fast presses show ${s.egg} "${s.count}", ${s.media} plays (want the find, at most recording 1)`)
      if (!s.media) {
        await sleep(1600)
        await pressName(p, 1, { tap, gap: 400 })
        s = await p.evaluate(NAME_STATE)
        if (s.count !== `1 / ${total}` || s.clipSrc !== srcOf(0)) c.fail('N', `${tag}: after the window, a press shows ${s.egg} "${s.count}" (want recording 1)`)
      }
      if (o.errors.length) c.fail('N', `${tag}: ${o.errors[0].slice(0, 160)}`)
    } catch (e) {
      c.fail('N', `${tag}: threw ${e.message.split('\n')[0]}`)
    } finally {
      await o.close()
    }
  }
  // a returning finder on a desktop: hovering opens it at "press again", the press plays 1, and a set Mute shows the muted line
  {
    const tag = `fixture ${home.path} @1440 returning`
    const o = await openPage(fx, home.path, { width: 1440, init: [instrument, [storage, { 'lab.nameEgg': '1' }]] })
    const p = o.page
    try {
      await hover(p)
      let s = await p.evaluate(NAME_STATE)
      if (s.egg !== 'ready') c.fail('N', `${tag}: hovering shows ${s.egg} (want "press again")`)
      await pressName(p, 1, { gap: 600 })
      s = await p.evaluate(NAME_STATE)
      if (s.egg !== 'playing' || s.count !== `1 / ${total}`) c.fail('N', `${tag}: the first press shows ${s.egg} "${s.count}" (want "1 / ${total}" playing)`)
      await untilDone(p)
      await p.locator('button[data-sound]').click()
      await sleep(250)
      await p.locator('[data-sound-mute]').click()
      await p.keyboard.press('Escape')
      await sleep(200)
      const before = (await p.evaluate(NAME_STATE)).media
      await hover(p)
      await pressName(p, 1, { gap: 300 })
      s = await p.evaluate(NAME_STATE)
      if (s.egg !== 'muted' || !/muted/i.test(s.eggText)) c.fail('N', `${tag}: a press while muted shows ${s.egg} "${s.eggText}" (want the muted line)`)
      if (s.media !== before) c.fail('N', `${tag}: a press while muted played something`)
      for (const x of await p.evaluate(CONTRAST, '[data-name-tip]')) c.fail('N', `${tag} (muted): ${x}`)
    } catch (e) {
      c.fail('N', `${tag}: threw ${e.message.split('\n')[0]}`)
    } finally {
      await o.close()
    }
  }
  // a pause starts the count again; under reduced motion the meter stands still and the blow is a fade
  {
    const tag = `fixture ${home.path} @390 reduced motion`
    const o = await openPage(fx, home.path, { width: 390, reduced: true, init: [instrument] })
    const p = o.page
    try {
      const st = () => p.evaluate(NAME_STATE)
      await pressName(p, 8, { tap: true })
      await sleep(4600)
      // 8, the pause, then 2: ten in all, but the count started again; 8 more make the new run's ten
      await pressName(p, 2, { tap: true })
      let s = await st()
      if (s.egg || s.stored.egg === '1') c.fail('N', `${tag}: the count did not start again after a 4s pause (${s.eggText})`)
      await pressName(p, 8, { tap: true })
      s = await st()
      if (s.egg !== 'found') c.fail('N', `${tag}: 10 presses after the pause did not find it (${s.egg})`)
      if (s.moving) c.fail('N', `${tag}: the find moves under reduced motion`)
      await sleep(1600)
      await pressName(p, 1, { tap: true, gap: 400 })
      s = await st()
      if (s.egg !== 'playing') c.fail('N', `${tag}: no playing state (${s.egg})`)
      if (s.moving) c.fail('N', `${tag}: the meter moves under reduced motion`)
      if (new Set(s.barHeights).size < 2) c.fail('N', `${tag}: no still meter under reduced motion (${s.barHeights.join('/')}px)`)
      // on to the blow, a press per clip. No fixed gaps: a press in a clip's quiet start is ignored, so
      // each waits for the clip before it to end (which lifts the guard), then for its own to start
      await untilDone(p)
      for (let i = 1; i < blowAt; i++) {
        await pressName(p, 1, { tap: true, gap: 0 })
        const want = `${i + 1} / ${total}`
        await p.waitForFunction((w) => document.querySelector('[data-name-count]')?.textContent.trim() === w, want, { timeout: 4000 }).catch(() => {})
        s = await st()
        if (s.count !== want) c.fail('N', `${tag}: the press for recording ${i + 1} shows ${s.egg} "${s.count}"`)
        await untilDone(p)
      }
      await pressName(p, 1, { tap: true, gap: 0 })
      await p.waitForSelector('[data-egg-stage]', { timeout: 4000 })
      await sleep(egg.clips[blowAt].blowFrom * 1000 + 700)
      const mid = await p.evaluate(BLOW_STATE)
      if (mid.flying || mid.travels) c.fail('N', `${tag}: under reduced motion something travels during the blow (${mid.travels} transform animations)`)
      if (!mid.fading) c.fail('N', `${tag}: under reduced motion the page does not fade during the blow`)
      await p.waitForSelector('[data-egg-play]', { timeout: 6000 })
      await sleep(400)
      const b = await p.evaluate(BLOW_STATE)
      if (b.controls.length !== 1) c.fail('N', `${tag}: after the blow ${b.controls.length} controls are visible (${b.controls.join(', ')})`)
      if (o.errors.length) c.fail('N', `${tag}: ${o.errors[0].slice(0, 160)}`)
    } catch (e) {
      c.fail('N', `${tag}: threw ${e.message.split('\n')[0]}`)
    } finally {
      await o.close()
    }
  }
}

async function ruleS(ctx, info, c, entry) {
  // the canvas's own menu, the reference
  {
    const o = await ctx.page('/canvas?theme=cream', { viewport: { width: 1440, height: 900 } })
    try {
      const p = o.page
      const btn = p.locator('.arrange.sound > button').first()
      if (!(await btn.count())) c.fail('S', 'the canvas has no Sound pill (.arrange.sound > button)')
      else {
        await btn.click()
        await sleep(400)
        const r = await p.evaluate(() => {
          const m = document.querySelector('.sound__menu[data-open]')
          const b = m?.getBoundingClientRect()
          return b ? { w: b.width, h: b.height } : null
        })
        if (!r) c.fail('S', 'the canvas Sound menu did not open')
        else {
          if (Math.abs(r.w - CANVAS_MENU.w) > 3 || Math.abs(r.h - CANVAS_MENU.h) > 4) c.fail('S', `the canvas's own menu now measures ${Math.round(r.w)} × ${Math.round(r.h)}, not ${CANVAS_MENU.w} × ${CANVAS_MENU.h}`)
          c.note('S', `canvas menu ${Math.round(r.w)} × ${Math.round(r.h)}`)
        }
      }
    } catch (e) {
      c.fail('S', `canvas: threw ${e.message.split('\n')[0]}`)
    } finally {
      await o.close()
    }
  }
  for (const width of [1440, 390]) {
    for (const look of ctx.looks) {
      const tag = `${entry.path} @${width} ${look.name}`
      const o = await openPage(ctx, entry.path, { width, query: look.query, init: [instrument] })
      const p = o.page
      try {
        const before = await p.evaluate(mainBox)
        await openMenu(p)
        const m = await p.evaluate(MENU)
        const after = await p.evaluate(mainBox)
        if (!m.open) {
          c.fail('S', `${tag}: the Sound menu did not open`)
          continue
        }
        const { w, h } = m.rect
        if (Math.abs(w / CANVAS_MENU.w - 1) > 0.1 || Math.abs(h / CANVAS_MENU.h - 1) > 0.1) c.fail('S', `${tag}: the menu is ${Math.round(w)} × ${Math.round(h)}, the canvas's ${CANVAS_MENU.w} × ${CANVAS_MENU.h} (±10%)`)
        if (before.some((v, i) => Math.abs(v - after[i]) > 1)) c.fail('S', `${tag}: opening the menu moved the page (${before} → ${after})`)
        if (m.stations !== 6) c.fail('S', `${tag}: ${m.stations} stations (the canvas has 6)`)
        if (m.tabs.length !== 2) c.fail('S', `${tag}: sources ${m.tabs.join(' · ')} (want Radio · Noise, Tracks hidden)`)
        if (!(m.edge >= 2) || !m.hard || m.soft || m.backdrop) c.fail('S', `${tag}: the menu has lost the frame (edge ${m.edge}, hard ${m.hard}, blur ${m.soft}, glass ${m.backdrop})`)
        if (m.rect.l < 0 || m.rect.r > width) c.fail('S', `${tag}: the menu leaves the screen`)
        for (const x of await p.evaluate(CONTRAST, '[data-sound-menu]')) c.fail('S', `${tag}: ${x}`)
        // the noise list, too
        await p.click('[data-sound-tab="noise"]')
        await sleep(150)
        const n = await p.evaluate(MENU)
        if (n.noises !== 5) c.fail('S', `${tag}: ${n.noises} noises (want 5)`)
        if (Math.abs(n.rect.h / CANVAS_MENU.h - 1) > 0.1) c.fail('S', `${tag}: on Noise the menu is ${Math.round(n.rect.h)} tall`)
        for (const x of await p.evaluate(CONTRAST, '[data-sound-menu]')) c.fail('S', `${tag} (Noise): ${x}`)
        if (look === ctx.looks[0]) c.note('S', `${tag}: ${Math.round(w)} × ${Math.round(h)}`)
        if (o.errors.length) c.fail('S', `${tag}: ${o.errors[0].slice(0, 160)}`)
        const a = await p.evaluate(() => window.__audio)
        if (a.contexts || a.media) c.fail('20', `${tag}: opening the Sound menu started sound (contexts ${a.contexts}, media ${a.media})`)
      } catch (e) {
        c.fail('S', `${tag}: threw ${e.message.split('\n')[0]}`)
      } finally {
        await o.close()
      }
    }
  }
  await oneSource(ctx, c, entry)
  await cueReaches(ctx, c, entry)
  await pointerCues(ctx, c, entry)
}

/** The station's `<audio>` and what the menu says is playing, in one read. */
function SOURCES_STATE() {
  const el = [...document.querySelectorAll('audio')].find((a) => !a.hasAttribute('data-clip'))
  const tab = (s) => document.querySelector(`[data-sound-tab="${s}"]`)
  return {
    radio: el ? !el.paused && !el.muted && el.volume > 0 : false,
    stations: [...document.querySelectorAll('[data-station][aria-pressed="true"]')].map((b) => b.dataset.station),
    noises: [...document.querySelectorAll('[data-noise][aria-pressed="true"]')].map((b) => b.dataset.noise),
    playingTabs: ['radio', 'noise'].filter((s) => tab(s)?.hasAttribute('data-playing')),
    shownTab: ['radio', 'noise'].find((s) => tab(s)?.getAttribute('aria-selected') === 'true') ?? null,
  }
}

/**
 * S, one source at a time (Aahil, 30 Nov: "there is no option to only run either radio or noise"):
 * a noise picked while a station plays stops the station, a station picked while a noise plays
 * fades the noise out, and the segmented row marks the one playing and opens on it. The stubbed
 * stations are silence, so whatever the speakers carry is the noise.
 */
async function oneSource(ctx, c, entry) {
  const tag = `${entry.path} @1440 one source`
  const o = await openPage(ctx, entry.path, { width: 1440, init: [instrument] })
  const p = o.page
  try {
    await stubStations(ctx, o.context)
    await openMenu(p)
    await p.click('[data-station="lofi"]')
    await p.waitForFunction(() => document.querySelector('[data-station="lofi"]')?.hasAttribute('data-live'), null, { timeout: 8000 }).catch(() => {})
    const r0 = await p.evaluate(SOURCES_STATE)
    if (!r0.radio) c.fail('S', `${tag}: the stubbed station did not start`)
    if (r0.playingTabs.join() !== 'radio') c.fail('S', `${tag}: with a station playing the segmented row marks ${r0.playingTabs.join(' · ') || 'nothing'} (want Radio)`)
    // radio, then a noise: only the noise
    await p.click('[data-sound-tab="noise"]')
    await p.click('[data-noise="rain"]')
    await sleep(1200)
    const r1 = await p.evaluate(SOURCES_STATE)
    const n1 = await p.evaluate(() => window.__peak(800))
    if (r1.radio) c.fail('S', `${tag}: radio, then a noise: the station still plays under it`)
    if (r1.stations.length) c.fail('S', `${tag}: radio, then a noise: the menu still shows ${r1.stations.join()} playing`)
    if (r1.noises.join() !== 'rain') c.fail('S', `${tag}: radio, then a noise: the menu shows ${r1.noises.join() || 'no noise'} playing (want rain)`)
    if (n1.state === 'running' && !(n1.peak > 0)) c.fail('S', `${tag}: radio, then a noise: the noise is silent`)
    if (r1.playingTabs.join() !== 'noise') c.fail('S', `${tag}: with a noise playing the segmented row marks ${r1.playingTabs.join(' · ') || 'nothing'} (want Noise)`)
    const status1 = await p.evaluate(() => document.querySelector('[data-sound-status]')?.textContent.trim())
    // closed and opened again, the menu opens on what plays
    await p.click('[data-sound-tab="radio"]')
    await p.keyboard.press('Escape')
    await sleep(300)
    await openMenu(p)
    const r1b = await p.evaluate(SOURCES_STATE)
    if (r1b.shownTab !== 'noise') c.fail('S', `${tag}: with a noise playing the menu opens on ${r1b.shownTab} (want Noise)`)
    // a noise, then radio: only the radio, the noise faded out
    await p.click('[data-sound-tab="radio"]')
    await p.click('[data-station="chillhop"]')
    await p.waitForFunction(() => document.querySelector('[data-station="chillhop"]')?.hasAttribute('data-live'), null, { timeout: 8000 }).catch(() => {})
    await sleep(1400) // the noise's 0.8s fade, and the analyser's window
    const r2 = await p.evaluate(SOURCES_STATE)
    const n2 = await p.evaluate(() => window.__peak(800))
    if (!r2.radio) c.fail('S', `${tag}: a noise, then radio: the station did not play`)
    if (r2.noises.length) c.fail('S', `${tag}: a noise, then radio: the menu still shows ${r2.noises.join()} playing`)
    if (n2.peak > 0.0001) c.fail('S', `${tag}: a noise, then radio: the noise still sounds (peak ${n2.peak.toFixed(4)})`)
    if (r2.playingTabs.join() !== 'radio') c.fail('S', `${tag}: with the station back the segmented row marks ${r2.playingTabs.join(' · ') || 'nothing'} (want Radio)`)
    const status2 = await p.evaluate(() => document.querySelector('[data-sound-status]')?.textContent.trim())
    c.note('S', `one source: radio → rain "${status1}", rain → chillhop "${status2}", noise after ${n2.peak.toFixed(4)}`)
    if (o.errors.length) c.fail('S', `${tag}: ${o.errors[0].slice(0, 160)}`)
  } catch (e) {
    c.fail('S', `${tag}: threw ${e.message.split('\n')[0]}`)
  } finally {
    await o.close()
  }
}

/**
 * The floor a Lab cue must reach at the speakers, at the default levels (Interface 70, Master 80).
 * The desk's `open` reaches about 0.11 (−19 dBFS); a Lab cue at 0.04 (−28 dBFS), where they were
 * voiced until 30 Nov, was lost under a station ("interface sounds arent working"). 0.06 is
 * −24.4 dBFS.
 */
const CUE_FLOOR = 0.06

/**
 * S, the cues are heard: with Interface sounds on, a preview opened by a click (a device without
 * hover, where a click opens it) puts a cue through the interface cue bus that reaches the
 * speakers above `CUE_FLOOR`, metered on the audio thread. Nothing else plays, so the meter
 * carries the cue alone.
 */
async function cueReaches(ctx, c, entry) {
  const tag = `${entry.path} @1440 no hover, cue`
  const o = await openPage(ctx, entry.path, { width: 1440, init: [instrument], contextOptions: { hasTouch: true } })
  const p = o.page
  try {
    const hover = await p.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)
    if (hover) c.fail('S', `${tag}: the page still reports hover, so a click would not open a preview`)
    await openMenu(p)
    await p.click('[data-sound-ui]')
    await p.keyboard.press('Escape')
    await sleep(900)
    // the cue bus: what one cue's voices connect into
    await p.evaluate(() => {
      const A = window.__audio
      const from = A.connects.length
      document.dispatchEvent(new CustomEvent('lab:cue', { detail: { name: 'counter' } }))
      window.__cueTargets = new Set(A.connects.slice(from).map((x) => x.to).filter((t) => t instanceof AudioNode && !(t instanceof AudioDestinationNode)))
    })
    await sleep(900)
    const link = p.locator('main a[data-preview]').first()
    if (!(await link.count())) {
      c.fail('S', `${tag}: no preview link on the page`)
      return
    }
    await link.scrollIntoViewIfNeeded()
    await sleep(300)
    await p.evaluate(() => {
      window.__meter.reset()
      window.__mark = window.__audio.connects.length
    })
    await link.click()
    await sleep(700)
    const r = await p.evaluate(async () => ({
      peak: await window.__meter.read(),
      via: document.querySelector('[data-preview-window]')?.getAttribute('data-via') ?? null,
      throughBus: window.__audio.connects.slice(window.__mark).some((x) => window.__cueTargets.has(x.to)),
      state: window.__audio.ctxs[0]?.state ?? 'none',
    }))
    if (r.via !== 'click') c.fail('S', `${tag}: the click opened ${r.via ? `a preview by ${r.via}` : 'no preview'}`)
    if (!r.throughBus) c.fail('S', `${tag}: the click-opened preview put nothing through the interface cue bus`)
    if (r.peak < 0) c.fail('S', `${tag}: no meter on the AudioContext (${r.state})`)
    else if (!(r.peak >= CUE_FLOOR)) c.fail('S', `${tag}: the preview's cue reaches the speakers at ${r.peak.toFixed(4)} (${(20 * Math.log10(r.peak || 1e-9)).toFixed(1)} dBFS), under the ${CUE_FLOOR} floor`)
    c.note('S', `click-opened preview: cue peak ${r.peak.toFixed(4)} (${(20 * Math.log10(r.peak || 1e-9)).toFixed(1)} dBFS) at the speakers, via ${r.via}, ${r.state}`)
    if (o.errors.length) c.fail('S', `${tag}: ${o.errors[0].slice(0, 160)}`)
  } catch (e) {
    c.fail('S', `${tag}: threw ${e.message.split('\n')[0]}`)
  } finally {
    await o.close()
  }
}

const dB = (v) => `${(20 * Math.log10(Math.max(v, 1e-9))).toFixed(1)} dBFS`
/** Marks where the next measurement starts: the meter reset, the voices counted from here. */
const MARK = () => {
  window.__meter.reset()
  window.__oscMark = window.__audio.oscs.length
  return window.__oscMark
}
/** Bare ground beside the column, where a press lands on nothing a cue answers. */
const GROUND = [6, 460]

/**
 * Points on body links that are on one screen together, after bringing the first into view. The
 * pointer then moves between them without the page scrolling, which a hover rightly ignores.
 */
async function onScreenLinks(p) {
  const first = p.locator('main a[data-preview]').first()
  if (!(await first.count())) return []
  await first.evaluate((a) => a.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await sleep(800) // the page settles; the scroll-quiet window passes
  return p.evaluate(() =>
    [...document.querySelectorAll('main a[data-preview]')]
      .map((a) => a.getClientRects()[0])
      .filter((r) => r && r.width > 4 && r.top > 120 && r.bottom < innerHeight - 40)
      .map((r) => [r.left + Math.min(r.width / 2, 10), r.top + r.height / 2]),
  )
}

/**
 * S, the cues a reader meets with a mouse (Aahil, 1 Dec: "interface sounds dont work, i want sounds
 * on hover link clicks etc rn its silent"). Interface sounds are stored on and the Sound menu is
 * never opened on the page load, which is how a reader returns to the Lab:
 *
 *   - before any gesture, hovering a link makes no AudioContext;
 *   - (a) after one, hovering a body link plays the hover tick, ≥ `CUE_FLOOR` at the speakers;
 *   - (b) clicking a link plays the click, ≥ `CUE_FLOOR`, and nothing else;
 *   - a page turned from the chapter picker plays `turn` alone, never the click as well;
 *   - (c) at 390, a tap on a body link opens its sheet with `peek` alone: no hover tick, no click;
 *   - (d) with Mute on, hovering and clicking make no voice and the speakers stay silent.
 *
 * The meter is the audio thread's, on everything reaching the speakers; voices are told apart by
 * their pitch (`__voices`).
 */
async function pointerCues(ctx, c, entry) {
  const stored = [storage, { 'canvas.sound': 'on' }]
  {
    const tag = `${entry.path} @1440 mouse, menu unopened`
    const o = await openPage(ctx, entry.path, { width: 1440, init: [instrument, stored] })
    const p = o.page
    try {
      const at = await onScreenLinks(p)
      if (at.length < 3) {
        c.fail('S', `${tag}: fewer than three body links on one screen to hover (${at.length})`)
        return
      }
      await p.mouse.move(...at[0], { steps: 4 })
      await sleep(200)
      const early = await p.evaluate(() => window.__audio.contexts)
      if (early) c.fail('S', `${tag}: hovering before any gesture made an AudioContext`)
      // the first gesture, on bare ground
      await p.mouse.click(...GROUND)
      await sleep(150)
      // the first hover makes the context; the meter's module loads after it
      await p.mouse.move(...at[0], { steps: 4 })
      await sleep(700)
      await p.mouse.move(...GROUND)
      await sleep(400)
      // (a) a hover
      await p.evaluate(MARK)
      await p.mouse.move(...at[1], { steps: 4 })
      await sleep(450) // the tick, and under the 500ms a hover-opened preview waits
      const a = await p.evaluate(async () => ({ peak: await window.__meter.read(), v: window.__voices(window.__oscMark), ctx: window.__audio.ctxs[0]?.state ?? 'none' }))
      if (a.peak < 0) c.fail('S', `${tag}: no meter on the AudioContext (${a.ctx}): hovering never made one`)
      else if (!(a.peak >= CUE_FLOOR)) c.fail('S', `${tag}: hovering a body link reaches the speakers at ${a.peak.toFixed(4)} (${dB(a.peak)}), under the ${CUE_FLOOR} floor`)
      if (!a.v.hover) c.fail('S', `${tag}: hovering a body link played no hover tick (voices ${a.v.hz.join(', ') || 'none'})`)
      c.note('S', `hover on a body link: peak ${Math.max(a.peak, 0).toFixed(4)} (${dB(a.peak)}), voices ${a.v.hz.join(', ') || 'none'}`)
      // (b) a click on a link, the pointer already on it so the click is heard alone
      await p.mouse.move(...at[2], { steps: 4 })
      await sleep(250)
      await p.evaluate(MARK)
      await p.mouse.down()
      await p.mouse.up()
      await sleep(450)
      const b = await p.evaluate(async () => ({ peak: await window.__meter.read(), v: window.__voices(window.__oscMark) }))
      if (!(b.peak >= CUE_FLOOR)) c.fail('S', `${tag}: clicking a link reaches the speakers at ${b.peak.toFixed(4)} (${dB(b.peak)}), under the ${CUE_FLOOR} floor`)
      if (!b.v.click) c.fail('S', `${tag}: clicking a link played no click (voices ${b.v.hz.join(', ') || 'none'})`)
      if (b.v.hover || b.v.peek || b.v.turn) c.fail('S', `${tag}: clicking a link played more than the click (voices ${b.v.hz.join(', ')})`)
      c.note('S', `click on a link: peak ${Math.max(b.peak, 0).toFixed(4)} (${dB(b.peak)}), voices ${b.v.hz.join(', ') || 'none'}`)
      if (o.errors.length) c.fail('S', `${tag}: ${o.errors[0].slice(0, 160)}`)
    } catch (e) {
      c.fail('S', `${tag}: threw ${e.message.split('\n')[0]}`)
    } finally {
      await o.close()
    }
  }
  // the chapter picker: one press, one cue
  {
    const tag = `${entry.path} @1440 picker`
    const o = await openPage(ctx, entry.path, { width: 1440, init: [instrument, stored] })
    const p = o.page
    try {
      const summary = p.locator('[data-picker] > summary').first()
      if (!(await summary.count())) c.note('S', `${tag}: no chapter picker on the page`)
      else {
        await summary.click()
        await sleep(400)
        const ch = p.locator('[data-picker-panel] .lab-chapters a[href]').first()
        await ch.hover()
        await sleep(250)
        await p.evaluate(MARK)
        await p.mouse.down()
        await p.mouse.up()
        await sleep(450)
        const t = await p.evaluate(async () => ({ peak: await window.__meter.read(), v: window.__voices(window.__oscMark) }))
        if (!t.v.turn) c.fail('S', `${tag}: turning a page from the picker played no turn (voices ${t.v.hz.join(', ') || 'none'})`)
        if (t.v.click) c.fail('S', `${tag}: turning a page from the picker played the click as well as turn (voices ${t.v.hz.join(', ')})`)
        c.note('S', `turn from the picker: peak ${Math.max(t.peak, 0).toFixed(4)} (${dB(t.peak)}), voices ${t.v.hz.join(', ') || 'none'}`)
      }
      if (o.errors.length) c.fail('S', `${tag}: ${o.errors[0].slice(0, 160)}`)
    } catch (e) {
      c.fail('S', `${tag}: threw ${e.message.split('\n')[0]}`)
    } finally {
      await o.close()
    }
  }
  // (c) a tap at 390: the sheet's peek, never a hover tick, never a second cue
  {
    const tag = `${entry.path} @390 tap`
    const o = await openPage(ctx, entry.path, { width: 390, init: [instrument, stored] })
    const p = o.page
    try {
      await p.touchscreen.tap(...GROUND)
      await sleep(150)
      const link = p.locator('main a[data-preview]').first()
      await link.scrollIntoViewIfNeeded()
      await sleep(300)
      const from = await p.evaluate(() => window.__audio.oscs.length)
      await link.tap()
      await sleep(600)
      const v = await p.evaluate((f) => window.__voices(f), from)
      const via = await p.evaluate(() => document.querySelector('[data-preview-window]')?.getAttribute('data-via') ?? null)
      if (v.hover) c.fail('S', `${tag}: a tap played the hover tick (voices ${v.hz.join(', ')})`)
      if (via === 'tap' && !v.peek) c.fail('S', `${tag}: the tapped sheet opened without its peek (voices ${v.hz.join(', ') || 'none'})`)
      if (via === 'tap' && v.click) c.fail('S', `${tag}: the tapped sheet played the click as well as peek (voices ${v.hz.join(', ')})`)
      if (via !== 'tap') c.fail('S', `${tag}: the tap opened ${via ? `a preview by ${via}` : 'no sheet'}`)
      c.note('S', `tap at 390: voices ${v.hz.join(', ') || 'none'}, sheet by ${via}`)
      if (o.errors.length) c.fail('S', `${tag}: ${o.errors[0].slice(0, 160)}`)
    } catch (e) {
      c.fail('S', `${tag}: threw ${e.message.split('\n')[0]}`)
    } finally {
      await o.close()
    }
  }
  // (d) Mute: nothing
  {
    const tag = `${entry.path} @1440 muted`
    const o = await openPage(ctx, entry.path, { width: 1440, init: [instrument, stored] })
    const p = o.page
    try {
      await openMenu(p)
      await p.click('[data-sound-mute]')
      await p.keyboard.press('Escape')
      await sleep(700)
      const at = await onScreenLinks(p)
      await p.mouse.move(...GROUND)
      await sleep(200)
      const from = await p.evaluate(() => {
        window.__meter.reset()
        return window.__audio.oscs.length
      })
      await p.mouse.move(...at[0], { steps: 4 })
      await sleep(200)
      await p.mouse.move(...at[1], { steps: 4 })
      await sleep(200)
      await p.mouse.down()
      await p.mouse.up()
      await sleep(500)
      const m = await p.evaluate(async (f) => ({ peak: await window.__meter.read(), v: window.__voices(f) }), from)
      if (m.v.n) c.fail('S', `${tag}: hovering and clicking with Mute on made ${m.v.n} voices (${m.v.hz.join(', ')})`)
      if (m.peak > 0.0001) c.fail('S', `${tag}: with Mute on the speakers carried ${m.peak.toFixed(4)}`)
      c.note('S', `muted: ${m.v.n} voices, peak ${Math.max(m.peak, 0).toFixed(4)}`)
      if (o.errors.length) c.fail('S', `${tag}: ${o.errors[0].slice(0, 160)}`)
    } catch (e) {
      c.fail('S', `${tag}: threw ${e.message.split('\n')[0]}`)
    } finally {
      await o.close()
    }
  }
}

async function rule20and23(ctx, info, c) {
  // 20: on every route, nothing on load
  const routes = info.routes
  await pool(routes, 3, async (r) => {
    const tag = `${r.path} @1440`
    const o = await openPage(ctx, r.path, { width: 1440, init: [instrument] })
    try {
      const a = await o.page.evaluate(() => ({ contexts: window.__audio.contexts, media: window.__audio.media, els: document.querySelectorAll('audio, video').length, menu: !!document.querySelector('[data-sound-menu]') }))
      if (a.contexts || a.media || a.els) c.fail('20', `${tag}: sound on load (contexts ${a.contexts}, media ${a.media}, elements ${a.els})`)
      if (a.menu) c.fail('23', `${tag}: the Sound menu is open on arrival`)
    } finally {
      await o.close()
    }
  })
  c.note('20', `${routes.length} routes loaded silent`)

  // 23: a stored "on" for everything, then a first gesture: still nothing
  {
    const r = routes.find((x) => x.kind === 'entry') ?? routes[0]
    const tag = `${r.path} stored on`
    const o = await openPage(ctx, r.path, { width: 1440, init: [instrument, [storage, { 'canvas.sound': 'on', 'canvas.ambience': 'on', 'canvas.station': 'chillhop' }]] })
    try {
      const p = o.page
      await stubStations(ctx, o.context)
      await p.mouse.click(8, 600)
      await p.keyboard.press('ArrowDown')
      await sleep(600)
      const a = await p.evaluate(() => ({ contexts: window.__audio.contexts, media: window.__audio.media, els: document.querySelectorAll('audio').length }))
      if (a.contexts || a.media || a.els) c.fail('23', `${tag}: a first gesture resumed it (contexts ${a.contexts}, media ${a.media})`)
      // the stored station is the one shown, without playing
      await openMenu(p)
      const shown = await p.evaluate(() => ({ sel: document.querySelector('[data-station][data-selected]')?.dataset.station, on: document.querySelector('[data-sound-ambience]')?.getAttribute('aria-checked') }))
      if (shown.sel !== 'chillhop') c.fail('23', `${tag}: the stored station is not the one shown (${shown.sel})`)
      if (shown.on !== 'false') c.fail('23', `${tag}: Ambience reads on before anything plays`)
    } finally {
      await o.close()
    }
  }

  // 20: cue peaks, and hover plays nothing
  {
    const r = routes.find((x) => x.kind === 'entry') ?? routes[0]
    const tag = `${r.path} cues`
    const o = await openPage(ctx, r.path, { width: 1440, init: [instrument] })
    const gone = missing(o.page)
    try {
      const p = o.page
      await openMenu(p)
      await p.click('[data-sound-ui]')
      await p.keyboard.press('Escape')
      await sleep(900)
      const peaks = await p.evaluate(async () => {
        const A = window.__audio
        const out = {}
        const fire = (name) => (name === 'peek' ? document.dispatchEvent(new CustomEvent('lab:preview-open', { detail: { via: 'click' } })) : document.dispatchEvent(new CustomEvent('lab:cue', { detail: { name } })))
        for (const name of ['peek', 'turn', 'counter', 'deal']) {
          const from = A.gains.length
          fire(name)
          await new Promise((res) => setTimeout(res, 60))
          // the voices made for this cue; their peaks summed, as if they all landed at once
          const made = A.gains.slice(from)
          out[name] = { n: made.length, sum: made.reduce((s, g) => s + g.max, 0) }
          await new Promise((res) => setTimeout(res, 400))
        }
        const from = A.gains.length
        document.dispatchEvent(new CustomEvent('lab:preview-open', { detail: { via: 'hover' } }))
        await new Promise((res) => setTimeout(res, 100))
        out.hover = { n: A.gains.length - from, sum: 0 }
        return out
      })
      for (const [k, v] of Object.entries(peaks)) {
        if (k === 'hover') {
          if (v.n) c.fail('20', `${tag}: a preview opened by hover played a cue`)
          continue
        }
        if (!(v.n > 0)) c.fail('20', `${tag}: the ${k} cue made no sound`)
        else if (!(v.sum <= 0.08)) c.fail('20', `${tag}: the ${k} cue peaks at ${v.sum.toFixed(3)} (≤ 0.08)`)
        c.note('20', `${k}: ${v.n} voices, peak ≤ ${v.sum.toFixed(3)}`)
      }
      // hovering everything that can be hovered: the hover tick and nothing else (Aahil, 1 Dec)
      const before = await p.evaluate(() => window.__audio.oscs.length)
      const targets = await p.evaluate(() =>
        [...document.querySelectorAll('header[data-bar] a, header[data-bar] button, main a, [data-rail] a')]
          .slice(0, 40)
          .map((el) => el.getBoundingClientRect())
          .filter((b) => b.width && b.top > 0 && b.bottom < innerHeight)
          .map((b) => [b.left + b.width / 2, b.top + b.height / 2]),
      )
      for (const [x, y] of targets) await p.mouse.move(x, y, { steps: 2 })
      await sleep(300)
      const swept = await p.evaluate((f) => window.__voices(f), before)
      const others = swept.hz.filter((f) => f < 400 || f > 470)
      if (others.length) c.fail('20', `${tag}: hovering ${targets.length} controls played more than the hover tick (${others.join(', ')} Hz)`)
      if (!swept.hover) c.fail('20', `${tag}: hovering ${targets.length} controls played no hover tick`)
      if (swept.n > targets.length) c.fail('20', `${tag}: hovering ${targets.length} controls made ${swept.n} ticks, more than one each`)
      c.note('20', `hovering ${targets.length} controls: ${swept.n} ticks`)
      // hovering a link prefetches its page; a page another PR has yet to build answers 404, which
      // is that route's business (rule 21 and the route list), not a sound
      const prefetch404 = gone.filter((g) => /^404 \/lab\//.test(g))
      const errors = o.errors.filter((e) => !(prefetch404.length && /status of 404/.test(e)))
      if (prefetch404.length) c.note('20', `${tag}: hover prefetches answered ${prefetch404.join(', ')}`)
      if (errors.length) c.fail('20', `${tag}: ${errors[0].slice(0, 160)}${gone.length ? ` (${gone.join(', ')})` : ''}`)
    } finally {
      await o.close()
    }
  }
}

async function rule24(ctx, info, c, entry) {
  for (const width of ctx.widths.map((w) => w.width)) {
    const tag = `${entry.path} @${width}`
    const o = await openPage(ctx, entry.path, { width, init: [instrument] })
    const p = o.page
    const phone = width < 768
    try {
      await stubStations(ctx, o.context)
      const isOpen = () => p.evaluate(() => !!document.querySelector('[data-sound-menu]'))
      await openMenu(p)
      if (!(await isOpen())) {
        c.fail('24', `${tag}: the menu did not open`)
        continue
      }
      if (width >= 1200) {
        const col = await p.evaluate(COLUMN)
        const m = (await p.evaluate(MENU)).rect
        if (col && m.l < col.r && m.r > col.l) c.fail('24', `${tag}: the open menu covers the reading column (menu ${Math.round(m.l)}–${Math.round(m.r)}, column ${Math.round(col.l)}–${Math.round(col.r)})`)
      }
      if (!phone) {
        await p.click('[data-station="lofi"]')
        await sleep(200)
        if (!(await isOpen())) c.fail('24', `${tag}: a pick closed the menu on a desktop`)
        await p.mouse.click(10, (await p.evaluate(() => innerHeight)) - 10)
        await sleep(300)
        if (await isOpen()) c.fail('24', `${tag}: a press outside did not close the menu`)
        await openMenu(p)
        await p.keyboard.press('Escape')
        await sleep(300)
        if (await isOpen()) c.fail('24', `${tag}: Esc did not close the menu`)
        if (!(await p.evaluate(() => document.activeElement?.matches('button[data-sound]')))) c.fail('24', `${tag}: Esc did not return focus to the Sound button`)
      } else {
        const steps = [
          ['a pick', () => p.locator('[data-station="chillhop"]').tap()],
          ['a scroll', () => p.evaluate(() => scrollBy(0, 240))],
          ['Esc', () => p.keyboard.press('Escape')],
          ['a tap outside', () => p.touchscreen.tap(30, 780)],
        ]
        await p.keyboard.press('Escape')
        await sleep(250)
        for (const [what, act] of steps) {
          await p.evaluate(() => scrollTo(0, 0))
          await sleep(200)
          await p.locator('button[data-sound]').tap()
          await sleep(300)
          if (!(await isOpen())) {
            c.fail('24', `${tag}: the menu did not open before ${what}`)
            continue
          }
          await act()
          await sleep(400)
          if (await isOpen()) c.fail('24', `${tag}: the menu stayed open after ${what}`)
        }
      }
      if (o.errors.length) c.fail('24', `${tag}: ${o.errors[0].slice(0, 160)}`)
    } catch (e) {
      c.fail('24', `${tag}: threw ${e.message.split('\n')[0]}`)
    } finally {
      await o.close()
    }
  }
}

/** Three soft navigations from wherever the page is: the bar's Lab link, a row on the home, the bar's again. */
async function hop3(p, c, tag) {
  const hops = [
    ['the bar\'s Lab link', 'header[data-bar] a[href="/lab"]'],
    ['a row on the home', 'main a[href^="/lab/"]'],
    ['the bar\'s Lab link', 'header[data-bar] a[href="/lab"]'],
  ]
  let last = new URL(p.url()).pathname
  for (const [what, sel] of hops) {
    const link = p.locator(sel).first()
    if (!(await link.count())) {
      c.fail('25', `${tag}: no ${what} (${sel}) to navigate by`)
      return
    }
    await link.click()
    await p.waitForFunction((from) => location.pathname !== from, last, { timeout: 8000 }).catch(() => {})
    await sleep(500)
    last = new URL(p.url()).pathname
  }
}

/** The station's element, the AudioContext and what reaches the speakers, after navigating. */
async function AFTER_HOPS() {
  const el = [...document.querySelectorAll('audio')].find((a) => !a.hasAttribute('data-clip'))
  const { peak, state } = await window.__peak(1200)
  return {
    soft: window.__marker === 1,
    same: el === window.__el,
    playing: el ? !el.paused : false,
    ctx: window.__audio.ctxs[0] === window.__ctx,
    contexts: window.__audio.contexts,
    peak,
    state,
    path: location.pathname,
  }
}

/**
 * 25: whichever source plays survives three soft navigations. Radio and noise take turns (rule S,
 * one source), so each goes round on its own: the station, the same `<audio>` still playing; then
 * a noise in its place, the same AudioContext, one of it, still sounding.
 */
async function rule25(ctx, info, c, entry) {
  const tag = `${entry.path} @1440`
  const o = await openPage(ctx, entry.path, { width: 1440, init: [instrument] })
  const p = o.page
  try {
    await stubStations(ctx, o.context)
    await openMenu(p)
    await p.click('[data-station="lofi"]')
    await p.waitForFunction(() => document.querySelector('[data-station="lofi"]')?.hasAttribute('data-live'), null, { timeout: 8000 }).catch(() => {})
    await p.keyboard.press('Escape')
    await sleep(600)
    const start = await p.evaluate(() => {
      window.__marker = 1
      window.__el = [...document.querySelectorAll('audio')].find((a) => !a.hasAttribute('data-clip'))
      return { el: !!window.__el, playing: window.__el ? !window.__el.paused : false }
    })
    if (!start.el || !start.playing) c.fail('25', `${tag}: the stubbed station did not start (element ${start.el}, playing ${start.playing})`)
    const path0 = new URL(p.url()).pathname
    // the station, round three pages
    await hop3(p, c, `${tag} station`)
    const s = await p.evaluate(AFTER_HOPS)
    if (!s.soft) c.fail('25', `${tag}: a navigation reloaded the page`)
    if (!s.same || !s.playing) c.fail('25', `${tag}: the station did not survive three soft navigations (same <audio> ${s.same}, playing ${s.playing})`)
    await openMenu(p)
    const lofi = await p.evaluate(() => document.querySelector('[data-station="lofi"]')?.getAttribute('aria-pressed'))
    if (lofi !== 'true') c.fail('25', `${tag}: the menu no longer shows the station playing after navigating`)
    // then a noise in its place, round three more
    await p.click('[data-sound-tab="noise"]')
    await p.click('[data-noise="rain"]')
    await p.keyboard.press('Escape')
    await sleep(1200)
    await p.evaluate(() => {
      window.__ctx = window.__audio.ctxs[0]
    })
    await hop3(p, c, `${tag} noise`)
    const n = await p.evaluate(AFTER_HOPS)
    if (!n.soft) c.fail('25', `${tag}: a navigation reloaded the page`)
    if (n.playing) c.fail('25', `${tag}: the station came back with the noise`)
    if (!n.ctx || n.contexts !== 1) c.fail('25', `${tag}: the AudioContext changed (${n.contexts} made)`)
    if (n.state === 'running' && !(n.peak > 0)) c.fail('25', `${tag}: the noise went silent after navigating`)
    await openMenu(p)
    await p.click('[data-sound-tab="noise"]')
    const rain = await p.evaluate(() => document.querySelector('[data-noise="rain"]')?.getAttribute('aria-pressed'))
    if (rain !== 'true') c.fail('25', `${tag}: the menu no longer shows the noise playing after navigating`)
    c.note('25', `${path0} → ${s.path} → ${n.path}, three soft navigations each; noise peak ${n.peak.toFixed(3)} (${n.state})`)
    // Mute silences it, the station's element with it, and unmutes back
    await p.click('[data-sound-mute]')
    const muted = await p.evaluate(() => {
      const el = [...document.querySelectorAll('audio')].find((a) => !a.hasAttribute('data-clip'))
      return { el: el ? el.muted : null }
    })
    await sleep(200) // the analyser's window still holds the last 40ms before Mute
    const mp = await p.evaluate(() => window.__peak(600))
    if (muted.el !== true || mp.peak > 0.0001) c.fail('25', `${tag}: Mute left something audible (element muted ${muted.el}, peak ${mp.peak.toFixed(4)})`)
    await p.click('[data-sound-mute]')
    if (o.errors.length) c.fail('25', `${tag}: ${o.errors[0].slice(0, 160)}`)
  } catch (e) {
    c.fail('25', `${tag}: threw ${e.message.split('\n')[0]}`)
  } finally {
    await o.close()
  }
}

async function rule26(ctx, info, c, entry) {
  const tag = `${entry.path} @1440`
  const o = await openPage(ctx, entry.path, { width: 1440, init: [instrument] })
  const p = o.page
  try {
    await openMenu(p)
    // the cue bus, from one cue
    await p.click('[data-sound-ui]')
    await sleep(300)
    const cueBus = await p.evaluate(() => {
      const A = window.__audio
      const from = A.connects.length
      document.dispatchEvent(new CustomEvent('lab:cue', { detail: { name: 'counter' } }))
      window.__cueTargets = new Set(A.connects.slice(from).map((x) => x.to).filter((t) => !(t instanceof AudioDestinationNode)))
      return window.__cueTargets.size
    })
    if (!cueBus) c.fail('26', `${tag}: could not find the interface cue bus`)
    await p.click('[data-sound-ui]')
    await sleep(600)
    // full level
    await p.click('button[aria-controls="lab-mix-detail"]')
    await p.locator('input[type="range"]').first().fill('100')
    await p.locator('#lab-mix-detail input[type="range"]').nth(1).fill('100')
    await p.click('[data-sound-tab="noise"]')
    const ids = await p.evaluate(() => [...document.querySelectorAll('[data-noise]')].map((b) => b.dataset.noise))
    if (ids.length !== 5) c.fail('26', `${tag}: ${ids.length} noises (want 5)`)
    for (const id of ids) {
      await p.evaluate(() => {
        window.__mark = { c: window.__audio.connects.length, r: window.__audio.ramps.length }
      })
      await p.click(`[data-noise="${id}"]`)
      await sleep(900)
      const r = await p.evaluate(async () => {
        const A = window.__audio
        const conns = A.connects.slice(window.__mark.c)
        const cueHit = conns.some((x) => window.__cueTargets.has(x.to) || window.__cueTargets.has(x.from))
        const fadeIn = A.ramps.slice(window.__mark.r).filter((x) => x.v >= 0.99)
        const { peak, state } = await window.__peak(2200)
        const limiters = A.comps.filter((n) => n.threshold.value === -12 && n.ratio.value === 8)
        const through = limiters.some((n) => A.connects.some((x) => x.to === n))
        return { cueHit, fade: fadeIn.length ? Math.min(...fadeIn.map((x) => x.dt)) : null, peak, state, limiters: limiters.length, through }
      })
      if (r.cueHit) c.fail('26', `${tag}: ${id} is routed through the interface cue bus`)
      if (!(r.fade >= 0.5)) c.fail('26', `${tag}: ${id} fades in over ${r.fade}s (≥ 0.5)`)
      if (r.peak > 0.25) c.fail('26', `${tag}: ${id} peaks at ${r.peak.toFixed(3)} at full level (≤ 0.25)`)
      if (r.state === 'running' && !(r.peak > 0)) c.fail('26', `${tag}: ${id} made no sound`)
      if (r.limiters !== 1 || !r.through) c.fail('26', `${tag}: ${r.limiters} limiters at −12 dB, 8:1 (want one, on the noise's path)`)
      c.note('26', `${id}: peak ${r.peak.toFixed(3)}, fade in ${r.fade?.toFixed(2)}s (${r.state})`)
      // stopping fades out too
      await p.evaluate(() => {
        window.__mark = { c: window.__audio.connects.length, r: window.__audio.ramps.length }
      })
      await p.click(`[data-noise="${id}"]`)
      const out = await p.evaluate(() => window.__audio.ramps.slice(window.__mark.r).filter((x) => x.v === 0))
      if (!out.length || Math.min(...out.map((x) => x.dt)) < 0.5) c.fail('26', `${tag}: ${id} stops without a fade of ≥ 0.5s`)
      await sleep(1000)
    }
    if (o.errors.length) c.fail('26', `${tag}: ${o.errors[0].slice(0, 160)}`)
  } catch (e) {
    c.fail('26', `${tag}: threw ${e.message.split('\n')[0]}`)
  } finally {
    await o.close()
  }
}

// ---------------------------------------------------------------------------------------------

const cache = new WeakMap()
function runAll(ctx) {
  if (!cache.has(ctx)) cache.set(ctx, runSound(ctx))
  return cache.get(ctx)
}

async function runSound(ctx) {
  const info = await builtRoutes(ctx)
  const c = collector(IDS)
  if (info.notBuilt) return { info, c }
  const entry = fifthChapter(info.entries) ?? info.entries[0]
  const steps = [
    ['N', () => ruleN(ctx, info, c)],
    ['S', () => ruleS(ctx, info, c, entry)],
    ['20', () => rule20and23(ctx, info, c)],
    ['24', () => rule24(ctx, info, c, entry)],
    ['25', () => rule25(ctx, info, c, entry)],
    ['26', () => rule26(ctx, info, c, entry)],
  ]
  for (const [id, step] of steps) {
    try {
      await step()
    } catch (e) {
      c.fail(id, `threw ${e.stack || e.message}`)
    }
  }
  return { info, c }
}

const rule = (id, title, more = []) => ({
  id,
  title,
  needs: ['server', 'browser', ...more],
  async run(ctx) {
    const { info, c } = await runAll(ctx)
    if (info.notBuilt) return { notBuilt: info.notBuilt }
    return c.result(id)
  },
})

const rules = [
  rule('20', 'No AudioContext and no media on load; the Lab\'s cues peak ≤ 0.08; a hover plays the hover tick alone, a hover-opened preview no peek'),
  rule('N', 'The name: आहिल · اءحل, no button; no key, no egg, routes 404; with the fixture\'s 13 sealed clips, 10 presses find it (nothing shows before, as with no key) and only then fetch the manifest, 1–11 play in order through one <audio> with noindex headers, the blow leaves one control, Escape and Back restore, the finale ends on a whole /lab; Mute says so; reduced motion fades', ['fixture']),
  rule('S', 'The Sound menu is the canvas\'s 292 × 393 (±10%), reflows nothing, keeps the frame; the canvas\'s own menu unchanged; radio or noise, one at a time; a click-opened preview\'s cue is heard (≥ 0.06 at the speakers); with the menu unopened, a hover and a link click are heard (≥ 0.06), a picker turn plays turn alone, a tap at 390 no hover tick, Mute nothing'),
  rule('23', 'A stored "on" never resumes, not even on the first gesture'),
  rule('24', 'The menu never covers the column beside the rail; closes outside, and on a phone on a pick, a scroll, Esc and a tap outside'),
  rule('25', 'A station, then a noise in its place, each survive three soft navigations: the same <audio>, the same AudioContext'),
  rule('26', 'Noise: peaks ≤ 0.25, a limiter (−12 dB, 8:1), fades ≥ 0.5s, never through the cue bus'),
]
export default rules
