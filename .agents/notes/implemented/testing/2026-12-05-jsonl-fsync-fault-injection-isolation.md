# Agent Note: Scoped JSONL fsync fault injection

Status: implemented

## Problem

CI run 47278108317 (CI #773, Dependabot `tsx` branch) failed `JsonlSessionPersistence: durability and crash semantics > a failed appendLines truncates partial bytes so a retry has no seq gap` with `AssertionError: promise resolved "undefined" instead of rejecting`. The test injected a one-shot fsync failure by spying on the process-global `FileHandle.prototype.sync`; the first fsync anywhere in the forked process consumed the fault, so the append under test succeeded. Vitest also warned about unawaited `rejects` assertions in the same file, showing async work from earlier tests can still run. The product path was correct: `appendLines` closes the append handle, truncates the partial bytes back to the pre-append size, and rethrows.

## Decision

The suite's `node:fs/promises` mock now wraps `open` and, for the armed path and append-mode opens only, returns a proxy whose `sync` throws a fixed number of times. Both append-failure tests arm that scoped state instead of patching `FileHandle.prototype.sync`; the truncate test also fsyncs an unrelated handle before the append as a regression guard. The old mechanism fails that guard by consuming the fault; the scoped one leaves it for the append.

## Alternatives considered

Rerunning the test or accepting the pass on main would leave the process-global fault race in place. Moving the whole file to another pool would not remove the shared prototype. Patching product code was unnecessary because the append/rollback behavior was already correct.

## Testing

`pnpm exec vitest run packages/session/session-persistence-jsonl/tests/jsonl.spec.ts`: 136/136. With the old prototype spy plus the bystander fsync, the test fails at the bystander (`simulated fsync ENOSPC`); with the scoped injection it passes. `pnpm run lint` and `pnpm run typecheck` pass.

## Consequences

The fsync failure is delivered to the handle the test names, so unrelated async work can no longer decide the test's outcome. The same scoped state now also drives the rollback-failure test. No product behavior changed.
