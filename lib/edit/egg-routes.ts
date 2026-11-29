import { EGG_X_ROBOTS } from '../lab/egg/manifest.ts'
import { parseRange } from '../lab/egg/gate.ts'
import { MAX_AUDIO, MAX_EGG_JSON, addEggClip, eggClip, eggKey, loadEgg, reviseEgg } from './egg.ts'
import type { Git } from './github.ts'
import { readBody } from './handlers.ts'
import { NO_STORE, json } from './respond.ts'

/**
 * The egg panel's route handlers, apart from their `route.ts` files so the tests run them through
 * `editRoute` (the session gate and, on every write, the Origin check) over the fake GitHub.
 * Every response is `no-store` and `noindex`; the audio is also `nosniff` and inline.
 */

/** Room for the multipart framing and the measured envelope around one upload. */
export const MAX_ADD_REQUEST = MAX_AUDIO + 128 * 1024

/** `GET /api/edit/egg`: the recordings on main, decrypted for the signed-in owner. */
export const getEgg = async (git: Git) => json(await loadEgg(git, eggKey()))

/** `PUT /api/edit/egg`: `{ base, clips: [{ id, caption, parts?, loud?, effect?, blowFrom?, finale? }] }`, the whole list. */
export async function putEgg(git: Git, req: Request): Promise<Response> {
  let body: unknown
  try {
    body = await readBody(req, MAX_EGG_JSON)
  } catch (e) {
    return e instanceof RangeError ? json({ ok: false, message: 'Too big' }, 413) : json({ ok: false, message: 'That was not valid JSON.' }, 400)
  }
  const r = await reviseEgg(git, eggKey(), body)
  return json(r, r.ok ? 200 : r.status)
}

/** Reads at most `max` bytes of the body, whatever Content-Length claims, or throws RangeError. */
async function capped(req: Request, max: number): Promise<Uint8Array> {
  if (Number(req.headers.get('content-length') ?? 0) > max) throw new RangeError('body too large')
  const reader = req.body?.getReader()
  if (!reader) return new Uint8Array()
  const chunks: Uint8Array[] = []
  let n = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    n += value.length
    if (n > max) {
      await reader.cancel().catch(() => {})
      throw new RangeError('body too large')
    }
    chunks.push(value)
  }
  const out = new Uint8Array(n)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}

/** `POST /api/edit/egg`, multipart: `file` (the audio), `meta` (JSON: caption, parts?, loud?, duration, envelope, gain?) and `base`. */
export async function postEgg(git: Git, req: Request): Promise<Response> {
  const tooBig = () => json({ ok: false, message: `Too big — a recording is at most ${MAX_AUDIO / 1024 / 1024} MB` }, 413)
  let form: FormData
  try {
    const raw = await capped(req, MAX_ADD_REQUEST)
    form = await new Response(raw as BodyInit, { headers: { 'content-type': req.headers.get('content-type') ?? '' } }).formData()
  } catch (e) {
    return e instanceof RangeError ? tooBig() : json({ ok: false, message: 'That was not a form' }, 400)
  }
  const file = form.get('file')
  if (!(file instanceof Blob)) return json({ ok: false, message: 'No file' }, 400)
  if (file.size > MAX_AUDIO) return tooBig()
  let meta: unknown
  try {
    meta = JSON.parse(String(form.get('meta') ?? ''))
  } catch {
    return json({ ok: false, message: 'Missing what was measured' }, 400)
  }
  const r = await addEggClip(git, eggKey(), new Uint8Array(await file.arrayBuffer()), meta, form.get('base') ?? undefined)
  return json(r, r.ok ? 200 : r.status)
}

const AUDIO_HEADERS = { ...NO_STORE, 'X-Robots-Tag': EGG_X_ROBOTS, 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff' }

/** `GET /api/edit/egg/<id>`: one recording, decrypted, for the panel's player. Ranges, for Safari. */
export async function getEggClip(git: Git, req: Request, id: string): Promise<Response> {
  const clip = await eggClip(git, eggKey(), id)
  if (!clip) return new Response('Not found', { status: 404, headers: AUDIO_HEADERS })
  const size = clip.bytes.length
  const base = { ...AUDIO_HEADERS, 'Content-Type': clip.type, 'Accept-Ranges': 'bytes' }
  const range = parseRange(req.headers.get('range'), size)
  if (range === 'bad') return new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${size}` } })
  if (!range) return new Response(clip.bytes as BodyInit, { headers: { ...base, 'Content-Length': String(size) } })
  const body = clip.bytes.slice(range.start, range.end + 1)
  return new Response(body as BodyInit, { status: 206, headers: { ...base, 'Content-Length': String(body.length), 'Content-Range': `bytes ${range.start}-${range.end}/${size}` } })
}
