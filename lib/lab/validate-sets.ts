/**
 * Runs `validateLab` over **both** sets, the real one and the demo one, whichever is active
 * (API.md, "Demo mode"), and names each issue's file. Called by `content/validate.ts` (at
 * `next build`) and `scripts/check-content.ts` (`npm run content:check`).
 *
 * Plain TypeScript with relative `.ts` imports, so Node runs it with `--experimental-strip-types`.
 */
import fs from 'node:fs'
import path from 'node:path'

import { validateNameClips } from '../edit/rules.ts'
import { loadSet, SET_PATHS, type LabSet, type SetName } from './content.ts'
import { validateLab, type LabIssue } from './rules.ts'

export interface LabSetIssue extends LabIssue {
  set: SetName
  /** The file to fix, relative to the repo root. */
  file: string
}

/** The file an issue's path points into. */
function fileOf(set: LabSet, issue: LabIssue): string {
  const p = SET_PATHS[set.name]
  const [head, key] = issue.path.split(/[.[]/)
  if (head === 'bodies') return set.bodyFiles[key] ?? p.bodies
  if (head === 'terms') return p.terms
  if (head === 'figures') return p.figures
  if (head === 'unfurls') return p.unfurls
  if (head === 'studies') return `${p.studies}/${key}.json`
  if (head === 'copy') return SET_PATHS.real.content
  return p.content
}

export function validateLabSets({ root = process.cwd(), sets = ['real', 'demo'] as SetName[] } = {}): LabSetIssue[] {
  const exists = (publicPath: string) => fs.existsSync(path.join(root, 'public', publicPath.slice(1)))
  // his recordings for the name's easter egg live in the real file only, whichever set is active
  const file = SET_PATHS.real.content
  let clips: unknown
  try {
    clips = (JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')) as { nameClips?: unknown }).nameClips
  } catch {
    clips = undefined // a missing or broken file is loadSet's to report
  }
  // only with the real set: the build and content:check run the real set through validateSet,
  // which holds nameClips itself, and ask this for the demo set alone
  const clipIssues: LabSetIssue[] = sets.includes('real') ? validateNameClips(clips, exists).map((i) => ({ ...i, rule: 'L', set: 'real', file })) : []
  return clipIssues.concat(sets.flatMap((name) => {
    const set = loadSet(name, { root })
    // `copy` is shared, so its issues are reported once, with the real set. A real link with no
    // unfurl is a warning (Aahil adds links at /edit, which cannot run the unfurl script); the
    // demo set's cards all come from the script, so there it stays an error
    return validateLab(set.lab, set.bodies, exists, { missingUnfurl: name === 'real' ? 'warn' : 'error' })
      .filter((i) => name === 'real' || !i.path.startsWith('copy'))
      .map((i) => ({ ...i, set: name, file: fileOf(set, i) }))
  }))
}

export const formatLabIssue = (i: LabSetIssue) => `${i.file}: ${i.path}: ${i.message} [${i.set} set, rule ${i.rule}${i.warning ? ', warning' : ''}]`
