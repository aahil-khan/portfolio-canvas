'use client'

import { useRef, useSyncExternalStore } from 'react'

import { track } from '@/lib/events'
import { useReducedMotion } from '@/lib/motion/reduced'
import { EASE_BEZIER, LAB, REDUCED, sec } from '@/lib/motion/tokens'

/**
 * What every instrument's client island shares.
 *
 * **The draw.** A lead draws once, on first view, in 450ms with a 30ms stagger
 * (DIRECTION, "Motion and hover timing"). The draw is CSS (`instruments.css`, `[data-draw]`),
 * gated on `(scripting: enabled) and (prefers-reduced-motion: no-preference)`, so it runs from the
 * first paint, before hydration: a lead on the first screen never flashes drawn and then undrawn,
 * nothing is ever stuck undrawn where this island never hydrates (a page fetched into a preview
 * window), and with JavaScript off or reduced motion the lead is simply there. A figure in the body
 * does not draw. A lead's top is on the first screen (rule 10), so the page's first paint is its
 * first view, and nothing in script holds a draw back: a draw started on scroll could be caught
 * half-transparent by a reader or the contrast check.
 *
 * **Enters and exits** inside an instrument (a new line in the haggle, a scenario swapped in) are
 * Motion's (`m`, under the Lab's `LazyMotion`), on `enter()`'s values: a preview window's 180ms
 * rise of 6px, out in 120ms and 4px down; under reduced motion, opacity only, in 120ms.
 */

/** Nothing changes it, but React reads the snapshot again once subscribed, after hydration. */
const onceAfterHydration = (changed: () => void) => {
  queueMicrotask(changed)
  return () => {}
}
const yes = () => true
const no = () => false

/** False on the server and the first client render, true once hydrated: for things only JavaScript can do. */
export function useReady(): boolean {
  return useSyncExternalStore(onceAfterHydration, yes, no)
}

/** API.md §7: a cue for the sound lane (PR 12), which plays it if sound is on. */
export function cue(name: 'counter' | 'deal' | 'turn'): void {
  document.dispatchEvent(new CustomEvent('lab:cue', { detail: { name } }))
}

/** `lead_use`, once per instrument per page view, the first time a reader works it. */
export function useLeadUse(lead: string): () => void {
  const used = useRef(false)
  return () => {
    if (used.current) return
    used.current = true
    track('lead_use', { path: location.pathname.replace(/\/$/, '') || '/lab', lead })
  }
}

/** Motion's props for something entering and leaving inside an instrument. */
export function useEnter() {
  const reduced = useReducedMotion()
  if (reduced) {
    const t = { duration: sec(REDUCED.maxDuration), ease: EASE_BEZIER }
    return { initial: { opacity: 0 }, animate: { opacity: 1, transition: t }, exit: { opacity: 0, transition: t } }
  }
  const w = LAB.windowIn
  return {
    initial: { opacity: 0, y: w.rise },
    animate: {
      opacity: 1,
      y: 0,
      transition: { y: { duration: sec(w.duration), ease: EASE_BEZIER }, opacity: { duration: sec(w.opacity), ease: EASE_BEZIER } },
    },
    exit: { opacity: 0, y: LAB.windowOut.drop, transition: { duration: sec(LAB.windowOut.duration), ease: EASE_BEZIER } },
  }
}

/** The clipboard, and the old selection trick where the async API is missing or refused. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none'
    document.body.appendChild(ta)
    ta.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    ta.remove()
    return ok
  }
}
