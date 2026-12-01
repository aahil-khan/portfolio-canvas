'use client'

import { useEffect } from 'react'

import { LAB_CUES, type LabCue, play } from '@/lib/audio'
import { HoverGate, PREVIEW, PressClaim, pressableOf } from '@/lib/lab/cues'

/** The pointers that hover: a mouse or a trackpad, never touch. */
const FINE = '(hover: hover) and (pointer: fine)'

/**
 * The Lab's interface cues, all of them, from one place that is always mounted (the Lab layout,
 * not the Sound menu). Aahil, 1 Dec: "interface sounds dont work, i want sounds on hover link clicks
 * etc rn its silent". Until then the Lab played only `peek` for a preview opened by a click or a
 * tap, which a mouse never does (a hover opens it, and a click follows the link), and `turn` from
 * the picker: so with a mouse it was silent.
 *
 *   - **Hover**: the pointer arriving on a link, a button, a tab or a chip plays the hover tick
 *     (`point`). Fine pointers only, never touch, never focus; at most one every 80ms, never the
 *     same element twice in a row, and none while the pointer is still: a page that scrolls or
 *     changes under it (a soft navigation) moves no pointer.
 *   - **Press**: a click on any of them plays the click, unless a specific cue answers the same
 *     press: `peek` for a preview it opened, `turn` for a page turned from the picker, `counter` and
 *     `deal` for the instruments. One press, one cue.
 *   - **Events**: `lab:cue` and `lab:preview-open` (API.md §7), so no lane imports this one.
 *
 * It owns no state. `lib/audio.ts` decides whether anything sounds (Interface sounds on, Mute off)
 * and makes the one AudioContext on the first cue that does; a hover before the reader's first
 * gesture plays nothing, so no context is ever made before one. Reduced motion silences nothing.
 */
export function LabCues() {
  useEffect(() => {
    const fine = window.matchMedia(FINE)
    const gate = new HoverGate<Element>()
    const claim = new PressClaim()
    /* where the pointer last was: an arrival at the same spot is the page moving, not the pointer */
    let px = NaN
    let py = NaN
    /*
     * A press or a key on this page, seen here. Not `navigator.userActivation.hasBeenActive`: a
     * navigation driven by automation sets that before the reader has touched anything.
     */
    let gestured = false

    const specific = (name: LabCue) => {
      claim.specific(performance.now())
      play(name)
    }
    const onCue = (e: Event) => {
      const name = (e as CustomEvent<{ name?: string }>).detail?.name
      if ((LAB_CUES as readonly string[]).includes(name ?? '')) specific(name as LabCue)
    }
    const onPreview = (e: Event) => {
      if ((e as CustomEvent<{ via?: string }>).detail?.via !== 'hover') specific('peek')
    }

    const onGesture = (e: Event) => {
      if (e.isTrusted && !(e instanceof KeyboardEvent && e.key === 'Escape')) gestured = true
    }
    const onMove = (e: PointerEvent) => {
      px = e.clientX
      py = e.clientY
    }
    const onOver = (e: PointerEvent) => {
      if ((e.pointerType !== 'mouse' && e.pointerType !== 'pen') || !fine.matches) return
      const still = e.clientX === px && e.clientY === py
      onMove(e)
      const el = pressableOf<Element>(e.target)
      if (!el) return gate.leave()
      if (still) return gate.hold(el)
      if (gestured && gate.take(el, e.timeStamp)) play('point')
    }
    /*
     * A press. The click waits for the press to be done with (a macrotask): a cue another lane plays
     * for it, during the click (the picker's `turn`, a preview's `peek`) or the submit that follows
     * it (an instrument's `counter`), replaces it. A preview link the previews' lane took (it
     * prevents the click's default, in the capture phase, before the event reaches the link) is
     * answered by its `peek`, even when that comes later, once the lane's code has loaded.
     */
    const onPress = (e: MouseEvent) => {
      if (!e.isTrusted || e.button !== 0) return
      const el = pressableOf<Element>(e.target)
      if (!el || !(e.target instanceof Element)) return
      const at = e.timeStamp
      let taken = false
      if (el.matches(PREVIEW)) {
        e.target.addEventListener(
          'click',
          (ev) => {
            taken = ev.defaultPrevented
          },
          { once: true },
        )
      }
      window.setTimeout(() => {
        if (!taken && claim.clickFor(at)) play('click')
      }, 0)
    }

    document.addEventListener('lab:cue', onCue)
    document.addEventListener('lab:preview-open', onPreview)
    document.addEventListener('pointerdown', onGesture, { capture: true, passive: true })
    document.addEventListener('keydown', onGesture, { capture: true, passive: true })
    document.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerover', onOver, { passive: true })
    // the window's capture phase: ahead of every lane's own listener, so the link-level check above
    // is in place before the event reaches the link
    window.addEventListener('click', onPress, { capture: true, passive: true })
    return () => {
      document.removeEventListener('lab:cue', onCue)
      document.removeEventListener('lab:preview-open', onPreview)
      document.removeEventListener('pointerdown', onGesture, { capture: true })
      document.removeEventListener('keydown', onGesture, { capture: true })
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerover', onOver)
      window.removeEventListener('click', onPress, { capture: true })
    }
  }, [])
  return null
}
