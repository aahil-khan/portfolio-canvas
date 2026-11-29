import { llmsTxt } from '@/lib/lab/markdown-twin'

/*
 * The site's map for language models, in the llmstxt.org format: an H1, a blockquote, then
 * sections of links to each page's `.md` twin (`lib/lab/markdown-twin.ts`). Built at build time
 * from the same data as the pages. The Lab is listed only once it is public.
 */
export const dynamic = 'force-static'

export function GET() {
  return new Response(llmsTxt(), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
