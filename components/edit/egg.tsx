'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { editCopy } from '@/content/edit'
import { validateEggManifest, type EggClip } from '@/lib/lab/egg/manifest'
import { applyFlags } from '@/lib/lab/egg/ops'

import { PrepareError, canEncodeOpus, prepare, type Step } from './egg-audio'

const E = editCopy.egg

/*
 * The name egg's recordings (`lib/edit/egg.ts` on the server). The list is a draft: reorder,
 * remove, caption and flag freely, then one Save is one commit. Adding a recording is its own
 * commit, so it waits until the draft is saved or discarded. The recordings arrive decrypted from
 * `/api/edit/egg` and play from `/api/edit/egg/<id>`, for the signed-in owner only; nothing of
 * them is in this page's code.
 */

type State = { key: false } | { key: true; broken: string } | { key: true; base: string | null; clips: EggClip[] }

/** One player for the panel, made on the first press. */
let player: HTMLAudioElement | null = null
const getPlayer = () => (player ??= new Audio())

const editable = (c: EggClip) => ({ id: c.id, caption: c.caption, parts: c.parts, loud: c.loud, effect: c.effect, blowFrom: c.blowFrom, finale: c.finale })
const same = (a: EggClip[], b: EggClip[]) => JSON.stringify(a.map(editable)) === JSON.stringify(b.map(editable))

