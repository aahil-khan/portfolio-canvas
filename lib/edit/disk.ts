import fs from 'node:fs'
import path from 'node:path'

import { FILES, LAB_BODY_DIR, LAB_STUDY_DIR, type ContentSet } from '../../content/schema/index.ts'
import { isBodyPath } from './paths.ts'

/**
 * The content set as it is on disk: every file in `FILES`, the real Lab set's bodies (by repo
 * path) and its study boards. What `next build` (`content/validate.ts`) and `content:check` hand
 * `validateSet`; `/edit` builds the same thing from GitHub (`service.ts`). Symlinks are skipped,
 * as `/edit` skips them.
 */
export function readContentSet(root: string): ContentSet {
  const set = {} as ContentSet
  for (const f of FILES) {
    try {
      set[f.id] = JSON.parse(fs.readFileSync(path.join(/*turbopackIgnore: true*/ root, f.path), 'utf8'))
    } catch (e) {
      throw new Error(`${f.path}: not valid JSON — ${(e as Error).message}`)
    }
  }
  const bodies: Record<string, string> = {}
  const walk = (rel: string) => {
    const abs = path.join(/*turbopackIgnore: true*/ root, rel)
    if (!fs.existsSync(abs)) return
    for (const d of fs.readdirSync(abs, { withFileTypes: true })) {
      const r = `${rel}/${d.name}`
      if (d.isDirectory()) walk(r)
      else if (d.isFile() && isBodyPath(r)) bodies[r] = fs.readFileSync(path.join(/*turbopackIgnore: true*/ root, r), 'utf8')
    }
  }
  walk(LAB_BODY_DIR)
  const studies: Record<string, unknown> = {}
  const dir = path.join(/*turbopackIgnore: true*/ root, LAB_STUDY_DIR)
  if (fs.existsSync(dir))
    for (const f of fs.readdirSync(dir).filter((f) => /^[a-z0-9][a-z0-9-]*\.json$/.test(f)).sort()) {
      const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as { id?: string }
      studies[data.id || f.slice(0, -5)] = data
    }
  return { ...set, bodies, studies }
}
