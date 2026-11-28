import { llmsFullTxt } from '@/lib/lab/markdown-twin'

/* Every page's `.md` twin in one file, in the sitemap's order (`lib/lab/markdown-twin.ts`). */
export const dynamic = 'force-static'

export function GET() {
  return new Response(llmsFullTxt(), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
