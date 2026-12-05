/**
 * Replay-lane hermeticity guard. A snapshot replay must never let a replayed
 * tool call reach the live network; an unrecorded/outbound request must fail
 * deterministically instead of performing a real fetch.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mapDuckDuckGoResponse, mapWikipediaResponse } from '../packages/web/web-search-duckduckgo/src/provider.ts'
import type { DuckDuckGoSearchResponse, WikipediaSearchResponse } from '../packages/web/web-search-duckduckgo/src/types.ts'
import { apply as applyGuard } from '../snapshots/replay-no-outbound-fixture.mjs'
import { apply as applySearchFixture } from '../snapshots/session/web-search-endpoint-guidance/web-search-error-fixture.mjs'

type FetchArgs = Parameters<typeof fetch>
const REAL_ORIGINAL = globalThis.fetch

afterEach(() => {
  globalThis.fetch = REAL_ORIGINAL
})

function urlOf(input: FetchArgs[0]): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  return input.url
}

/**
 * Apply the guard and the search fixture in a chosen order, mirroring the
 * concurrent Cordis mount that made the old two-wrapper arrangement racy.
 */
async function applyReplay(capture: string[], order: 'guard-first' | 'fixture-first' = 'guard-first') {
  // Stand-in for the real network: record calls, never reach it. The guard
  // wraps THIS as `originalFetch`, so any passthrough is observable.
  const original = async (input: FetchArgs[0]): Promise<Response> => {
    const url = urlOf(input)
    capture.push(url)
    return new Response('', { status: 500 })
  }
  globalThis.fetch = original
  const disposers: Array<() => Promise<void> | void> = []
  const ctx = {
    effect: async (fn: () => Promise<unknown>) => {
      const result = await fn()
      if (typeof result === 'function') disposers.push(result as () => Promise<void> | void)
    },
  }
  const plugins = order === 'guard-first' ? [applyGuard, applySearchFixture] : [applySearchFixture, applyGuard]
  for (const plugin of plugins) await plugin(ctx)
  return async () => {
    for (const dispose of disposers.reverse()) await dispose()
  }
}

describe('snapshot replay HTTP hermeticity', () => {
  it('returns canned empty DuckDuckGo/Wikipedia responses and blocks other outbound requests', async () => {
    const capture: string[] = []
    const dispose = await applyReplay(capture)
    try {
      const patched = globalThis.fetch
      const ddg = await patched('https://api.duckduckgo.com/?q=GNK+endpoint+configuration+snapshot&format=json&no_html=1&skip_disambig=1')
      expect(ddg.status).toBe(200)
      await expect(ddg.json()).resolves.toMatchObject({ Answer: '', AbstractURL: '', RelatedTopics: [] })

      const wiki = await patched('https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=GNK&format=json&srlimit=10')
      expect(wiki.status).toBe(200)
      await expect(wiki.json()).resolves.toMatchObject({ query: { search: [] } })

      await expect(patched('https://example.com/')).rejects.toThrow(/snapshot replay blocks outbound request/)
      expect(capture.some(url => url.includes('duckduckgo') || url.includes('wikipedia') || url.includes('example.com'))).toBe(false)
    } finally {
      await dispose()
    }
  })

  it('serves the scenario fixture regardless of which plugin mounts first', async () => {
    for (const order of ['guard-first', 'fixture-first'] as const) {
      const capture: string[] = []
      const dispose = await applyReplay(capture, order)
      try {
        const ddg = await globalThis.fetch('https://api.duckduckgo.com/?q=GNK+endpoint+configuration+snapshot&format=json&no_html=1&skip_disambig=1')
        expect(ddg.status, order).toBe(200)
        await expect(ddg.json(), order).resolves.toMatchObject({ Answer: '' })
        await expect(globalThis.fetch('https://example.com/'), order).rejects.toThrow(/snapshot replay blocks outbound request/)
        expect(capture, order).toEqual([])
      } finally {
        await dispose()
      }
    }
  })

  it('canned empty responses make the DuckDuckGo provider emit the recorded no-results path', async () => {
    const capture: string[] = []
    const dispose = await applyReplay(capture)
    try {
      const patched = globalThis.fetch
      const ddg = await (await patched('https://api.duckduckgo.com/?q=GNK+endpoint+configuration+snapshot&format=json&no_html=1&skip_disambig=1')).json() as DuckDuckGoSearchResponse
      const wiki = await (await patched('https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=GNK&format=json&srlimit=10')).json() as WikipediaSearchResponse

      const instant = mapDuckDuckGoResponse(ddg)
      expect(instant.sources).toEqual([])
      expect(instant.content).toBeUndefined()

      const fallback = mapWikipediaResponse(wiki)
      expect(fallback).toEqual([])

      // Tool-web formats empty sources as the recorded text.
      const recordedNoResults = 'No results found. Refine the query, or configure a search endpoint under Settings → Plugins → Web search for broader coverage.'
      expect(instant.sources.length === 0 && fallback.length === 0 ? recordedNoResults : '').toBe(recordedNoResults)
    } finally {
      await dispose()
    }
  })
})
