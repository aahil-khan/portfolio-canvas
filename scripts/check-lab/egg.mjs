/**
 * Rule EG: nothing of the name egg reaches a public file. Lane module for scripts/check-lab.mjs,
 * the name egg's recordings (Aahil, 28 Nov, night: "ensure nothing else can reach these
 * recordings, last time brave search picked up my meme photo").
 *
 *   EG  `public/audio/name` does not exist, and nothing under `public/` is audio. In every built
 *       output (`.next`, and every build beside it: `.next/fixture`, a keyed proof build) neither `static/` (every
 *       client chunk) nor the prerendered pages and payloads under `server/app` (HTML, RSC, the
 *       sitemap, feeds, llms.txt, the .md twins) hold any clip's hash, any caption, any part of a
 *       caption, or Ogg audio; and both of the egg's routes carry its sealed files in their server
 *       traces (`*.nft.json`, what each function holds on Vercel). The real set's hashes are its sealed files' names, so they are
 *       checked with or without the key; its captions need the key (LAB_EGG_KEY, or `.env.local`),
 *       and the rule says when it ran without them. The fixture's are opened with its test key.
 *
 * Needs only the build, no browser.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { open, parseKey } from '../../lib/lab/egg/seal.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (e.isFile()) out.push(p)
  }
  return out
}

function localKey() {
  if (process.env.LAB_EGG_KEY) return parseKey(process.env.LAB_EGG_KEY)
  const env = path.join(ROOT, '.env.local')
  if (!fs.existsSync(env)) return null
  return parseKey(/^\s*LAB_EGG_KEY\s*=\s*"?([^"\n]*)"?\s*$/m.exec(fs.readFileSync(env, 'utf8'))?.[1])
}

/** One set's needles: every clip's hash, and with the key every caption and caption part. */
function needles(dir, key) {
  const abs = path.join(ROOT, dir)
  const ids = fs.existsSync(abs) ? fs.readdirSync(abs).filter((f) => /^[0-9a-f]{32}\.bin$/.test(f)).map((f) => f.slice(0, 32)) : []
  let captions = null
  if (key && fs.existsSync(path.join(abs, 'manifest.bin'))) {
    const m = JSON.parse(open(fs.readFileSync(path.join(abs, 'manifest.bin')), key).toString('utf8'))
    captions = m.clips.flatMap((c) => [c.caption, ...(c.parts ?? []).map((p) => p.text)]).filter((t) => t.length >= 6)
    for (const c of m.clips) if (!ids.includes(c.id)) ids.push(c.id)
  }
  return { ids, captions }
}

const OGG = Buffer.from('OggS')

const ruleEG = {
  id: 'EG',
  title: 'Nothing of the name egg in public/ or any built client chunk, static file or prerendered page: no hash, no caption, no audio',
  needs: ['build'],
  async run() {
    const fail = []
    const notes = []
    if (fs.existsSync(path.join(ROOT, 'public/audio/name'))) fail.push('public/audio/name exists: nothing of the egg lives under public/')
    const real = needles('content/lab/egg', localKey())
    const fixtureKey = parseKey(fs.readFileSync(path.join(ROOT, 'content/lab/fixture/egg/fixture-key.txt'), 'utf8'))
    const fixture = needles('content/lab/fixture/egg', fixtureKey)
    if (real.captions === null) notes.push(`no LAB_EGG_KEY here: the real set's ${real.ids.length} hashes are checked, its captions are not`)
    const all = [
      ...real.ids.map((n) => ({ n, what: 'a real clip hash' })),
      ...(real.captions ?? []).map((n) => ({ n, what: 'a real caption' })),
      ...fixture.ids.map((n) => ({ n, what: 'a fixture clip hash' })),
      ...(fixture.captions ?? []).map((n) => ({ n, what: 'a fixture caption' })),
    ]

    const scan = (files, label) => {
      let count = 0
      for (const f of files) {
        const buf = fs.readFileSync(f)
        count++
        const rel = path.relative(ROOT, f)
        if (buf.subarray(0, 4).equals(OGG) || /\.(ogg|opus|wav|mp3|m4a|bin)$/i.test(f)) {
          fail.push(`${rel}: audio or a sealed file in ${label}`)
          continue
        }
        const text = buf.toString('utf8')
        for (const { n, what } of all)
          if (text.includes(n)) {
            fail.push(`${rel}: holds ${what} (${n.slice(0, 12)}…)`)
            break
          }
      }
      return count
    }

    const pub = scan(walk(path.join(ROOT, 'public')), 'public/')
    // `.next`, and every other build beside it (`.next/fixture`, or a proof build made with the real key)
    const nested = fs.existsSync(path.join(ROOT, '.next')) ? fs.readdirSync(path.join(ROOT, '.next')).map((d) => `.next/${d}`) : []
    const dists = ['.next', ...nested].filter((d) => fs.existsSync(path.join(ROOT, d, 'static')))
    if (!dists.length) return { notBuilt: 'no build output (.next/static) to scan' }
    for (const d of dists) {
      const stat = scan(walk(path.join(ROOT, d, 'static')), `${d}/static`)
      const appFiles = walk(path.join(ROOT, d, 'server/app'))
      const pages = scan(
        appFiles.filter((f) => /\.(html|rsc|body|meta|json|txt|xml|md)$/.test(f) && !f.endsWith('.nft.json')),
        `${d}/server/app`,
      )
      // the server traces (what each function carries on Vercel): the egg's two routes must carry its
      // sealed files, or they would find nothing there. Other functions carry them too, through the
      // Lab loaders' computed paths: ciphertext, server-side, and already public in the repo
      const traces = appFiles.filter((f) => f.endsWith('.nft.json'))
      const lists = (f) => /content\/lab\/(fixture\/)?egg\/[0-9a-f]{32}\.bin/.test(fs.readFileSync(f, 'utf8'))
      const eggTraces = traces.filter((f) => /server\/app\/api\/lab\/egg\//.test(f))
      const carrying = eggTraces.filter(lists).length
      if (traces.length && carrying < 2) fail.push(`${d}: the egg's routes carry its sealed files in ${carrying} of 2 traces (outputFileTracingIncludes)`)
      notes.push(`${d}: ${stat} static files and ${pages} prerendered pages and payloads scanned; the egg's 2 routes carry its sealed files in ${carrying} traces`)
    }
    notes.push(`public/: ${pub} files; needles: ${real.ids.length} real hashes${real.captions ? `, ${real.captions.length} real captions and parts` : ''}, ${fixture.ids.length} fixture hashes, ${fixture.captions?.length ?? 0} fixture captions and parts`)
    return { fail, notes }
  },
}
export default ruleEG
