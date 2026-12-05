# Agent Note: Agent Teams message admission asserts the documented contract

Status: implemented

## Problem

`packages/subagent/agent-team/tests/persistence.spec.ts > reconciles a persisted child to active and a missing child to durable failed` failed in CI on the lexical branch's rebased run with `AssertionError: expected 'queued' to be 'accepted'`. The test reconciled a recovered member to `active` and then required `sendMessage()` to admit the message immediately.

Delivery admission is process-local. A target that finishes its recovered turn between the reconciliation check and the send is no longer live, so the message is durably queued and the mailbox retries it later. The package README documents both outcomes as success: "a message reporting `accepted` or `queued`", and "A queued message is already safely stored, so it must not be resent."

## Decision

The test now asserts that the receipt is `accepted` or `queued`, and keeps the delivery waits that follow: the child agent settles and the Lead's pending mailbox empties. The status assertion matches the documented contract instead of encoding an instantaneous-admission assumption, while delivery is still proven.

## Alternatives considered

Waiting for the child agent to be live before sending narrows the race but cannot close it, because the child disposes as soon as its turn ends. Requiring immediate admission in the product would make `sendMessage()` depend on a live target and remove the durable-queue retry path the README promises.

## Testing

The filtered test passed five consecutive runs, and the full `persistence.spec.ts` passed twice (5/5 each). The pre-fix assertion failed in CI on run `47518356996` (`ci (22)`).

## Consequences

The spec no longer fails when the mailbox legitimately queues a message; a real delivery failure still fails the pending-mailbox wait.
