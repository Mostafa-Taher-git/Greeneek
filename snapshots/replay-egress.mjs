/**
 * Canned replay responses shared by the global no-outbound guard and the
 * scenario fixtures it fronts. The Cordis loader mounts sibling plugins
 * concurrently, so a fixture that wrapped `globalThis.fetch` raced the guard
 * and sometimes ended up inside it, where the guard blocked the fixture's own
 * hosts. Fixtures register a responder here instead; the guard stays the only
 * fetch wrapper and asks the registry at request time.
 */

const REGISTRY = Symbol.for('@greeneek/gnk-snapshot-replay-egress')

function registry() {
  const existing = globalThis[REGISTRY]
  if (existing !== undefined) return existing
  const created = { responders: [] }
  globalThis[REGISTRY] = created
  return created
}

/**
 * Register a canned-response provider for snapshot replay.
 * @param {(url: string) => Response | undefined} responder - returns a response
 *   for URLs the fixture owns and undefined for every other URL.
 * @returns {() => void} disposer that removes the responder.
 */
export function registerReplayResponder(responder) {
  const { responders } = registry()
  responders.push(responder)
  return () => {
    const index = responders.indexOf(responder)
    if (index !== -1) responders.splice(index, 1)
  }
}

/**
 * Resolve a replayed request against the registered scenario responders.
 * @param {string} url - request URL.
 * @returns {Response | undefined} the first canned response, or undefined when
 *   no fixture owns the URL.
 */
export function replayResponse(url) {
  for (const responder of registry().responders) {
    const response = responder(url)
    if (response !== undefined) return response
  }
  return undefined
}
