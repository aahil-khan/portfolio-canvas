/**
 * Rules F and LH: what a release has to show (plan PR 17, "Go live"). Lane module for
 * scripts/check-lab.mjs (API.md §11).
 *
 * F, the build hash: every Lab page's footer names the commit `/api/version` reports
 * (`[data-build]`, `components/lab/footer.tsx`). When the check built the app itself, both are the
 * commit checked out (`git rev-parse HEAD`, written to `.build-sha` before the build), so a footer
 * frozen from an older build, or one reading a different source than the route, fails. Against a
 * `--url` it holds the two equal and not `dev`.
 *
 * LH, Lighthouse on a mobile profile (`--lighthouse`): performance and accessibility ≥ 95 on
 * chapter 05 and an essay. Lighthouse 13 from npx's cache, pinned, driving the server's cached
 * Chromium (nothing is installed). Each page is scored three times and the median kept, because a
 * single run on a shared machine swings by several points. The check's own browser is closed first,
 * so only one browser runs at a time. Without `--lighthouse` it reports that it was skipped.
 *
 * The CPU slowdown is calibrated to the host, as Lighthouse's throttling docs ask
 * (docs/throttling.md, "Calibrating multipliers"). Its default 4× assumes a fast desktop: it warns
 * that a host whose benchmarkIndex is 1000 or less is about twice too weak for it, so 4× stands for
 * a host near 2000 and a phone near 500. A calibration run on each page reads the host's index, and
 * the scored runs use `clamp(index / 500, 1, 4)`. It never goes under 1×: a host slower than that
 * phone (the shared server under load measures 250–450) is never sped up, so the score is never
 * kinder than the phone it stands for. The multiplier and the index are printed with the scores,
 * beside one run at Lighthouse's default 4×, for comparison only: it is never what passes or fails.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const LIGHTHOUSE = 'lighthouse@13.5.0'
const RUNS = 3
const BAR = 95
const CATEGORIES = ['performance', 'accessibility']
/** The phone Lighthouse's default 4× stands for, as a benchmarkIndex (see above). */
const TARGET_INDEX = 500
const slowdown = (index) => Math.min(4, Math.max(1, Math.round((index / TARGET_INDEX) * 10) / 10))

const builds = (html) => [...html.matchAll(/data-build="([^"]*)"/g)].map((m) => m[1])

const buildHash = {
  id: 'F',
  title: "The footer's build hash is the commit /api/version reports",
  needs: ['server'],
  async run(ctx) {
    const fail = []
    const notes = []
    const v = await ctx.get('/api/version')
    if (v.status !== 200) return { fail: [`/api/version answered ${v.status}`] }
    const sha = JSON.parse(v.text).sha
    if (ctx.builtSha) {
      if (sha !== ctx.builtSha) fail.push(`/api/version reports ${sha}, not the commit this check built (${ctx.builtSha})`)
    } else if (!sha || sha === 'dev') fail.push(`/api/version reports "${sha}", so there is no commit to compare`)
    const paths = ctx.lab.routes.map((r) => r.path)
    if (!paths.length) return { notBuilt: 'no Lab route yet' }
    let checked = 0
    for (const p of paths) {
      const res = await ctx.get(p)
      if (res.status !== 200) continue
      const found = builds(res.text)
      if (found.length !== 1) fail.push(`${p} has ${found.length} build hashes in its footer, not 1`)
      else if (found[0] !== sha) fail.push(`${p}'s footer names ${found[0]}, but /api/version reports ${sha}`)
      checked++
    }
    notes.push(`${checked} Lab pages name ${String(sha).slice(0, 7)}`)
    return { fail, notes }
  },
}

/** The full Chromium in the cache: Lighthouse wants a real browser, not the headless shell. */
function fullChromium() {
  if (process.env.CX_CHROMIUM && existsSync(process.env.CX_CHROMIUM) && !/headless_shell|headless-shell/.test(process.env.CX_CHROMIUM)) return process.env.CX_CHROMIUM
  const cache = path.join(homedir(), '.cache/ms-playwright')
  const dirs = existsSync(cache) ? readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse() : []
  return dirs.flatMap((d) => ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((r) => path.join(cache, d, r))).find((f) => existsSync(f)) ?? null
}

/** The pages the plan names: chapter 05 of a series, and an essay (the longest, the harder test). */
async function targets(ctx) {
  const content = await import(pathToFileURL(path.join(ctx.root, 'lib/lab/content.ts')).href)
  const { entries } = content.getLab()
  const live = entries.filter((e) => e.published && !e.draft)
  const chapter = live.find((e) => e.kind === 'chapter' && e.order === 5)
  const essay = live.filter((e) => e.kind === 'essay').sort((a, b) => content.bodyOf(b.id).length - content.bodyOf(a.id).length)[0]
  return [chapter && ['chapter 05', content.pathOf(chapter)], essay && ['an essay', content.pathOf(essay)]].filter(Boolean)
}

