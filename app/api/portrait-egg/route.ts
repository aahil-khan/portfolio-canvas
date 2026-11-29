import { manifestAllowed } from '@/lib/lab/egg/gate'
import { EGG_X_ROBOTS } from '@/lib/lab/egg/manifest'
import { portraitEggPhoto } from '@/lib/portrait-egg'
import { answerOf } from '@/lib/portrait-egg-answer'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/*
 * The portrait egg's photo itself. Ten taps on the About portrait ask a question; the answer comes
 * here as `{"answer": "…"}`, is checked against `content/data/eggs.json` (which no page imports,
 * so the answers are never in the browser), and only the right one gets the photo, which the page
 * shows from a blob: URL, so no address of it ever reaches the page. Like the name egg's manifest,
 * only a POST from this site's own pages is read (`manifestAllowed`). A GET, a cross-site POST, a
 * wrong answer, or a request while no photo is set all get the same bare 404 as a path that does
 * not exist. robots.txt disallows the path, and every response asks not to be indexed.
 */
const HEADERS = {
  'X-Robots-Tag': `${EGG_X_ROBOTS}, noimageindex`,
  'Cache-Control': 'private, no-store',
  'Content-Disposition': 'inline',
  'X-Content-Type-Options': 'nosniff',
}
const notFound = () => new Response('Not Found', { status: 404, headers: { ...HEADERS, 'Content-Type': 'text/plain' } })

export async function POST(req: Request) {
  if (!manifestAllowed(req.method, req.headers)) return notFound()
  if (Number(req.headers.get('content-length') ?? 0) > 4096) return notFound()
  const photo = portraitEggPhoto(answerOf(await req.text().catch(() => '')))
  if (!photo) return notFound()
  return new Response(new Uint8Array(photo.bytes), {
    headers: { ...HEADERS, 'Content-Type': photo.type, 'Content-Length': String(photo.bytes.length) },
  })
}

export const GET = notFound
