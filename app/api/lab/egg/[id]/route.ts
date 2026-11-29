import { audioAllowed, parseRange } from '@/lib/lab/egg/gate'
import { EGG_X_ROBOTS } from '@/lib/lab/egg/manifest'
import { audioType, clipAudio } from '@/lib/lab/egg/store'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/*
 * One of his recordings, by the hash of its sealed file, decrypted in memory. Only an <audio>
 * element's request (or a same-origin one from a browser without fetch metadata) is answered;
 * anything else, an unknown id, or the egg being off gets a bare 404. Ranges, because Safari
 * plays media only from a server that answers them.
 */
const HEADERS = {
  'X-Robots-Tag': EGG_X_ROBOTS,
  'Cache-Control': 'private, max-age=600',
  'Content-Disposition': 'inline',
}
const notFound = () => new Response('Not Found', { status: 404, headers: { ...HEADERS, 'Cache-Control': 'private, no-store', 'Content-Type': 'text/plain' } })

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!audioAllowed(req.headers)) return notFound()
  const audio = clipAudio((await params).id)
  if (!audio) return notFound()
  const size = audio.length
  const range = parseRange(req.headers.get('range'), size)
  const base = { ...HEADERS, 'Content-Type': audioType(audio), 'Accept-Ranges': 'bytes' }
  if (range === 'bad') return new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${size}` } })
  if (!range) return new Response(new Uint8Array(audio), { headers: { ...base, 'Content-Length': String(size) } })
  const body = new Uint8Array(audio.subarray(range.start, range.end + 1))
  return new Response(body, {
    status: 206,
    headers: { ...base, 'Content-Length': String(body.length), 'Content-Range': `bytes ${range.start}-${range.end}/${size}` },
  })
}
