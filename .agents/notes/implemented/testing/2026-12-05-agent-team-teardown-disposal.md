# Agent Note: Agent Teams test teardown disposes contexts before removing roots

Status: implemented

## Problem

The `ci (22)` job for PR #157 failed `packages/subagent/agent-team/tests/team.spec.ts > One-shot members > discards a provider failure that surfaces after the budget expired` during teardown with `ENOTEMPTY: directory not empty, rmdir '/tmp/gnk-team-.../_no-cwd/lead'`. The suite's `afterEach` removed every temp root synchronously with `rmSync` but never disposed the Cordis context that owned the JSONL session writer. That test intentionally rejects the provider after the budget expired, so a session-log write can still be in flight when cleanup deletes its directory.

## Decision

`team.spec.ts` now follows the cleanup pattern already used by `persistence.spec.ts`: every root context is tracked, disposed in reverse creation order, and only then are the roots removed with `rm(..., { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })`. Cleanup failures are collected and rethrown as one `AggregateError` instead of aborting halfway.

## Alternatives considered

Adding retries only to `rmSync` would leave the writer running and could leak files after the retry window. Disposing inside each test would duplicate teardown in 90 cases and miss early failures. Skipping the test would hide the lifecycle race.

## Testing

The previously failing test passes standalone; the full `team.spec.ts` passes 92/92. One full local run hit the separate known fleet timing flake at `settles a never-finishing run as a timeout deterministically` and passed on rerun; that test body is untouched. `pnpm run lint` and `pnpm run typecheck` pass.

## Consequences

Temp roots are removed only after their persistence owners have stopped, so a late provider rejection can no longer race directory cleanup.
