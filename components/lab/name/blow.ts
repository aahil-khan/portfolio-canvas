/**
 * The finale of the name egg (Aahil, 28 Nov, night): while he blows into the mic on the blow
 * clip, the page is blown away from his name, leaving one small play button where the name was.
 * That button plays the finale, and when it ends the site loads `/lab` afresh, whole again.
 *
 * - Snapshots first: every visible block's box is measured once, before anything moves. Then each
 *   flies on WAAPI transforms and opacity only, so the layout never reflows and the compositor
 *   does the frames, which keeps it smooth on a phone. No `backdrop-filter` anywhere.
 * - The force is his breath: the clip's envelope (measured into the manifest by `npm run egg`)
 *   drives a small simulation, run ahead of time, so a block nearer the name lets go first and a
 *   stronger gust throws harder. The animations are pinned to the clip's own clock.
 * - Under reduced motion nothing flies: the page fades out over the blow, following the breath.
 * - Escape or the browser's Back, at any point, puts the page back as it was, no reload, the egg
 *   still found.
 *
 * Loaded on demand with `./egg`, after the tenth press, never on a page's first load.
 */
import { clipAllowed, clipTime, playClip, stopClip } from '@/lib/audio'
import { captionAt, levelAt, type EggClientClip } from '@/lib/lab/egg/manifest'

export interface BlowLabels {
  /** The lone button's name. */
  play: string
  /** "{n} / {total}". */
  count: string
  muted: string
}

export interface BlowRun {
  /** The blow clip has started sounding: pin the animations to its clock. */
  start(): void
  /** The blow clip stopped (ended, failed or was cut off). */
  ended(): void
  /** Puts the page back, as Escape does. */
  restore(): void
}

interface Options {
  clip: EggClientClip
  finale: EggClientClip
  /** The finale's place in the list, from 0, and the list's length, for "13 / 13". */
  finaleIndex: number
  total: number
  /** The name's box on screen, where the gust comes from and the button lands. */
  origin: DOMRect
  reduced: boolean
  labels: BlowLabels
  /** The page is whole again after Escape or Back; the egg is still found. */
  onRestore(): void
  /** The finale ended: the site is about to go to /lab. */
  onFinale(): void
}

/** At most this many blocks fly; the rest of what is visible fades with its container. */
const MAX_PIECES = 90
/** Keyframes a second in each block's flight. */
const FPS = 24
const SIM_DT = 1 / 120
/** px/s² at full level for a block of unit mass at the name. */
const PUSH = 6000

/** A loud clip's caption shakes a little with the level: at most 1.5px, never under reduced motion. */
export function shake(el: HTMLElement, level: number): void {
  const a = 1.5 * level
  el.style.translate = a < 0.15 ? '' : `${((Math.random() - 0.5) * 2 * a).toFixed(2)}px ${((Math.random() - 0.5) * 2 * a).toFixed(2)}px`
}

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))

/** A small seeded random, so a run is the same each time for the same page. */
function rng(seed: number) {
  // mixed and warmed up: neighbouring seeds would otherwise start out alike, and blocks side by
  // side would all turn the same way
  let s = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0 || 1
  for (let k = 0; k < 8; k++) {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
  }
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return ((s >>> 0) % 100000) / 100000
  }
}

interface Piece {
  el: HTMLElement
  rect: DOMRect
  base: string
}

const INLINE = /^(inline|inline-block|inline-flex|inline-grid|contents|none)$/
const hasBlocks = (el: Element) => [...el.children].some((c) => !INLINE.test(getComputedStyle(c).display))

