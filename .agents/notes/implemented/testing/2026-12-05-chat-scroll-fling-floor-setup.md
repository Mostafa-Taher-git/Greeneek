# Agent Note: Chat scroll fling test settles its starting floor

Status: implemented

## Problem

The `consumers` job for PR #164 failed in `apps/web/tests/chat-scroll-contract.e2e.ts > touch-style fling scrolling owns streaming bottom-follow without wheel input` at the first `expectBottom`: `distanceFromBottom` stayed at 212px for the full 10s poll. The test opens a seeded long transcript while the replay is streaming a new turn; when the stream pauses (the tool waits for its release file), no further follow frame runs, so the view can sit one row above the floor. The floor is a precondition for the fling assertions that follow, not the behavior this test proves.

## Decision

`settleToBottom` chases the floor with the same bounded fling retry the test already used for its re-pin step, then asserts the floor with `expectBottom`. Both the initial setup and the re-pin step use it. The fling-away and re-pin assertions are unchanged.

## Alternatives considered

Rerunning the job would hide whether the stream pause or the test setup is at fault. Raising the `expectBottom` timeout cannot help: a paused stream never moves the view the last row. Changing follow behavior while a stream is paused would be a product change with no reproduced user symptom.

## Testing

The changed file is a browser e2e; the Windows development host does not run that lane, so the rerun `consumers` job is the verification. The pre-fix run failed at the setup assert, and the assertions that prove fling ownership are untouched.

## Consequences

A slow or paused stream can no longer fail the test before it reaches the behavior under test. The initial-open pinning question stays observable in the tests that assert the floor right after opening.
