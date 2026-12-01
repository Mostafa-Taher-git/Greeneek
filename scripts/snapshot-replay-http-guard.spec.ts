/**
 * Replay-lane hermeticity guard. A snapshot replay must never let a replayed
 * tool call reach the live network; an unrecorded/outbound request must fail
 * deterministically instead of performing a real fetch.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { apply } from '../snapshots/session/web-search-endpoint-guidance/web-search-error-fixture.mjs'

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

async function applyFixture(capture: string[]) {
  // Stand-in for the real network: record calls, never reach it. The fixture
  // wraps THIS as `originalFetch`, so any passthrough is observable.
  const original = async (input: FetchArgs[0]): Promise<Response> => {
    const url = urlOf(input)
    capture.push(url)
    if (url.endsWith('/anthropic/v1/messages')) return new Response(JSON.stringify({ error: { message: 'x' } }), { status: 401 })
    return new Response('', { status: 200 })
  }
  globalThis.fetch = original
  let dispose: (() => Promise<void> | void) | undefined
  const ctx = {
    effect: async (fn: () => Promise<unknown>) => {
      const result = await fn()
      if (typeof result === 'function') dispose = result as () => Promise<void> | void
    },
  }
  await apply(ctx)
  return async () => { await dispose?.() }
}

describe('snapshot replay HTTP hermeticity', () => {
  it('rejects any outbound request to a non-recorded, non-loopback origin instead of passing it through', async () => {
    const capture: string[] = []
    const dispose = await applyFixture(capture)
    try {
      const patched = globalThis.fetch
      await expect(patched('https://duckduckgo.com/?q=GNK')).rejects.toThrow(/snapshot replay blocks outbound request/)
      await expect(patched('https://example.com/')).rejects.toThrow(/snapshot replay blocks outbound request/)
      expect(capture.some(url => url.includes('duckduckgo') || url.includes('example.com'))).toBe(false)
    } finally {
      await dispose()
    }
  })

  it('still rewrites the recorded authority to the local fixture listener', async () => {
    const capture: string[] = []
    const dispose = await applyFixture(capture)
    try {
      const response = await globalThis.fetch('http://127.0.0.1:43118/anthropic/v1/messages', { method: 'POST' })
      expect(response.status).toBe(401)
      expect(capture.some(url => url.endsWith('/anthropic/v1/messages'))).toBe(true)
      expect(capture.every(url => url.startsWith('http://127.0.0.1:'))).toBe(true)
    } finally {
      await dispose()
    }
  })
})
