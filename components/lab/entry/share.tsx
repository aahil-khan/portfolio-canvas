'use client'

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'

import { track } from '@/lib/events'
import { shareUrls } from '@/lib/lab/view'
import { LAB } from '@/lib/motion/tokens'

export interface ShareLabels {
  title: string
  native: string
  copy: string
  copied: string
  x: string
  linkedin: string
  email: string
}

/** Nothing changes it, but React reads the snapshot again once subscribed, after hydration. */
const onceAfterHydration = (changed: () => void) => {
  queueMicrotask(changed)
  return () => {}
}
/** Whether this browser has a share sheet. Never on the server, so hydration matches the HTML. */
const useNativeShare = () =>
  useSyncExternalStore(
    onceAfterHydration,
    () => typeof navigator !== 'undefined' && typeof navigator.share === 'function',
    () => false,
  )

/** The clipboard, and the old selection trick where the async API is missing or refused. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none'
    document.body.appendChild(ta)
    ta.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    ta.remove()
    return ok
  }
}

/** The icons: 24-unit boxes, drawn at 16px in `currentColor`, hidden from assistive tech (the control
 * carries the name). Inline, no icon package. */
const Svg = ({ children, fill }: { children: ReactNode; fill?: boolean }) => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" {...(fill ? { fill: 'currentColor' } : { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const })}>
    {children}
  </svg>
)
const IconShare = () => (
  <Svg>
    <circle cx="18" cy="5" r="3" />
    <circle cx="6" cy="12" r="3" />
    <circle cx="18" cy="19" r="3" />
    <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
  </Svg>
)
const IconLink = () => (
  <Svg>
    <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
    <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
  </Svg>
)
const IconCheck = () => (
  <Svg>
    <path d="M20 6 9 17l-5-5" />
  </Svg>
)
const IconX = () => (
  <Svg fill>
    <path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.65l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23zm-1.16 17.52h1.83L7.08 4.13H5.12z" />
  </Svg>
)
const IconLinkedin = () => (
  <Svg fill>
    <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56z" />
  </Svg>
)
const IconMail = () => (
  <Svg>
    <rect x="2.5" y="4.5" width="19" height="15" rx="2" />
    <path d="m3 6 9 7 9-7" />
  </Svg>
)
const IconNative = () => (
  <Svg>
    <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" />
  </Svg>
)

/** A control's tooltip: its full name, shown on hover and keyboard focus (CSS). The control's
 * `aria-label` says the same, so the tooltip itself is hidden from assistive tech. */
const Tip = ({ children }: { children: ReactNode }) => (
  <span className="lab-tip" data-tip aria-hidden="true">
    {children}
  </span>
)

/**
 * Share (decision 7, revised 30 Nov: "remove share this page from bottom and make the side panel
 * one compact, use icons instead of full names"). In the rail only, from 1200px: one row of icon
 * buttons, its heading an icon too. Copy link, X, LinkedIn and email always; the device's own
 * "Share…" only where the browser has `navigator.share`. No menu to open first. X, LinkedIn and
 * email are plain links that load nothing until pressed. Each control is named by `aria-label` and
 * shows its name in a tooltip. "Link copied" crossfades in 140ms, in the copy button's tooltip and
 * its icon, and goes back after 1.8s. With JavaScript off only the links show, since they work
 * without it.
 */
export function Share({ url, title, path, labels }: { url: string; title: string; path: string; labels: ShareLabels }) {
  const [copied, setCopied] = useState(false)
  const native = useNativeShare()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const links = shareUrls(url, title)

  useEffect(() => () => clearTimeout(timer.current), [])

  const onCopy = async () => {
    if (!(await copyText(url))) return
    track('share', { path, via: 'copy' })
    setCopied(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), LAB.copied.hold)
  }
  const onNative = async () => {
    try {
      await navigator.share({ title, url })
      track('share', { path, via: 'native' })
    } catch {
      /* dismissed */
    }
  }
  const out = { target: '_blank', rel: 'noopener noreferrer' }
  return (
    <div className="lab-share lab-rail-wide lab-rail-sec" data-share="rail" data-rail-section="share">
      <h2 className="lab-share-h">
        <IconShare />
        <span className="sr">{labels.title}</span>
      </h2>
      <div className="lab-share-row" data-share-row>
        <button type="button" className="lab-chip lab-share-btn" data-share-copy data-needs-js data-copied={copied ? '' : undefined} aria-label={labels.copy} onClick={onCopy}>
          <span className="lab-swap">
            <span aria-hidden={copied}>
              <IconLink />
            </span>
            <span aria-hidden={!copied}>
              <IconCheck />
            </span>
          </span>
          <Tip>
            <span className="lab-swap">
              <span aria-hidden={copied}>{labels.copy}</span>
              <span aria-hidden={!copied}>{labels.copied}</span>
            </span>
          </Tip>
        </button>
        <a className="lab-chip lab-share-btn" data-share-x href={links.x} {...out} aria-label={labels.x} onClick={() => track('share', { path, via: 'x' })}>
          <IconX />
          <Tip>{labels.x}</Tip>
        </a>
        <a className="lab-chip lab-share-btn" data-share-linkedin href={links.linkedin} {...out} aria-label={labels.linkedin} onClick={() => track('share', { path, via: 'linkedin' })}>
          <IconLinkedin />
          <Tip>{labels.linkedin}</Tip>
        </a>
        <a className="lab-chip lab-share-btn" data-share-email href={links.email} aria-label={labels.email} onClick={() => track('share', { path, via: 'email' })}>
          <IconMail />
          <Tip>{labels.email}</Tip>
        </a>
        {native ? (
          <button type="button" className="lab-chip lab-share-btn" data-share-native aria-label={labels.native} onClick={onNative}>
            <IconNative />
            <Tip>{labels.native}</Tip>
          </button>
        ) : null}
        <span className="sr" aria-live="polite">
          {copied ? labels.copied : ''}
        </span>
      </div>
    </div>
  )
}
