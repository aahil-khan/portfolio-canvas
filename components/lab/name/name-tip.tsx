'use client'

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'

import { clipAllowed, clipTime, playClip } from '@/lib/audio'
import { findEgg } from '@/lib/eggs'
import { track } from '@/lib/events'
import { captionAt, levelAt, playableIndex, type EggClientManifest } from '@/lib/lab/egg/manifest'
import {
  CLIP_QUIET_MS,
  forgetFound,
  getNameEggServerSnapshot,
  getNameEggSnapshot,
  isQuiet,
  nextClipIndex,
  press,
  rememberFound,
  setNextClipIndex,
  startState,
  subscribeNameEgg,
  type EggState,
} from '@/lib/lab/name-egg'
import { prefersReducedMotion } from '@/lib/motion/reduced'
import { INTENT } from '@/lib/motion/tokens'

/** The egg's on-demand half (`./egg`) and the manifest it fetched. */
type Egg = { mod: typeof import('./egg'); m: EggClientManifest }

/*
 * The two scripts' fonts, subset to the name's own glyphs (3.8 and 2.5 KB, OFL, licences beside
 * them). Registered through the FontFace API the first time the tooltip opens, so no page's
 * stylesheet declares them and nothing fetches them on load.
 */
const FONTS: readonly { family: string; url: string; weight: string }[] = [
  { family: 'Lab Name Devanagari', url: '/fonts/lab-name/tiro-devanagari-hindi-name.woff2', weight: '400' },
  { family: 'Lab Name Arabic', url: '/fonts/lab-name/noto-naskh-arabic-name.woff2', weight: '500' },
]
let primed = false
/** The first open: the two fonts start loading, once per page life. */
function prime(): void {
  if (primed) return
  primed = true
  if (typeof FontFace === 'undefined') return
  for (const f of FONTS) {
    const face = new FontFace(f.family, `url(${f.url}) format("woff2")`, { weight: f.weight, display: 'block' })
    document.fonts.add(face)
    face.load().catch(() => {
      /* the system's Devanagari and Arabic stand in */
    })
  }
}

const subscribeNothing = () => () => {}
/** False on the server and while hydrating, true after: the name is a button only where it can work. */
const useHydrated = () =>
  useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  )

/** Space kept between the name and the tooltip, and from the screen's edges. */
const GAP = 10
const EDGE = 8
/** How far left of the name the tooltip starts, so its first script sits over the name. */
const LEAD = 14
/** How long the "found" moment holds before the tooltip settles to "press again". */
const FOUND_MS = 2600

export interface NameLabels {
  tip: string
  devanagari: string
  arabic: string
  found: string
  foundLine: string
  ready: string
  count: string
  muted: string
  play: string
}

/** What the egg's row in the tooltip shows. */
type Row =
  | { kind: 'none' }
  | { kind: 'found' }
  | { kind: 'ready' }
  | { kind: 'playing'; index: number; total: number; text: string; loud: boolean }
  | { kind: 'muted' }

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))

/**
 * The name and its tooltip (Aahil's decisions, 22–28 Nov). Hovering or focusing the
 * double-underlined name opens one line, आहिल · اءحل, with no button in it.
 *
 * The easter egg (28 Nov): when it is on (`egg`: a key and a sealed manifest on the server), ten
 * presses on the name (a click, a tap, Enter) find it, marked with a lock opening. Presses 1–9 give
 * nothing away: the tooltip and its DOM behave exactly as with the egg off. Only then is the manifest fetched (`./egg`). From then on
 * each press plays the next recording, in order, and the tooltip shows "11 / 13", its caption
 * following along (shouting, and shaking a little, on the loud ones) and a moving meter. The blow
 * clip blows the page away (`./blow`), leaving one play button for the finale, which ends on a
 * fresh /lab with the count started again. A Mute the reader set silences it, and the tooltip says
 * so. A press just after the find, or just into a recording, is ignored. With the egg off none of that exists. The count is `lib/lab/name-egg.ts`.
 *
 * The tooltip sits above the name, or below it where the bar leaves no room, and slides sideways to
 * stay on screen; it never covers the name. It closes on Escape, on a press outside, on focus
 * leaving, and when the pointer leaves, after a short grace. On touch a tap opens it.
 *
 * Without JavaScript, and until hydration, it is the plain double-underlined word.
 */
