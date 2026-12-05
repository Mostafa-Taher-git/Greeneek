# Agent Note: PTY readiness waits use markers the command echo cannot satisfy

Status: implemented

## Problem

CI run `47527996792` (`ci (22)`, PR #161) failed `terminal-bash real shell > recognizes a foreground read opened through /dev/tty` with `AssertionError: expected '\n<AITING\n"; read -r answer; printf …' to contain 'WAITING'`.

`waitForOutput` polls the raw PTY stream, which includes the interactive shell's echo of the typed command. The command contained `printf "WAITING\n"`, so the echo itself was a candidate match. The long command line wraps, and bash readline marks a horizontally scrolled continuation row with `<`, so the echoed text becomes `W` + newline + `<AITING` and never contains the contiguous marker. The wait also used its 2 s default while the send was bounded at 8 s, so a loaded runner could expire the wait before the child executed.

## Decision

The test splits the marker in the command (`printf "WAIT""ING\n"`) so only the executed child can emit the contiguous text, and waits up to the send's 8 s timeout. The other PTY readiness waits in the same file already use this split (`RAW_" + "READY`, `AFTER_%s`) for the same reason.

## Alternatives considered

Matching on a prompt string instead of child output would not prove the foreground read started. Raising only the timeout leaves the echo-collision: the wrapped echo never contains the marker, so the wait still depends on the child's timing. Disabling echo would change the shell state the test exercises.

## Testing

The marker split prints `WAITING` under a real bash (`wsl bash -c 'printf "WAIT""ING\n"'`). The test itself is Linux-only and cannot run on the Windows development host; CI is the verification, and the pre-fix run failed there.

## Consequences

New PTY readiness waits must use a marker the echoed command cannot contain and a deadline at least as long as the send bound.
