/**
 * The name egg's files at rest: AES-256-GCM under `LAB_EGG_KEY` (32 bytes, base64). The GitHub
 * repo is public, so every recording and the manifest are committed only as this ciphertext.
 *
 * A sealed file is `EGG1` · 12-byte IV · 16-byte tag · ciphertext. A clip's file is named by the
 * first 32 hex of its ciphertext's SHA-256, so its URL says nothing and cannot be guessed.
 *
 * Server and script only: it needs `node:crypto`. `npm run egg` and the route handlers import it;
 * `check:lab` rule EG proves nothing of the egg reaches a client chunk.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

const MAGIC = Buffer.from('EGG1')
const IV = 12
const TAG = 16

/** The key from its base64 form, or null when it is unset, empty or not 32 bytes. */
export function parseKey(b64: string | undefined): Buffer | null {
  if (!b64 || !b64.trim()) return null
  const k = Buffer.from(b64.trim(), 'base64')
  return k.length === 32 ? k : null
}

export function seal(plain: Buffer | Uint8Array, key: Buffer): Buffer {
  const iv = randomBytes(IV)
  const c = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([c.update(plain), c.final()])
  return Buffer.concat([MAGIC, iv, c.getAuthTag(), body])
}

/** Decrypts, or throws when the file is not one of ours or the key is not the one it was sealed with. */
export function open(sealed: Buffer | Uint8Array, key: Buffer): Buffer {
  const b = Buffer.from(sealed)
  if (b.length < MAGIC.length + IV + TAG || !b.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('not a sealed egg file')
  const iv = b.subarray(MAGIC.length, MAGIC.length + IV)
  const tag = b.subarray(MAGIC.length + IV, MAGIC.length + IV + TAG)
  const d = createDecipheriv('aes-256-gcm', key, iv)
  d.setAuthTag(tag)
  return Buffer.concat([d.update(b.subarray(MAGIC.length + IV + TAG)), d.final()])
}

/** A clip's id: the first 32 hex of its sealed file's SHA-256. */
export const sealedId = (sealed: Buffer | Uint8Array): string => createHash('sha256').update(sealed).digest('hex').slice(0, 32)
