import { getEggClip } from '@/lib/edit/egg-routes'
import { editRoute } from '@/lib/edit/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** One recording's audio, decrypted, for the panel's player; the owner only. */
export const GET = editRoute<{ params: Promise<{ id: string }> }>(false, async (git, req, _s, ctx) => getEggClip(git, req, (await ctx.params).id))
