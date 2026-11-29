import 'server-only'

import { apps, dockLayout, labApp } from '@/content/apps'
import type { DockNode } from '@/content/apps'
import type { AppDef } from '@/content/types'
import { getLab, homeBands, latest, pathOf } from '@/lib/lab/content'
import { noun, onePerFamily } from '@/lib/lab/lists'
import { plainInline } from '@/lib/lab/text'
import type { Entry } from '@/lib/lab/types'
import { bareillyToday, formatDay, kindWords } from '@/lib/lab/view'
import { labPublic } from '@/lib/lab/visibility'

/**
 * The doors into the Lab (plan PR 16): what each one shows, and whether it exists at all.
 *
 * Every door asks `labPublic` here and nowhere else, so while the Lab is hidden none renders:
 * no nav link, no band on `/`, no Lab window on the canvas, no line on a project page. Server
 * only. The canvas and `/` load no Lab code in the browser (CLAUDE.md, "Dependencies"): these
 * run while their pages render, and only plain data and links reach the client.
 */

export { labPublic }

/** One entry as a door shows it: where it goes, its handwritten day, title and kind in words. */
export interface DoorEntry {
  href: string
  day: string
  iso: string
  title: string
  /** "A chapter from The Shopkeeper", "A build". */
  kind: string
  /** The kind's noun, for a tag: "series", "build". */
  noun: string
  /** Its lede as plain text, or `''`. */
  lede: string
}

function door(e: Entry, today: string): DoorEntry {
  const lab = getLab()
  const parentId = 'parent' in e ? e.parent : undefined
  const parent = parentId ? lab.entries.find((x) => x.id === parentId) : undefined
  return {
    href: pathOf(e),
    day: e.published ? formatDay(e.published, today) : '',
    iso: e.published ?? '',
    title: e.title,
    kind: kindWords(lab.copy, e, parent?.title),
    noun: noun(lab.copy, e.kind, 1),
    lede: plainInline(e.lede ?? ('opening' in e ? e.opening : '') ?? ''),
  }
}

const sectionTitle = (id: string) => getLab().sections.find((s) => s.id === id)?.title ?? id

/**
 * `/`'s From the Lab band: the three newest entries of any kind, at most one per series or study
 * (a chapter stands for its series), and every shown section.
 */
export function bandDoor(today = bareillyToday()) {
  const { copy } = getLab()
  return {
    latest: onePerFamily(latest(Infinity), 3).map((e) => ({ ...door(e, today), section: sectionTitle(e.section) })),
    sections: homeBands().map((b) => ({
      href: `/lab/${b.section.id}`,
      title: b.section.title,
      count: `${b.total} ${noun(copy, 'entry', b.total)}`,
    })),
  }
}

/** The canvas's Lab window: each shown section with its two newest top-level entries. */
export function windowDoor(today = bareillyToday()) {
  return homeBands().map((b) => ({
    href: `/lab/${b.section.id}`,
    title: b.section.title,
    total: b.total,
    entries: b.entries.slice(0, 2).map((e) => door(e, today)),
  }))
}

/** The Lab's chrome copy, for the doors' own lines (`copy.doors*`). */
export const doorsCopy = (): Record<string, string> => getLab().copy

const norm = (u: string) => u.trim().replace(/\/+$/, '').toLowerCase()

/**
 * The Lab's write-up of a project, for "How it was built" on `/work/[slug]`: the build whose
 * `repo` or `live` is one of the project's links. Matched on data both sides already hold, so
 * neither content file names the other. `null` while the Lab is hidden or when none matches.
 */
export function buildFor(links: readonly { href: string }[] | undefined): { href: string; title: string } | null {
  if (!labPublic || !links?.length) return null
  const wanted = new Set(links.map((l) => norm(l.href)))
  const hit = getLab().entries.find(
    (e) => e.kind === 'build' && !e.draft && e.published !== null && [e.repo, e.live].some((u) => u && wanted.has(norm(u))),
  )
  return hit ? { href: pathOf(hit), title: hit.title } : null
}

/**
 * The canvas's apps and dock, with the Lab window in the Words folder only while the Lab is
 * public. `content/apps.ts` declares it (`labApp`) but leaves it out of `apps` and `dockLayout`,
 * because the canvas's client code imports that file and must not load the Lab's switch.
 */
export const deskApps: readonly AppDef[] = labPublic ? [...apps, labApp] : apps

export const deskLayout: readonly DockNode[] = labPublic
  ? dockLayout.map((n) => (n.kind === 'folder' && n.id === labApp.folder ? { ...n, items: [...n.items, labApp.id] } : n))
  : dockLayout
