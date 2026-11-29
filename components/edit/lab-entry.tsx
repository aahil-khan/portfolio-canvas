'use client'

import { useState } from 'react'

import { editCopy } from '@/content/edit'
import type { LabMeta } from '@/lib/edit/lab-meta'
import { blank, type Field as F } from '@/lib/edit/schema'

import { Help, ObjFields, type Ctx } from './field'
import { MarkdownField, type Rendered } from './markdown'

const C = editCopy.lab

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : [])

/** Fields this form draws itself; the rest come from the kind's schema. */
const CUSTOM = new Set(['kind', 'section', 'parent', 'tags', 'mentions', 'refs', 'lead', 'published'])

export interface LabLists {
  sections: { id: string; title?: string }[]
  tags: { id: string; title?: string }[]
  entries: { id: string; kind?: string; title?: string }[]
}

/** The entry as another kind: shared fields kept, the old kind's own dropped, the new kind's required ones blank. */
export function asKind(entry: Obj, kind: string, meta: LabMeta): Obj {
  const field = meta.fields.entry[kind as keyof LabMeta['fields']['entry']] as F & { kind: 'obj' }
  const next: Obj = { kind }
  for (const [k, f] of Object.entries(field.fields)) {
    if (k === 'kind') continue
    if (k in entry) next[k] = entry[k]
    else if (!f.optional) next[k] = blank(f)
  }
  if ('published' in entry) next.published = entry.published
  return next
}

function Select({ label, help, value, options, onChange, none = true, bad }: { label: string; help?: string; value: string; options: { id: string; title?: string }[]; onChange: (v: string | undefined) => void; none?: boolean; bad?: string[] }) {
  return (
    <label className="ed-field">
      <span className="ed-label">{label}</span>
      <select className={`ed-input${bad?.length ? ' ed-input--bad' : ''}`} value={value} onChange={(e) => onChange(e.target.value || undefined)}>
        {none && <option value="">{C.entry.none}</option>}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.title ? `${o.title} (${o.id})` : o.id}
          </option>
        ))}
      </select>
      <Help text={help} />
      {bad?.length ? <span className="ed-error">{bad.join(' ')}</span> : null}
    </label>
  )
}

function Checks({ label, help, value, options, onChange, bad }: { label: string; help?: string; value: string[]; options: { id: string; title?: string }[]; onChange: (v: string[] | undefined) => void; bad?: string[] }) {
  return (
    <fieldset className="ed-group ed-full">
      <legend className="ed-label">{label}</legend>
      <Help text={help} />
      <div className="ed-chips">
        {options.map((o) => {
          const on = value.includes(o.id)
          return (
            <button
              key={o.id}
              type="button"
              className="ed-chip"
              aria-pressed={on}
              onClick={() => {
                const next = on ? value.filter((x) => x !== o.id) : [...value, o.id]
                onChange(next.length ? next : undefined)
              }}
            >
              {o.title ?? o.id}
            </button>
          )
        })}
      </div>
      {bad?.length ? <span className="ed-error">{bad.join(' ')}</span> : null}
    </fieldset>
  )
}

