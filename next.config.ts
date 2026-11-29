import { readFileSync } from "node:fs";
import type { NextConfig } from "next";

import { EGG_X_ROBOTS } from "./lib/lab/egg/manifest";
import { LAB_X_ROBOTS_HIDDEN, labPublic } from "./lib/lab/visibility";

/** The easter-egg photo, wherever /edit currently points it. */
const hiddenPortrait: string | undefined = JSON.parse(
  readFileSync("content/data/profile.json", "utf8"),
).profile?.portraitHidden;

const nextConfig: NextConfig = {
  /*
   * Standalone server output, for the Docker image only. Vercel runs its own packaging and its
   * build fails outright with standalone on (`ENOENT .next/next-server.js.nft.json`) — every
   * Vercel deploy from 1aeff73 to the fix failed that way. `VERCEL` is set in Vercel's builds.
   */
  output: process.env.VERCEL ? undefined : 'standalone',

  /*
   * `check:lab` builds the Lab's test fixture (LAB_FIXTURE=kinds) beside the real build rather
   * than over it, so the two can be served side by side. Unset everywhere else.
   */
  distDir: process.env.NEXT_DIST_DIR || '.next',

  /*
   * The Lab's loaders read files by computed paths at build, so the tracer lists most of the
   * project for any route that validates content (`/` and `/canvas` do). The test fixture must
   * never travel with a default build (check-lab rule 4), so it is left out of every trace unless
   * it is the fixture build.
   */
  outputFileTracingExcludes: process.env.LAB_FIXTURE === 'kinds' ? {} : { '/**': ['content/lab/fixture/**/*'] },

  /*
   * The name egg's sealed files travel with its two routes, which read them by a computed path, so
   * they are named here: on Vercel the routes read them from the function's own bundle. Other
   * server functions carry them too, because the Lab's loaders read `content/` by computed paths and
   * the tracer takes the folder; that is ciphertext already public in the repo, server-side only.
   * Nothing of it is ever under public/, in .next/static or in a prerendered page (check-lab rule EG).
   */
  outputFileTracingIncludes: {
    '/api/lab/egg': [process.env.LAB_FIXTURE === 'kinds' ? 'content/lab/fixture/egg/*.bin' : 'content/lab/egg/*.bin'],
    '/api/lab/egg/[id]': [process.env.LAB_FIXTURE === 'kinds' ? 'content/lab/fixture/egg/*.bin' : 'content/lab/egg/*.bin'],
  },

  /*
   * `/resume` was the plain, printable surface back when `/` was the canvas. The front page is
   * that surface now, so the route is gone — but the URL has been shared, so it redirects rather
   * than 404s. Permanent, because it is never coming back.
   */
  /*
   * Every page's Markdown twin, at its own address plus `.md` (`/index.md` for `/`), served by
   * `app/md/[...path]/route.ts` from the data the page renders. Plan PR 15; `/agents` says so.
   */
  async rewrites() {
    return [{ source: '/:path+.md', destination: '/md/:path+' }]
  },

  async redirects() {
    return [{ source: '/resume', destination: '/', permanent: true }]
  },

  /*
   * The portrait easter egg's photo is a secret, not a search result. It is never in the page's
   * HTML (it loads ten taps in), and if a crawler reaches the file anyway, this asks it not to
   * index it, with the name egg's own header (noindex, nofollow, noarchive, nosnippet) plus
   * noimageindex. A header rather than robots.txt: a Disallow line would publish the path, and
   * would stop crawlers seeing this header at all. It is the one egg-only image under public/.
   */
  async headers() {
    return [
      ...(hiddenPortrait
        ? [{ source: hiddenPortrait, headers: [{ key: 'X-Robots-Tag', value: `${EGG_X_ROBOTS}, noimageindex` }] }]
        : []),
      /*
       * The Lab, while it is hidden (`lib/lab/visibility.ts`). The header reaches what a meta tag
       * cannot: OG images, `.md` twins and anything else served under /lab. `/lab/:path*` matches
       * `/lab` itself too. Same reasoning as the portrait: no robots.txt Disallow, which would
       * publish the path and stop crawlers ever seeing this.
       */
      ...(labPublic
        ? []
        : [{ source: '/lab/:path*', headers: [{ key: 'X-Robots-Tag', value: LAB_X_ROBOTS_HIDDEN }] }]),
    ]
  },
};

export default nextConfig;
