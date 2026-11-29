'use client'

import { useEffect, useId, useRef, useState } from 'react'

import type { site } from '@/content'

/** Where the photo comes from: a POST carrying the answer, answered with the image itself, or a 404. */
const PHOTO_ROUTE = '/api/portrait-egg'

export interface PortraitProps {
  /** The front photo, under public/. Absent: the 4:5 placeholder. */
  src?: string
  alt: string
  /** The placeholder's line, while there is no photo. */
  pending: string
  /** Is there a hidden photo to find? The page learns this and nothing else about it. */
  armed: boolean
  egg: (typeof site)['portraitEgg']
}

/**
 * The About portrait, and the secret behind it.
 *
 * Ten taps on the photo asks a question; one particular answer flips the card. The whole thing
 * is deliberately invisible until you go looking — no hint, no cursor change, nothing in the
 * markup that reads as a control until the question is actually on screen.
 *
 * The egg only arms itself when the server says there is a hidden photo (`armed`), so the
 * component degrades to a plain framed photo (or the placeholder) rather than counting taps
 * toward a reveal that has nothing to reveal.
 *
 * Everything arrives as props from the About section, a server component, and nothing here
 * imports content: `profile.json` would bring every field of it into this page's JavaScript. The
 * hidden photo has no address the page knows, and the page does not know the answer either: the
 * answer is sent in a same-origin POST (`app/api/portrait-egg`), which checks it on the server and
 * answers a right one with the photo itself, shown from a blob: URL. So neither the photo's name,
 * nor a URL that serves it, nor the answer that opens it is in the HTML, the RSC payload or any
 * chunk (scripts/check-portrait-egg.mjs).
 *
 * Accessibility: the photo stays presentational and the tap count is a pointer-only affordance —
 * a decorative image should not be in the tab order. The moment the question appears it becomes
 * a real labelled form, and the flipped state is announced, so the *outcome* is reachable even
 * though the trigger is a game.
 */

/** The photo for a right answer, as a blob: URL decoded and ready to show; null for a wrong one. */
async function ask(answer: string): Promise<string | null> {
  const res = await fetch(PHOTO_ROUTE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ answer }),
  })
  if (!res.ok) return null
  const url = URL.createObjectURL(await res.blob())
  // decoded before the card turns, so the back face is never blank mid-flip
  const img = new Image()
  img.src = url
  await img.decode().catch(() => {})
  return url
}

export function Portrait({ src, alt, pending, armed, egg }: PortraitProps) {
  const [taps, setTaps] = useState(0)
  const [asking, setAsking] = useState(false)
  const [answer, setAnswer] = useState('')
  const [wrong, setWrong] = useState(false)
  const [flipped, setFlipped] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const [hidden, setHidden] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)

  // the blob: URL lives as long as the card does
  useEffect(() => () => void (hidden && URL.revokeObjectURL(hidden)), [hidden])

  if (!src) {
    return (
      <div className="about__photo about__photo--empty reveal">
        <span>
          {pending}
          <br />4 : 5
        </span>
      </div>
    )
  }

  const onTap = () => {
    if (!armed || flipped || asking) return
    const next = taps + 1
    setTaps(next)
    if (next >= egg.taps) {
      setAsking(true)
      setTaps(0)
      /* focus lands on the input so a keyboard can finish what a pointer started */
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (checking) return
    setChecking(true)
    // the server is the only judge: a wrong answer, or no answer at all, is a 404 like any other
    const url = await ask(answer).catch(() => null)
    setChecking(false)
    if (url) {
      setHidden(url)
      setFlipped(true)
      setAsking(false)
      setWrong(false)
      setAnswer('')
    } else {
      setWrong(true)
      setAnswer('')
      inputRef.current?.focus()
    }
  }

  return (
    <div className="portrait reveal">
      <div className="portrait__card" data-flipped={flipped ? '1' : '0'}>
        {/* pointer-only by design: a decorative photo should not be in the tab order */}
        <div className="portrait__face portrait__face--front" onClick={onTap}>
          {/* eslint-disable-next-line @next/next/no-img-element -- static asset, fixed 4:5 frame */}
          <img src={src} alt={alt} />
        </div>

        {armed ? (
          <div className="portrait__face portrait__face--back">
            {/*
              Not in the server HTML at all: the photo only exists once the question asked ten
              taps in has had a right answer, so crawlers never see it or its alt text.
            */}
            {hidden ? (
              // eslint-disable-next-line @next/next/no-img-element -- a blob: URL, fixed 4:5 frame
              <img src={hidden} alt={egg.hiddenAlt} />
            ) : null}
            <p className="portrait__caption">{egg.caption}</p>
          </div>
        ) : null}
      </div>

      {asking ? (
        <form className="portrait__ask" onSubmit={onSubmit}>
          <label htmlFor={inputId}>{egg.question}</label>
          <div className="portrait__row">
            <input
              id={inputId}
              ref={inputRef}
              value={answer}
              onChange={(e) => {
                setAnswer(e.target.value)
                setWrong(false)
              }}
              autoComplete="off"
              aria-describedby={wrong ? `${inputId}-err` : undefined}
            />
            <button type="submit" disabled={checking}>
              {egg.submit}
            </button>
          </div>
          {/* assertive: the field is cleared on a wrong answer, so silence would be confusing */}
          {wrong ? (
            <p className="portrait__wrong" id={`${inputId}-err`} role="alert">
              {egg.wrong}
            </p>
          ) : null}
          <button type="button" className="portrait__dismiss" onClick={() => setAsking(false)}>
            {egg.dismiss}
          </button>
        </form>
      ) : null}

      {flipped ? (
        <button type="button" className="portrait__dismiss" onClick={() => setFlipped(false)}>
          {egg.flipBack}
        </button>
      ) : null}
    </div>
  )
}
