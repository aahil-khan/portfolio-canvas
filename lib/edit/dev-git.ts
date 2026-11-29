import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { FILES, LAB_BODY_DIR, LAB_STUDY_DIR } from '../../content/schema/index.ts'
import { fakeGit, type FakeGit } from './fake-github.ts'
import { EGGS_DIR } from './paths.ts'

/**
 * The in-memory repo behind `EDIT_DEV_FAKE`: a copy of this working tree's content, the Lab's
 * bodies and study boards, public/ and the eggs' photos (content/eggs/),
 * taken on first use. Saves land here and vanish on restart — nothing is written to disk.
 * With `EDIT_DEV_EGG=fixture`, the egg's sealed files are the check's fixture ones.
 */

let git: FakeGit | null = null

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

export function devGit(): FakeGit {
  if (git) return git
  // turbopackIgnore: this only runs under EDIT_DEV_FAKE in `next dev`; without it the production
  // build traces the whole repo into the server bundle
  const root = process.cwd()
  const files: Record<string, Uint8Array> = {}
  for (const f of FILES) files[f.path] = readFileSync(path.join(/*turbopackIgnore: true*/ root, f.path))
  for (const dir of ['public', LAB_BODY_DIR, LAB_STUDY_DIR, EGGS_DIR].filter((d) => existsSync(path.join(/*turbopackIgnore: true*/ root, d))))
    for (const abs of walk(path.join(/*turbopackIgnore: true*/ root, dir))) files[path.relative(root, abs).split(path.sep).join('/')] = readFileSync(abs)
  // EDIT_DEV_EGG=fixture: the egg panel works on the check's 13 fixture clips (and their public test
  // key, as LAB_EGG_KEY), never on the real recordings
  if (process.env.EDIT_DEV_EGG === 'fixture') {
    for (const p of Object.keys(files)) if (p.startsWith('content/lab/egg/')) delete files[p]
    for (const p of Object.keys(files)) {
      const m = /^content\/lab\/fixture\/egg\/([^/]+\.bin)$/.exec(p)
      if (m) files[`content/lab/egg/${m[1]}`] = files[p]
    }
  }
  git = fakeGit(files)
  return git
}
