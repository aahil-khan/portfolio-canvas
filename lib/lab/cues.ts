/**
 * The rules behind the Lab's pointer cues (Aahil, 1 Dec: "i want sounds on hover link clicks etc"),
 * kept apart from the DOM so `node --test` can hold them. `components/lab/sound/cues.tsx` is the
 * one place that listens; `lib/audio.ts` is the one place that plays.
 */

/** What answers the pointer with a cue: links, buttons, the picker's summary, tabs, switches, chips. */
export const PRESSABLE =
  'a[href], button, summary, [role="button"], [role="tab"], [role="switch"], [role="option"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], .lab-chip'

/**
 * Never a cue, however pressable. His name: a press on it is the easter egg's, and once found it
 * plays his own voice, which a click would talk over (rule N).
 */
export const SILENT = '[data-name-wrap], [data-name]'

/** A link that previews: on a press the previews' lane may take it and answer with `peek`. */
export const PREVIEW = 'a[data-preview]'

/** At most one hover tick in this long. */
export const HOVER_GAP_MS = 80

interface Closest {
  closest(selector: string): unknown
  getAttribute(name: string): string | null
}

/** The pressable element `target` is in, or null when it is in none, or in one that stays silent. */
export function pressableOf<T extends Closest>(target: unknown): T | null {
  const t = target as Partial<Closest> | null
  if (!t || typeof t.closest !== 'function') return null
  const el = t.closest(PRESSABLE) as T | null
  if (!el || el.getAttribute('aria-disabled') === 'true') return null
  if (el.closest(SILENT)) return null
  return el
}

/**
 * The hover tick's gate: at most one every `HOVER_GAP_MS`, and never for the same element twice in
 * a row. The pointer moving between a link's own parts is the same element; leaving it for bare
 * ground and coming back is a new arrival (`leave()`), still held to the gap.
 */
export class HoverGate<T> {
  private last: T | null = null
  private at = -Infinity

  /** The pointer is on `el` at `now` (ms): whether its tick plays, counted if so. */
  take(el: T, now: number): boolean {
    if (el === this.last) return false
    if (now - this.at < HOVER_GAP_MS) return false
    this.last = el
    this.at = now
    return true
  }

  /**
   * The pointer is on `el` without having moved: the page scrolled or changed under it. No tick,
   * and moving on inside `el` afterwards is not an arrival either.
   */
  hold(el: T): void {
    this.last = el
  }

  /** The pointer is on nothing pressable. */
  leave(): void {
    this.last = null
  }
}

/**
 * One press, one cue. A press's generic click waits until the press is done with; a specific cue
 * played for it meanwhile (`peek`, `turn`, `counter`, `deal`) replaces it. Times are the events'
 * own `timeStamp`s and `performance.now()`, one clock.
 */
export class PressClaim {
  private specificAt = -Infinity

  /** A specific cue played at `now`. */
  specific(now: number): void {
    this.specificAt = now
  }

  /** Whether a press that began at `pressedAt` still plays the generic click. */
  clickFor(pressedAt: number): boolean {
    return this.specificAt < pressedAt
  }
}
