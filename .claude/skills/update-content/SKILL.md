---
name: update-content
description: Change what the portfolio site says — projects, jobs, awards, profile, archive, now, writing, the tool shelf, front-page copy, screenshots, the résumé. Use whenever the user reports news ("I won X", "new job at Y", "add this project", "update my bio") or asks to edit site content. Same path as the /edit editor, so both stay interchangeable.
---

# Updating site content

The site's content is data in `content/data/*.json`, described field by field in
`content/schema/index.ts`. The `/edit` page on the live site edits these same files, validates
them with the same rules (`lib/edit/rules.ts`), and commits to `main`; Vercel deploys `main`
within a few minutes. This skill is that path, done from the repo.

## Where things live

| Change | File | Notes |
|---|---|---|
| Name, bio, links, email, portrait, résumé path, headline numbers | `content/data/profile.json` | The "wins" number is `{"derived":"wins"}` — it counts `awards`. Never type it. |
| Projects | `content/data/projects.json` | `stack` names must exist in `stack.json`. `slug` is a URL — don't rename casually. |
| Jobs, education, awards | `content/data/experience.json` | A new award bumps "wins" by itself. |
| Archive (scrapbook) | `content/data/archive.json` | Newest first; order is display order. |
| Now card | `content/data/now.json` | Bump `updated` (YYYY-MM) whenever you touch it. |
| Writing | `content/data/writing.json` | |
| Tool shelf | `content/data/stack.json` | |
| Front page copy | `content/data/site.json` | Change strings only; adding a key needs a component change. |
| The portrait egg's hidden photo and its accepted answers | `content/data/eggs.json` (`portraitHidden`, `portraitAnswers`); the photo in `content/eggs/<slug>-<n>.<jpeg\|png\|webp>`, written `/eggs/<file>` | **Never under `public/`, and never in `profile.json` or `site.json`**: those reach every page's JavaScript. Only the route `/api/portrait-egg` reads them. Never write the photo's file name or the answers in a commit message or PR. `content:check` fails if either reaches a public file or a built page. |
| Screenshots | `public/work/<slug>-<n>.webp` (roles/projects), `public/archive/…` | PNG/JPEG/WebP only, ≤ 5 MB. Never SVG. |

Never edit the `content/*.ts` wrappers to change content — they only type the JSON.

## Steps

1. **Read before writing.** Open the JSON you are changing and the field's entry in
   `content/schema/index.ts` (its `help` says what the field is for). One piece of news often
   touches several files — a hackathon win is an `award` on the project, an entry in
   `experience.awards`, and maybe an archive note. Say which files you will change.
2. **Edit the JSON.** Keep 2-space indentation and a trailing newline (`JSON.stringify(x, null, 2)`
   plus `\n`) — the editor writes the same format, so diffs stay clean. Omit an optional field
   rather than setting it to `""`.
3. **Validate:** `npm run content:check`. It must print `12 files valid`. Fix every issue it lists.
4. **Build and look:** `npm run build`, then screenshot the page that shows the change (e.g.
   `/`, `/work/<slug>`) with `shot` and look at it. Don't report a visible change you haven't seen.
5. **Commit** on the current branch with a message that says what changed, ending with the
   trailer line `Edited-via: claude` (after a blank line, before Co-Authored-By).