export function EggEditor({ onSaved, onDirty, slot }: { onSaved: (commit: string) => void; onDirty: (dirty: boolean) => void; slot: HTMLElement | null }) {
  const [state, setState] = useState<State | null>(null)
  const [draft, setDraft] = useState<EggClip[]>([])
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)

  const load = useCallback(
    () =>
      fetch('/api/edit/egg', { cache: 'no-store' })
        .then((x) => x.json())
        .catch(() => null)
        .then((r) => {
          if (!r || typeof r.key !== 'boolean') return setNote({ text: editCopy.loadFailed, bad: true })
          setState(r)
          if (r.key && r.clips) setDraft(r.clips)
        }),
    [],
  )

  useEffect(() => {
    load()
    return () => player?.pause()
  }, [load])

  const saved = state && state.key && 'clips' in state ? state.clips : null
  const dirty = !!saved && !same(saved, draft)
  useEffect(() => onDirty(dirty), [dirty, onDirty])
  const issues = useMemo(() => validateEggManifest({ v: 1, clips: draft }), [draft])
  /** What is wrong with the list as a whole, not with one clip. */
  const general = issues.filter((x) => !/^clips\[\d+\]/.test(x.at)).map((x) => x.message)
  const issuesAt = (i: number) => issues.filter((x) => x.at.startsWith(`clips[${i}]`))

  function play(id: string) {
    const a = getPlayer()
    if (playing === id) {
      a.pause()
      return setPlaying(null)
    }
    a.src = `/api/edit/egg/${id}`
    a.onended = () => setPlaying(null)
    a.onerror = () => setPlaying(null)
    a.play().catch(() => setPlaying(null))
    setPlaying(id)
  }

  const set = (i: number, next: EggClip) => setDraft((d) => d.map((c, j) => (j === i ? next : c)))
  const move = (i: number, by: number) =>
    setDraft((d) => {
      const n = [...d]
      const [c] = n.splice(i, 1)
      n.splice(i + by, 0, c)
      return n
    })
  function flag(i: number, f: Parameters<typeof applyFlags>[1]) {
    const c = structuredClone(draft[i])
    applyFlags(c, f)
    set(i, c)
  }

  async function save() {
    if (!saved || !state || !state.key || !('base' in state)) return
    setBusy(true)
    setNote(null)
    const res = await fetch('/api/edit/egg', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base: state.base, clips: draft.map(editable) }) })
    const r = await res.json().catch(() => ({ ok: false, message: editCopy.loadFailed }))
    setBusy(false)
    if (!r.ok) return setNote({ text: r.message, bad: true })
    setNote({ text: E.saved })
    onSaved(r.commit)
    await load()
  }

  if (!state) return <p className="ed-muted ed-egg">{note?.text ?? editCopy.loading}</p>

  return (
    <section className="ed-egg" aria-labelledby="ed-egg-title">
      <div className="ed-head">
        <h3 id="ed-egg-title">{E.title}</h3>
        <span className="ed-help">{E.lede}</span>
      </div>
      {!state.key ? (
        <p className="ed-note" role="status" data-egg-nokey>
          {E.noKey}
        </p>
      ) : 'broken' in state ? (
        <p className="ed-error" role="alert">
          {state.broken}
        </p>
      ) : (
        <>
          {note && (
            <p className={note.bad ? 'ed-error' : 'ed-note'} role="status">
              {note.text}
            </p>
          )}
          {draft.length === 0 && <p className="ed-muted">{E.empty}</p>}
          <ol className="ed-egg__list">
            {draft.map((c, i) => (
              <li key={c.id} className={`ed-card ed-card--open${issuesAt(i).length ? ' ed-card--bad' : ''}`} data-egg-clip={i + 1}>
                <div className="ed-card__row ed-egg__row">
                  <span className="ed-egg__n">{i + 1}</span>
                  <button type="button" className="ed-btn ed-egg__play" aria-pressed={playing === c.id} onClick={() => play(c.id)} data-egg-play>
                    {playing === c.id ? `■ ${E.stop}` : `▶ ${E.play}`}
                  </button>
                  <span className="ed-egg__meta">
                    {[E.seconds(c.duration), c.loud && E.loud, c.gain && E.gain(c.gain), c.effect === 'blow' && E.blow, c.finale && E.finale].filter(Boolean).join(' · ')}
                  </span>
                  <span className="ed-tools">
                    <button type="button" className="ed-icon" aria-label={E.up} disabled={i === 0} onClick={() => move(i, -1)} data-egg-up>
                      ↑
                    </button>
                    <button type="button" className="ed-icon" aria-label={E.down} disabled={i === draft.length - 1} onClick={() => move(i, 1)} data-egg-down>
                      ↓
                    </button>
                    <button type="button" className="ed-icon" aria-label={E.remove} onClick={() => setConfirming(c.id)} data-egg-remove>
                      ×
                    </button>
                  </span>
                </div>
                {confirming === c.id && (
                  <div className="ed-confirm">
                    {E.confirmRemove}
                    <button
                      type="button"
                      className="ed-btn"
                      onClick={() => {
                        setDraft((d) => d.filter((x) => x.id !== c.id))
                        setConfirming(null)
                      }}
                      data-egg-confirm
                    >
                      {E.remove}
                    </button>
                    <button type="button" className="ed-btn ed-btn--quiet" onClick={() => setConfirming(null)}>
                      {E.keep}
                    </button>
                  </div>
                )}
                <div className="ed-card__body ed-egg__body">
                  <Caption clip={c} onChange={(next) => set(i, next)} />
                  <div className="ed-egg__flags">
                    <Check label={E.loud} help={E.loudHelp} checked={!!c.loud} onChange={(v) => flag(i, { loud: v })} />
                    <Check label={E.blow} help={E.blowHelp} checked={c.effect === 'blow'} onChange={(v) => flag(i, { effect: v ? 'blow' : 'none' })} />
                    {c.effect === 'blow' && (
                      <label className="ed-field ed-egg__num">
                        <span className="ed-label">{E.blowFrom}</span>
                        <input
                          className="ed-input"
                          type="number"
                          step="0.01"
                          min={0}
                          value={c.blowFrom ?? ''}
                          onChange={(e) => set(i, { ...c, blowFrom: e.target.value === '' ? undefined : Number(e.target.value) })}
                        />
                      </label>
                    )}
                    <Check label={E.finale} help={E.finaleHelp} checked={!!c.finale} onChange={(v) => flag(i, { finale: v })} />
                  </div>
                  {issuesAt(i).map((x) => (
                    <p key={x.at + x.message} className="ed-error">
                      {x.at.replace(/^clips\[\d+\]\.?/, '') || E.title} {x.message}
                    </p>
                  ))}
                </div>
              </li>
            ))}
          </ol>
          {slot &&
            createPortal(
              <>
                {issues.length > 0 ? (
                  <span className="ed-issues ed-egg__issues" title={issues.map((x) => `${x.at} ${x.message}`).join('\n')}>
                    {E.issues(issues.length)}
                    {general.length > 0 && `: ${general.join('; ')}`}
                  </span>
                ) : !dirty ? (
                  <span className="ed-muted">{editCopy.save.nothing}</span>
                ) : null}
                <span className="ed-spacer" />
                <button type="button" className="ed-btn ed-btn--quiet" disabled={!dirty || busy} onClick={() => saved && setDraft(saved)}>
                  {E.discard}
                </button>
                <button type="button" className="ed-btn ed-btn--primary" disabled={!dirty || busy || issues.length > 0} onClick={save} data-egg-save>
                  {busy ? E.saving : E.save}
                </button>
              </>,
              slot,
            )}
          <Add base={state.base} blocked={dirty} onAdded={async (commit) => (onSaved(commit), await load())} />
        </>
      )}
    </section>
  )
}