/** What is on screen to blow away: blocks small enough to fly, and the large painted boxes around them. */
function collect(stage: HTMLElement, ground: string): { pieces: Piece[]; faders: HTMLElement[]; hidden: HTMLElement[] } {
  const vw = innerWidth
  const vh = innerHeight
  const keep = new Set<Element>()
  for (let a: Element | null = stage; a; a = a.parentElement) keep.add(a)
  const pieces: Piece[] = []
  const faders: HTMLElement[] = []
  const painted = (cs: CSSStyleDeclaration) =>
    (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== ground) || parseFloat(cs.borderTopWidth) > 0 || cs.boxShadow !== 'none' || cs.backgroundImage !== 'none'

  const walk = (el: Element) => {
    if (el === stage || !(el instanceof HTMLElement || el instanceof SVGElement)) return
    if (/^(SCRIPT|STYLE|LINK|META|TEMPLATE|NOSCRIPT|AUDIO)$/.test(el.tagName)) return
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return
    if (cs.display === 'contents') return void [...el.children].forEach(walk)
    const r = el.getBoundingClientRect()
    if (r.width * r.height === 0) return void [...el.children].forEach(walk)
    if (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) return
    // a block flies whole only when it is small: a title, a paragraph, a card. A wide strip (the
    // bar) or a large box is split into what it holds, and its own paint fades instead
    // A box of text alone (a paragraph, its name and links inline) is one block, whatever its size.
    const big = keep.has(el) || ((r.width * r.height > 0.12 * vw * vh || r.width > 0.6 * vw || r.height > 0.5 * vh) && hasBlocks(el))
    if (!big && cs.display !== 'inline' && el instanceof HTMLElement) {
      pieces.push({ el, rect: r, base: cs.transform === 'none' ? '' : cs.transform })
      return
    }
    if (!keep.has(el) && el instanceof HTMLElement && painted(cs)) faders.push(el)
    for (const c of el.children) walk(c)
  }
  for (const c of document.body.children) walk(c)
  if (pieces.length > MAX_PIECES) {
    pieces.sort((a, b) => b.rect.width * b.rect.height - a.rect.width * a.rect.height)
    for (const p of pieces.splice(MAX_PIECES)) faders.push(p.el)
  }
  return { pieces, faders, hidden: offscreen(pieces) }
}

/** What a flying block holds outside the screen (a skip link parked above the bar): it would swing into view. */
function offscreen(pieces: Piece[]): HTMLElement[] {
  const out: HTMLElement[] = []
  for (const p of pieces)
    for (const el of p.el.querySelectorAll<HTMLElement>('*')) {
      const r = el.getBoundingClientRect()
      if (r.width * r.height && (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth)) out.push(el)
    }
  return out
}

/** One block's flight over the whole clip, as keyframes, from the clip's envelope. */
function flight(p: Piece, i: number, o: { clip: EggClientClip; sx: number; sy: number; diag: number; total: number }): Keyframe[] {
  const { clip, sx, sy, diag, total } = o
  const rand = rng(i * 7919 + Math.round(p.rect.left * 31 + p.rect.top))
  const from = clip.blowFrom ?? 0
  const D = clip.duration
  const cx = p.rect.left + p.rect.width / 2
  const cy = p.rect.top + p.rect.height / 2
  let dx = cx - sx
  let dy = cy - sy
  const r = Math.hypot(dx, dy) || 1
  dx /= r
  dy /= r
  const near = 1 - Math.min(1, r / diag)
  const jitter = (rand() - 0.5) * 0.7
  const ux = dx * Math.cos(jitter) - dy * Math.sin(jitter)
  const uy = dx * Math.sin(jitter) + dy * Math.cos(jitter)
  const mass = Math.min(2.2, Math.max(0.6, Math.sqrt(p.rect.width * p.rect.height) / 180))
  const spin = (rand() < 0.5 ? -1 : 1) * (0.5 + rand()) / Math.sqrt(mass)
  // the far side of the page holds on for most of the breath, so his last gust still has work to do
  const threshold = total * (0.02 + 0.78 * (1 - near) ** 1.3) * (0.85 + 0.25 * rand())
  const seed = rand() * 6.28
  const frames: Keyframe[] = []
  let x = 0
  let y = 0
  let vx = 0
  let vy = 0
  let rot = 0
  let w = 0
  let energy = 0
  let released = false
  let next = 0
  for (let t = 0; t <= D + 1e-9; t += SIM_DT) {
    const lv = levelAt(clip, t)
    let ox = 0
    let oy = 0
    if (t < from) {
      // the inhale: everything leans a few pixels toward the name, as if drawn in
      ox = -ux * 4 * near * lv
      oy = -uy * 4 * near * lv
    } else {
      energy += lv * SIM_DT
      if (!released && energy >= threshold) released = true
      if (released) {
        const a = (PUSH * lv * (0.7 + 0.6 * near)) / mass
        vx += ux * a * SIM_DT
        vy += (uy * a - 0.25 * a) * SIM_DT
        vx *= 1 - 1.1 * SIM_DT
        vy *= 1 - 1.1 * SIM_DT
        x += vx * SIM_DT
        y += vy * SIM_DT
        w = Math.max(-420, Math.min(420, w + spin * a * 0.05 * SIM_DT))
        rot += w * SIM_DT
      } else {
        // not let go yet: it rattles with the gust
        ox = Math.sin(t * 46 + seed) * 1.6 * lv
        oy = Math.cos(t * 39 + seed) * 1.2 * lv
      }
    }
    if (t >= next - 1e-9) {
      next += 1 / FPS
      const travelled = Math.hypot(x, y)
      let op = 1 - Math.min(1, Math.max(0, (travelled - 30) / (0.45 * diag)))
      const tail = D - t
      if (tail < 0.35) op *= Math.max(0, tail / 0.35)
      frames.push({
        offset: Math.min(1, t / D),
        transform: `translate(${(x + ox).toFixed(1)}px, ${(y + oy).toFixed(1)}px) rotate(${rot.toFixed(1)}deg) ${p.base}`.trim(),
        opacity: Number(op.toFixed(3)),
      })
    }
  }
  const last = frames[frames.length - 1]
  if (last.offset !== 1) frames.push({ ...last, offset: 1, opacity: 0 })
  else last.opacity = 0
  return frames
}