function score(url, chrome, dir, i, { cpu = null, calibrate = false } = {}) {
  const out = path.join(dir, `lh-${i}.json`)
  const r = spawnSync(
    'npx',
    [
      '--yes',
      '--prefer-offline',
      LIGHTHOUSE,
      url,
      ...(calibrate ? ['--only-audits=viewport'] : [`--only-categories=${CATEGORIES.join(',')}`]),
      ...(cpu ? [`--throttling.cpuSlowdownMultiplier=${cpu}`] : []),
      '--output=json',
      `--output-path=${out}`,
      '--quiet',
      '--chrome-flags=--headless=new --no-sandbox --force-color-profile=srgb',
    ],
    { env: { ...process.env, CHROME_PATH: chrome }, encoding: 'utf8', timeout: 180_000 },
  )
  if (r.status !== 0 || !existsSync(out)) return { error: (r.stderr || r.stdout || `exit ${r.status}`).trim().split('\n').slice(-3).join(' ') }
  const report = JSON.parse(readFileSync(out, 'utf8'))
  if (report.runtimeError) return { error: `${report.runtimeError.code}: ${report.runtimeError.message}` }
  const index = Math.round(report.environment?.benchmarkIndex ?? 0)
  if (calibrate) return { index }
  const scores = Object.fromEntries(CATEGORIES.map((c) => [c, Math.round((report.categories[c]?.score ?? 0) * 100)]))
  const failing = Object.values(report.audits)
    .filter((a) => a.score !== null && a.score < 0.9 && a.scoreDisplayMode !== 'informative' && a.scoreDisplayMode !== 'notApplicable' && a.scoreDisplayMode !== 'manual')
    .map((a) => `${a.id}${a.displayValue ? ` (${a.displayValue})` : ''}`)
  return { scores, failing, index, formFactor: report.configSettings?.formFactor }
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

const lighthouse = {
  id: 'LH',
  title: 'Lighthouse, mobile: performance and accessibility ≥ 95 on chapter 05 and an essay',
  needs: ['server'],
  async run(ctx) {
    if (!ctx.lighthouse) return { fail: [], notes: ['skipped: pass --lighthouse to score (plan PR 17 runs it)'] }
    const chrome = fullChromium()
    if (!chrome) return { fail: ['no cached Chromium for Lighthouse (~/.cache/ms-playwright/chromium-*)'] }
    const pages = await targets(ctx)
    if (pages.length < 2) return { notBuilt: 'the active set has no chapter 05 or no essay' }
    await ctx.dispose() // one browser at a time: the check's own Chromium closes before Lighthouse's opens
    const fail = []
    const notes = []
    const dir = mkdtempSync(path.join(tmpdir(), 'check-lab-lh-'))
    try {
      for (const [what, p] of pages) {
        const runs = []
        const tag = what.replace(/\W+/g, '-')
        const cal = score(ctx.base + p, chrome, dir, `${tag}-cal`, { calibrate: true })
        if (cal.error) {
          fail.push(`${what} (${p}): the calibration run failed: ${cal.error.slice(0, 300)}`)
          continue
        }
        const cpu = slowdown(cal.index)
        for (let i = 0; i < RUNS; i++) {
          const r = score(ctx.base + p, chrome, dir, `${tag}-${i}`, { cpu })
          if (r.error) {
            fail.push(`${what} (${p}): Lighthouse failed: ${r.error.slice(0, 300)}`)
            break
          }
          if (r.formFactor !== 'mobile') fail.push(`${what} (${p}): Lighthouse ran as ${r.formFactor}, not mobile`)
          runs.push(r)
        }
        if (runs.length < RUNS) continue
        const stock = score(ctx.base + p, chrome, dir, `${tag}-default`)
        const got = Object.fromEntries(CATEGORIES.map((c) => [c, median(runs.map((r) => r.scores[c]))]))
        notes.push(`${what} (${p}): ${CATEGORIES.map((c) => `${c} ${got[c]} [${runs.map((r) => r.scores[c]).join(', ')}]`).join(', ')}; CPU ${cpu}× for a benchmarkIndex of ${cal.index} (runs measured ${runs.map((r) => r.index).join(', ')}); at the default 4×, for comparison: ${stock.error ? `failed (${stock.error.slice(0, 80)})` : `${CATEGORIES.map((c) => `${c} ${stock.scores[c]}`).join(', ')} (benchmarkIndex ${stock.index})`}`)
        for (const c of CATEGORIES) if (got[c] < BAR) fail.push(`${what} (${p}): ${c} ${got[c]}, under ${BAR}; audits below 0.9: ${[...new Set(runs.flatMap((r) => r.failing))].join(', ') || 'none'}`)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    return { fail, notes }
  },
}

const rules = [buildHash, lighthouse]
export default rules
