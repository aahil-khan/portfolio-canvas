import { manifestAllowed } from '@/lib/lab/egg/gate'
import { EGG_X_ROBOTS } from '@/lib/lab/egg/manifest'
import { clientManifest, eggManifest } from '@/lib/lab/egg/store'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/*
 * The name egg's manifest (captions, the clips' URLs, the finale), decrypted in memory. The client
 * asks for it only after the tenth press on his name. It answers only a POST from this site's own
 * pages; a GET, a cross-site POST, or any request while the egg is off (no LAB_EGG_KEY) gets the
 * same bare 404 as a path that does not exist.
 */
const HEADERS = {
  'X-Robots-Tag': EGG_X_ROBOTS,
  'Cache-Control': 'private, no-store',
  'Content-Disposition': 'inline',
}
const notFound = () => new Response('Not Found', { status: 404, headers: { ...HEADERS, 'Content-Type': 'text/plain' } })

export function POST(req: Request) {
  if (!manifestAllowed(req.method, req.headers)) return notFound()
  const m = eggManifest()
  if (!m) return notFound()
  return new Response(JSON.stringify(clientManifest(m)), { headers: { ...HEADERS, 'Content-Type': 'application/json' } })
}

export const GET = notFound
