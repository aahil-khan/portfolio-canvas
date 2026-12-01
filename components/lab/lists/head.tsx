import Link from 'next/link'
import type { ReactNode } from 'react'

import './lists.css'

/**
 * The top of the index, a tag page and the glossary: the eyebrow (its "The Lab" a link home,
 * underlined as running text is), the title at the entry title's size, and the line under it. The
 * home and the section pages have their own head (`IndexHead`).
 */
export function ListHead({
  lab,
  eyebrow,
  title,
  lede,
  children,
}: {
  /** The words "The Lab", linked to the home. */
  lab: string
  /** Anything after them ("· a tag"), already worded by the copy. */
  eyebrow?: string
  title: string
  lede?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="lab-lhead" data-list-head="">
      <p className="lab-eyebrow lab-lhead-eyebrow">
        <Link href="/lab">
          {lab}
        </Link>
        {eyebrow ? <span>{eyebrow}</span> : null}
      </p>
      <h1 className="lab-lhead-title">{title}</h1>
      {lede ? <p className="lab-lhead-lede">{lede}</p> : null}
      {children}
    </div>
  )
}
