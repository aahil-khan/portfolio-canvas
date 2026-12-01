import Link from 'next/link'

import { getLab, pathOf } from '@/lib/lab/content'
import { timeline } from '@/lib/lab/lists'
import type { Entry } from '@/lib/lab/types'
import { fill, formatDay, pad2 } from '@/lib/lab/view'

import './lists.css'

/**
 * The home's and a section page's one list (DIRECTION, "The Lab → Home and section pages"): every
 * top-level entry, newest first by the day it was written, under its year. A row is its date, its
 * title, its subtitle where the entry has one, and on the home its section. A series' chapters and
 * a study's notes sit under their entry: on the home as one line (a chapter by its number, a note by
 * its title), on a section page one per line with their titles.
 *
 * Every link in a row is a plain inline link inside its `<li>`, never a grid or flex item (which
 * would make it a block), so the row reads as a line of the list rather than as controls (the
 * check's rules 5, 7 and 14), and each previews its entry (API.md §5).
 */
export function Timeline({ section, home = false }: { section?: string; home?: boolean }) {
  const { copy, entries, sections } = getLab()
  const years = timeline(entries, section)
  const title = (id: string) => sections.find((s) => s.id === id)?.title ?? id
  return (
    <div className="lab-tl" data-timeline="">
      {years.map(({ year, rows }) => (
        <section key={year} className="lab-tl-year" data-year={year} aria-labelledby={`lab-y-${year}`}>
          <h2 id={`lab-y-${year}`} className="lab-tl-yh">
            {year}
          </h2>
          <ol className="lab-tl-list">
            {rows.map(({ entry: e, kids }) => (
              <li key={e.id} className="lab-tl-row" data-row={e.id} data-kind={e.kind} data-home={home ? '' : undefined}>
                {/* a date in its year's group needs no year: judge it against that year */}
                <time className="lab-tl-when" dateTime={e.published ?? undefined}>
                  {e.published ? formatDay(e.published, `${year}-01-01`) : null}
                </time>
                <div className="lab-tl-main">
                  <Link className="lab-tl-title" href={pathOf(e)} data-preview={`entry:${e.id}`} data-row-title="">
                    {e.title}
                  </Link>
                  {e.subtitle ? (
                    <p className="lab-tl-sub" data-row-sub="">
                      {e.subtitle}
                    </p>
                  ) : null}
                  {kids.length ? home ? <KidLine entry={e} kids={kids} label={copy.chapterNo} /> : <KidRows entry={e} kids={kids} /> : null}
                </div>
                {/* in a span, so the link stays inline running text rather than a grid item */}
                {home ? (
                  <span className="lab-tl-sec">
                    <Link href={`/lab/${e.section}`} data-row-section={e.section}>
                      {title(e.section)}
                    </Link>
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  )
}

const num = (e: Entry) => (e.kind === 'chapter' ? pad2(e.order) : null)

/** The home: a series' chapters as their numbers, a study's notes as their titles, on one line. */
function KidLine({ entry, kids, label }: { entry: Entry; kids: Entry[]; label: string }) {
  const series = entry.kind === 'series'
  return (
    <span className="lab-tl-kidline" data-row-kids="">
      {kids.map((k) => (
        <Link
          key={k.id}
          href={pathOf(k)}
          data-preview={`entry:${k.id}`}
          data-row-title=""
          aria-label={series && num(k) ? `${fill(label, { n: num(k)! })}: ${k.title}` : undefined}
        >
          {series && num(k) ? <span data-num="">{num(k)}</span> : k.title}
        </Link>
      ))}
    </span>
  )
}

/** A section page: each chapter or note on its own line, its number (or a dot) and its title. */
function KidRows({ entry, kids }: { entry: Entry; kids: Entry[] }) {
  const series = entry.kind === 'series'
  return (
    <ol className="lab-tl-kids" data-row-kids="">
      {kids.map((k) => (
        <li key={k.id}>
          <span data-num="" aria-hidden={series ? undefined : true}>
            {series && num(k) ? num(k) : '·'}
          </span>
          <span>
            <Link href={pathOf(k)} data-preview={`entry:${k.id}`} data-row-title="">
              {k.title}
            </Link>
          </span>
        </li>
      ))}
    </ol>
  )
}
