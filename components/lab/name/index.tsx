import { NameTip } from '@/components/lab/name/name-tip'
import { getLab, nameClips } from '@/lib/lab/content'

import './name.css'

/**
 * His name (API.md §6), wherever a Lab page says it. The first word, "Aahil", is double-underlined
 * and, once the page's script runs, a button whose tooltip shows it in Devanagari and Arabic
 * script, and carries the easter egg of his own recordings when there are any (`NameTip`). The
 * rest of the name follows as plain text.
 *
 * A server component, so the tooltip's words (`copy.name*`) and the recordings (`nameClips`) come
 * from `content/data/lab.json` without a caller passing them: render it from server components only.
 */
export function Name({ name }: { name: string }) {
  const { copy } = getLab()
  const [first, ...rest] = name.trim().split(/\s+/)
  return (
    <>
      <NameTip
        word={first}
        clips={nameClips()}
        labels={{
          tip: copy.nameTipLabel,
          devanagari: copy.nameDevanagari,
          arabic: copy.nameArabic,
          hint: copy.nameEggHint,
          progress: copy.nameEggProgress,
          found: copy.nameEggFound,
          foundLine: copy.nameEggFoundLine,
          ready: copy.nameEggReady,
          count: copy.nameEggCount,
          muted: copy.nameEggMuted,
        }}
      />
      {rest.length ? ` ${rest.join(' ')}` : null}
    </>
  )
}
