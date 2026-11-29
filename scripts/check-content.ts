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
import { validateAll } from '../lib/edit/rules.ts'
import { formatLabIssue, validateLabSets } from '../lib/lab/validate-sets.ts'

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
const { issues, warnings } = validateAll(set, (p) => existsSync(path.join(root, 'public', p.slice(1))))
for (const w of warnings) console.warn(`  ! ${w.file ?? 'content/data'}: ${w.path}: ${w.message}`)
const all = validateLabSets({ root, sets: ['demo'] })
// a real link with no unfurl yet is a warning: printed, never a failure
const lab = all.filter((i) => !i.warning)
for (const i of all.filter((i) => i.warning)) console.warn(`  ! ${formatLabIssue(i)}`)
if (issues.length || lab.length) {
  for (const i of issues) console.error(`  • ${i.file ?? 'content/data'}: ${i.path}: ${i.message}`)
  for (const i of lab) console.error(`  • ${formatLabIssue(i)}`)
  const n = issues.length + lab.length
  console.error(`\n${n} problem${n === 1 ? '' : 's'} in content/data/ and the Lab's sets`)
  process.exit(1)
}
console.log(`content/data: ${FILES.length} files valid; the Lab: real and demo sets valid`)
