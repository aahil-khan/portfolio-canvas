import { putFiles } from '@/lib/edit/handlers'
import { labMeta } from '@/lib/edit/lab-meta'
import { json } from '@/lib/edit/respond'
import { editRoute } from '@/lib/edit/route'
import { load } from '@/lib/edit/service'

export const dynamic = 'force-dynamic'

/** Everything the editor opens with: each content file and its blob sha, the Lab's bodies, what is in public/, and what the Lab's forms are drawn from. */
export const GET = editRoute(false, async (git, _req, session) => json({ ...(await load(git)), labMeta: labMeta(), login: session.login }))

/** Several files in one commit, by the path allowlist (`lib/edit/paths.ts`): the Lab's JSON and bodies. */
export const PUT = editRoute(true, putFiles)
