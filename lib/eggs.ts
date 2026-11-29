'use client'

import { play } from './audio'

/**
 * Which easter eggs this visitor has found.
 *
 * Same external-store shape as lib/theme.ts and lib/best.ts, and for the same reason: reading
 * localStorage during render is a hydration mismatch, and copying it into state in an effect
 * cascades a render on every mount.
 */

const KEY = 'canvas.eggs'

export const EGGS = [
  { id: 'konami', label: 'Up up down down…', hint: 'Enter the code' },
  { id: 'terminal', label: 'Found the terminal', hint: 'It has to be unlocked first' },
  { id: 'deepspace', label: 'Went looking', hint: 'Pan much further than anyone should' },
  { id: 'completionist', label: 'Opened everything', hint: 'Every card in the dock, at once' },
  { id: 'tidy-freak', label: 'Tried every arrangement', hint: 'All five of them' },
  { id: 'nose-to-glass', label: 'Nose against the glass', hint: 'Zoom all the way in' },
  { id: 'chameleon', label: 'Wore every theme', hint: 'All eighteen of them' },
  { id: 'still-here', label: 'Still here?', hint: 'Stop touching it for a while' },
  { id: 'xyzzy', label: 'xyzzy', hint: 'A magic word, somewhere you can type' },
  /*
   * Found in the Lab, not on the desk: ten presses on his name (lib/lab/name-egg.ts). Secret: it is
   * listed only once found, never as an unfound hint, because the canvas is public and the Lab is
   * hidden, and the egg is off entirely until his recordings are in.
   */
  { id: 'own-voice', label: 'In his own voice', hint: '', secret: true },
] as const

export type EggId = (typeof EGGS)[number]['id']

/**
 * The eggs to list for a visitor who has found `found`: every ordinary egg, found or not (an
 * unfound one shows its hint), and a secret egg only once it is found. Anything that lists or
 * counts eggs goes through this, so a secret egg never shows, or counts, while it is unfound.
 */
export const listedEggs = (found: readonly string[]) => EGGS.filter((e) => !('secret' in e && e.secret) || found.includes(e.id))

/** Module constant, so the server snapshot is the same object every time. */
const EMPTY: readonly string[] = Object.freeze([])

let cache: readonly string[] | null = null
const listeners = new Set<() => void>()

function read(): readonly string[] {
  if (cache) return cache
  if (typeof localStorage === 'undefined') return (cache = EMPTY)
  try {
    const raw = localStorage.getItem(KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : null
    cache = Array.isArray(parsed) ? Object.freeze(parsed.filter((x) => typeof x === 'string')) : EMPTY
  } catch {
    cache = EMPTY
  }
  return cache
}

export const subscribeEggs = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export const getEggsSnapshot = (): readonly string[] => read()

export const getEggsServerSnapshot = (): readonly string[] => EMPTY

export const hasEgg = (id: EggId): boolean => read().includes(id)

/**
 * Marks an egg found. Returns true the first time only, and plays the unlock cue then — so
 * re-triggering the konami code doesn't re-congratulate you.
 */
export function findEgg(id: EggId): boolean {
  const current = read()
  if (current.includes(id)) return false
  cache = Object.freeze([...current, id])
  try {
    localStorage.setItem(KEY, JSON.stringify(cache))
  } catch {
    // private mode: the unlock still holds for this session
  }
  play('unlock')
  for (const fn of listeners) fn()
  return true
}