/** `refs`: a keyed record, edited as rows of a key and the reference's fields. */
function Refs({ value, onChange, meta, path, ctx }: { value: unknown; onChange: (v: Obj | undefined) => void; meta: LabMeta; path: string; ctx: Ctx }) {
  const refs = Object.entries(obj(value))
  const set = (rows: [string, unknown][]) => onChange(rows.length ? Object.fromEntries(rows) : undefined)
  return (
    <fieldset className="ed-group ed-full">
      <legend className="ed-label">{C.refs.title}</legend>
      <Help text={C.refs.help} />
      {refs.map(([k, r], i) => (
        <div key={i} className="ed-panel ed-lab-ref">
          <div className="ed-lab-row">
            <label className="ed-field">
              <span className="ed-label">{C.refs.key}</span>
              <input className="ed-input" value={k} onChange={(e) => set(refs.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} />
            </label>
            <button type="button" className="ed-btn" onClick={() => set(refs.filter((_, j) => j !== i))}>
              {C.refs.remove}
            </button>
          </div>
          <ObjFields field={meta.fields.ref as F & { kind: 'obj' }} value={r} onChange={(v) => set(refs.map((x, j) => (j === i ? [x[0], v] : x)))} path={`${path}.refs.${k}`} ctx={ctx} />
        </div>
      ))}
      <button type="button" className="ed-btn ed-add" onClick={() => set([...refs, [`ref${refs.length + 1}`, blank(meta.fields.ref)]])}>
        {C.refs.add}
      </button>
    </fieldset>
  )
}

/** The figure data a lead reads, as JSON, applied only once it parses. */
function FigureData({ id, figure, onChange, path, ctx }: { id: string; figure: Obj; onChange: (v: Obj) => void; path: string; ctx: Ctx }) {
  const [text, setText] = useState(() => JSON.stringify(figure.data ?? {}, null, 2))
  const [bad, setBad] = useState(false)
  const problems = ctx.issues.get(path) ?? []
  return (
    <div className="ed-field ed-full">
      <span className="ed-label">
        {C.lead.data} · <code>{id}</code>
      </span>
      <span className="ed-help">{C.lead.dataHelp}</span>
      <textarea
        className={`ed-input ed-mono${bad || problems.length ? ' ed-input--bad' : ''}`}
        rows={Math.min(18, Math.max(4, text.split('\n').length))}
        value={text}
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value)
          try {
            const data = JSON.parse(e.target.value)
            setBad(false)
            onChange({ ...figure, data })
          } catch {
            setBad(true)
          }
        }}
      />
      {bad && <span className="ed-error">{C.lead.badJson}</span>}
      {problems.length > 0 && <span className="ed-error">{problems.join(' ')}</span>}
    </div>
  )
}

function LeadEditor({
  entry,
  onChange,
  meta,
  figures,
  setFigures,
  path,
  ctx,
}: {
  entry: Obj
  onChange: (lead: Obj | undefined) => void
  meta: LabMeta
  figures: Obj
  setFigures: (f: Obj) => void
  path: string
  ctx: Ctx
}) {
  const kind = String(entry.kind)
  const lead = obj(entry.lead)
  const chain = (meta.leadChains as Record<string, readonly string[]>)[kind] ?? []
  const set = (k: string, v: unknown) => {
    const next = { ...lead }
    if (v === undefined || v === '') delete next[k]
    else next[k] = v
    onChange(Object.keys(next).length ? next : undefined)
  }
  const name = (lead.figure ?? lead.instrument) as string | undefined
  const key = (lead.of as string | undefined) || String(entry.id ?? '')
  const fig = figures[key] as Obj | undefined
  const leadField = obj((meta.fields.entry[kind as keyof LabMeta['fields']['entry']] as F & { kind: 'obj' }).fields.lead) as unknown as F & { kind: 'obj' }
  const pictures = { ...leadField, label: C.lead.images, help: undefined, fields: Object.fromEntries(Object.entries(leadField.fields ?? {}).filter(([k]) => ['demo', 'images', 'cover'].includes(k) && chain.includes(k === 'images' ? 'screens' : k))) } as F & { kind: 'obj' }
  const options = meta.instruments.map((id) => ({ id }))
  return (
    <fieldset className="ed-group ed-full" data-lead-editor>
      <legend className="ed-label">{C.lead.title}</legend>
      <span className="ed-help">
        {C.lead.chain} <b>{chain.join(' → ')}</b>
      </span>
      <div className="ed-grid">
        <Select label={C.lead.instrument} help={C.lead.instrumentHelp} value={String(lead.instrument ?? '')} options={options} onChange={(v) => set('instrument', v)} bad={ctx.issues.get(`${path}.lead`)} />
        <Select label={C.lead.figure} help={C.lead.figureHelp} value={String(lead.figure ?? '')} options={options} onChange={(v) => set('figure', v)} bad={ctx.issues.get(`${path}.lead.figure`)} />
        {name && name !== 'board' && (
          <label className="ed-field">
            <span className="ed-label">{C.lead.of}</span>
            <input className="ed-input" value={String(lead.of ?? '')} placeholder={String(entry.id ?? '')} onChange={(e) => set('of', e.target.value)} />
            <Help text={C.lead.ofHelp} />
          </label>
        )}
      </div>
      {name === 'board' && <p className="ed-help">{C.lead.board}</p>}
      {name && name !== 'board' && key && (
        fig ? (
          <FigureData key={key} id={key} figure={fig} onChange={(v) => setFigures({ ...figures, [key]: v })} path={`lab.figures.${key}.data`} ctx={ctx} />
        ) : (
          <button type="button" className="ed-btn ed-add" onClick={() => setFigures({ ...figures, [key]: { instrument: name, data: {} } })}>
            {C.lead.create}
          </button>
        )
      )}
      {Object.keys(pictures.fields).length > 0 && (
        <ObjFields field={pictures} value={lead} onChange={(v) => onChange(Object.keys(obj(v)).length ? obj(v) : undefined)} path={`${path}.lead`} ctx={ctx} />
      )}
    </fieldset>
  )
}

