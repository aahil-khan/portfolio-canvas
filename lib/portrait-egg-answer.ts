/**
 * The portrait egg's answer check, as pure functions, so it is tested without a server. Only the
 * route (`app/api/portrait-egg`) runs it: the accepted answers live in `content/data/eggs.json`,
 * which no page imports, so they are never in the browser beside the photo they open.
 *
 * Plain TypeScript with no imports.
 */

/** The longest answer worth comparing; anything longer is wrong without reading it. */
export const ANSWER_MAX = 200

/**
 * Lowercase, letters only, and runs of a repeated letter collapsed to one.
 *
 *   "  AaLoo! " → "alo"      "aalu" → "alu"      "ALLOO" → "alo"
 *
 * Transliterating आलू has no single right answer (aloo, aaloo, alu, aalu are all fair) and
 * someone typing a joke answer into a hidden prompt should not be graded on spelling. Applied to
 * both sides of the comparison, so the accepted list in content stays human-readable.
 */
export const squash = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/(.)\1+/g, '$1')

/** Is `answer` one of `accepted`, as `squash` reads them? An answer that squashes to nothing never is. */
export function answerMatches(answer: unknown, accepted: unknown): boolean {
  if (typeof answer !== 'string' || answer.length > ANSWER_MAX || !Array.isArray(accepted)) return false
  const a = squash(answer)
  return !!a && accepted.some((x) => typeof x === 'string' && squash(x) === a)
}

/** The answer a request body carries (`{"answer": "…"}`), or null for anything else. */
export function answerOf(body: string): string | null {
  if (body.length > ANSWER_MAX * 4) return null
  try {
    const v = JSON.parse(body) as { answer?: unknown }
    return v && typeof v === 'object' && typeof v.answer === 'string' ? v.answer : null
  } catch {
    return null
  }
}
