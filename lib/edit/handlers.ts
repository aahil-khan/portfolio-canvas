import type { Git } from './github.ts'
import { json } from './respond.ts'
import { saveFiles } from './service.ts'

/**
 * The editor's route handlers that hold logic, apart from their `route.ts` files, so the tests can
 * run them through `editRoute` (the guard) over the fake GitHub. Each `route.ts` is one line.
 */

/** Room for a save of `MAX_FILES` files at their limits would be far over this: a request is capped first. */
export const MAX_REQUEST = 2 * 1024 * 1024

/** Reads a JSON body of at most `max` bytes, counting bytes rather than characters. */
export async function readBody(req: Request, max: number): Promise<unknown> {
  const declared = Number(req.headers.get('content-length') ?? 0)
  if (declared > max) throw new RangeError('body too large')
  const buf = new Uint8Array(await req.arrayBuffer())
  if (buf.length > max) throw new RangeError('body too large')
  return JSON.parse(new TextDecoder().decode(buf))
}

/**
 * `PUT /api/edit/content`: several files, one commit. Body:
 * `{ files: [{ path, content: string | null, sha: string | null }], message? }`.
 */
export async function putFiles(git: Git, req: Request): Promise<Response> {
  let body: { files?: unknown; message?: unknown }
  try {
    body = (await readBody(req, MAX_REQUEST)) as typeof body
  } catch (e) {
    return e instanceof RangeError ? json({ ok: false, message: 'Too big — one save is at most 2 MB.' }, 413) : json({ ok: false, message: 'That was not valid JSON.' }, 400)
  }
  const message = typeof body?.message === 'string' ? body.message.slice(0, 200) : ''
  const r = await saveFiles(git, body?.files, message)
  return json(r, r.ok ? 200 : r.status)
}
