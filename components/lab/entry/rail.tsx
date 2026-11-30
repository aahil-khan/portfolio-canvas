'use client'

import { useEffect, useRef, type ReactNode } from 'react'

import type { TocItem } from '@/components/lab/entry/body'
import { prefersReducedMotion } from '@/lib/motion/reduced'

/**
 * The rail (decision 6, revised 27 and 30 Nov; DIRECTION "Layout"). From 1200px in the Side panel
 * layout it is a column beside the text, centred with it and there from the first screen: one sticky
 * box as tall as the room under the bar. On this page always shows every heading in full and never
 * scrolls; Share is one row of icons; the rest (Links to this page, Related, Tags) share what room is
 * left, each keeping its heading and scrolling its own list when it is long, down to its heading
 * alone (CSS). Below 1200px, and in the Centred layout, it is a block after the text, without On
 * this page or Share.
 *
 * On this page marks the heading being read (`aria-current="location"`): the last heading to pass a
 * line just under the bar, found by an IntersectionObserver on the headings. Its accent bar slides
 * between them in 180ms.
 */
export function Rail({ label, toc, children }: { label: string; toc: TocItem[]; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null)

  // each scrolling list says whether there is more below or above it (`data-more`, `data-less`), so
  // CSS can fade that edge: a reader sees a list continues even where scrollbars are hidden. What
  // shows is snapped to whole items: `--rail-top` and `--rail-cut` are where the first and last items
  // wholly inside the list begin and end, and the mask hides anything past them, so no line is ever
  // cut through (30 Nov). The mask moves nothing, so the room the sections share never changes.
  useEffect(() => {
    const rail = ref.current
    if (!rail) return
    const lists = [...rail.querySelectorAll<HTMLElement>('[data-rail-list]')]
    const edge = (l: HTMLElement) => {
      const more = l.scrollTop + l.clientHeight < l.scrollHeight - 2
      const less = l.scrollTop > 2
      l.toggleAttribute('data-more', more)
      l.toggleAttribute('data-less', less)
      if (!more && !less) return
      const { top, cut } = wholeItems(l)
      l.style.setProperty('--rail-top', `${less ? top : 0}px`)
      l.style.setProperty('--rail-cut', `${more ? cut : l.clientHeight}px`)
    }
    const ro = new ResizeObserver(() => lists.forEach(edge))
    const onScroll = (e: Event) => edge(e.currentTarget as HTMLElement)
    for (const l of lists) {
      ro.observe(l)
      if (l.firstElementChild) ro.observe(l.firstElementChild)
      l.addEventListener('scroll', onScroll, { passive: true })
      edge(l)
    }
    return () => {
      ro.disconnect()
      for (const l of lists) l.removeEventListener('scroll', onScroll)
    }
  }, [])

  // On this page: the heading being read
  useEffect(() => {
    const rail = ref.current
    if (!rail || toc.length < 2) return
    const heads = toc.map((t) => document.getElementById(t.id)).filter((h): h is HTMLElement => !!h)
    const links = [...rail.querySelectorAll<HTMLAnchorElement>('[data-toc] a')]
    const bar = rail.querySelector<HTMLElement>('[data-toc-bar]')
    let current = -2
    /** The reading line: just under the bar. The heading being read is the last one above it. */
    const lineY = () => (document.querySelector('[data-bar]')?.getBoundingClientRect().bottom ?? 56) + 32
    const mark = () => {
      const line = lineY() + 1
      let cur = -1
      heads.forEach((h, i) => {
        if (h.getBoundingClientRect().top <= line) cur = i
      })
      if (cur === current) return
      current = cur
      links.forEach((a, i) => (i === cur ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')))
      const a = links[cur]
      if (bar) {
        bar.style.opacity = a ? '1' : '0'
        if (a) {
          bar.style.height = `${a.offsetHeight}px`
          bar.style.transform = `translateY(${a.offsetTop}px)`
        }
      }
    }
    // Observers say when a heading crosses the reading line (one watches below it, one the strip above
    // it); rects are read then, never per scroll frame. A jump far enough to carry a heading past the
    // whole screen crosses neither, so the end of any scroll marks once more.
    const line = Math.round(lineY())
    const below = new IntersectionObserver(mark, { rootMargin: `-${line}px 0px 0px 0px` })
    const above = new IntersectionObserver(mark, { rootMargin: `0px 0px -${Math.max(0, window.innerHeight - line)}px 0px` })
    heads.forEach((h) => (below.observe(h), above.observe(h)))
    window.addEventListener('scrollend', mark)
    mark()
    // a jump from the list scrolls the heading clear of the bar
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('[data-toc] a')
      if (!a) return
      const h = document.getElementById(a.getAttribute('href')!.slice(1))
      if (!h) return
      e.preventDefault()
      const y = h.getBoundingClientRect().top + window.scrollY - 72
      if (window.__lenis && !prefersReducedMotion()) window.__lenis.scrollTo(y)
      else window.scrollTo({ top: y, behavior: 'instant' })
      history.replaceState(null, '', `#${h.id}`)
    }
    rail.addEventListener('click', onClick)
    return () => {
      below.disconnect()
      above.disconnect()
      window.removeEventListener('scrollend', mark)
      rail.removeEventListener('click', onClick)
    }
  }, [toc])

  return (
    <aside ref={ref} className="lab-rail" data-rail aria-label={label}>
      <div className="lab-rail-in" data-rail-in>
        {children}
      </div>
    </aside>
  )
}

/**
 * On this page: the entry's headings, when it has two or more. Desktop only (CSS). Never a scrolling
 * list: every heading shows in full, and the rail's other sections give way to it (Aahil, 30 Nov:
 * "on this page section should never be put under a scroll bar").
 */
export function Toc({ title, toc }: { title: string; toc: TocItem[] }) {
  if (toc.length < 2) return null
  return (
    <nav className="lab-toc lab-rail-wide lab-rail-sec" data-toc data-rail-section="toc" aria-labelledby="lab-toc-h">
      <h2 className="end-h lab-rail-h" id="lab-toc-h">
        {title}
      </h2>
      <div className="lab-toc-track">
        <span className="lab-toc-bar" data-toc-bar aria-hidden="true" />
        <ol>
          {toc.map((t) => (
            <li key={t.id}>
              <a href={`#${t.id}`}>{t.text}</a>
            </li>
          ))}
        </ol>
      </div>
    </nav>
  )
}

/**
 * Where the items wholly inside a scrolling list begin and end, in px from its top edge (its padding
 * box, which is what it shows). With none wholly inside, both are 0 and nothing shows.
 */
function wholeItems(list: HTMLElement): { top: number; cut: number } {
  const box = list.getBoundingClientRect()
  let top = Infinity
  let cut = 0
  for (const li of list.querySelectorAll('li')) {
    const r = li.getBoundingClientRect()
    const t = r.top - box.top
    const b = r.bottom - box.top
    if (t < -0.5 || b > list.clientHeight + 0.5) continue
    top = Math.min(top, t)
    cut = Math.max(cut, b)
  }
  return top === Infinity ? { top: 0, cut: 0 } : { top: Math.floor(top), cut: Math.ceil(cut) }
}

/** A rail section's list: from 1200px it scrolls on its own when long (CSS), apart from the page. */
export function RailList({ children }: { children: ReactNode }) {
  return (
    <div className="lab-rail-list" data-rail-list data-lenis-prevent>
      {children}
    </div>
  )
}
