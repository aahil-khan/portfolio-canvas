import { editCopy } from '@/content/edit'
import { postPreview } from '@/lib/edit/preview'
import { editRoute } from '@/lib/edit/route'

export const dynamic = 'force-dynamic'

/** A draft Lab body, rendered by the Lab's own pipeline, and the draft set's issues. Writes nothing. */
export const POST = editRoute(true, async (_git, req) => postPreview(req, editCopy.lab.figureStandIn))
