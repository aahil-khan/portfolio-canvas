'use client'

import { useEffect, useMemo, useState } from 'react'

import { editCopy } from '@/content/edit'
import type { LabMeta } from '@/lib/edit/lab-meta'
import { labBodyPath } from '@/lib/edit/paths'
import type { Field as F, Issue } from '@/lib/edit/schema'

import { Help, ObjFields, type Ctx } from './field'
import { asKind, EntryForm, type LabLists } from './lab-entry'
import { ItemList } from './list'
import type { Rendered } from './markdown'

const C = editCopy.lab

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : [])

type Tab = keyof typeof C.tabs

export interface LabState {
  lab: Obj
  terms: Obj[]
  figures: Obj
  unfurls: Obj
  studies: Obj
  /** Each entry's body, by entry id. */
  bodies: Record<string, string>
}

/** Bodies by the path each entry's body goes to, from the entries as they stand. */
export function bodiesByPath(lab: Obj, bodies: Record<string, string>): Record<string, string> {
  const entries = arr(lab.entries) as unknown as { id: string; slug: string; section: string; parent?: string }[]
  const byId = new Map(entries.map((e) => [e.id, e]))
  const out: Record<string, string> = {}
  for (const e of entries) {
    const text = bodies[e.id]
    if (text?.trim()) out[labBodyPath(e, byId)] = text.endsWith('\n') ? text : `${text}\n`
  }
  return out
}

/** One move in an ordered list. */
function move<T>(items: T[], from: number, to: number): T[] {
  if (to < 0 || to >= items.length) return items
  const next = [...items]
  const [it] = next.splice(from, 1)
  next.splice(to, 0, it)
  return next
}

/**
 * The Lab at `/edit`: the real set (`content/data/lab*.json` and the bodies under `content/lab/`),
 * never the demo set. As you type, the draft goes to `/api/edit/preview`, which renders the open
 * body and answers with the Lab's issues; the save itself re-checks everything on the server.
 */
