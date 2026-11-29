'use client'

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'

import { clipAllowed, playClip } from '@/lib/audio'
import { findEgg } from '@/lib/eggs'
import { track } from '@/lib/events'
import {
  PRESSES,
  RESET_MS,
  getNameEggServerSnapshot,
  getNameEggSnapshot,
  nextClipIndex,
  press,
  rememberFound,
  setNextClipIndex,
  startState,
  subscribeNameEgg,
  type EggState,
} from '@/lib/lab/name-egg'
import { INTENT } from '@/lib/motion/tokens'
import type { NameClip } from '@/lib/lab/types'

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
  hint: string
  progress: string
  found: string
  foundLine: string
  ready: string
  count: string
  muted: string
}

/** What the egg's row in the tooltip shows. */
type Row =
  | { kind: 'none' }
  | { kind: 'hint'; count: number; left: number }
  | { kind: 'found' }
  | { kind: 'ready' }
  | { kind: 'playing'; index: number }
  | { kind: 'muted' }

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))

/**
 * The name and its tooltip (Aahil's decisions, 22–28 Nov). Hovering or focusing the
 * double-underlined name opens one line, आहिल · اءحل, with no button in it.
 *
 * The easter egg (28 Nov, evening): with his recordings in `nameClips`, ten presses on the name
 * (a click, a tap, Enter) find it, the tooltip hinting from the third and marking the find with a
 * lock opening. From then on each press plays the next recording, in order, round and round, and
 * the tooltip shows "2 / 5", its caption and a moving meter. A Mute the reader set silences it, and
 * the tooltip says so. With no recordings none of that exists. The rule is `lib/lab/name-egg.ts`.
 *
 * The tooltip sits above the name, or below it where the bar leaves no room, and slides sideways to
 * stay on screen; it never covers the name. It closes on Escape, on a press outside, on focus
 * leaving, and when the pointer leaves, after a short grace. On touch a tap opens it.
 *
 * Without JavaScript, and until hydration, it is the plain double-underlined word.
 */
export function NameTip({ word, labels, clips }: { word: string; labels: NameLabels; clips: readonly NameClip[] }) {
  const hydrated = useHydrated()
  const id = useId()
  const tipId = `${id}-tip`
  const egg = clips.length > 0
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

  const show = useCallback(() => {
    clearTimeout(closing.current)
    prime()
    setOpen(true)
  }, [])
  const hide = useCallback(() => {
    clearTimeout(closing.current)
    setOpen(false)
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
    },
    [],
  )

  if (!hydrated) return <span className="lab-name">{word}</span>

  /** What an idle, open tooltip shows: nothing, or "press again" once found. */
  const resting: Row = egg && found ? { kind: 'ready' } : { kind: 'none' }
  const shown: Row = row.kind === 'none' ? resting : row

  const play = (index: number) => {
    const clip = clips[index]
    const ok = playClip(clip.src, {
      onPlaying: () => setRow({ kind: 'playing', index }),
      onDone: () => setRow((r) => (r.kind === 'playing' && r.index === index ? { kind: 'ready' } : r)),
    })
    if (ok) track('name_say', {})
    return ok
  }

  /** A press on the name: the egg's count, its find, or the next recording. */
  const pressEgg = () => {
    if (!egg) return
    clearTimeout(settle.current)
    const s = state.current ?? startState(getNameEggSnapshot(), nextClipIndex())
    if (s.found && !clipAllowed()) {
      state.current = s
      setRow({ kind: 'muted' })
      return
    }
    const { state: next, event } = press(s, Date.now(), clips.length)
    state.current = next
    if (event.kind === 'hint') {
      setRow({ kind: 'hint', count: event.count, left: event.left })
      // a pause starts the count again, and the hint goes with it
      settle.current = setTimeout(() => setRow({ kind: 'none' }), RESET_MS)
    } else if (event.kind === 'found') {
      rememberFound()
      findEgg('own-voice')
      setRow({ kind: 'found' })
      settle.current = setTimeout(() => setRow((r) => (r.kind === 'found' ? { kind: 'ready' } : r)), FOUND_MS)
    } else if (event.kind === 'play') {
      setNextClipIndex(next.next)
      if (!play(event.index)) setRow({ kind: 'muted' })
    } else setRow({ kind: 'none' })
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
          // with the egg, every press counts and keeps it open; without, a tap or a key toggles it
          if (egg) {
            show()
            pressEgg()
          } else if ((tap || key) && open) hide()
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
        {egg ? (
          <span className="lab-name-egg-live" aria-live="polite">
            {shown.kind === 'none' ? null : <EggRow key={shown.kind} row={shown} labels={labels} clips={clips} />}
          </span>
        ) : null}
      </span>
    </span>
  )
}

function EggRow({ row, labels, clips }: { row: Exclude<Row, { kind: 'none' }>; labels: NameLabels; clips: readonly NameClip[] }) {
  if (row.kind === 'hint')
    return (
      <span className="lab-name-egg" data-name-egg="hint">
        <span className="lab-name-pips" role="img" aria-label={fill(labels.progress, { count: row.count, total: PRESSES })}>
          {Array.from({ length: PRESSES }, (_, i) => (
            <i key={i} data-on={i < row.count || undefined} />
          ))}
        </span>
        <span className="lab-name-egg-text">{fill(labels.hint, { n: row.left })}</span>
      </span>
    )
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
          {fill(labels.count, { n: row.index + 1, total: clips.length })}
        </span>
        <span className="lab-name-caption">{clips[row.index].caption}</span>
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