export function NameTip({ word, labels, egg }: { word: string; labels: NameLabels; egg: boolean }) {
  const hydrated = useHydrated()
  const id = useId()
  const tipId = `${id}-tip`
  const found = useSyncExternalStore(subscribeNameEgg, getNameEggSnapshot, getNameEggServerSnapshot)
  const [open, setOpen] = useState(false)
  const [row, setRow] = useState<Row>({ kind: 'none' })
  const wrap = useRef<HTMLSpanElement>(null)
  const name = useRef<HTMLButtonElement>(null)
  const tip = useRef<HTMLSpanElement>(null)
  const closing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pointer = useRef<string>('mouse')
  /** What opened it: a keyboard-opened tooltip stays while focus is inside, whatever the pointer does. */
  const by = useRef<'pointer' | 'focus' | 'tap'>('pointer')
  /** Set while Escape hands focus back to the name, so that focus does not reopen it. */
  const returning = useRef(false)
  const state = useRef<EggState | null>(null)
  const rt = useRef<Egg | null>(null)
  const loading = useRef<Promise<Egg | null> | null>(null)
  const follow = useRef(0)
  /** Which recording was started last: only its end lifts the guard on the next press. */
  const turn = useRef(0)
  const captionEl = useRef<HTMLSpanElement>(null)
  /** While the page is being blown away, the tooltip holds open whatever the pointer does. */
  const holding = useRef(false)

  const show = useCallback(() => {
    clearTimeout(closing.current)
    prime()
    setOpen(true)
  }, [])
  const hide = useCallback(() => {
    clearTimeout(closing.current)
    if (!holding.current) setOpen(false)
  }, [])

  // place it: above the name unless the bar is in the way, slid sideways to stay on screen
  const place = useCallback(() => {
    const t = tip.current
    const n = name.current
    if (!t || !n) return
    const r = n.getBoundingClientRect()
    const bar = document.querySelector('[data-bar]')?.getBoundingClientRect()
    const ceiling = Math.max(0, bar && bar.bottom > 0 ? bar.bottom : 0)
    const above = r.top - GAP - t.offsetHeight >= ceiling + EDGE
    const vw = document.documentElement.clientWidth
    const left = Math.min(Math.max(EDGE, r.left - LEAD), vw - t.offsetWidth - EDGE)
    t.dataset.side = above ? 'above' : 'below'
    t.style.setProperty('--tip-x', `${Math.round(left - r.left)}px`)
  }, [])

  // re-placed whenever it opens or its egg row changes its size
  useLayoutEffect(() => {
    if (open) place()
  }, [open, row, place])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const inside = wrap.current?.contains(document.activeElement)
      hide()
      if (inside) {
        returning.current = true
        name.current?.focus({ preventScroll: true })
        returning.current = false
      }
    }
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) hide()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown, true)
    window.addEventListener('resize', place)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('resize', place)
    }
  }, [open, hide, place])

  useEffect(
    () => () => {
      clearTimeout(closing.current)
      clearTimeout(settle.current)
      cancelAnimationFrame(follow.current)
    },
    [],
  )

  if (!hydrated) return <span className="lab-name">{word}</span>

  /** What an idle, open tooltip shows: nothing, or "press again" once found. */
  const resting: Row = egg && found ? { kind: 'ready' } : { kind: 'none' }
  const shown: Row = row.kind === 'none' ? resting : row

  /** The manifest, fetched once, after the find. */
  const loadEgg = () =>
    (loading.current ??= import('./egg').then(async (mod) => {
      const m = await mod.loadManifest()
      rt.current = m ? { mod, m } : null
      if (!m) loading.current = null
      return rt.current
    }))

  /** The caption follows the clip's clock; a loud one shakes a little, unless motion is reduced. */
  const followCaption = (r: Egg, index: number) => {
    cancelAnimationFrame(follow.current)
    const clip = r.m.clips[index]
    const still = prefersReducedMotion()
    const tick = () => {
      const t = clipTime()
      if (t === null) return
      const text = captionAt(clip, t)
      setRow((x) => (x.kind === 'playing' && x.index === index && x.text !== text ? { ...x, text } : x))
      if (clip.loud && !still && captionEl.current) r.mod.shake(captionEl.current, levelAt(clip, t))
      follow.current = requestAnimationFrame(tick)
    }
    tick()
  }

  const playing = (r: Egg, index: number): Row => {
    const clip = r.m.clips[index]
    return { kind: 'playing', index, total: r.m.clips.length, text: captionAt(clip, 0), loud: !!clip.loud }
  }

  /** The blow: the page goes, one button stays for the finale, and the finale ends on /lab. */
  const blow = (r: Egg, index: number) => {
    const clip = r.m.clips[index]
    const finale = r.m.clips[index + 1]
    const n = name.current
    if (!finale || !n) return false
    holding.current = true
    const run = r.mod.prepareBlow({
      clip,
      finale,
      finaleIndex: index + 1,
      total: r.m.clips.length,
      origin: n.getBoundingClientRect(),
      reduced: prefersReducedMotion(),
      labels: { play: labels.play, count: labels.count, muted: labels.muted },
      onRestore: () => {
        holding.current = false
        setNextClipIndex(index)
        setRow({ kind: 'ready' })
      },
      onFinale: () => {
        holding.current = false
        forgetFound()
        state.current = null
      },
    })
    const guard = guardClip()
    const ok = playClip(clip.src, {
      gain: clip.gain,
      onPlaying: () => {
        guard.started()
        setRow(playing(r, index))
        followCaption(r, index)
        run.start()
      },
      onDone: () => {
        guard.ended()
        cancelAnimationFrame(follow.current)
        run.ended()
      },
    })
    if (!ok) {
      guard.ended()
      run.restore()
    } else track('name_say', {})
    return ok
  }

  /**
   * The guard on a double press, counted again from when the sound starts and lifted when it ends.
   * Starting a clip ends the one before it inside `playClip`, so an older turn's end changes nothing.
   */
  const guardClip = () => {
    const mine = ++turn.current
    const quiet = (until: number) => {
      if (mine === turn.current && state.current) state.current = { ...state.current, quiet: until }
    }
    return { started: () => quiet(Date.now() + CLIP_QUIET_MS), ended: () => quiet(0) }
  }

  /** The next recording: the manifest's order, never the finale (the lone button's). */
  const playNext = (r: Egg) => {
    const index = playableIndex(nextClipIndex(), r.m.clips)
    setNextClipIndex((index + 1) % r.m.clips.length)
    const clip = r.m.clips[index]
    if (clip.effect === 'blow') {
      if (!blow(r, index)) setRow({ kind: 'muted' })
      return
    }
    const guard = guardClip()
    const ok = playClip(clip.src, {
      gain: clip.gain,
      onPlaying: () => {
        guard.started()
        setRow(playing(r, index))
        followCaption(r, index)
      },
      onDone: () => {
        guard.ended()
        setRow((x) => (x.kind === 'playing' && x.index === index ? { kind: 'ready' } : x))
      },
    })
    if (ok) track('name_say', {})
    else {
      guard.ended()
      setRow({ kind: 'muted' })
    }
  }

  /**
   * A press on the name: the egg's count, its find, or the next recording. False while the press is
   * only counted, so it then behaves as any press on the name.
   */
  const pressEgg = (): boolean => {
    if (!egg) return false
    const s = state.current ?? startState(getNameEggSnapshot(), nextClipIndex())
    // too soon after the find or a recording's start: nothing happens, the tooltip stays
    if (isQuiet(s, Date.now())) return true
    clearTimeout(settle.current)
    if (s.found && !clipAllowed()) {
      state.current = s
      setRow({ kind: 'muted' })
      return true
    }
    const { state: next, event } = press(s, Date.now(), 1)
    state.current = next
    if (event.kind === 'found') {
      rememberFound()
      findEgg('own-voice')
      setRow({ kind: 'found' })
      settle.current = setTimeout(() => setRow((r) => (r.kind === 'found' ? { kind: 'ready' } : r)), FOUND_MS)
      // the manifest is fetched now, after the tenth press, and never before
      void loadEgg()
    } else if (event.kind === 'play') {
      if (holding.current) return true
      if (rt.current) playNext(rt.current)
      else void loadEgg().then((r) => (r ? playNext(r) : setRow({ kind: 'none' })))
    } else return false
    return true
  }

  return (
    <span
      ref={wrap}
      className="lab-name-wrap"
      data-name-wrap
      data-open={open || undefined}
      onPointerDown={(e) => {
        pointer.current = e.pointerType
      }}
      onPointerEnter={(e) => {
        if (e.pointerType === 'touch') return
        if (!open) by.current = 'pointer'
        show()
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'touch' || by.current !== 'pointer') return
        clearTimeout(closing.current)
        closing.current = setTimeout(hide, INTENT.close)
      }}
      onFocus={(e) => {
        // a keyboard reaching the name opens it; a tap's focus leaves that to the tap
        if (returning.current || open || !e.target.matches(':focus-visible')) return
        by.current = 'focus'
        show()
      }}
      onBlur={(e) => {
        if (!wrap.current?.contains(e.relatedTarget as Node | null)) hide()
      }}
    >
      <button
        ref={name}
        type="button"
        className="lab-name"
        data-name
        aria-expanded={open}
        aria-controls={tipId}
        onClick={(e) => {
          const tap = pointer.current === 'touch'
          const key = e.detail === 0
          pointer.current = 'mouse'
          if (!open) by.current = tap ? 'tap' : key ? 'focus' : 'pointer'
          // from the find on, a press keeps it open; until then, as with no egg, a tap or a key toggles it
          if (pressEgg()) show()
          else if ((tap || key) && open) hide()
          else show()
        }}
      >
        {word}
      </button>
      <span ref={tip} id={tipId} className="lab-name-tip" data-name-tip data-egg={shown.kind === 'none' ? undefined : shown.kind} role="group" aria-label={labels.tip} hidden={!open}>
        <span className="lab-name-line">
          <span className="lab-name-dev" lang="hi">
            {labels.devanagari}
          </span>
          <span className="lab-name-sep" aria-hidden="true">
            ·
          </span>
          <span className="lab-name-ar" lang="ar" dir="rtl">
            {labels.arabic}
          </span>
        </span>
        {/* there with or without the egg, so the DOM tells neither apart; the find is announced in it */}
        <span className="lab-name-live" aria-live="polite">
          {shown.kind === 'none' ? null : <EggRow key={shown.kind} row={shown} labels={labels} captionRef={captionEl} />}
        </span>
      </span>
    </span>
  )
}