export function LabEditor({
  state,
  setState,
  meta,
  publicFiles,
  ctx,
  onChecked,
}: {
  state: LabState
  setState: (s: LabState) => void
  meta: LabMeta
  publicFiles: string[]
  ctx: Ctx
  onChecked: (r: { issues: Issue[]; warnings: Issue[] }) => void
}) {
  const [tab, setTab] = useState<Tab>('entries')
  const [open, setOpen] = useState<number | null>(null)
  const [newKind, setNewKind] = useState<string>('note')
  const [rendered, setRendered] = useState<Rendered>({ pending: false })

  const { lab } = state
  const entries = arr(lab.entries)
  const openEntry = open !== null ? entries[open] : undefined
  const openId = openEntry ? String(openEntry.id) : null

  // the draft, checked and rendered on the server a beat after you stop typing
  const draft = useMemo(
    () => JSON.stringify({ set: { lab, labTerms: state.terms, labFigures: state.figures, labUnfurls: state.unfurls, studies: state.studies, bodies: bodiesByPath(lab, state.bodies) }, publicFiles, entry: openId }),
    [lab, state, publicFiles, openId],
  )
  useEffect(() => {
    const ctrl = new AbortController()
    const t = setTimeout(async () => {
      setRendered((r) => ({ ...r, pending: true }))
      const res = await fetch('/api/edit/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: draft, signal: ctrl.signal }).catch(() => null)
      if (!res) return
      if (res.status === 401) return location.reload()
      const r = (await res.json().catch(() => ({}))) as { html?: string; error?: string; issues?: Issue[]; warnings?: Issue[]; message?: string }
      setRendered({ html: r.html, error: r.error ?? (res.ok ? undefined : r.message), pending: false })
      onChecked({ issues: r.issues ?? [], warnings: r.warnings ?? [] })
    }, 500)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
    // onChecked is the editor's setter; the draft is what matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft])

  const setLab = (next: Obj) => setState({ ...state, lab: next })
  const setEntries = (list: Obj[]) => setLab({ ...lab, entries: list })
  const lists: LabLists = {
    sections: arr(lab.sections).map((s) => ({ id: String(s.id ?? ''), title: s.title as string })),
    tags: arr(lab.tags).map((s) => ({ id: String(s.id ?? ''), title: s.title as string })),
    entries: entries.map((e) => ({ id: String(e.id ?? ''), kind: e.kind as string, title: e.title as string })),
  }
  const listField = (of: F, label: string, titleKey: string): F & { kind: 'list' } => ({ kind: 'list', label, of, titleKey })
  const issuesUnder = (p: string) => ctx.hasIssueUnder(p)

  function addEntry() {
    const n = entries.length + 1
    const id = `new-${n}`
    const base = { id, slug: id, section: lists.sections[0]?.id ?? '', title: '', published: null, draft: true }
    setEntries([...entries, asKind(base, newKind, meta)])
    setOpen(entries.length)
  }

  function setEntry(i: number, next: Obj) {
    const prev = entries[i]
    let bodies = state.bodies
    if (prev.id !== next.id && typeof prev.id === 'string' && typeof next.id === 'string') {
      // the body follows its entry's id, so a rename never loses its words
      bodies = { ...bodies, [next.id]: bodies[prev.id] ?? '' }
      delete bodies[prev.id]
    }
    setState({ ...state, bodies, lab: { ...lab, entries: entries.map((e, j) => (j === i ? next : e)) } })
  }

  return (
    <div className="ed-lab" data-lab-editor>
      <div className="ed-head">
        <h2>{C.title}</h2>
        <Help text={C.lede} />
      </div>
      {lab.demo === true && <p className="ed-note">{C.showing}</p>}
      <div className="ed-chips ed-lab-tabs" role="tablist" aria-label={C.tabsLabel}>
        {(Object.keys(C.tabs) as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            className="ed-chip"
            aria-selected={tab === t}
            data-lab-tab={t}
            onClick={() => {
              setTab(t)
              setOpen(null)
            }}
          >
            {C.tabs[t]}
            {issuesUnder(`lab.${t === 'terms' ? 'terms' : t === 'settings' ? 'copy' : t}`) && <span className="ed-dot" />}
          </button>
        ))}
      </div>

      {tab === 'entries' &&
        (openEntry && open !== null ? (
          <>
            <button type="button" className="ed-btn ed-btn--quiet" onClick={() => setOpen(null)}>
              {C.back}
            </button>
            <EntryForm
              key={open}
              entry={openEntry}
              onChange={(e) => setEntry(open, e)}
              meta={meta}
              lists={lists}
              figures={state.figures}
              setFigures={(figures) => setState({ ...state, figures })}
              body={state.bodies[String(openEntry.id)] ?? ''}
              setBody={(b) => setState({ ...state, bodies: { ...state.bodies, [String(openEntry.id)]: b } })}
              rendered={rendered}
              ctx={ctx}
            />
          </>
        ) : (
          <div className="ed-panel">
            <p className="ed-help">{C.order}</p>
            {entries.length === 0 && <p className="ed-empty">{C.noEntries}</p>}
            <ol className="ed-lab-list">
              {entries.map((e, i) => (
                <li key={i} className={issuesUnder(`lab.entries.${e.id}`) || issuesUnder(`lab.bodies.${e.id}`) ? 'ed-card--bad' : undefined} data-lab-entry={String(e.id)}>
                  <span className="ed-lab-kind">{String(e.kind)}</span>
                  <b>{String(e.title || e.id)}</b>
                  <span className="ed-muted">
                    {String(e.section ?? '')}
                    {e.draft ? ` · ${C.draft}` : ''}
                  </span>
                  <span className="ed-tools">
                    <button type="button" className="ed-icon" aria-label={editCopy.list.up} disabled={i === 0} onClick={() => setEntries(move(entries, i, i - 1))}>
                      ↑
                    </button>
                    <button type="button" className="ed-icon" aria-label={editCopy.list.down} disabled={i === entries.length - 1} onClick={() => setEntries(move(entries, i, i + 1))}>
                      ↓
                    </button>
                    <button type="button" className="ed-icon" aria-label={editCopy.list.remove} onClick={() => setEntries(entries.filter((_, j) => j !== i))}>
                      ✕
                    </button>
                    <button type="button" className="ed-btn" onClick={() => setOpen(i)}>
                      {C.open}
                    </button>
                  </span>
                </li>
              ))}
            </ol>
            <div className="ed-lab-row">
              <label className="ed-field">
                <span className="ed-label">{C.newKind}</span>
                <select className="ed-input" value={newKind} onChange={(e) => setNewKind(e.target.value)}>
                  {meta.kinds.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <button type="button" className="ed-btn ed-btn--primary" onClick={addEntry} data-lab-add>
                {C.newEntry}
              </button>
            </div>
          </div>
        ))}

      {tab === 'sections' && (
        <ItemList field={listField(meta.fields.section, C.tabs.sections, 'title')} items={arr(lab.sections)} onChange={(v) => setLab({ ...lab, sections: v })} path="lab.sections" ctx={ctx} />
      )}
      {tab === 'tags' && <ItemList field={listField(meta.fields.tag, C.tabs.tags, 'title')} items={arr(lab.tags)} onChange={(v) => setLab({ ...lab, tags: v })} path="lab.tags" ctx={ctx} />}
      {tab === 'terms' && <ItemList field={listField(meta.fields.term, C.tabs.terms, 'name')} items={state.terms} onChange={(v) => setState({ ...state, terms: v as Obj[] })} path="lab.terms" ctx={ctx} />}
      {tab === 'figures' && <Figures figures={state.figures} onChange={(figures) => setState({ ...state, figures })} meta={meta} ctx={ctx} />}
      {tab === 'settings' && <Settings lab={lab} onChange={setLab} />}
    </div>
  )
}

function Figures({ figures, onChange, meta, ctx }: { figures: Obj; onChange: (f: Obj) => void; meta: LabMeta; ctx: Ctx }) {
  const rows = Object.entries(figures)
  const [texts, setTexts] = useState<Record<string, string>>({})
  const set = (next: [string, unknown][]) => onChange(Object.fromEntries(next))
  return (
    <div className="ed-panel">
      <Help text={C.figures.help} />
      {rows.length === 0 && <p className="ed-empty">{C.figures.empty}</p>}
      {rows.map(([id, f], i) => {
        const fig = obj(f)
        const text = texts[i] ?? JSON.stringify(fig.data ?? {}, null, 2)
        let bad = false
        try {
          JSON.parse(text)
        } catch {
          bad = true
        }
        const problems = ctx.issues.get(`lab.figures.${id}.data`) ?? []
        return (
          <div key={i} className="ed-panel ed-lab-ref" data-figure-row={id}>
            <div className="ed-lab-row">
              <label className="ed-field">
                <span className="ed-label">{C.figures.id}</span>
                <input className="ed-input" value={id} onChange={(e) => set(rows.map((r, j) => (j === i ? [e.target.value, r[1]] : r)))} />
              </label>
              <label className="ed-field">
                <span className="ed-label">{C.lead.instrument}</span>
                <select className="ed-input" value={String(fig.instrument ?? '')} onChange={(e) => set(rows.map((r, j) => (j === i ? [id, { ...fig, instrument: e.target.value }] : r)))}>
                  {meta.instruments.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <button type="button" className="ed-btn" onClick={() => set(rows.filter((_, j) => j !== i))}>
                {C.figures.remove}
              </button>
            </div>
            <ObjFields
              field={{ kind: 'obj', label: '', fields: { caption: (meta.fields.figure as F & { kind: 'obj' }).fields.caption } }}
              value={fig}
              onChange={(v) => set(rows.map((r, j) => (j === i ? [id, v] : r)))}
              path={`lab.figures.${id}`}
              ctx={ctx}
            />
            <label className="ed-field ed-full">
              <span className="ed-label">{C.lead.data}</span>
              <span className="ed-help">{C.lead.dataHelp}</span>
              <textarea
                className={`ed-input ed-mono${bad || problems.length ? ' ed-input--bad' : ''}`}
                rows={Math.min(18, Math.max(4, text.split('\n').length))}
                spellCheck={false}
                value={text}
                onChange={(e) => {
                  setTexts({ ...texts, [i]: e.target.value })
                  try {
                    set(rows.map((r, j) => (j === i ? [id, { ...fig, data: JSON.parse(e.target.value) }] : r)))
                  } catch {
                    /* applied once it parses */
                  }
                }}
              />
              {bad && <span className="ed-error">{C.lead.badJson}</span>}
              {problems.length > 0 && <span className="ed-error">{problems.join(' ')}</span>}
            </label>
          </div>
        )
      })}
      <button type="button" className="ed-btn ed-add" onClick={() => set([...rows, [`figure-${rows.length + 1}`, { instrument: meta.instruments.find((n) => n !== 'board') ?? '', data: {} }]])}>
        {C.figures.add}
      </button>
    </div>
  )
}

function Settings({ lab, onChange }: { lab: Obj; onChange: (l: Obj) => void }) {
  const copy = Object.entries(obj(lab.copy))
  return (
    <div className="ed-panel ed-lab-settings">
      <label className="ed-field ed-field--check" data-lab-public>
        <input
          type="checkbox"
          className="ed-check"
          checked={lab.public === true}
          onChange={(e) => {
            const on = e.target.checked
            if (confirm(on ? C.settings.confirmPublic : C.settings.confirmHidden)) onChange({ ...lab, public: on })
          }}
        />
        <span>
          <span className="ed-label">{C.settings.public}</span>
          <Help text={C.settings.publicHelp} />
        </span>
      </label>
      <label className="ed-field ed-field--check">
        <input type="checkbox" className="ed-check" checked={lab.demo === true} onChange={(e) => onChange({ ...lab, demo: e.target.checked })} />
        <span>
          <span className="ed-label">{C.settings.demo}</span>
          <Help text={C.settings.demoHelp} />
        </span>
      </label>
      <fieldset className="ed-group ed-full">
        <legend className="ed-label">{C.settings.copy}</legend>
        <Help text={C.settings.copyHelp} />
        <div className="ed-grid">
          {copy.map(([k, v]) => (
            <label key={k} className="ed-field ed-full">
              <span className="ed-label ed-mono">{k}</span>
              <textarea className="ed-input" rows={Math.min(6, Math.max(1, Math.ceil(String(v).length / 80)))} value={String(v)} onChange={(e) => onChange({ ...lab, copy: { ...obj(lab.copy), [k]: e.target.value } })} />
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  )
}
