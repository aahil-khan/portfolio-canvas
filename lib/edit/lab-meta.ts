import { ENTRY_FIELDS, figureField, imageField, refField, sectionField, tagField, termField } from '../../content/schema/lab.ts'
import { INSTRUMENT_SCHEMAS } from '../lab/instruments/schemas.ts'
import { KINDS, LEAD_CHAINS, TOP_LEVEL_KINDS } from '../lab/types.ts'

/**
 * What the editor's Lab forms are drawn from, sent with the content (`GET /api/edit/content`) rather
 * than imported, so the client renders the Lab's fields without loading any Lab code. All of it is
 * plain data: the field trees of `content/schema/lab.ts`, the kinds, each kind's lead chain, and the
 * instrument registry's names (`lib/lab/instruments/schemas.ts`).
 */
export function labMeta() {
  return {
    kinds: KINDS,
    topLevel: TOP_LEVEL_KINDS,
    leadChains: LEAD_CHAINS,
    instruments: Object.keys(INSTRUMENT_SCHEMAS),
    fields: { entry: ENTRY_FIELDS, section: sectionField, tag: tagField, term: termField, figure: figureField, ref: refField, image: imageField },
  }
}

export type LabMeta = ReturnType<typeof labMeta>
