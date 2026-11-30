'use client'

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'

import { inSafeTriangle, type Point } from '@/lib/lab/preview/intent'
import { INTENT } from '@/lib/motion/tokens'

/**
 * Hover previews, a press pins: the one rule for an instrument whose items show their detail in a
 * card beside them (DIRECTION, "Instruments: hover previews, a press pins"). Written once, here.
 *
 *   - **A click or a tap pins** an item: the card stays on it until another item is pressed, or
 *     Escape. Enter and Space pin the item the keys are on; the arrow keys move what is shown, and
 *     a pin moves with them.
 *   - **Hover previews** an item after `INTENT.dwell` (150ms) resting on it, never while one is
 *     pinned, and only for a mouse: a phone has no hover, a tap pins.
 *   - **The safe triangle**: while nothing is pinned, a pointer leaving the shown item toward the
 *     card (inside the triangle from where it left to the card's near corners, the previews' own
 *     geometry, `inSafeTriangle`) switches nothing as it moves. Every move there restarts the
 *     dwell, so only a hand that stops on an item for the dwell previews it.
 *
 * The surface (the items' container) takes `surface`'s handlers, each item `data-pin={id}`; the
 * card is `panel`. Timing and the triangle live in a ref, so a pointer move never renders.
 */
export function useHoverPin(initial: string | (() => string), panel: RefObject<HTMLElement | null>, onShow?: (id: string) => void) {
  const [shown, setShown] = useState(initial)
  const [pinned, setPinned] = useState<string | null>(null)
  const hand = useRef<{ from: Point | null; over: string | null; timer: ReturnType<typeof setTimeout> | undefined }>({ from: null, over: null, timer: undefined })

  useEffect(() => () => clearTimeout(hand.current.timer), [])

  const show = (id: string) => {
    if (id === shown) return
    onShow?.(id)
    setShown(id)
  }
  const wait = (id: string | null) => {
    const h = hand.current
    clearTimeout(h.timer)
    h.over = id
    if (id !== null)
      h.timer = setTimeout(() => {
        h.over = null
        h.from = null
        show(id)
      }, INTENT.dwell)
  }
  const pin = (id: string) => {
    wait(null)
    setPinned(id)
    show(id)
  }
  const release = () => {
    wait(null)
    setPinned(null)
  }

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || pinned !== null) return
    const h = hand.current
    const p = { x: e.clientX, y: e.clientY }
    const id = (e.target as Element).closest<HTMLElement>('[data-pin]')?.dataset.pin ?? null
    if (id === shown) {
      // on the shown item: the triangle starts from the last point here
      h.from = p
      wait(null)
      return
    }
    const r = h.from && panel.current?.getBoundingClientRect()
    if (h.from && r && inSafeTriangle(p, h.from, r)) {
      // on the way to the card: the dwell counts from the last move, so crossing switches nothing
      wait(id)
      return
    }
    h.from = null
    // off the way: the dwell counts from entering the item
    if (id !== h.over) wait(id)
  }
  const onPointerLeave = () => {
    hand.current.from = null
    wait(null)
  }
  /** Enter and Space pin what is shown; Escape lets go. True when it took the key. */
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      pin(shown)
      return true
    }
    if (e.key === 'Escape' && pinned !== null) {
      release()
      return true
    }
    return false
  }
  /** The arrow keys: show it, and move the pin with it if there is one. */
  const move = (id: string) => (pinned === null ? (wait(null), show(id)) : pin(id))

  return { shown, pinned, pin, move, release, onKey, surface: { onPointerMove, onPointerLeave } }
}
