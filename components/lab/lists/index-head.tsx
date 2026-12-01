import Link from 'next/link'
import type { ReactNode } from 'react'

import { getLab, routes } from '@/lib/lab/content'

import './lists.css'

/**
 * The head of the home and of a section page (DIRECTION, "The Lab → Home and section pages"): the
 * heading (his name on the home, the section's name on its page) at `--lab-fs-list`, the home's one
 * line, then the sections as plain links with how many entries each holds. On a section page "All"
 * leads them, back to the home, and the page's own section is marked. Nothing else: the list starts
 * under the rule.
 */
export function IndexHead({ title, line, current }: { title: ReactNode; line?: string; current?: string }) {
  const { copy, sections, entries } = getLab()
  const shown = sections.filter((s) => routes().some((r) => r.kind === 'section' && r.path === `/lab/${s.id}`))
  const count = (id: string) => entries.filter((e) => e.section === id && !e.draft && e.published !== null).length
  return (
    <div className="lab-ihead" data-list-head="">
      <h1 className="lab-ihead-title">{title}</h1>
      {line ? <p className="lab-ihead-line">{line}</p> : null}
      {shown.length ? (
        <nav className="lab-ihead-secs" aria-label={copy.homeSections}>
          {current ? (
            <Link className="lab-ihead-all" href="/lab">
              {copy.listsAll}
            </Link>
          ) : null}
          {shown.map((s) => (
            <Link key={s.id} href={`/lab/${s.id}`} aria-current={s.id === current ? 'page' : undefined} data-section-link={s.id}>
              {s.title}
              <span className="lab-ihead-n">{count(s.id)}</span>
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  )
}
