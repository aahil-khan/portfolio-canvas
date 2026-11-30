/**
 * Links to another origin open in a new tab (Aahil, 30 Nov: "external links should always open in
 * new tabs"). One rule, read by every place the Lab, `/agents` and `/colophon` render an `<a>`:
 * Markdown bodies (`lib/lab/markdown/pipeline.ts`), references, an entry's repo and live links, the
 * glossary, the preview cards, the credits. Internal links stay in the tab.
 *
 * An href as written (`/lab/…`, `#ref-x`, `mailto:`) is internal unless it is absolute http(s).
 * An href the browser has resolved (`a.href` is always absolute) needs `origin` to tell a page here
 * from one elsewhere: pass `location.origin`, in client-only code. The server never passes one, so
 * what it renders and what hydrates agree.
 */

/** What a link to another origin carries. `noreferrer` implies `noopener`; both are said, for old engines and for the check. */
export const NEW_TAB = { target: '_blank', rel: 'noopener noreferrer' } as const

/** Whether `href` leads to another origin. Never throws. */
export function isOut(href: string | null | undefined, origin?: string): boolean {
  if (!href || !/^https?:\/\//i.test(href)) return false
  if (origin === undefined) return true
  try {
    return new URL(href).origin !== origin
  } catch {
    return false
  }
}

/** The attributes to spread on an `<a>`: `NEW_TAB` for a link out, nothing for one here. */
export function newTab(href: string | null | undefined, origin?: string): typeof NEW_TAB | Record<string, never> {
  return isOut(href, origin) ? NEW_TAB : {}
}