function Check({ label, help, checked, onChange }: { label: string; help: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="ed-field ed-field--check ed-egg__check">
      <input type="checkbox" className="ed-check" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="ed-label">{label}</span>
        <span className="ed-help">{help}</span>
      </span>
    </label>
  )
}

/** One caption, or the caption in parts, each from its time. */
function Caption({ clip, onChange }: { clip: EggClip; onChange: (c: EggClip) => void }) {
  const withParts = (parts: NonNullable<EggClip['parts']>) => ({ ...clip, parts, caption: parts.map((p) => p.text).join(' ') })
  if (!clip.parts)
    return (
      <div className="ed-field ed-full">
        <label className="ed-field">
          <span className="ed-label">{E.caption}</span>
          <input className="ed-input" value={clip.caption} maxLength={160} onChange={(e) => onChange({ ...clip, caption: e.target.value })} data-egg-caption />
        </label>
        <span className="ed-help">
          {E.captionHelp}{' '}
          <button type="button" className="ed-btn ed-btn--quiet ed-egg__link" onClick={() => onChange(withParts([{ at: 0, text: clip.caption }, { at: Math.round(clip.duration * 50) / 100, text: '' }]))}>
            {E.split}
          </button>
        </span>
      </div>
    )
  const parts = clip.parts
  return (
    <fieldset className="ed-field ed-full ed-egg__parts">
      <legend className="ed-label">{E.parts}</legend>
      <span className="ed-help">{E.partsHelp}</span>
      {parts.map((p, j) => (
        <div key={j} className="ed-egg__part">
          <input
            className="ed-input ed-egg__at"
            type="number"
            step="0.01"
            min={0}
            aria-label={`${E.at} ${j + 1}`}
            value={p.at}
            disabled={j === 0}
            onChange={(e) => onChange(withParts(parts.map((x, k) => (k === j ? { ...x, at: Number(e.target.value) } : x))))}
          />
          <input className="ed-input" aria-label={`${E.text} ${j + 1}`} value={p.text} maxLength={120} onChange={(e) => onChange(withParts(parts.map((x, k) => (k === j ? { ...x, text: e.target.value } : x))))} />
          <button type="button" className="ed-icon" aria-label={E.removePart} disabled={parts.length < 3 && j === 0} onClick={() => onChange(parts.length > 2 ? withParts(parts.filter((_, k) => k !== j)) : { ...clip, parts: undefined, caption: parts.filter((_, k) => k !== j).map((x) => x.text).join(' ') })}>
            ×
          </button>
        </div>
      ))}
      <span className="ed-tools">
        <button type="button" className="ed-btn" onClick={() => onChange(withParts([...parts, { at: Math.round(Math.min(clip.duration - 0.1, parts[parts.length - 1].at + 0.5) * 100) / 100, text: '' }]))}>
          {E.addPart}
        </button>
        <button type="button" className="ed-btn ed-btn--quiet" onClick={() => onChange({ ...clip, parts: undefined, caption: clip.caption })}>
          {E.unsplit}
        </button>
      </span>
    </fieldset>
  )
}

