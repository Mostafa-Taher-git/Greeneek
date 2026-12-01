# Agent Note: CI workflow audit, non-cascading ledger, scheduled reminders, and precise brand guards

Status: implemented

## Problem

The 2026-12-01 CI-elimination follow-up left several hygiene gaps. `scripts/verify-no-overlay.spec.ts` scanned tracked files with a plain substring match and a text-extension filter that skipped dot directories, so a reintroduction could hide in `.github/` and unrelated identifiers such as `dispatch-channel` could trip the guard; it also re-read the whole tree per identifier and hit the 5s test timeout. `scripts/dependabot-config.spec.ts` failed every branch once a `Revisit by YYYY-MM-DD` date in `.github/dependabot.yml` passed, conflating a calendar reminder with a build failure. There was no scheduled reminder for due Dependabot revisits. The workflow surface had no recorded per-workflow keep decision, no machine-checked structure, and no single place describing `.github/workflows`.

## Decision

- **Precise, fast guard scan.** `scan` in `scripts/verify-no-overlay.spec.ts` shells to `git grep -n -I -P` with the forbidden identifiers joined under word boundaries `(?<![A-Za-z0-9_-])`/`(?![A-Za-z0-9_-])`, so tracked files in dot directories are scanned, binary files are skipped, unrelated words like `dispatch-channel`/`dispatch-key` do not match, and no separate per-identifier re-read is needed. `git ls-files` previously covered dot directories; `git grep` keeps that coverage. Regression tests pin a planted `.github/` file being caught and harmless look-alikes not matching.
- **Calendar date is a reminder, not a gate.** `scripts/dependabot-config.spec.ts` still requires a `Reason:` and a `Revisit by YYYY-MM-DD` per ignored family and the pinned `vite` + `@vitejs/*` pin-vs-ignore checks, but no longer asserts the date is in the future.
- **Scheduled revisit reminder.** `.github/workflows/dependabot-revisit.yml` runs weekly (`0 6 * * 1`) and on `workflow_dispatch` with `dry_run` (default true), `permissions: contents: read` + `issues: write`, and never fails a push or PR. `scripts/dependabot-revisit.mjs` parses `.github/dependabot.yml`, finds families whose `Revisit by` date has passed, opens at most one issue per due date (repeating weekly until the date is updated; an already-open issue for the same title is not duplicated), and supports `--dry-run` plus `GNK_TODAY` for verification. `GH_TOKEN` comes from `secrets.GITHUB_TOKEN`.
- **Workflow audit.** `scripts/workflows-audit.spec.ts` (an actionlint-equivalent local check using `scripts/lib/workflow-assertions.ts`) asserts every `.github/workflows/*.yml` parses with name, triggers, jobs, actions pinned to reviewed commit SHAs, no old-brand tokens, and that `ci.yml` is not gated on `scripts/verify-ci-ledger.mjs`. The per-workflow keep/simplify/remove decision with triggers and last green run is recorded in `.github/AGENTS.md`. No workflow, job, or step was removed; the earlier `patch-release.yml` removal is recorded separately. `actionlint` is not installed in this environment, so structural validation replaces it.
- **Ledger non-cascade.** `.github/workflows/ledger-audit.yml` stays a daily-scheduled + dispatch read-only audit, not a push gate; `scripts/workflows-audit.spec.ts` pins that separation. The ledger itself (`scripts/verify-ci-ledger.mjs`, no time cutoff, only `GITHUB_RUN_ID` exempt) is unchanged.

## Alternatives considered

- **Fail CI when a revisit date passes** (status quo): rejected — a calendar boundary turns unrelated branches red; the requirement is a reminder, not a gate.
- **Run `actionlint` in CI**: rejected for now — the binary is not vendored or installed; `scripts/workflows-audit.spec.ts` gives deterministic offline structural checks that run in the normal test suite. Revisit if `actionlint` becomes a pinned tool.
- **Remove unused workflows**: rejected — each remaining workflow guards a live surface (product CI, advisories, vendor drift, manual goldens, two release paths, ledger audit, reminder) and has recent green runs; nothing was removed.
- **Keep scanning only text extensions for the removed-identifier guard**: rejected — it silently skipped dot directories; scanning all tracked non-binary files is strictly stronger and `git grep -I` keeps it fast.
- **Substring matching**: rejected — false positives on `dispatch-channel`/`dispatch-key`; word boundaries match real reintroductions only.

## Consequences

- A due Dependabot ignore no longer turns unrelated branches red; readers must watch the weekly issue instead. The `Revisit by` date format is still enforced.
- The removed-identifier guard cannot miss `.github/`/`.agents/` residue and no longer false-positives on `dispatch-*`; it depends on `git grep -P` (PCRE2), already available in CI and locally.
- Workflow shape drift fails `pnpm run test` before CI; `.github/AGENTS.md` is the human-readable inventory.
- Verification: `pnpm exec vitest run scripts/verify-no-overlay.spec.ts scripts/dependabot-config.spec.ts scripts/workflows-audit.spec.ts`, `node scripts/verify-brand-sweep.mjs`, `node scripts/dependabot-revisit.mjs --dry-run` with `GNK_TODAY`, `node scripts/verify-ci-ledger.mjs greeneek-ci-failures.xlsx`, `pnpm run lint`, `pnpm run typecheck`, `pnpm run doc-sync`, `pnpm run build`, full `pnpm run test`. Full-suite runs on this host intermittently exhibit pre-existing timing flakes in unrelated packages that pass standalone; CI is authoritative.
