'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { editCopy } from '@/content/edit'
import { FILES, LAB_FILES, SCHEMAS, SITE_FILES, type ContentSet, type FileId, type SiteFileId } from '@/content/schema'
import type { LabMeta } from '@/lib/edit/lab-meta'
import { labBodyPath } from '@/lib/edit/paths'
import type { Issue } from '@/lib/edit/schema'
import { validateSite } from '@/lib/edit/site-rules'

import { Help, ObjFields, type Ctx } from './field'
import { EggEditor } from './egg'
import { History } from './history'
import { bodiesByPath, LabEditor, type LabState } from './lab'
import { ItemList } from './list'
import { Skill } from './skill'

const E = editCopy

interface Section {
  data: unknown
  /** What is on GitHub — the edit is dirty when `data` differs from it. */
  saved: unknown
  sha: string
}

type Status =
  | { kind: 'idle' }
  | { kind: 'building'; commit: string; since: number }
  | { kind: 'live' }
  | { kind: 'failed' }
  | { kind: 'dev' }

type View = SiteFileId | 'lab' | 'egg' | 'history' | 'skill'

/** The Lab's bodies: what is on GitHub, by path, and the draft, by entry id. */
interface Bodies {
  saved: Record<string, { sha: string; text: string }>
  draft: Record<string, string>
}

type Obj = Record<string, unknown>
const entriesOf = (lab: unknown) => ((lab as { entries?: Obj[] } | undefined)?.entries ?? []) as { id: string; slug: string; section: string; parent?: string }[]

