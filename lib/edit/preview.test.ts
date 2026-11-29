/**
 * The body preview: the Lab's own pipeline, written out by an allowlist. It imports
 * `server-only`, so it runs in a child, as the pipeline's own tests do (`lib/lab/markdown/child.ts`).
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'

import { inChild } from '../lab/markdown/child.ts'
import { withLab } from './test-fixture.ts'

const MOD = pathToFileURL(path.resolve(import.meta.dirname, 'preview.ts')).href

interface Out {
  html?: string
  error?: string
  issues: { path: string; message: string }[]
}

function previewOf(body: string): Out {
  const set = withLab()
  set.bodies = { 'content/lab/bench/first.md': body }
  return inChild<Out>(`
    const { preview } = await import(${JSON.stringify(MOD)})
    out(await preview(${JSON.stringify(set)}, [], 'first', 'Figure'))
  `)
}

test('raw HTML in a body renders as the characters typed, never as markup', () => {
  const r = previewOf('Hello <script>alert(1)</script> and <img src=x onerror=alert(2)> [[t:k|a term]].\n')
  assert.equal(r.error, undefined)
  assert.ok(r.html)
  assert.doesNotMatch(r.html, /<script|<img/i)
  assert.match(r.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.match(r.html, /<a href="\/lab\/glossary#t-k" data-preview="term:k">a term<\/a>/)
})

test('a link to nowhere is the error the build would give, and the issues come with it', () => {
  const r = previewOf('See [[nowhere|this]].\n')
  assert.match(r.error ?? '', /does not exist/)
  assert.ok(r.issues.some((i) => i.path === 'lab.bodies.first' && /names no entry/.test(i.message)))
})

test('a javascript: link is refused by the pipeline, so it never reaches the page', () => {
  const r = previewOf('[click](javascript:alert(1)) with [[t:k|a term]]\n')
  assert.match(r.error ?? '', /not http\(s\), mailto/)
})

test('the allowlist writer drops what a body cannot produce', () => {
  const html = inChild<string>(`
    const { toHtml } = await import(${JSON.stringify(MOD)})
    const React = await import('react')
    const h = React.createElement
    out(toHtml(h('div', null,
      h('script', null, 'alert(1)'),
      h('a', { href: 'javascript:alert(1)', onClick: 'x' }, 'bad'),
      h('img', { src: '//evil.example/x.png', alt: 'a"b' }),
      h('span', { style: { color: 'var(--ink)', background: 'url(x)' } }, '<b>'),
    )))
  `)
  assert.equal(html, '<div>alert(1)<a>bad</a><img alt="a&quot;b"><span style="color:var(--ink)">&lt;b&gt;</span></div>')
})

test('a path that browsers read as another host (/\\x.com, //x.com) is dropped from href and src', () => {
  const html = inChild<string>(`
    const { toHtml } = await import(${JSON.stringify(MOD)})
    const React = await import('react')
    const h = React.createElement
    out(toHtml(h('p', null,
      h('a', { href: '/\\\\x.com' }, 'a'),
      h('a', { href: '//x.com' }, 'b'),
      h('img', { src: '/\\\\x.com/p.png', alt: 'c' }),
      h('a', { href: '/lab/ok' }, 'd'),
      h('img', { src: '/lab/ok.webp', alt: 'e' }),
    )))
  `)
  assert.equal(html, '<p><a>a</a><a>b</a><img alt="c"><a href="/lab/ok">d</a><img src="/lab/ok.webp" alt="e"></p>')
})
