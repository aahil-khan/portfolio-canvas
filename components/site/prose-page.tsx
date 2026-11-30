import 'server-only'

import type { ReactNode } from 'react'

import { DocBar, DocFoot } from '@/components/site/doc'
import { site } from '@/content'
import { getLab } from '@/lib/lab/content'
import { renderBody } from '@/lib/lab/markdown/pipeline'
import {
  citation,
  endpoints,
  fetchExample,
  fonts,
  libraries,
  packagesLine,
  pageHead,
  pageSource,
  type Block,
  type PageName,
} from '@/lib/lab/pages'
import { newTab } from '@/lib/new-tab'

/**
 * `/agents` and `/colophon`: a site page, on the sub-pages' surface (`components/site/doc.tsx`),
 * themed by the site's theme. The prose is `content/pages/<name>.md` through the Lab's Markdown
 * pipeline, on the server; each `::figure{of="<block>"}` in it is a block drawn from data
 * (`lib/lab/pages.ts`). Its `.md` twin writes out the same prose and blocks
 * (`lib/lab/markdown-twin.ts`). Server-rendered, complete with JavaScript off, with no control
 * that needs a script.
 */
export async function ProsePage({ name }: { name: PageName }) {
  const { copy } = getLab()
  const head = pageHead(name, copy)
  const home = { href: '/', label: site.workPage.home }

  const block = (b: Block): ReactNode => {
    switch (b) {
      case 'endpoints':
        return (
          <ul className="prose__windows">
            {endpoints(copy).map((e) => (
              <li className="prose__win" key={e.label}>
                <p className="prose__bar">{e.href ? <a href={e.href} {...newTab(e.href)}><code>{e.label}</code></a> : <code>{e.label}</code>}</p>
                <p className="prose__in">{e.text}</p>
              </li>
            ))}
          </ul>
        )
      case 'fetch':
        return (
          <div className="prose__win">
            <p className="prose__bar">{copy.agentsFetchLabel}</p>
            <pre className="prose__in">
              <code>{fetchExample(head.path)}</code>
            </pre>
          </div>
        )
      case 'cite':
        return (
          <div className="prose__win">
            <p className="prose__bar">{copy.agentsCiteLabel}</p>
            <p className="prose__in prose__cite">{citation(copy, head)}</p>
          </div>
        )
      case 'fonts': {
        const [before, after = ''] = copy.colophonFontBy.split('{by}')
        return (
          <ul className="prose__credits">
            {fonts().map((f) => (
              <li key={f.family}>
                <b>{f.family}</b>
                <span>{f.role}</span>
                <span className="prose__meta">
                  {before}
                  <a href={f.url} {...newTab(f.url)}>
                    {f.by}
                  </a>
                  {after} · {f.licence}
                </span>
              </li>
            ))}
          </ul>
        )
      }
      case 'libraries':
        return (
          <ul className="prose__credits">
            {libraries().map((l) => (
              <li key={l.name}>
                <b>
                  <a href={l.url} {...newTab(l.url)}>
                    {l.name}
                  </a>
                </b>
                <span>{l.role}</span>
                <span className="prose__meta">
                  <code>{packagesLine(l.packages)}</code> ·{' '}
                  {l.licences.map((x, i) => (
                    <span key={x.name}>
                      {i ? ', ' : ''}
                      {x.url ? (
                        <a href={x.url} {...newTab(x.url)}>
                          {x.name}
                        </a>
                      ) : (
                        x.name
                      )}
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        )
    }
  }

  const body = await renderBody(pageSource(name), {
    // the prose links to pages and the web, never into the Lab's own syntax
    entryHref: () => null,
    termHref: () => null,
    tagHref: () => null,
    refs: {},
    components: { figure: ({ of }) => block(of as Block) },
  })

  return (
    <main data-scroll-page className="site" data-prose-page={name}>
      <DocBar back={home} />

      <article className="doc prose-page">
        <p className="doc__meta">{head.meta}</p>
        <h1>{head.title}</h1>
        <p className="doc__lede">{head.lede}</p>

        <div className="prose">{body}</div>

        <DocFoot back={home} />
      </article>
    </main>
  )
}

