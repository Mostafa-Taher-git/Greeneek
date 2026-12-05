# Agent Note: Team settlement pump steps the fake clock

Status: implemented

## Problem

The `ci (22)` job for PR #165 failed `team.spec.ts > One-shot members > discards a provider failure that surfaces after the budget expired` with `teammate "stale" never reached completed`. The member row was still `active` after the test advanced its fake clock by the 5s budget once.

The budget timer is scheduled by `awaitOneShot` on the real event loop after the send starts. Under load that scheduling can happen after the test's single `advanceTimersByTimeAsync(5_000)`, leaving the timer due at a later fake time. The pump then only ran pending timers, so a late-scheduled timeout never fired.

## Decision

`awaitSettled` advances the fake clock by 100ms per pump before draining it. 300 pumps cover 30s of fake time, so a budget timer scheduled at any point during the wait still fires, while a genuinely unsettled member still fails with the named assertion after a bounded loop.

## Alternatives considered

Rerunning the job would leave the ordering assumption in place. Raising the pump count alone cannot fire a timer scheduled beyond the current fake time. Awaiting the provider promise instead of the timeout would invert the behavior the test proves.

## Testing

The full `team.spec.ts` passed three consecutive runs (92 tests each). The pre-fix failure is CI run `47552044143` (`ci (22)`, row for phase `active`).

## Consequences

The pump no longer assumes the budget timer exists before the first drain; other timers due within the stepped window also run, which is the intent of a settlement wait.
