import { useEffect } from 'react'

import { prefersReducedMotion } from '../motion/reduced'
import { DOOR_LINK, DOOR_NAME, DOOR_VEIL, DOOR_WINDOW, OPT_IN_CSS, OPT_IN_ID, REVEAL } from './door-boot'
import { clearLabFrom, leaveForLab } from './session'

/**
 * The door between the canvas's Lab window and `/lab` (plan PR 16).
 *
 * Out: a link in the Lab window grows the window from its own screen rect to fill the screen,
 * where it becomes a plain surface in the Lab's ground (a same-document View Transition, 380ms),
 * then the browser loads the Lab and crossfades into it (a cross-document one, 180ms).
 *
 * Back: Back to the desk crossfades the Lab into that same surface on the canvas (180ms), and once
 * the desk has restored its cards and camera from the saved session, the surface shrinks back
 * into the Lab window's rect (380ms). Durations: `DOOR` in `lib/motion/tokens.ts`; the CSS
 * that animates the pseudo-elements is in `app/desktop.css` and `app/lab/lab.css`.
 *
 * - Where `document.startViewTransition` is missing it is a plain navigation both ways. A browser
 *   with same-document transitions but not cross-document ones gets the morph and a plain load.
 * - Under reduced motion it is only the crossfade, at most 120ms (`lib/motion/reduced.ts` is asked;
 *   the CSS reads the same media query for the pseudo-elements' durations).
 * - Nothing here touches the camera. The pan/zoom transform stays in its ref; the transition
 *   snapshots whatever the world shows.
 *
 * State lives on `<html>`, which React leaves alone (`suppressHydrationWarning` in the root layout):
 * `data-door="out"` while the surface covers the canvas on the way out, `"back"` while it covers a
 * canvas that is still restoring on the way back, `"in"` on a Lab page entered through the door,
 * and `data-from="desk"` on Lab pages while `lab.from` says the reader came from the canvas.
 * `data-door-vt` (`out` or `back`) marks a door transition in progress, so the CSS can leave the
 * rest of the page still under it and tell the window's snapshot from the surface's.
 */

const canTransition = () => typeof document !== 'undefined' && typeof document.startViewTransition === 'function'

/** Opts this document into a cross-document transition for the navigation about to start. */
export function optInToDoor(): void {
  if (!canTransition() || document.getElementById(OPT_IN_ID)) return
  const s = document.createElement('style')
  s.id = OPT_IN_ID
  s.textContent = OPT_IN_CSS
  document.head.appendChild(s)
}

const veil = () => document.querySelector<HTMLElement>(`[${DOOR_VEIL}]`)
const labCard = () => document.querySelector<HTMLElement>(`[data-card] [${DOOR_WINDOW}]`)?.closest<HTMLElement>('[data-card]') ?? null

/** Out through the door, from the canvas's Lab window. */
export function openLab(card: HTMLElement, href: string): void {
  leaveForLab()
  const go = () => window.location.assign(href)
  const v = veil()
  if (!canTransition() || !v) return go()
  optInToDoor()
  // reduced motion: the documents' crossfade alone, which the CSS holds to 120ms
  if (prefersReducedMotion()) return go()

  const html = document.documentElement
  html.setAttribute('data-door-vt', 'out')
  card.style.viewTransitionName = DOOR_NAME
  const vt = document.startViewTransition(() => {
    card.style.viewTransitionName = ''
    // hidden under the surface, or the root's crossfade would show a second copy of it
    card.style.visibility = 'hidden'
    html.setAttribute('data-door', 'out')
    v.style.viewTransitionName = DOOR_NAME
  })
  // a skipped transition (a hidden tab) rejects `ready`; `finished` still settles, and the door opens
  vt.ready.catch(() => {})
  vt.finished.finally(() => {
    v.style.viewTransitionName = ''
    html.removeAttribute('data-door-vt')
    go()
  })
}

/**
 * Back at the desk: shrinks the surface into the Lab window once the desk is restored. Also runs
 * when the browser's Back button returns to a canvas kept whole in the back/forward cache, which
 * still shows the surface it left with.
 */
function arrive(): void {
  const html = document.documentElement
  clearLabFrom()
  // the crossfade from the Lab first: a transition started while it runs would be skipped
  const reveal = (window as unknown as Record<string, Promise<void> | undefined>)[REVEAL]
  if (reveal) {
    delete (window as unknown as Record<string, unknown>)[REVEAL]
    reveal.catch(() => {}).then(arrive)
    return
  }
  const door = html.getAttribute('data-door')
  // the opt-in stays: removing it while the documents' crossfade still runs aborts that crossfade,
  // and it animates nothing else, since no other page the canvas links to opts in
  if (door !== 'back' && door !== 'out') return

  const v = veil()
  const card = labCard()
  const settle = () => {
    html.removeAttribute('data-door')
    if (card) card.style.visibility = ''
  }
  if (!v || !card || !canTransition() || prefersReducedMotion()) return settle()

  html.setAttribute('data-door-vt', 'back')
  card.style.visibility = 'hidden'
  v.style.viewTransitionName = DOOR_NAME
  const vt = document.startViewTransition(() => {
    v.style.viewTransitionName = ''
    settle()
    card.style.viewTransitionName = DOOR_NAME
  })
  vt.ready.catch(() => {})
  vt.finished.finally(() => {
    card.style.viewTransitionName = ''
    html.removeAttribute('data-door-vt')
  })
}

/**
 * The canvas's half of the door, mounted once by the desk. `ready` is the desk's own: true once the
 * saved session (cards and camera) is restored and the world is shown.
 *
 * Clicks are delegated from the document, so the Lab window's body stays a server component with
 * plain links: a link opened in a new tab, or with a modifier, is left to the browser.
 */
export function useLabDoor(ready: boolean): void {
  useEffect(() => {
    if (!ready) return
    arrive()

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest<HTMLAnchorElement>(`a[${DOOR_LINK}]`)
      const card = a?.closest<HTMLElement>('[data-card]')
      if (!a || !card) return
      e.preventDefault()
      // a second click while the door is already opening would start a second transition over it
      const html = document.documentElement
      if (html.hasAttribute('data-door-vt') || html.hasAttribute('data-door')) return
      openLab(card, a.href)
    }
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) arrive()
    }
    document.addEventListener('click', onClick)
    window.addEventListener('pageshow', onShow)
    return () => {
      document.removeEventListener('click', onClick)
      window.removeEventListener('pageshow', onShow)
    }
  }, [ready])
}
