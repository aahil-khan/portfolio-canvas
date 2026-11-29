'use client'

import { useEffect, useState } from 'react'

/**
 * Mount-later for the Lab's first load: `true` once the browser is idle after hydration (at most
 * `timeout` ms later), or as soon as `wake()` is called by an intent (a pointer, focus or touch).
 * What it gates is not on the first screen's critical path, so hydration does less work.
 */
export function useLater(timeout = 1500): [boolean, () => void] {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (ready) return
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => setReady(true), { timeout })
      return () => w.cancelIdleCallback?.(id)
    }
    const id = setTimeout(() => setReady(true), 200)
    return () => clearTimeout(id)
  }, [ready, timeout])
  return [ready, () => setReady(true)]
}
