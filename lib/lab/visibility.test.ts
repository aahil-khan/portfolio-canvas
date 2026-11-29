/**
 * The Lab's switches in all four states, read from temp copies of `content/data/lab.json`: the
 * committed file is never flipped (plan PR 17 flips it, and only then). `visibility.ts` is copied
 * beside each fake `lab.json` at the same relative path and imported from there, so the test reads
 * the switches exactly as the app does.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import * as api from './content.ts'
import { llmsFullTxt, llmsTxt } from './markdown-twin.ts'
import { labListed } from './visibility.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const source = fs.readFileSync(path.join(here, 'visibility.ts'), 'utf8')

async function switches(state: { public: boolean; demo: boolean }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-visibility-'))
  try {
    fs.mkdirSync(path.join(dir, 'content/data'), { recursive: true })
    fs.mkdirSync(path.join(dir, 'lib/lab'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'content/data/lab.json'), JSON.stringify({ ...state, copy: {} }))
    fs.writeFileSync(path.join(dir, 'lib/lab/visibility.ts'), source)
    return (await import(pathToFileURL(path.join(dir, 'lib/lab/visibility.ts')).href)) as typeof import('./visibility.ts')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

for (const state of [
  { public: false, demo: true, listed: false },
  { public: false, demo: false, listed: false },
  { public: true, demo: true, listed: false },
  { public: true, demo: false, listed: true },
]) {
  test(`public ${state.public}, demo ${state.demo}: the Lab is ${state.listed ? '' : 'not '}listed`, async () => {
    const v = await switches(state)
    assert.equal(v.labPublic, state.public)
    assert.equal(v.labDemo, state.demo)
    assert.equal(v.labListed, state.listed, 'the sitemap, the feed and llms*.txt list the Lab only once it is public with the real set')
  })
}

test('llms.txt and llms-full.txt list the Lab by labListed, not by labPublic', () => {
  assert.equal(llmsTxt(), llmsTxt(api, labListed))
  assert.equal(llmsFullTxt(), llmsFullTxt(api, labListed))
})
