'use client'

import { useId, useState, type MouseEvent } from 'react'

import { editCopy } from '@/content/edit'

const C = editCopy.lab.body

/** What the preview route last said about this body. */
export interface Rendered {
  html?: string
  error?: string
  pending: boolean
}

/**
 * A Lab body: Markdown on the left, the Lab's own render of it on the right (stacked, with a
 * Write / Preview switch, on a phone). The render comes from `/api/edit/preview`, so no Markdown
 * code runs here; it is HTML written by that route's allowlist, and `/edit`'s CSP runs no script
 * that is not Next's own. Links in it do not navigate away from the editor.
 */
export function MarkdownField({ value, onChange, rendered, issues }: { value: string; onChange: (v: string) => void; rendered: Rendered; issues: string[] }) {
  const id = useId()
  const [tab, setTab] = useState<'write' | 'preview'>('write')
  const stay = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('a')) e.preventDefault()
  }
  return (
    <div className="ed-field ed-full ed-md" data-tab={tab}>
      <label className="ed-label" htmlFor={id}>
        {C.label}
      </label>
      <span className="ed-help">{C.help}</span>
      <div className="ed-md__tabs" role="group">
        <button type="button" className="ed-chip" aria-pressed={tab === 'write'} onClick={() => setTab('write')}>
          {C.write}
        </button>
        <button type="button" className="ed-chip" aria-pressed={tab === 'preview'} onClick={() => setTab('preview')}>
          {C.preview}
        </button>
      </div>
      <div className="ed-md__panes">
        <textarea
          id={id}
          className={`ed-input ed-md__src${issues.length ? ' ed-input--bad' : ''}`}
          spellCheck
          rows={18}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <div className="ed-md__out" aria-live="polite" aria-busy={rendered.pending} data-md-preview>
          <span className="ed-md__state">{rendered.pending ? C.checking : C.preview}</span>
          {rendered.error ? (
            <p className="ed-error">
              {C.failed} {rendered.error}
            </p>
          ) : rendered.html ? (
            // the preview route's allowlisted HTML (lib/edit/preview.ts); see the comment above
            <div className="ed-prose" onClick={stay} dangerouslySetInnerHTML={{ __html: rendered.html }} />
          ) : (
            <p className="ed-muted">{C.empty}</p>
          )}
        </div>
      </div>
      {issues.length > 0 && (
        <span className="ed-error" role="alert">
          {issues.join(' ')}
        </span>
      )}
    </div>
  )
}
