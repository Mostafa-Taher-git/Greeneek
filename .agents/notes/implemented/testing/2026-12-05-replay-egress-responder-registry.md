# Agent Note: Replay egress responder registry

Status: implemented

## Problem

CI #765 (`47220065558`, Dependabot `lexical` branch) failed `replays web-search-endpoint-guidance through gnk --profile headless` with the recorded no-results tool result replaced by `DuckDuckGo search request failed: ... snapshot replay blocks outbound request`. The commit contained G47's canned DuckDuckGo fixture, so the previous fix was incomplete.

The global no-outbound guard and the scenario fixture both replaced `globalThis.fetch`. The Cordis loader mounts sibling entries concurrently (`vendor/loader/src/config/group.ts` uses `Promise.allSettled`), so whichever `apply` finished last became the outer wrapper. When the guard was outer, it blocked `api.duckduckgo.com` before the fixture could answer. Applying the fixture and then the guard reproduces the exact CI error deterministically; the reverse order passes.

## Decision

`snapshots/replay-egress.mjs` owns a process-wide responder registry. The guard remains the only `fetch` wrapper: it serves a registered responder's canned response first, passes loopback and RFC 2606 hosts through, and blocks everything else. The web-search fixture registers its DuckDuckGo/Wikipedia empty responses with `registerReplayResponder` instead of wrapping `fetch`, and the guard now owns all blocking. Mount order no longer changes the result, and the fixture's ownership assertion is gone because there is only one owner.

## Alternatives considered

A static allowlist for DuckDuckGo/Wikipedia in the guard would let live requests through if the scenario fixture failed to mount. Serializing loader mounts would change every profile for one test fixture. Rerunning the scenario would leave the race in place.

## Testing

`scripts/snapshot-replay-http-guard.spec.ts` applies the guard and fixture in both orders; both serve the canned responses and block `example.com`. The pre-fix arrangement fails the fixture-first case with the CI error. `scripts/snapshot-http-fixtures.spec.ts` covers the real Cordis fibers, guard ownership cleanup, and loopback passthrough. Both specs pass (7 tests), as do `pnpm run lint` and `pnpm run typecheck`. The Linux replay lane runs the real scenario in CI; Windows replay is outside the supported snapshot lane.

## Consequences

New scenario fixtures register responders rather than replacing `fetch`. The guard is the single replay egress owner, so plugin mount order cannot decide whether a fixture is reachable.
