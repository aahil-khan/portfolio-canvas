import 'server-only'

import fs from 'node:fs'
import path from 'node:path'

import eggs from '@/content/data/eggs.json' with { type: 'json' }
import { isEggPhoto, repoPathOf } from '@/lib/edit/paths'
import { answerMatches } from '@/lib/portrait-egg-answer'

/**
 * The portrait egg's photo, on the server. Read by the About section (`components/site/sections.tsx`),
 * which learns one boolean from it, and by `app/api/portrait-egg`, which serves the photo once a
 * POST carries the right answer to the question asked ten taps in.
 *
 * The photo lives in `content/eggs/`, never `public/`, and its name and the accepted answers live
 * in `content/data/eggs.json`, which only this module imports. All three used to be public: the
 * photo at a static URL, its path in `profile.json` and the answers in `site.json`, both of which
 * several pages bundle whole into their client JavaScript. Brave Search found it (Aahil, 28 Nov).
 * `server-only` makes a client import fail the build, and `scripts/check-portrait-egg.mjs` proves
 * after a build that nothing static names the photo or holds an answer.
 */

const TYPES: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }

// `outputFileTracingIncludes` in next.config.ts carries content/eggs/ with the route that reads it
const fileOf = (): string | null => {
  const ref = (eggs as { portraitHidden?: unknown }).portraitHidden
  return isEggPhoto(ref) ? path.join(/*turbopackIgnore: true*/ process.cwd(), repoPathOf(ref)) : null
}

/** Is the egg armed? The one thing a page learns: a photo is named and is there. */
export function portraitEggOn(): boolean {
  const file = fileOf()
  return !!file && fs.existsSync(file)
}

/** The photo's bytes and type for the right answer; null for a wrong one, or when there is no photo. */
export function portraitEggPhoto(answer: unknown): { bytes: Buffer; type: string } | null {
  const file = fileOf()
  if (!file || !answerMatches(answer, (eggs as { portraitAnswers?: unknown }).portraitAnswers) || !fs.existsSync(file)) return null
  return { bytes: fs.readFileSync(file), type: TYPES[path.extname(file).slice(1)] }
}
