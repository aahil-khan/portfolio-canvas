import { IndexHead } from '@/components/lab/lists/index-head'
import { Timeline } from '@/components/lab/lists/timeline'
import { ColumnTransition } from '@/components/lab/motion/column-transition'
import { Name } from '@/components/lab/name'
import { profile } from '@/content'
import { getLab } from '@/lib/lab/content'
import { labMetadata } from '@/lib/lab/seo'

import '@/components/lab/lists/lists.css'

export const metadata = labMetadata({ path: '/lab' })

/**
 * The Lab's home (DIRECTION, "The Lab → Home and section pages"; Aahil, 1 Dec: "a clean index page
 * … chronological order"): his name in the Name slot (API.md §6), the one line under it, the
 * sections as links, then one list of every top-level entry, newest first under its year, each
 * with its section and its chapters or notes under it. Nothing pinned, no time words, nothing
 * counting progress (H1–H3).
 *
 * With demo off and nothing written (API.md, "The empty Lab"), it is the head and a short note.
 */
export default function LabHome() {
  const { copy, entries } = getLab()
  const any = entries.some((e) => !e.draft && e.published !== null)
  return (
    <ColumnTransition className="lab-list lab-tl-page">
      <div data-lists="home">
        <IndexHead title={<Name name={profile.name} />} line={copy.homeTitle} />
        {any ? (
          <Timeline home />
        ) : (
          <p className="lab-note box" data-box>
            {copy.homeEmpty}
          </p>
        )}
      </div>
    </ColumnTransition>
  )
}
