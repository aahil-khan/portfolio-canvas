import { getEgg, postEgg, putEgg } from '@/lib/edit/egg-routes'
import { editRoute } from '@/lib/edit/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** The name egg's recordings, decrypted for the owner only (`lib/edit/egg.ts`). */
export const GET = editRoute(false, getEgg)
/** Order, captions and flags; a clip left out is removed. One commit of ciphertext. */
export const PUT = editRoute(true, putEgg)
/** One new recording, already levelled and encoded in the browser. One commit of ciphertext. */
export const POST = editRoute(true, postEgg)
