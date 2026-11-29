/**
 * The easter egg on his name (Aahil, 28 Nov): ten presses on the name find it, and after that each
 * press plays the next of his recordings, in order (the sealed manifest, `lib/lab/egg/manifest.ts`,
 * fetched only after the tenth press). With the egg off (no key, no recordings) presses count for
 * nothing. Presses 1–9 show nothing either way: nothing hints at the egg before the find. Which clip a press plays, the blow and the finale are the
 * manifest's (`playableIndex`); this file only counts.
 *
 * `press()` is the whole rule, pure, so it is tested without a browser. The rest is the small store
 * the tooltip reads: whether this visitor has found it (`lab.nameEgg`, local storage, wrapped in a
 * try because storage can be absent) and which clip plays next (memory, for the visit).
 *
 * Plain TypeScript with no imports, so Node's tests load it directly.
 */

/** Presses that find it. */
export const PRESSES = 10
/** A pause this long between presses starts the count again. */
export const RESET_MS = 4000
/** After the find, presses are ignored this long: clicking past the tenth must not skip clip 1. */
export const FOUND_QUIET_MS = 1500
/** And this long into a recording, so a double click advances by one. */
export const CLIP_QUIET_MS = 600

export interface EggState {
  /** Presses so far in this run of presses. */
  count: number
  /** When the last press landed, ms. */
  last: number
  found: boolean
  /** The clip the next press plays. */
  next: number
  /** Presses before this time, ms, are ignored. */
  quiet: number
}

export type EggEvent =
  | { kind: 'off' }
  | { kind: 'count'; count: number }
  | { kind: 'found' }
  | { kind: 'play'; index: number }
  | { kind: 'ignored' }

export const startState = (found = false, next = 0): EggState => ({ count: 0, last: -Infinity, found, next, quiet: 0 })

/** Would a press at `now` be ignored? */
export const isQuiet = (s: EggState, now: number): boolean => now < s.quiet

/** One press on the name at `now`, with `clips` recordings in the list. */
export function press(s: EggState, now: number, clips: number): { state: EggState; event: EggEvent } {
  if (clips <= 0) return { state: s, event: { kind: 'off' } }
  if (isQuiet(s, now)) return { state: s, event: { kind: 'ignored' } }
  if (s.found) {
    const index = ((s.next % clips) + clips) % clips
    return { state: { ...s, last: now, next: (index + 1) % clips, quiet: now + CLIP_QUIET_MS }, event: { kind: 'play', index } }
  }
  const count = now - s.last > RESET_MS ? 1 : s.count + 1
  if (count >= PRESSES) return { state: { count: 0, last: now, found: true, next: 0, quiet: now + FOUND_QUIET_MS }, event: { kind: 'found' } }
  const state = { ...s, count, last: now }
  return { state, event: { kind: 'count', count } }
}

// ---------- the store ----------

const KEY = 'lab.nameEgg'
let found: boolean | null = null
let nextClip = 0
const listeners = new Set<() => void>()

function readFound(): boolean {
  if (found !== null) return found
  try {
    found = localStorage.getItem(KEY) === '1'
  } catch {
    found = false
  }
  return found
}

export const subscribeNameEgg = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
/** Found by this visitor? From an effect, a handler or `useSyncExternalStore`, never on the server. */
export const getNameEggSnapshot = (): boolean => readFound()
export const getNameEggServerSnapshot = (): boolean => false

export function rememberFound(): void {
  found = true
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    /* private mode: found for this visit */
  }
  for (const fn of listeners) fn()
}

/**
 * After the finale: the progress starts again, so a second time round is ten presses again. The
 * canvas's `own-voice` trophy stays found; only `lab.nameEgg` and the next clip go.
 */
export function forgetFound(): void {
  found = false
  nextClip = 0
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* private mode */
  }
  for (const fn of listeners) fn()
}

/** The clip the next press plays, held for the visit across soft navigations. */
export const nextClipIndex = (): number => nextClip
export const setNextClipIndex = (i: number): void => {
  nextClip = i
}