/** The draft bodies by entry id, from the saved ones by path. */
function draftFrom(lab: unknown, saved: Bodies['saved']): Bodies['draft'] {
  const entries = entriesOf(lab)
  const byId = new Map(entries.map((e) => [e.id, e]))
  const out: Bodies['draft'] = {}
  for (const e of entries) {
    const b = saved[labBodyPath(e, byId)]
    if (b) out[e.id] = b.text
  }
  return out
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function Editor({ login, dev, skill }: { login: string; dev: boolean; skill: string }) {
  const [sections, setSections] = useState<Record<FileId, Section> | null>(null)
  const [publicFiles, setPublicFiles] = useState<string[]>([])
  const [live, setLive] = useState<Set<string>>(() => new Set())
  const [loadError, setLoadError] = useState<string | null>(null)
  const [view, setView] = useState<View>('profile')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ text: string; reload?: boolean } | null>(null)
  const [serverIssues, setServerIssues] = useState<Issue[]>([])
  const [bodies, setBodies] = useState<Bodies>({ saved: {}, draft: {} })
  const [studies, setStudies] = useState<Obj>({})
  const [labMeta, setLabMeta] = useState<LabMeta | null>(null)
  const [labChecked, setLabChecked] = useState<{ issues: Issue[]; warnings: Issue[] }>({ issues: [], warnings: [] })
  const [status, setStatus] = useState<Status>({ kind: 'idle' })

  /** Whether the Lab has unsaved changes, for `load`, which must not depend on render state. */
  const labDirtyRef = useRef(false)
  /** Whether the egg panel's draft has unsaved changes (it keeps its own state). */
  const [eggDirty, setEggDirty] = useState(false)
  /** Where the egg panel puts its Save, in this footer like every other section's. */
  const [eggSlot, setEggSlot] = useState<HTMLDivElement | null>(null)
  const [eggOpened, setEggOpened] = useState(false)
  // set while rendering, React's way to derive state from state: the panel mounts on first visit
  if (view === 'egg' && !eggOpened) setEggOpened(true)

  const load = useCallback(async (keepDirty = false) => {
    setLoadError(null)
    const res = await fetch('/api/edit/content', { cache: 'no-store' })
    if (res.status === 401) return location.reload()
    if (!res.ok) return setLoadError((await res.json().catch(() => ({}))).message ?? E.loadFailed)
    const body = (await res.json()) as {
      files: Record<FileId, { sha: string; data: unknown }>
      publicFiles: string[]
      bodies: Bodies['saved']
      studies: Obj
      labMeta: LabMeta
    }
    setPublicFiles(body.publicFiles)
    setStudies(body.studies)
    setLabMeta(body.labMeta)
    setLive((l) => (l.size ? l : new Set(body.publicFiles)))
    setSections((prev) => {
      const next = {} as Record<FileId, Section>
      for (const f of FILES) {
        const remote = body.files[f.id]
        const old = prev?.[f.id]
        // an unsaved edit survives a reload that is only refreshing the others
        next[f.id] =
          keepDirty && old && !same(old.data, old.saved)
            ? old
            : { data: remote.data, saved: remote.data, sha: remote.sha }
      }
      return next
    })
    // the Lab's bodies travel with its JSON: an unsaved Lab keeps its drafts, anything else reloads
    const keepLab = keepDirty && labDirtyRef.current
    setBodies((b) => ({ saved: body.bodies, draft: keepLab ? b.draft : draftFrom(body.files.lab.data, body.bodies) }))
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the initial fetch has to start somewhere
    load()
  }, [load])

  /** What a Lab save would write: changed JSON, new or changed bodies, and bodies no entry owns any more. */
  const labChanges = useMemo(() => {
    if (!sections) return []
    const out: { path: string; content: string | null; sha: string | null }[] = []
    for (const f of LAB_FILES)
      if (!f.readOnly && !same(sections[f.id].data, sections[f.id].saved))
        out.push({ path: f.path, content: JSON.stringify(sections[f.id].data, null, 2) + '\n', sha: sections[f.id].sha })
    const want = bodiesByPath(sections.lab.data as Obj, bodies.draft)
    for (const [p, text] of Object.entries(want)) if (bodies.saved[p]?.text !== text) out.push({ path: p, content: text, sha: bodies.saved[p]?.sha ?? null })
    for (const [p, b] of Object.entries(bodies.saved)) if (!(p in want)) out.push({ path: p, content: null, sha: b.sha })
    return out
  }, [sections, bodies])

  useEffect(() => {
    labDirtyRef.current = labChanges.length > 0
  }, [labChanges])

  const dirty = useMemo(() => {
    const d = new Set<View>(SITE_FILES.filter((f) => sections && !same(sections[f.id].data, sections[f.id].saved)).map((f) => f.id))
    if (labChanges.length) d.add('lab')
    return d
  }, [sections, labChanges])

  useEffect(() => {
    if (!dirty.size) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [dirty])

  // every rule, over every section as it stands — the same check the server runs before it commits
  const issues = useMemo(() => {
    if (!sections) return [] as Issue[]
    const set = Object.fromEntries(FILES.map((f) => [f.id, sections[f.id].data])) as ContentSet
    const known = new Set(publicFiles)
    return validateSite(set, (p) => known.has(p))
  }, [sections, publicFiles])

  // the Lab's issues come from the preview route, which runs the Lab's rules on the server
  const all = useMemo(() => [...issues, ...labChecked.issues, ...serverIssues], [issues, labChecked, serverIssues])

  const ctx: Ctx = useMemo(() => {
    const byPath = new Map<string, string[]>()
    for (const i of all) byPath.set(i.path, [...(byPath.get(i.path) ?? []), i.message])
    const tools = ((sections?.stack.data ?? []) as { tools?: { name?: string }[] }[])
      .flatMap((g) => g.tools ?? [])
      .map((t) => t.name)
      .filter((n): n is string => !!n)
    return {
      issues: byPath,
      hasIssueUnder: (p) => all.some((i) => i.path === p || i.path.startsWith(`${p}.`) || i.path.startsWith(`${p}[`)),
      tools,
      publicFiles,
      live,
      upload: async (file, target) => {
        const form = new FormData()
        form.set('file', file)
        if ('resume' in target) form.set('resume', '1')
        else {
          form.set('dir', target.dir)
          form.set('slug', target.slug)
        }
        const res = await fetch('/api/edit/upload', { method: 'POST', body: form })
        const r = await res.json().catch(() => ({ message: E.loadFailed }))
        if (!res.ok || !r.ok) {
          setNotice({ text: r.message })
          return null
        }
        setPublicFiles((f) => (f.includes(r.path) ? f : [...f, r.path]))
        track(r.commit)
        return r.path as string
      },
    }
    // track is stable enough: it only reads `dev` and sets state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, sections, publicFiles, live])

  function track(commit: string) {
    setStatus(dev ? { kind: 'dev' } : { kind: 'building', commit, since: Date.now() })
  }

  // after a save, watch the running site until it reports the new commit
  useEffect(() => {
    if (status.kind !== 'building') return
    const t = setInterval(async () => {
      const r = await fetch('/api/version', { cache: 'no-store' }).then((x) => x.json()).catch(() => null)
      if (r?.sha === status.commit) setStatus({ kind: 'live' })
      else if (Date.now() - status.since > 10 * 60_000) setStatus({ kind: 'failed' })
    }, 10_000)
    return () => clearInterval(t)
  }, [status])

  if (loadError)
    return (
      <div className="ed-center">
        <p>{loadError}</p>
        <button className="ed-btn" onClick={() => load()}>
          {E.retry}
        </button>
      </div>
    )
  if (!sections) return <p className="ed-center">{E.loading}</p>

  const file = view === 'history' || view === 'skill' || view === 'lab' || view === 'egg' ? null : SITE_FILES.find((f) => f.id === view)!
  const schema = file ? SCHEMAS[file.id] : null
  const under = (id: string) => all.filter((i) => i.path === id || i.path.startsWith(`${id}.`) || i.path.startsWith(`${id}[`))
  const sectionIssues = file ? under(file.id) : view === 'lab' ? [...under('lab'), ...under('labTerms'), ...under('labFigures')] : []
  const target = file ? { id: file.id as View, label: file.label } : view === 'lab' ? { id: 'lab' as View, label: E.lab.nav } : null
  const labState: LabState | null = labMeta
    ? {
        lab: sections.lab.data as Obj,
        terms: sections.labTerms.data as Obj[],
        figures: sections.labFigures.data as Obj,
        unfurls: sections.labUnfurls.data as Obj,
        studies,
        bodies: bodies.draft,
      }
    : null
  const setLabState = (s: LabState) => {
    setServerIssues([])
    setSections((x) =>
      x
        ? { ...x, lab: { ...x.lab, data: s.lab }, labTerms: { ...x.labTerms, data: s.terms }, labFigures: { ...x.labFigures, data: s.figures } }
        : x,
    )
    setBodies((b) => ({ ...b, draft: s.bodies }))
  }
  const setData = (id: FileId, data: unknown) => {
    setServerIssues([])
    setSections((s) => (s ? { ...s, [id]: { ...s[id], data } } : s))
  }

  async function save() {
    if (!sections || !target) return
    if (!file) return saveLab()
    setSaving(true)
    setNotice(null)
    const s = sections[file.id]
    const res = await fetch(`/api/edit/content/${file.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: s.data, sha: s.sha, message }),
    })
    const r = await res.json().catch(() => ({ ok: false, message: E.loadFailed }))
    setSaving(false)
    if (res.status === 401) return location.reload()
    if (!r.ok) {
      setServerIssues(r.issues ?? [])
      return setNotice({ text: r.message, reload: res.status === 409 })
    }
    setMessage('')
    if (r.commit) track(r.commit)
    // pick up the new blob sha for this file; other unsaved sections are left as they are
    setSections((prev) => (prev ? { ...prev, [file.id]: { ...prev[file.id], saved: prev[file.id].data } } : prev))
    await load(true)
  }

  /** The Lab's JSON and every changed body, in one commit (`PUT /api/edit/content`). */
  async function saveLab() {
    setSaving(true)
    setNotice(null)
    const res = await fetch('/api/edit/content', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ files: labChanges, message }),
    })
    const r = await res.json().catch(() => ({ ok: false, message: E.loadFailed }))
    setSaving(false)
    if (res.status === 401) return location.reload()
    if (!r.ok) {
      setServerIssues(r.issues ?? [])
      return setNotice({ text: r.message, reload: res.status === 409 })
    }
    setMessage('')
    if (r.commit) track(r.commit)
    setSections((prev) => {
      if (!prev) return prev
      const next = { ...prev }
      for (const f of LAB_FILES) next[f.id] = { ...prev[f.id], saved: prev[f.id].data }
      return next
    })
    // what was just committed is what is saved now; the reload below brings the new shas
    const lab = sections?.lab.data as Obj
    setBodies((b) => ({ draft: b.draft, saved: Object.fromEntries(Object.entries(bodiesByPath(lab, b.draft)).map(([p, text]) => [p, { sha: b.saved[p]?.sha ?? '', text }])) }))
    await load(false)
  }

  const statusLine =
    status.kind === 'idle' ? null : status.kind === 'dev' ? (
      <span className="ed-step ed-step--done">{E.status.dev}</span>
    ) : status.kind === 'failed' ? (
      <span className="ed-error">{E.status.failed}</span>
    ) : (
      <>
        <span>{E.status.lastSave}</span>
        <span className="ed-step ed-step--done">{E.status.saved} ✓</span>→
        <span className={`ed-step${status.kind === 'building' ? ' ed-step--now' : ''}`}>{E.status.building}</span>→
        <span className={`ed-step${status.kind === 'live' ? ' ed-step--live' : ''}`}>
          {E.status.live}
          {status.kind === 'live' && ' ✓'}
        </span>
      </>
    )

  return (
    <div className="ed" data-scroll-page>
      <header className="ed-bar">
        <h1>{E.title}</h1>
        <a className="ed-btn ed-btn--quiet" href="/" target="_blank" rel="noreferrer">
          {E.viewSite}
        </a>
        <span className="ed-who">
          {E.signedInAs} <b>{login}</b>
        </span>
        <form method="post" action="/api/edit/auth/logout">
          <button className="ed-btn">{E.signOut}</button>
        </form>
      </header>
      {dev && <p className="ed-dev">{E.devMode}</p>}

      <div className="ed-shell">
        <nav className="ed-nav" aria-label={E.sectionsLabel}>
          {SITE_FILES.map((f) => (
            <button key={f.id} type="button" aria-current={view === f.id ? 'page' : undefined} onClick={() => setView(f.id)}>
              {f.label}
              {dirty.has(f.id) && <span className="ed-dot" title={E.unsaved} />}
            </button>
          ))}
          <hr />
          <button type="button" aria-current={view === 'lab' ? 'page' : undefined} onClick={() => setView('lab')} data-nav-lab>
            {E.lab.nav}
            {dirty.has('lab') && <span className="ed-dot" title={E.unsaved} />}
          </button>
          <button type="button" aria-current={view === 'egg' ? 'page' : undefined} onClick={() => setView('egg')} data-nav-egg>
            {E.egg.nav}
            {eggDirty && <span className="ed-dot" title={E.unsaved} />}
          </button>
          <hr />
          <button type="button" aria-current={view === 'history' ? 'page' : undefined} onClick={() => setView('history')}>
            {E.history}
          </button>
          <button type="button" aria-current={view === 'skill' ? 'page' : undefined} onClick={() => setView('skill')}>
            {E.skillPage.nav}
          </button>
        </nav>

        <main>
          <select className="ed-input ed-nav-select" aria-label={E.sectionsLabel} value={view} onChange={(e) => setView(e.target.value as View)}>
            {SITE_FILES.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
                {dirty.has(f.id) ? ' •' : ''}
              </option>
            ))}
            <option value="lab">
              {E.lab.nav}
              {dirty.has('lab') ? ' •' : ''}
            </option>
            <option value="egg">
              {E.egg.nav}
              {eggDirty ? ' •' : ''}
            </option>
            <option value="history">{E.history}</option>
            <option value="skill">{E.skillPage.nav}</option>
          </select>

          {/* once opened, the egg panel stays mounted, so its draft survives a look at another section */}
          {eggOpened && (
            <div hidden={view !== 'egg'}>
              <EggEditor onSaved={track} onDirty={setEggDirty} slot={view === 'egg' ? eggSlot : null} />
            </div>
          )}
          {view === 'skill' ? (
            <Skill text={skill} />
          ) : view === 'lab' ? (
            labState &&
            labMeta && <LabEditor state={labState} setState={setLabState} meta={labMeta} publicFiles={publicFiles} ctx={ctx} onChecked={setLabChecked} />
          ) : view === 'egg' ? null : view === 'history' ? (
            <History
              onReverted={(commit) => {
                track(commit)
                load(true)
              }}
            />
          ) : (
            file &&
            schema && (
              <>
                <div className="ed-head">
                  <h2>{file.label}</h2>
                  <Help text={schema.help} />
                </div>
                {schema.kind === 'list' ? (
                  <ItemList key={file.id} field={schema} items={(sections[file.id].data as unknown[]) ?? []} onChange={(v) => setData(file.id, v)} path={file.id} ctx={ctx} />
                ) : schema.kind === 'obj' ? (
                  <div className="ed-panel">
                    <ObjFields key={file.id} field={schema} value={sections[file.id].data} onChange={(v) => setData(file.id, v)} path={file.id} ctx={ctx} />
                  </div>
                ) : null}
              </>
            )
          )}
        </main>
      </div>

      <footer className="ed-save">
        {view === 'egg' && <div className="ed-save__in" ref={setEggSlot} />}
        {target && (
          <div className="ed-save__in">
            {sectionIssues.length > 0 ? (
              <span className="ed-issues">{E.save.issues(sectionIssues.length)}</span>
            ) : !dirty.has(target.id) ? (
              <span className="ed-muted">{E.save.nothing}</span>
            ) : null}
            {view === 'lab' && labChecked.warnings.length > 0 && (
              <span className="ed-muted" title={labChecked.warnings.map((w) => w.message).join('\n')}>
                {E.lab.warnings(labChecked.warnings.length)}
              </span>
            )}
            {dirty.has(target.id) ? (
            <input className="ed-input ed-save__msg" placeholder={E.save.message} aria-label={E.save.message} value={message} maxLength={200} onChange={(e) => setMessage(e.target.value)} />
            ) : (
              <span className="ed-spacer" />
            )}
            <button className="ed-btn ed-btn--primary" disabled={saving || !dirty.has(target.id) || sectionIssues.length > 0} onClick={save} data-save>
              {saving ? E.save.saving : `${E.save.action} ${target.label}`}
            </button>
          </div>
        )}
        {(notice || statusLine) && (
          <div className="ed-save__in ed-save__status" aria-live="polite">
            {notice && (
              <span className="ed-error">
                {notice.text}{' '}
                {notice.reload && (
                  <button className="ed-btn" onClick={() => location.reload()}>
                    {E.save.reload}
                  </button>
                )}
              </span>
            )}
            {!notice && statusLine}
          </div>
        )}
      </footer>
    </div>
  )
}
