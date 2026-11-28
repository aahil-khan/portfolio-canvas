import { twinOf, twinPaths } from '@/lib/lab/markdown-twin'
import { absUrl, pagePathOf, twinPath } from '@/lib/lab/pages'

/*
 * Every page's `.md` twin. `next.config.ts` rewrites `/<page>.md` here (`/index.md` for `/`), so
 * the address a reader adds `.md` to is the one that answers. Generated at build from the data the
 * page renders (`lib/lab/markdown-twin.ts`), with absolute links. While the Lab is hidden it has
 * no twins: they are not generated, and `dynamicParams = false` 404s the rest.
 */
export const dynamic = 'force-static'
export const dynamicParams = false

export function generateStaticParams() {
  return twinPaths().map((p) => ({ path: twinPath(p).slice(1, -'.md'.length).split('/') }))
}

export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const page = pagePathOf((await params).path)
  const md = twinOf(page)
  if (md === null) return new Response('Not found\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  return new Response(md, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      // the page is the canonical address; the twin is another way to read it
      Link: `<${absUrl(page)}>; rel="canonical"`,
    },
  })
}
