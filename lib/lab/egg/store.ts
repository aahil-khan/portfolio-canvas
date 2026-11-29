/**
 * The name egg on the server: where its sealed files live, the key, and the decrypted manifest.
 * Read by the two route handlers (`app/api/lab/egg/**`) and by the `Name` server component, which
 * learns from it one boolean, whether the egg is on, and nothing else.
 *
 * With no `LAB_EGG_KEY` (Vercel, until Aahil adds it) or no manifest, the egg is off: no counting,
 * no hint, and both routes 404. A key that does not open the manifest, or a manifest that fails
 * `validateEggManifest`, throws, so a build with a wrong key fails instead of shipping a broken egg.
 *
 * Under `LAB_FIXTURE=kinds` the check's fixture stands in (`content/lab/fixture/egg/`, sealed with
 * a test key that is public on purpose and opens nothing else).
 */
import fs from 'node:fs'
import path from 'node:path'

import { EGG_ROUTE, ID_RE, validateEggManifest, type EggClientManifest, type EggManifest } from './manifest.ts'
import { open, parseKey } from './seal.ts'

export const EGG_DIR = 'content/lab/egg'
export const EGG_FIXTURE_DIR = 'content/lab/fixture/egg'
export const MANIFEST_FILE = 'manifest.bin'

// not traced from here (it would take the whole project): `outputFileTracingIncludes` in
// next.config.ts names the sealed files for the two routes that read them
export const eggDir = (root = process.cwd()): string => path.join(/*turbopackIgnore: true*/ root, process.env.LAB_FIXTURE === 'kinds' ? EGG_FIXTURE_DIR : EGG_DIR)

let cached: { key: string; manifest: EggManifest | null } | null = null

/** The decrypted manifest, or null when the egg is off. Throws on a wrong key or a bad manifest. */
export function eggManifest(): EggManifest | null {
  const raw = process.env.LAB_EGG_KEY ?? ''
  if (cached && cached.key === raw) return cached.manifest
  const key = parseKey(raw)
  if (raw.trim() && !key) throw new Error('LAB_EGG_KEY is set, and is not 32 bytes of base64')
  let manifest: EggManifest | null = null
  const file = path.join(/*turbopackIgnore: true*/ eggDir(), MANIFEST_FILE)
  if (key && fs.existsSync(file)) {
    let m: unknown
    try {
      m = JSON.parse(open(fs.readFileSync(file), key).toString('utf8'))
    } catch (e) {
      throw new Error(`LAB_EGG_KEY does not open ${path.relative(process.cwd(), file)} (${(e as Error).message})`)
    }
    const issues = validateEggManifest(m)
    if (issues.length) throw new Error(`the egg's manifest: ${issues.map((i) => `${i.at} ${i.message}`).join('; ')}`)
    manifest = (m as EggManifest).clips.length ? (m as EggManifest) : null
  }
  cached = { key: raw, manifest }
  return manifest
}

/** Is the egg on? The one thing a page learns. */
export const eggOn = (): boolean => eggManifest() !== null

/** The manifest as the browser receives it: each clip's id swapped for its URL. */
export function clientManifest(m: EggManifest): EggClientManifest {
  return { clips: m.clips.map(({ id, ...rest }) => ({ ...rest, src: `${EGG_ROUTE}/${id}` })) }
}

/** One clip's audio, decrypted in memory, or null when the id is not one of the manifest's. */
export function clipAudio(id: string): Buffer | null {
  const m = eggManifest()
  const key = parseKey(process.env.LAB_EGG_KEY)
  if (!m || !key || !ID_RE.test(id) || !m.clips.some((c) => c.id === id)) return null
  const file = path.join(/*turbopackIgnore: true*/ eggDir(), `${id}.bin`)
  if (!fs.existsSync(file)) return null
  return open(fs.readFileSync(file), key)
}

/**
 * A clip's media type, from its first bytes: `npm run egg` writes Ogg Opus, and `/edit` writes
 * Ogg Opus, or WAV from a browser with no Opus encoder, or MP3 or M4A as uploaded.
 */
export function audioType(b: Uint8Array): string {
  const at = (s: string, i = 0) => [...s].every((c, j) => b[i + j] === c.charCodeAt(0))
  if (at('RIFF') && at('WAVE', 8)) return 'audio/wav'
  if (at('ftyp', 4)) return 'audio/mp4'
  if (at('ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'audio/mpeg'
  return 'audio/ogg'
}
