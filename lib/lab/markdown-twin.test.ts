/**
 * The `.md` twins, `llms.txt` and `llms-full.txt` (plan PR 15): every twin starts with an H1 and
 * links only absolutely; the Lab is left out while hidden and fully present once public; the
 * pages' twins carry their prose and blocks; credits are read from the installed packages.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'

import { llmsFormat } from '../../scripts/check-lab/agents.mjs'
import { SITE_URL } from '../site.ts'
import * as api from './content.ts'
import { labTwin, llmsFullTxt, llmsTxt, twinOf, twinPaths } from './markdown-twin.ts'
import { libraries, pagePathOf, PAGES, pageSource, readLicence, twinPath } from './pages.ts'

const relative = (md: string) =>
  [...md.replace(/```[\s\S]*?```/g, '').matchAll(/\]\(([^)\s]+)/g)].map((m) => m[1]).filter((u) => !/^(https?:\/\/|mailto:)/.test(u))
const LAB = /\/lab(?:[/\s)"#?.]|$)/m

test('twin paths: / is /index.md, and the route maps back', () => {
  assert.equal(twinPath('/'), '/index.md')
  assert.equal(twinPath('/work/x'), '/work/x.md')
  assert.equal(pagePathOf(['index']), '/')
  assert.equal(pagePathOf(['lab', 'index']), '/lab/index')
})

for (const isPublic of [false, true]) {
  const state = isPublic ? 'public' : 'hidden'

  test(`every twin starts with an H1 and links only absolutely (Lab ${state})`, () => {
    const paths = twinPaths(api, isPublic)
    for (const p of paths) {
      const md = twinOf(p, api, isPublic)
      assert.ok(md, `${p} has a twin`)
      assert.match(md, /^# \S/, `${p} starts with an H1`)
      assert.deepEqual(relative(md), [], `${p} links only absolutely`)
      assert.ok(md.includes(`${SITE_URL}${p === '/' ? '' : p}`), `${p} names its page`)
      assert.ok(!/^::|\[\[|\[\^/m.test(md), `${p} keeps none of the Lab's own syntax`)
    }
  })

  test(`llms.txt follows llmstxt.org and lists the Lab exactly when public (${state})`, () => {
    const text = llmsTxt(api, isPublic)
    assert.deepEqual(llmsFormat(text, SITE_URL), [])
    assert.equal(LAB.test(text), isPublic)
    if (isPublic) for (const r of api.routes()) assert.ok(text.includes(`${SITE_URL}${twinPath(r.path)})`), `llms.txt lists ${r.path}`)
    const full = llmsFullTxt(api, isPublic)
    assert.equal(LAB.test(full), isPublic)
    for (const p of twinPaths(api, isPublic)) assert.ok(full.includes(twinOf(p, api, isPublic)!.split('\n')[0]), `llms-full.txt holds ${p}`)
  })
}

test('while hidden, the Lab has no twins and no route lists it', () => {
  assert.ok(!twinPaths(api, false).some((p) => p.startsWith('/lab')))
  for (const r of api.routes().slice(0, 5)) assert.equal(twinOf(r.path, api, false), null)
})

test('every Lab route has a twin, each entry with its title, references and tags', () => {
  const lab = api.getLab()
  for (const r of api.routes()) {
    const md = labTwin(api, r)
    assert.match(md, /^# \S/)
    if (r.kind !== 'entry') continue
    const e = lab.entries.find((x) => x.id === r.entry)!
    const refs = Object.keys(e.refs ?? {})
    if (refs.length && /\[\^/.test(api.bodyOf(e.id))) assert.ok(md.includes(`## ${lab.copy.refsTitle}`), `${r.path} lists its references`)
    for (const tag of e.tags ?? []) assert.ok(md.includes(`${SITE_URL}/lab/tags/${tag})`), `${r.path} links its tag ${tag}`)
  }
})

test("the pages' twins carry their prose, every block written out", () => {
  for (const name of Object.keys(PAGES) as (keyof typeof PAGES)[]) {
    const md = twinOf(PAGES[name].path)!
    for (const h of pageSource(name).match(/^## .+$/gm) ?? []) assert.ok(md.includes(h), `${name}: ${h}`)
    assert.ok(!md.includes('::figure'), `${name}: every block is written out`)
  }
  const colophon = twinOf('/colophon')!
  for (const f of ['Space Grotesk', 'Space Mono', 'Caveat', 'Literata', 'Tiro Devanagari Hindi', 'Noto Naskh Arabic']) assert.ok(colophon.includes(`**${f}**`), f)
  assert.ok(!/kokoro/i.test(colophon), 'no synthesised voice is credited')
})

test('credits are read from the installed packages', () => {
  for (const l of libraries()) {
    for (const p of l.packages) {
      const pkg = JSON.parse(fs.readFileSync(`node_modules/${p.name}/package.json`, 'utf8'))
      assert.equal(p.version, pkg.version, p.name)
      assert.ok(l.licences.some((x) => x.name === readLicence(pkg.license).name || x.url === readLicence(pkg.license).url), `${p.name}'s licence is listed`)
    }
  }
  assert.deepEqual(readLicence('MIT'), { name: 'MIT', url: null })
  assert.deepEqual(readLicence("Standard 'no charge' license: https://gsap.com/standard-license."), { name: "Standard 'no charge' license", url: 'https://gsap.com/standard-license' })
  assert.deepEqual(readLicence('SEE LICENSE AT https://gsap.com/standard-license'), { name: '', url: 'https://gsap.com/standard-license' })
})

test('no Lab tag takes the name of a site page beside it', () => {
  const names = Object.keys(PAGES)
  for (const t of api.getLab().tags) assert.ok(!names.includes(t.id) && !names.includes(t.title), `tag ${t.id}`)
})
