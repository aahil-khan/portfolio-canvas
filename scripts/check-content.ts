/**
 * Validates `content/data/*.json` with the same rules `/edit` and `next build` use.
 *
 *   npm run content:check
 *
 * The Lab's two sets (real and demo) go through `validateLab` too.
 *
 * Seconds instead of a full build — the quick check after a hand edit, and the one the
 * update-content skill runs before it commits.
 */
import { existsSync } from 'node:fs'
import path from 'node:path'

import { FILES } from '../content/schema/index.ts'
import { readContentSet } from '../lib/edit/disk.ts'
import { repoPathOf } from '../lib/edit/paths.ts'
import { validateAll } from '../lib/edit/rules.ts'
import { formatLabIssue, validateLabSets } from '../lib/lab/validate-sets.ts'
import { checkPortraitEgg } from './check-portrait-egg.mjs'

const root = path.resolve(import.meta.dirname, '..')
let set
try {
  set = readContentSet(root)
} catch (e) {
  console.error((e as Error).message)
  process.exit(1)
}

// the site and the real Lab set, through the rules every /edit save runs; the demo set, which
// /edit never writes, through validateLab directly
const { issues, warnings } = validateAll(set, (p) => existsSync(path.join(root, repoPathOf(p))))
for (const w of warnings) console.warn(`  ! ${w.file ?? 'content/data'}: ${w.path}: ${w.message}`)
const all = validateLabSets({ root, sets: ['demo'] })
// a real link with no unfurl yet is a warning: printed, never a failure
const lab = all.filter((i) => !i.warning)
for (const i of all.filter((i) => i.warning)) console.warn(`  ! ${formatLabIssue(i)}`)
// the portrait egg's photo: in no public file, client chunk or prerendered page (scripts/check-portrait-egg.mjs)
const egg = checkPortraitEgg(root)
if (issues.length || lab.length || egg.fail.length) {
  for (const i of issues) console.error(`  • ${i.file ?? 'content/data'}: ${i.path}: ${i.message}`)
  for (const i of lab) console.error(`  • ${formatLabIssue(i)}`)
  for (const f of egg.fail) console.error(`  • the portrait egg: ${f}`)
  const n = issues.length + lab.length + egg.fail.length
  console.error(`\n${n} problem${n === 1 ? '' : 's'} in content/data/, the Lab's sets and the portrait egg`)
  process.exit(1)
}
console.log(`content/data: ${FILES.length} files valid; the Lab: real and demo sets valid`)
console.log(`the portrait egg's photo: nothing static leads to it (${egg.notes.join('; ')})`)
