/**
 * Deterministic DuckDuckGo empty-result fixture for the web-search-endpoint-guidance snapshot.
 * The recorded session captured the keyless `duckduckgo` provider returning no results for
 * "GNK endpoint configuration snapshot" (live data happened to be empty at record time).
 * Replay answers DuckDuckGo Instant Answer and Wikipedia fallback with empty results so the
 * provider emits the recorded "No results found..." text. The global no-outbound guard owns
 * fetch and blocking; this fixture only registers the canned responses, so plugin mount order
 * cannot put the guard outside the fixture.
 */
import { registerReplayResponder } from '../../replay-egress.mjs'

const DDG_HOST = 'api.duckduckgo.com'
const WIKIPEDIA_HOST = 'en.wikipedia.org'
const WIKIPEDIA_PATH = '/w/api.php'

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

/** Register canned DuckDuckGo/Wikipedia empty results with the replay guard. */
export async function apply(ctx) {
  await ctx.effect(async () => registerReplayResponder(cannedResponse), 'web-search-error-fixture')
}
