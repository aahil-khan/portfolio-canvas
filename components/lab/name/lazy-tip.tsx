'use client'

import { useEffect, useRef, useState } from 'react'

import { useLater } from '@/components/lab/lazy'
import type { NameLabels } from '@/components/lab/name/name-tip'

type TipType = typeof import('@/components/lab/name/name-tip').NameTip

/**
 * `NameTip`, mounted after the first screen: on idle, or on the first pointer, focus or touch on
 * the name. Until then the name is what it was before hydration, the plain double-underlined word.
 * A press that lands before the tooltip has loaded still counts toward the egg: it is replayed on
 * the button once it exists, with the same pointer type.
 */
export function LazyNameTip(props: { word: string; labels: NameLabels; egg: boolean }) {
  const [later, wake] = useLater()
  const [Tip, setTip] = useState<TipType | null>(null)
  const ready = Tip !== null
  useEffect(() => {
    if (!later) return
    let live = true
    void import('@/components/lab/name/name-tip').then((m) => live && setTip(() => m.NameTip))
    return () => {
      live = false
    }
  }, [later])
  const host = useRef<HTMLSpanElement>(null)
  const pending = useRef<string[]>([])
  const kind = useRef('mouse')
  const hovered = useRef(false)

  useEffect(() => {
    if (!ready) return
    const el = host.current
    if (!el) return
    const replay = () => {
      const b = el.querySelector<HTMLButtonElement>('button[data-name]')
      if (!b) return false
      if (hovered.current && !pending.current.length) b.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }))
      for (const t of pending.current.splice(0)) {
        b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: t }))
        b.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
      }
      return true
    }
    if (replay()) return
    const mo = new MutationObserver(() => replay() && mo.disconnect())
    mo.observe(el, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [ready])

  return (
    <span
      ref={host}
      style={{ display: 'contents' }}
      onPointerOver={(e) => {
        if (later) return
        kind.current = e.pointerType
        if (e.pointerType !== 'touch') hovered.current = true
        wake()
      }}
      onPointerOut={() => {
        hovered.current = false
      }}
      onPointerDown={(e) => {
        kind.current = e.pointerType
        wake()
      }}
      onClick={() => {
        if (host.current?.querySelector('button[data-name]')) return
        pending.current.push(kind.current)
        wake()
      }}
    >
      {Tip ? <Tip {...props} /> : <span className="lab-name">{props.word}</span>}
    </span>
  )
}