function EggRow({ row, labels, captionRef }: { row: Exclude<Row, { kind: 'none' }>; labels: NameLabels; captionRef: RefObject<HTMLSpanElement | null> }) {
  if (row.kind === 'found')
    return (
      <span className="lab-name-egg lab-name-found" data-name-egg="found">
        <Lock />
        <span className="lab-name-egg-text">
          <strong>{labels.found}</strong>
          <span>{labels.foundLine}</span>
        </span>
      </span>
    )
  if (row.kind === 'playing')
    return (
      <span className="lab-name-egg" data-name-egg="playing">
        <span className="lab-name-eq" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="lab-name-count" data-name-count>
          {fill(labels.count, { n: row.index + 1, total: row.total })}
        </span>
        <span ref={captionRef} className="lab-name-caption" data-name-caption data-loud={row.loud || undefined}>
          {row.text}
        </span>
      </span>
    )
  if (row.kind === 'muted')
    return (
      <span className="lab-name-egg" data-name-egg="muted">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M11 5 6.5 9H3v6h3.5L11 19V5Z" />
          <path d="m16 10 4 4m0-4-4 4" />
        </svg>
        <span className="lab-name-egg-text">{labels.muted}</span>
      </span>
    )
  return (
    <span className="lab-name-egg" data-name-egg="ready">
      <span className="lab-name-egg-text">{labels.ready}</span>
    </span>
  )
}

/** A padlock whose shackle lifts open once, as the find lands. */
function Lock() {
  return (
    <svg className="lab-name-lock" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4.5" y="11" width="15" height="10" rx="2" />
      <path className="lab-name-shackle" d="M8 11V7.5a4 4 0 0 1 7.6-1.7" />
    </svg>
  )
}
