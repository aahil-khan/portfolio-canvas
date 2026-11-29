#!/usr/bin/env node
/**
 * The portrait egg's photo is a secret, so nothing static may lead to it.
 *
 *   node scripts/check-portrait-egg.mjs        (also run by `npm run content:check`, so by `npm run check`)
 *
 * The photo (`portraitHidden`), its file name, and the answers that open it (`portraitAnswers`,
 * which only the route checks) may appear in none of:
 *
 *   - `public/`: no file there holds its bytes or its name, and `public/eggs/` does not exist;
 *   - every build's `static/` (each client chunk, CSS and media file);
 *   - every build's prerendered pages and payloads under `server/app` (HTML, RSC, the .md twins,
 *     llms.txt, feeds, the sitemap: everything but the server traces).
 *
 * "Its bytes" is the file itself, or a 384-byte run from its middle, raw or as base64, so a copy
 * or an inlined data: URL is caught. "Its name" is the file's stem, the part a crawler would have
 * to guess. An answer is looked for as a quoted string ("aloo", 'aloo', \"aloo\"), the way a
 * bundle or a payload would hold it, so a short word in prose does not count. Brave Search found
 * the photo the last time it was reachable (Aahil, 28 Nov).
 *
 * With no build output it checks `public/` alone and says so. Exits 1 on any finding. Plain
 * JavaScript, so `check-content.ts` (strip-types) and a bare `node` can both run it.
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (e.isFile()) out.push(p)
  }
  return out
}

const readJson = (rel) => {
  const abs = path.join(ROOT, rel)
  return fs.existsSync(abs) ? JSON.parse(fs.readFileSync(abs, 'utf8')) : null
}

/** Where a file field's value lives in the repo: `/eggs/…` under `content/`, anything else under `public/`. */
const repoPathOf = (p) => (p.startsWith('/eggs/') ? `content${p}` : `public${p}`)

/** The hidden photo, as the content names it, or null when there is none. */
function hiddenPhoto(root) {
  const eggs = readJson('content/data/eggs.json')
  const ref = eggs?.portraitHidden
  if (typeof ref !== 'string' || !ref) return null
  const answers = Array.isArray(eggs.portraitAnswers) ? eggs.portraitAnswers.filter((a) => typeof a === 'string' && a.trim()) : []
  const abs = path.join(root, repoPathOf(ref))
  const base = path.posix.basename(ref)
  const stem = base.replace(/\.[^.]+$/, '')
  return { ref, abs, answers, name: stem.length >= 8 ? stem : base, bytes: fs.existsSync(abs) ? fs.readFileSync(abs) : null }
}

export function checkPortraitEgg(root = ROOT) {
  const fail = []
  const notes = []
  const photo = hiddenPhoto(root)
  if (fs.existsSync(path.join(root, 'public/eggs'))) fail.push('public/eggs exists: the eggs folder is content/eggs, never public/')
  if (!photo) {
    notes.push('no hidden portrait configured: nothing to look for')
    return { fail, notes }
  }

  const needles = [{ what: 'its file name', buf: Buffer.from(photo.name) }]
  for (const a of photo.answers)
    for (const q of [`"${a}"`, `'${a}'`, `\\"${a}\\"`]) needles.push({ what: 'an accepted answer', buf: Buffer.from(q) })
  let hash = null
  if (photo.bytes) {
    hash = createHash('sha256').update(photo.bytes).digest('hex')
    const len = Math.min(384, photo.bytes.length)
    const at = Math.floor((photo.bytes.length - len) / 2 / 3) * 3
    const run = photo.bytes.subarray(at, at + len)
    needles.push({ what: 'a run of its bytes', buf: Buffer.from(run) })
    if (run.length >= 96) needles.push({ what: 'a run of its bytes as base64', buf: Buffer.from(run.toString('base64').slice(4, -4)) })
  } else notes.push(`the hidden portrait's file is missing (content:check's rules say where); its name is still checked`)

  // paths are reported relative to the root, the photo's name masked, so output can be pasted anywhere
  const scan = (files, label) => {
    for (const f of files) {
      const buf = fs.readFileSync(f)
      const rel = path.relative(root, f).split(photo.name).join('<hidden>')
      if (hash && buf.length === photo.bytes.length && createHash('sha256').update(buf).digest('hex') === hash) {
        fail.push(`${rel}: is the hidden portrait itself (${label})`)
        continue
      }
      if (path.basename(f).includes(photo.name)) {
        fail.push(`${rel}: is named after the hidden portrait (${label})`)
        continue
      }
      const hit = needles.find((n) => buf.includes(n.buf))
      if (hit) fail.push(`${rel}: holds ${hit.what} (${label})`)
    }
    return files.length
  }

  const pub = scan(walk(path.join(root, 'public')), 'public/')
  notes.push(`public/: ${pub} files scanned`)

  // `.next`, and every build beside it (`.next/fixture`, a keyed proof build)
  const next = path.join(root, '.next')
  const nested = fs.existsSync(next) ? fs.readdirSync(next).map((d) => `.next/${d}`) : []
  const dists = ['.next', ...nested].filter((d) => fs.existsSync(path.join(root, d, 'static')))
  if (!dists.length) notes.push('no build output (.next/static): run `npm run build` first to check the client chunks and prerendered pages too')
  for (const d of dists) {
    const stat = scan(walk(path.join(root, d, 'static')), `${d}/static`)
    const pages = scan(
      walk(path.join(root, d, 'server/app')).filter((f) => /\.(html|rsc|body|meta|json|txt|xml|md)$/.test(f) && !f.endsWith('.nft.json')),
      `${d}/server/app`,
    )
    notes.push(`${d}: ${stat} static files and ${pages} prerendered pages and payloads scanned`)
  }
  return { fail, notes }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { fail, notes } = checkPortraitEgg()
  for (const n of notes) console.log(`  · ${n}`)
  for (const f of fail) console.error(`  • ${f}`)
  if (fail.length) {
    console.error(`\nThe portrait egg's photo is reachable: ${fail.length} finding${fail.length === 1 ? '' : 's'}`)
    process.exit(1)
  }
  console.log("the portrait egg's photo: nothing static leads to it")
}