/** A new recording: prepared in the browser (`egg-audio.ts`), then sealed and committed by the server. */
function Add({ base, blocked, onAdded }: { base: string | null; blocked: boolean; onAdded: (commit: string) => Promise<void> }) {
  const A = E.add
  const [file, setFile] = useState<File | null>(null)
  const [caption, setCaption] = useState('')
  const [loud, setLoud] = useState(false)
  const [step, setStep] = useState<Step | 'upload' | null>(null)
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null)
  const [wav, setWav] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    canEncodeOpus().then((ok) => setWav(!ok))
  }, [])

  async function add() {
    if (!file || !caption.trim()) return
    setMsg(null)
    try {
      const p = await prepare(file, loud, setStep)
      setStep('upload')
      const form = new FormData()
      form.set('file', new Blob([p.bytes as BlobPart], { type: p.kind === 'ogg' ? 'audio/ogg' : 'audio/wav' }), `clip.${p.kind}`)
      form.set('meta', JSON.stringify({ caption: caption.trim(), loud, duration: p.duration, envelope: p.envelope, gain: p.gain }))
      form.set('base', base ?? '')
      const res = await fetch('/api/edit/egg', { method: 'POST', body: form })
      const r = await res.json().catch(() => ({ ok: false, message: editCopy.loadFailed }))
      if (!r.ok) throw new Error(r.message)
      setMsg({ text: A.done({ ...p.report, kb: Math.round(p.report.bytes / 1024), kind: p.kind === 'ogg' ? 'Ogg Opus' : 'WAV' }) })
      setFile(null)
      setCaption('')
      setLoud(false)
      if (input.current) input.current.value = ''
      await onAdded(r.commit)
    } catch (e) {
      setMsg({ text: e instanceof PrepareError ? A.errors[e.code] : (e as Error).message, bad: true })
    } finally {
      setStep(null)
    }
  }

  return (
    <section className="ed-panel ed-egg__add" aria-labelledby="ed-egg-add">
      <h3 id="ed-egg-add">{A.title}</h3>
      <p className="ed-help">{A.help}</p>
      {wav && <p className="ed-help">{A.wav}</p>}
      <div className="ed-egg__addrow">
        <label className="ed-field">
          <span className="ed-label">{A.file}</span>
          <input ref={input} className="ed-input" type="file" accept="audio/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} data-egg-file />
        </label>
        <label className="ed-field">
          <span className="ed-label">{A.caption}</span>
          <input className="ed-input" value={caption} maxLength={160} onChange={(e) => setCaption(e.target.value)} data-egg-new-caption />
        </label>
        <label className="ed-field ed-field--check">
          <input type="checkbox" className="ed-check" checked={loud} onChange={(e) => setLoud(e.target.checked)} />
          <span className="ed-label">{A.loud}</span>
        </label>
      </div>
      <div className="ed-egg__save">
        <span className={msg?.bad ? 'ed-error' : 'ed-muted'} role="status" aria-live="polite" data-egg-add-status>
          {step ? A.steps[step] : blocked ? A.dirty : msg?.text}
        </span>
        <span className="ed-spacer" />
        <button type="button" className="ed-btn ed-btn--primary" disabled={blocked || !!step || !file || !caption.trim()} onClick={add} data-egg-add>
          {A.action}
        </button>
      </div>
    </section>
  )
}
