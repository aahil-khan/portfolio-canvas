'use client'

import { optInToDoor } from '@/lib/canvas/door'
import { track } from '@/lib/events'

/**
 * Back to the desk (plan PR 16, the approved PR 3 mockup's `back-desk`): a framed pill, first in
 * the bar on desktop; on a phone a 44px row of its own under the bar, with one line of reassurance.
 *
 * Server-rendered and hidden by CSS until `<html data-from="desk">`, which the door's boot script
 * (`doorBootScript`, in the root layout) writes before first paint while `lab.from` is `desk`. So it never shifts the
 * page in, never renders as a hydration mismatch, and with JavaScript off it never shows, since it
 * would then only mean the desk's own link in the footer.
 *
 * A full page load to `/canvas`, opted into the door's cross-document transition; the canvas
 * then restores its cards and camera and shrinks the Lab back into its window (lib/canvas/door.ts).
 */
export function BackToDesk({ label, hint }: { label: string; hint?: string }) {
  const back = (
    // a full page load: leaving the Lab must not carry its look onto the canvas
    <a
      className="lab-back"
      href="/canvas"
      data-back-desk
      onClick={() => {
        track('back_to_desk', {})
        optInToDoor()
      }}
    >
      <svg className="lab-back-arr" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M16 10H4M9 5l-5 5 5 5" />
      </svg>
      {label}
    </a>
  )
  if (!hint) return back
  return (
    <div className="lab-back-row" data-back-row>
      {back}
      <span className="lab-back-hint">{hint}</span>
    </div>
  )
}