/** The breath's share so far, 0–1, over the blow: how far the page has faded under reduced motion. */
function fadeFrames(clip: EggClientClip): Keyframe[] {
  const from = clip.blowFrom ?? 0
  const D = clip.duration
  const steps = Math.ceil((D - from) * FPS)
  const energy: number[] = []
  let e = 0
  for (let k = 0; k <= steps; k++) {
    energy.push(e)
    e += levelAt(clip, from + k / FPS) / FPS
  }
  const total = e || 1
  return [{ offset: 0, opacity: 1 }, ...energy.map((v, k) => ({ offset: Math.min(1, (from + k / FPS) / D), opacity: Number((1 - v / total).toFixed(3)) })), { offset: 1, opacity: 0 }]
}

export function prepareBlow(o: Options): BlowRun {
  const root = document.querySelector<HTMLElement>('[data-lab]') ?? document.body
  const stage = document.createElement('div')
  stage.className = 'lab-egg-stage'
  stage.dataset.eggStage = ''
  stage.setAttribute('data-lenis-prevent', '')
  stage.innerHTML = '<div class="lab-egg-ground" data-egg-ground></div>'
  root.appendChild(stage)
  const ground = getComputedStyle(stage.firstElementChild as HTMLElement).backgroundColor

  const { pieces, faders, hidden } = collect(stage, ground)
  const sx = o.origin.left + o.origin.width / 2
  const sy = o.origin.top + o.origin.height / 2
  stage.dataset.origin = `${Math.round(sx)},${Math.round(sy)}`
  const diag = Math.hypot(innerWidth, innerHeight)
  const D = o.clip.duration
  const from = o.clip.blowFrom ?? 0
  let total = 0
  for (let t = from; t < D; t += SIM_DT) total += levelAt(o.clip, t) * SIM_DT

  const animations: Animation[] = []
  const timing: KeyframeAnimationOptions = { duration: D * 1000, easing: 'linear', fill: 'forwards' }
  if (o.reduced) {
    const fade = fadeFrames(o.clip)
    for (const c of root.children) if (c !== stage && c instanceof HTMLElement) animations.push(c.animate(fade, timing))
  } else {
    pieces.forEach((p, i) => animations.push(p.el.animate(flight(p, i, { clip: o.clip, sx, sy, diag, total }), timing)))
    // large painted boxes go in the blow's last third, once what they hold has flown
    const late = Math.min(0.99, (from + 0.66 * (D - from)) / D)
    for (const f of faders) animations.push(f.animate([{ opacity: 1 }, { opacity: 1, offset: late }, { opacity: 0 }], timing))
    for (const h of hidden) animations.push(h.animate([{ opacity: 0 }, { opacity: 0 }], timing))
  }
  for (const a of animations) a.pause()

  let state: 'armed' | 'blowing' | 'lone' | 'finale' | 'done' = 'armed'
  let raf = 0
  let button: HTMLButtonElement | null = null
  let caption: HTMLElement | null = null
  const lenis = (window as { __lenis?: { stop(): void; start(): void } }).__lenis
  lenis?.stop()

  // the page cannot scroll or be clicked under the stage
  const block = (e: Event) => e.preventDefault()
  const SCROLL_KEYS = new Set([' ', 'PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp'])
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      restore(true)
    } else if (SCROLL_KEYS.has(e.key) && e.target !== button) e.preventDefault()
  }
  stage.addEventListener('wheel', block, { passive: false })
  stage.addEventListener('touchmove', block, { passive: false })
  document.addEventListener('keydown', onKey, true)
  // Back undoes it, without leaving the page
  history.pushState(history.state, '')
  let ownEntry = true
  const onPop = () => {
    ownEntry = false
    restore(false)
  }
  addEventListener('popstate', onPop)

  const sync = () => {
    const t = clipTime()
    if (t !== null && state === 'blowing')
      for (const a of animations) {
        const now = Number(a.currentTime ?? 0)
        if (Math.abs(now - t * 1000) > 60) a.currentTime = t * 1000
      }
    if (state === 'blowing') raf = requestAnimationFrame(sync)
  }

  function teardown() {
    cancelAnimationFrame(raf)
    stage.removeEventListener('wheel', block)
    stage.removeEventListener('touchmove', block)
    document.removeEventListener('keydown', onKey, true)
    removeEventListener('popstate', onPop)
  }

  function restore(fromEscape: boolean) {
    if (state === 'done') return
    state = 'done'
    teardown()
    stopClip()
    for (const a of animations) a.cancel()
    stage.remove()
    lenis?.start()
    // Escape leaves the extra history entry behind; step back over it
    if (fromEscape && ownEntry) history.back()
    o.onRestore()
  }

  function lone() {
    if (state !== 'blowing' && state !== 'armed') return
    state = 'lone'
    cancelAnimationFrame(raf)
    for (const a of animations) a.finish()
    stage.dataset.lone = ''
    button = document.createElement('button')
    button.type = 'button'
    button.className = 'lab-egg-play'
    button.dataset.eggPlay = ''
    button.setAttribute('aria-label', o.labels.play)
    button.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>'
    const size = 44
    button.style.left = `${Math.round(Math.min(Math.max(8, sx - size / 2), innerWidth - size - 8))}px`
    button.style.top = `${Math.round(Math.min(Math.max(8, sy - size / 2), innerHeight - size - 8))}px`
    button.addEventListener('click', playFinale)
    stage.appendChild(button)
    button.focus({ preventScroll: true })
  }

  function showCaption(text: string, count: string) {
    if (!caption) {
      caption = document.createElement('div')
      caption.className = 'lab-egg-caption'
      caption.dataset.eggCaption = ''
      caption.setAttribute('aria-live', 'polite')
      caption.innerHTML = '<span class="lab-name-count" data-egg-count></span><span class="lab-egg-caption-text" data-egg-caption-text></span>'
      stage.appendChild(caption)
    }
    caption.toggleAttribute('data-loud', !!o.finale.loud)
    ;(caption.querySelector('[data-egg-count]') as HTMLElement).textContent = count
    const t = caption.querySelector('[data-egg-caption-text]') as HTMLElement
    if (t.textContent !== text) t.textContent = text
    // under the button, or over it near the bottom; never off the screen
    const b = button!.getBoundingClientRect()
    const w = caption.offsetWidth
    caption.style.left = `${Math.round(Math.min(Math.max(8, b.left + b.width / 2 - w / 2), innerWidth - w - 8))}px`
    const below = b.bottom + 12 + caption.offsetHeight <= innerHeight - 8
    caption.style.top = `${Math.round(below ? b.bottom + 12 : b.top - 12 - caption.offsetHeight)}px`
  }

  function playFinale() {
    if (state !== 'lone') return
    const count = fill(o.labels.count, { n: o.finaleIndex + 1, total: o.total })
    if (!clipAllowed()) return showCaption(o.labels.muted, '')
    const ok = playClip(o.finale.src, {
      gain: o.finale.gain,
      onPlaying: () => {
        state = 'finale'
        button!.dataset.playing = ''
        const tick = () => {
          if (state !== 'finale') return
          const t = clipTime() ?? 0
          showCaption(captionAt(o.finale, t), count)
          if (caption && !o.reduced && o.finale.loud) shake(caption, levelAt(o.finale, t))
          raf = requestAnimationFrame(tick)
        }
        tick()
      },
      onDone: () => {
        if (state !== 'finale' && state !== 'lone') return
        state = 'done'
        teardown()
        o.onFinale()
        // a full load of /lab from its top: the page is whole again, and Back skips the egg's entry
        try {
          history.scrollRestoration = 'manual'
        } catch {
          /* older browsers */
        }
        location.replace('/lab')
      },
    })
    if (!ok) showCaption(o.labels.muted, '')
  }

  return {
    start() {
      if (state !== 'armed') return
      state = 'blowing'
      const t = clipTime() ?? 0
      for (const a of animations) {
        a.currentTime = t * 1000
        a.play()
      }
      raf = requestAnimationFrame(sync)
    },
    ended() {
      if (state === 'blowing' || state === 'armed') lone()
    },
    restore: () => restore(true),
  }
}