export function EntryForm({
  entry,
  onChange,
  meta,
  lists,
  figures,
  setFigures,
  body,
  setBody,
  rendered,
  ctx,
}: {
  entry: Obj
  onChange: (e: Obj) => void
  meta: LabMeta
  lists: LabLists
  figures: Obj
  setFigures: (f: Obj) => void
  body: string
  setBody: (b: string) => void
  rendered: Rendered
  ctx: Ctx
}) {
  const kind = String(entry.kind)
  const path = `lab.entries.${entry.id}`
  const field = meta.fields.entry[kind as keyof LabMeta['fields']['entry']] as (F & { kind: 'obj' }) | undefined
  if (!field) return null
  const generic = { ...field, fields: Object.fromEntries(Object.entries(field.fields).filter(([k]) => !CUSTOM.has(k))) } as F & { kind: 'obj' }
  const set = (k: string, v: unknown) => {
    const next = { ...entry }
    if (v === undefined) delete next[k]
    else next[k] = v
    onChange(next)
  }
  const parents = kind === 'chapter' ? lists.entries.filter((e) => e.kind === 'series') : kind === 'note' ? lists.entries.filter((e) => e.kind === 'study') : []
  const bodyIssues = [...(ctx.issues.get(`lab.bodies.${entry.id}`) ?? [])]
  return (
    <div className="ed-panel ed-lab-entry" data-entry-form={String(entry.id)}>
      <div className="ed-grid">
        <label className="ed-field">
          <span className="ed-label">{C.entry.kind}</span>
          <select className="ed-input" value={kind} onChange={(e) => onChange(asKind(entry, e.target.value, meta))}>
            {meta.kinds.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <Help text={C.entry.kindHelp} />
        </label>
        {lists.sections.length ? (
          <Select label={C.entry.section} value={String(entry.section ?? '')} options={lists.sections} none={false} onChange={(v) => set('section', v ?? '')} bad={ctx.issues.get(`${path}.section`)} />
        ) : (
          <p className="ed-error">{C.entry.noSections}</p>
        )}
        {(kind === 'chapter' || kind === 'note') && (
          <Select
            label={C.entry.parent}
            help={kind === 'chapter' ? C.entry.parentChapter : C.entry.parentNote}
            value={String(entry.parent ?? '')}
            options={parents}
            none={kind === 'note'}
            onChange={(v) => set('parent', v ?? (kind === 'chapter' ? '' : undefined))}
            bad={ctx.issues.get(`${path}.parent`)}
          />
        )}
        <label className="ed-field">
          <span className="ed-label">{C.entry.published}</span>
          <input
            type="date"
            className={`ed-input${ctx.issues.has(`${path}.published`) ? ' ed-input--bad' : ''}`}
            value={typeof entry.published === 'string' ? entry.published : ''}
            onChange={(e) => set('published', e.target.value || null)}
          />
          <Help text={C.entry.publishedHelp} />
          {ctx.issues.has(`${path}.published`) && <span className="ed-error">{ctx.issues.get(`${path}.published`)!.join(' ')}</span>}
        </label>
      </div>
      <ObjFields field={generic} value={entry} onChange={(v) => onChange(obj(v))} path={path} ctx={ctx} />
      <div className="ed-grid">
        <MarkdownField value={body} onChange={setBody} rendered={rendered} issues={bodyIssues} />

        <Checks label={C.entry.tags} value={strs(entry.tags)} options={lists.tags} onChange={(v) => set('tags', v)} bad={ctx.issues.get(`${path}.tags`)} />
        <Checks
          label={C.entry.mentions}
          help={C.entry.mentionsHelp}
          value={strs(entry.mentions)}
          options={lists.entries.filter((e) => e.id !== entry.id)}
          onChange={(v) => set('mentions', v)}
          bad={ctx.issues.get(`${path}.mentions`)}
        />
        <LeadEditor entry={entry} onChange={(v) => set('lead', v)} meta={meta} figures={figures} setFigures={setFigures} path={path} ctx={ctx} />
        <Refs value={entry.refs} onChange={(v) => set('refs', v)} meta={meta} path={path} ctx={ctx} />
      </div>
    </div>
  )
}
