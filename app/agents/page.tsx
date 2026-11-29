import type { Metadata } from 'next'

import { ProsePage } from '@/components/site/prose-page'
import { profile } from '@/content'
import { getLab } from '@/lib/lab/content'
import { pageHead } from '@/lib/lab/pages'
import { pageMeta } from '@/lib/seo/meta'

import '../desktop.css'
import '../site.css'
import '../prose.css'

/*
 * For AI agents: where every page's plain-text version is, how to fetch one, and how to use and
 * cite what is read. A public site page whatever the Lab's switch says. Prose in
 * `content/pages/agents.md`, labels in `content/data/lab.json` → `copy.agents*`.
 */

const head = pageHead('agents', getLab().copy)

export const metadata: Metadata = pageMeta({ path: head.path, title: `${head.title} — ${profile.name}`, description: head.lede })

export default function AgentsPage() {
  return <ProsePage name="agents" />
}
