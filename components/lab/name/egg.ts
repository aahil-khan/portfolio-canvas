/**
 * The name egg's on-demand half: imported by the tooltip only after the tenth press (or a
 * returning finder's first), so nothing of it is in a page's first load. It fetches the manifest,
 * the one place the captions and the clips' URLs ever reach a browser, and carries the blow.
 */
import type { EggClientManifest } from '@/lib/lab/egg/manifest'
import { EGG_ROUTE } from '@/lib/lab/egg/manifest'

export { prepareBlow, shake, type BlowRun } from './blow'

/** POST, same origin: the route answers nothing else. Null when the egg is off or the fetch fails. */
export async function loadManifest(): Promise<EggClientManifest | null> {
  try {
    const res = await fetch(EGG_ROUTE, { method: 'POST', credentials: 'same-origin', cache: 'no-store' })
    if (!res.ok) return null
    const m = (await res.json()) as EggClientManifest
    return Array.isArray(m?.clips) && m.clips.length ? m : null
  } catch {
    return null
  }
}