6. **Publish only when the user asked to.** Publishing = the commit reaching `main` on GitHub
   (push, or merge the PR). Then tell them: live in ~3 minutes, and `curl -s <site>/api/version`
   shows the live commit (the site is https://www.aahil-khan.xyz). Vercel deploys `main` by itself.

## The Lab (`/lab`)

The Lab's content is data too, and `/edit` edits it (its **Lab** page): entries, bodies, leads,
sections, tags, the glossary, figures, the `public` and `demo` switches and the Lab's copy. Its
contract is `content/lab/API.md`; read it before a Lab change. **Both paths are the same path:**
`/edit` writes the same files listed below, commits the JSON and every changed body in **one**
commit, and refuses a save with `validateSet` (`lib/edit/rules.ts`), which runs `validateLab`
(`lib/lab/rules.ts`) over the real set. `npm run content:check` and the build run exactly that,
plus `validateLab` over the demo set. So do it the way `/edit` does:

- Change the JSON and the bodies **together, in one commit**. Renaming an entry (its section, slug
  or parent) moves its body: write the new `.md` and delete the old one, or the check refuses the
  body no entry owns.
- `/edit` writes only `content/data/*.json` (never `lab-unfurls.json`) and bodies at
  `content/lab/<section>/[<parent-slug>/]<slug>.md`. It never touches `content/lab/demo/`,
  `content/lab/fixture/` or `API.md`. Hold yourself to that for content changes.
- Turning `public` on publishes the Lab (indexed, linked from `/` and the canvas). Only when
  Aahil says so; `/edit` asks him to confirm it.

**Two sets, one switch.** `content/data/lab.json` → `"demo"` picks which one every Lab page shows:

- **The real set** is Aahil's own, and starts **empty** on purpose: he writes everything himself.
  Never seed it with the demo's content, the mockup's, or anything he hasn't given you.
- **The demo set** (`content/lab/demo/`, images in `public/lab/demo/`) is pre-populated demo content
  so he can judge the look and feel on prod. It is **temporary**: while `"demo": true` every Lab page
  says "Demo content" in its bar, and at the end it is deleted (API.md, "Demo mode", lists the one
  clean-up PR). Don't edit it to say real things, and don't link to it from anything real.
- `copy` (the Lab's chrome words) is in `content/data/lab.json` and is real in both modes.

How his real content slots in. Ids are lowercase with dashes and never `index`, `tags`, `glossary`,
`demo` or `fixture`.

| To add | Write | Notes |
|---|---|---|
| a section | `content/data/lab.json` → `sections[]`: `{ id, title, thesis }` | it shows once it holds a top-level entry |
| a tag | `lab.json` → `tags[]`: `{ id, title }` | at most 8 in the whole Lab |
| an entry | `lab.json` → `entries[]`, fields by kind in `content/schema/lab.ts` | `published` is a `YYYY-MM-DD` day; a draft has `"draft": true, "published": null` |
| a subtitle | the entry's `"subtitle"`, right after its `"title"`: one plain line saying what the entry is about | optional; set it only where the title doesn't say it alone (a row without one is the title alone). It shows under the title on the Lab's home and its section page. At most 90 characters, one line, no `[[links]]`, `[^refs]`, `*emphasis*` or markup; the banned phrases apply. To remove it, delete the field (an empty one is refused). In `/edit`: the entry's **Subtitle** field |
| its body | `content/lab/<section>/<slug>.md`, or `content/lab/<section>/<parent-slug>/<slug>.md` for a chapter or a study's note | Markdown, no HTML: `[[id\|words]]`, `[[t:id\|words]]`, `[[tag:id\|words]]`, `[^key]`, `::figure{of="id"}`, `:::side[Heading]` … `:::`, `![alt](/lab/<id>/x.webp "w=1200 h=675 \| caption")` |
| a reference | the entry's `refs`: `{ key: { title, site, line, url } }` | cite it `[^key]` in the body; every one must be cited; give a `line` when the site has no unfurl |
| a glossary term | `content/data/lab-terms.json`: `{ id, name, def, link?, source }` | |
| figure data | `content/data/lab-figures.json`: `{ id: { instrument, caption?, data } }` | |
| a link card | `content/data/lab-unfurls.json`, by URL | written by the unfurl script, not by hand |
| a study's board | `node --experimental-strip-types scripts/lab-import-study.ts --id=<study>` | reads the tracker by a column allowlist; never paste tracker columns by hand |
| images | `public/lab/<entry-id>/*.webp` | sizes declared wherever they're used |
| a recording of his voice | `npm run egg -- add <file> --caption "…"` (never a file under `public/`, never a row in `lab.json`) | the easter egg on his name. See "His recordings" below |

The rules that refuse a save are in `lib/lab/rules.ts`: every link and reference resolves, a long
entry has a `pull` that is a sentence of its body word for word, a build or experiment ends with
`ending`, every link out has a card, and the **privacy denylist** (companies, the hiring track, the
tracker's private phases) holds over every Lab file. Run `npm run content:check` after any change.

## Don't

- Don't add keys the schema doesn't know — `content:check` rejects them, and so does `/edit`.
- Don't write copy into `components/` — it belongs in content (see CLAUDE.md).

## His recordings (the name egg)

Ten presses on "Aahil" in the Lab find the egg; each press after that plays the next recording,
1 → n, with its caption. A clip marked `blow` blows the page away while it plays and leaves one
play button, which plays the `finale` clip; when that ends the site loads `/lab` and the count
starts again. **The repo is public**, so the recordings and the manifest (captions, order,
effects) are committed only sealed (AES-256-GCM) in `content/lab/egg/`, and are served only by
`/api/lab/egg`, after the tenth press. Never put a recording, a caption or a clip's hash anywhere
else: not under `public/`, not in `lab.json`, not in a PR body, a commit message or a screenshot
that goes to GitHub. `check:lab` rule EG fails if one reaches a built page or chunk.

Aahil edits them himself in **`/edit` → Easter eggs**, under the portrait egg (listen, add, remove, reorder, captions,
flags; it needs `LAB_EGG_KEY` on Vercel too, and says so when it is missing). The browser levels,
trims and encodes an upload there the way `npm run egg` does, and each save is one commit of `.bin`
files. Locally: `EDIT_DEV_FAKE=1 EDIT_DEV_EGG=fixture LAB_EGG_KEY=$(cat
content/lab/fixture/egg/fixture-key.txt) npm run dev` works on the fixture clips only.

An agent goes through `npm run egg` (needs ffmpeg, and `LAB_EGG_KEY` in the environment or
`.env.local`; without the key nothing can be read or changed, so ask for it rather than
regenerating it, which would orphan every sealed file):

```bash
npm run egg -- list                                   # what is there, in play order, with captions
npm run egg -- add <file.wav> --caption "…"           # encodes (Ogg Opus, −20 LUFS), trims dead air, seals
npm run egg -- add <file.wav> --loud --kbps 48 --caption "…"   # a loud one: about −11 LUFS, distortion kept
npm run egg -- add <file.wav> --caption "one | two" --at 4.66  # a caption in parts; --at in the source's seconds
npm run egg -- add <file.wav> --caption "…" --effect blow [--blow-from 1.34]   # the blow; its start is found if left out
npm run egg -- add <file.wav> --caption "…" --finale  # the clip the lone button plays, right after the blow
npm run egg -- remove <n>                             # and its sealed file
npm run egg -- move <n> <m>
npm run egg -- caption <n> "…" [--at 2.1]             # times here are in the clip as stored (list prints them)
npm run egg -- flags <n> [--loud|--no-loud] [--effect blow|none] [--blow-from s] [--finale|--no-finale]
```

Every write is checked by `validateEggManifest` (`lib/lab/egg/manifest.ts`), the rule the build
and the route hold too: at most one `blow`, the `finale` right after it, captions ≤ 160 characters
(or in parts of ≤ 120). With no key on a deploy (Vercel until Aahil adds `LAB_EGG_KEY`), the egg is
simply off. `--fixture` works on the check's test set (`content/lab/fixture/egg/`) instead.

