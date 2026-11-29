import { site } from '@/content'
import { bandDoor, labPublic } from '@/lib/lab/doors'
import { handFont } from '@/lib/hand-font'

/**
 * From the Lab: the band after Work on `/` (plan PR 16, the approved PR 3 mockup).
 *
 * The three newest entries of any kind, the sections with their counts, and one way in. `/`'s own
 * frame and type; the Lab's handwritten dates are the one thing it borrows. Plain server-rendered
 * links with no reveal, so it is complete with JavaScript off (non-negotiable 5), and renders
 * nothing at all while the Lab is hidden, or while it has nothing published yet.
 *
 * Every link is a full page load (`<a>`, not `<Link>`): `/` runs Lenis and GSAP and the Lab its
 * own motion, and neither may inherit the other's state.
 */
export function LabBand() {
  if (!labPublic) return null
  const { latest, sections } = bandDoor()
  if (!latest.length) return null

  return (
    <section className={`fromlab ${handFont.variable}`} id="fromlab" aria-labelledby="fromlab-h" data-lab-band>
      <div className="wrap">
        <div className="section__head">
          <p className="eyebrow">{site.labBand.eyebrow}</p>
          <h2 id="fromlab-h">{site.labBand.title}</h2>
          <p>{site.labBand.lede}</p>
        </div>

        <div className="fromlab__grid">
          <ul className="fromlab__list">
            {latest.map((e) => (
              <li key={e.href}>
                <a className="fromlab__row" href={e.href}>
                  <time dateTime={e.iso}>{e.day}</time>
                  <b>{e.title}</b>
                  <span>
                    {e.kind} · {e.section}
                  </span>
                </a>
              </li>
            ))}
          </ul>

          <div className="fromlab__side">
            <h3>{site.labBand.sectionsLabel}</h3>
            <ul className="fromlab__secs">
              {sections.map((s) => (
                <li key={s.href}>
                  <a href={s.href}>{s.title}</a>
                  <span>{s.count}</span>
                </li>
              ))}
            </ul>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full page load, as above */}
            <a className="case__go fromlab__all" href="/lab">
              {site.labBand.all} <span aria-hidden>→</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  )
}
