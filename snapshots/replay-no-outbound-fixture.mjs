/**
 * Global replay guard: snapshot replay must never make outbound network
 * requests. Scenario fixtures register canned responses in `replay-egress.mjs`
 * and this wrapper serves them; loopback hosts used by scenario fixtures pass
 * through; anything else fails with a deterministic error so a missing
 * scenario fixture fails fast. This is the only fetch wrapper in replay, so
 * plugin mount order cannot change the result.
 */
import { replayResponse } from './replay-egress.mjs'

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])
// RFC 2606 reserved TLDs - never routable on public DNS, used by snapshot fixtures.
const RESERVED_TLDS = ['.test', '.example', '.invalid', '.localhost']

function urlOf(input) {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  return input.url
}

function isLoopback(url) {
  try {
    const parsed = new URL(url)
    const host = parsed.hostname
    if (LOOPBACK_HOSTS.has(host)) return true
    if (host.startsWith('127.')) return true
    return RESERVED_TLDS.some(tld => host === tld.slice(1) || host.endsWith(tld))
  } catch {
    return false
  }
}

export const name = 'replay-no-outbound-fixture'

/** Install a fetch wrapper that blocks non-loopback requests during replay. */
export async function apply(ctx) {
  await ctx.effect(async () => {
    const originalFetch = globalThis.fetch
    const guardFetch = async (input, init) => {
      const url = urlOf(input)
      const canned = replayResponse(url)
      if (canned !== undefined) return canned
      if (!isLoopback(url)) {
        throw new Error(`snapshot replay blocks outbound request to ${url}`)
      }
      return originalFetch(input, init)
    }
    globalThis.fetch = guardFetch
    return () => {
      if (globalThis.fetch !== guardFetch) {
        throw new Error('replay-no-outbound-fixture: global fetch owner changed before cleanup')
      }
      globalThis.fetch = originalFetch
    }
  }, 'replay-no-outbound-fixture')
}
