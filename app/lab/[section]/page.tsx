import { notFound } from 'next/navigation'

import { IndexHead } from '@/components/lab/lists/index-head'
import { Timeline } from '@/components/lab/lists/timeline'
import { ColumnTransition } from '@/components/lab/motion/column-transition'
import { getLab, routes } from '@/lib/lab/content'
import { labBreadcrumbLd, labMetadata } from '@/lib/lab/seo'
import { jsonLd } from '@/lib/seo/json-ld'

import '@/components/lab/lists/lists.css'

/** A section: `/lab/<section>` (API.md §3), one for every section with a top-level entry. */
export const dynamicParams = false

export function generateStaticParams() {
  return routes()
    .filter((r) => r.kind === 'section')
    .map((r) => ({ section: r.path.split('/')[2] }))
}

type Params = Promise<{ section: string }>

const sectionOf = (id: string) => (routes().some((r) => r.kind === 'section' && r.path === `/lab/${id}`) ? getLab().sections.find((s) => s.id === id) : undefined)

export async function generateMetadata({ params }: { params: Params }) {
  const { section } = await params
  const s = sectionOf(section)
  return s ? labMetadata({ title: s.title, description: s.thesis, path: `/lab/${s.id}` }) : labMetadata()
}

/**
 * A section page (DIRECTION, "The Lab → Home and section pages"): the section's name, the sections
 * as links with this one marked, then the home's list for this section alone, newest first under
 * its year, each entry's chapters or notes listed under it in full. Every entry of the section
 * appears once (H3).
 */
export default async function SectionPage({ params }: { params: Params }) {
  const { section: id } = await params
  const section = sectionOf(id)
  if (!section) notFound()
  return (
    <>
      {/* the trail to this page; jsonLd() escapes <, so no field can close the script */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(labBreadcrumbLd(`/lab/${section.id}`)) }} />
      <ColumnTransition className="lab-list lab-tl-page">
        <div data-lists="section" data-section={section.id}>
          <IndexHead title={section.title} current={section.id} />
          <Timeline section={section.id} />
        </div>
      </ColumnTransition>
    </>
  )
}
