import { DOOR_LINK, DOOR_WINDOW } from '@/lib/canvas/door-boot'
import { doorsCopy, windowDoor } from '@/lib/lab/doors'
import { fill } from '@/lib/lab/view'
import { handFont } from '@/lib/hand-font'

/**
 * The Lab window, in the canvas's Words folder (plan PR 16, the approved PR 3 mockup).
 *
 * The prompt, the Lab's front page right under it (at the canvas's 640px cap the window scrolls,
 * and the link was below the fold at the end), then each section's two newest top-level entries,
 * generated from the Lab's data, and a closing line that says the way back exists before it is
 * needed. Server-rendered: only plain links reach the canvas. Every one carries `data-door-link`,
 * which the desk's door (lib/canvas/door.ts) turns into the transition into the Lab. Only built
 * while the Lab is public (`buildCards`).
 */
export function LabWindow() {
  const copy = doorsCopy()
  const sections = windowDoor()
  const door = { [DOOR_LINK]: '' }

  return (
    <div className={`labwin ${handFont.variable}`} {...{ [DOOR_WINDOW]: '' }}>
      <p className="lede">{copy.doorsWindowPrompt}</p>
      <p>{copy.doorsWindowMore}</p>
      <p className="labwin__start">
        {/* a full page load through the door: the canvas and the Lab share nothing at runtime */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className="link" href="/lab" {...door}>
          {copy.doorsWindowFront} <span aria-hidden>→</span>
        </a>
      </p>

      {sections.length ? (
        sections.map((s) => (
          <section className="labwin__sec" key={s.href} aria-labelledby={`labwin-${s.href.slice(5)}`}>
            <div className="labwin__head">
              <h3 id={`labwin-${s.href.slice(5)}`}>{s.title}</h3>
              <a href={s.href} aria-label={fill(copy.doorsWindowAllLabel, { n: s.total, section: s.title })} {...door}>
                {fill(copy.doorsWindowAll, { n: s.total })}
              </a>
            </div>
            {s.entries.map((e) => (
              <a className="item" key={e.href} href={e.href} {...door}>
                <time className="yr" dateTime={e.iso}>
                  {e.day}
                </time>
                <span>
                  <span className="ttl">{e.title}</span>
                  {e.lede ? <span className="sub">{e.lede}</span> : null}
                </span>
                <span className="tag">{e.noun}</span>
              </a>
            ))}
          </section>
        ))
      ) : (
        <p>{copy.doorsWindowEmpty}</p>
      )}

      <p className="labwin__back">{copy.doorsWindowWayBack}</p>
    </div>
  )
}
