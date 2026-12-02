'use client'

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'

import type { AaLabels } from '@/components/lab/aa'
import { useLater } from '@/components/lab/lazy'
import { Speaker } from '@/components/lab/sound/speaker'
import type { SoundLabels } from '@/components/lab/sound/sound-menu'
import type { ThemeLabels } from '@/components/lab/theme-picker'

/**
 * The bar's three closed panels (the theme picker, Aa, the Sound menu), mounted after the first
 * screen: on idle, or on the first pointer, focus or touch on their button. Until then each is a
 * copy of its closed button, so nothing on the first screen moves. A press that lands first opens
 * the real one once it has loaded, and focus carries over.
 */
function Later<P extends object>({ load, props, button }: { load: () => Promise<ComponentType<P>>; props: P; button: ReactNode }) {
  const [later, wake] = useLater()
  const [C, setC] = useState<ComponentType<P> | null>(null)
  const host = useRef<HTMLSpanElement>(null)
  const pressed = useRef<number | null>(null)
  const focused = useRef(false)

  useEffect(() => {
    if (!later) return
    let live = true
    void load().then((c) => live && setC(() => c))
    return () => {
      live = false
    }
  }, [later, load])

  useEffect(() => {
    if (!C) return
    const b = host.current?.querySelector<HTMLButtonElement>('button')
    if (!b) return
    if (focused.current) b.focus({ preventScroll: true })
    if (pressed.current !== null) b.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: pressed.current }))
    pressed.current = null
  }, [C])

  return (
    <span
      ref={host}
      style={{ display: 'contents' }}
      onPointerOver={wake}
      onTouchStart={wake}
      onFocus={() => {
        focused.current = true
        wake()
      }}
      onBlur={() => {
        focused.current = false
      }}
      onClick={(e) => {
        if (C) return
        pressed.current = e.detail
        wake()
      }}
    >
      {C ? <C {...props} /> : button}
    </span>
  )
}

const loadTheme = () => import('@/components/lab/theme-picker').then((m) => m.ThemePicker)
const loadAa = () => import('@/components/lab/aa').then((m) => m.Aa)
const loadSound = () => import('@/components/lab/sound/sound-menu').then((m) => m.SoundMenu)

export function LazyThemePicker({ labels }: { labels: ThemeLabels }) {
  return (
    <Later
      load={loadTheme}
      props={{ labels }}
      button={
        <button type="button" className="lab-ctl lab-theme-btn" data-theme-open data-needs-js aria-expanded={false} aria-controls="lab-theme" aria-label={labels.label}>
          <span className="lab-swatch lab-swatch-live" aria-hidden="true">
            <i />
            <i />
          </span>
          <span className="lab-theme-word" aria-hidden="true">
            {labels.label}
          </span>
        </button>
      }
    />
  )
}

export function LazyAa({ labels }: { labels: AaLabels }) {
  return (
    <Later
      load={loadAa}
      props={{ labels }}
      button={
        <button type="button" className="lab-ctl lab-ctl-icon" data-aa data-needs-js aria-expanded={false} aria-controls="lab-aa" aria-label={labels.label}>
          <span className="lab-i-aa" aria-hidden="true">
            Aa
          </span>
        </button>
      }
    />
  )
}

export function LazySoundMenu({ labels }: { labels: SoundLabels }) {
  return (
    <Later
      load={loadSound}
      props={{ labels }}
      button={
        <div className="lab-sound" data-needs-js>
          <button type="button" className="lab-ctl lab-sound-btn" data-sound aria-expanded={false} aria-controls="lab-sound" aria-label={labels.label}>
            <Speaker on={false} />
            <span className="lab-sound-word" aria-hidden="true">
              {labels.label}
            </span>
          </button>
        </div>
      }
    />
  )
}
