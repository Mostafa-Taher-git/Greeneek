/**
 * Deterministic DuckDuckGo empty-result fixture for the web-search-endpoint-guidance snapshot.
 * The recorded session captured the keyless `duckduckgo` provider returning no results for
 * "GNK endpoint configuration snapshot" (live data happened to be empty at record time).
 * Replay answers DuckDuckGo Instant Answer and Wikipedia fallback with empty results so the
 * provider emits the recorded "No results found..." text, and blocks every other non-loopback request.
 */

const DDG_HOST = 'api.duckduckgo.com'
const WIKIPEDIA_HOST = 'en.wikipedia.org'
const WIKIPEDIA_PATH = '/w/api.php'

function requestUrl(input) {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  if (input instanceof Request) return input.url
  return undefined
}

function isLoopback(hostname) {
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1' || hostname === '[::1]'
}

/** Empty DuckDuckGo Instant Answer response: no abstract, no answer, no related topics. */
const EMPTY_DDG = JSON.stringify({
  AbstractURL: '',
  AbstractText: '',
  AbstractSource: '',
  Answer: '',
  RelatedTopics: [],
})

/** Empty Wikipedia search response: no hits. */
const EMPTY_WIKIPEDIA = JSON.stringify({
  batchcomplete: '',
  query: { search: [] },
})

function cannedResponse(url) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return undefined
  }
  if (parsed.hostname === DDG_HOST) {
    return new Response(EMPTY_DDG, { status: 200, headers: { 'content-type': 'application/json' } })
  }
  if (parsed.hostname === WIKIPEDIA_HOST && parsed.pathname === WIKIPEDIA_PATH) {
    return new Response(EMPTY_WIKIPEDIA, { status: 200, headers: { 'content-type': 'application/json' } })
  }
  return undefined
}

export const name = 'web-search-error-fixture'

/** Install a fetch wrapper that returns canned DDG empty results and blocks other outbound requests. */
export async function apply(ctx) {
  await ctx.effect(async () => {
    const originalFetch = globalThis.fetch
    const fixtureFetch = async (input, init) => {
      const url = requestUrl(input)
      if (url === undefined) return originalFetch(input, init)
      const canned = cannedResponse(url)
      if (canned !== undefined) return canned
      let parsed
      try {
        parsed = new URL(url)
      } catch {
        throw new Error(`web-search-error-fixture: snapshot replay blocks outbound request to ${url}`)
      }
      if (isLoopback(parsed.hostname)) return originalFetch(input, init)
      throw new Error(`web-search-error-fixture: snapshot replay blocks outbound request to ${url}`)
    }
    globalThis.fetch = fixtureFetch
    return () => {
      if (globalThis.fetch !== fixtureFetch) {
        throw new Error('web-search-error-fixture: global fetch owner changed before cleanup')
      }
      globalThis.fetch = originalFetch
    }
  }, 'web-search-error-fixture')
}
