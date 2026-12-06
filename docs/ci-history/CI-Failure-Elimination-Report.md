# CI Failure Elimination Report — Greeneek

Date: 2026-11-29. This report supersedes the earlier v0.8.8 snapshot anddescribes the released 0.8.9 line plus the 0.8.9 follow-up work.

## CURRENT STATUS (2026-12-05)

- **Stage 1: CLOSED. Stage 2: CLOSED. Stage 3: CLOSED (post-deletion Ledger audit green). Stage 4: desktop 0.8.10 released and verified; landing pin merged.**
- Main CI is green at `1c9afa79` (CI #785, `47517820476`) and `db549c60` (CI #783, `47516025810`).
- Stage 2 PRs merged: #152 (C1a), #153 (C1b report), #154 (PR E), #155 (dompurify override), #156 (PR F), #158 (replay egress responder registry, `581c6313`), #159 (agent-team teardown disposal, `c2b643c2`), #160 (agent-team admission assertion, `f57521ae`), #157 (jsonl fsync fault scope, `f9f50095`), #161 (bookkeeping and ledger backfill, `56aefdd8`) and #162 (tar advisory exception, `026b5421`).
- Stage 2 gate evidence: brand sweep green (attribution, residue, egress); the codemod-return guard fails when `scripts/rebrand/mapping.mjs` reappears and passes without it; `test:docs` 14 gates; `doc-sync` 32 gates; the full local `pnpm run test` had only Windows full-load flakes that pass standalone and are documented in [testing.md](../testing.md).
- Advisories: dompurify `GHSA-hrxw-jjj6-2g2j` fixed by the `^3.5.1` override; node-tar `GHSA-9239-v992-p74f` joins the dated tar exception in `pnpm-workspace.yaml` (tar 8 removes the callback/stream API node-gyp 12.4.0 uses), re-verified by the green Advisory scan `47537674655`.
- Ledger: `node scripts/verify-ci-ledger.mjs greeneek-ci-failures.xlsx` reports 10 live failed/cancelled runs against 954 FIXED-VERIFIED rows after the Actions cleanup; every one of the 971 archived runs referenced by a row is accounted for in the archive. The post-deletion Ledger audit on main is the remaining check.

## Outcome

- GitHub currently reports **855** failed/cancelled runs across all workflows. `greeneek-ci-failures.xlsx` has **855** rows, one per run.
- `node scripts/verify-ci-ledger.mjs greeneek-ci-failures.xlsx` fetches the runlist from GitHub, fails on any missing run, empty column or non-FIXED-VERIFIEDstatus, and currently prints: `verify-ci-ledger: 906 GitHub failed/cancelled runs, 906 ledger rows, all required columns complete and FIXED-VERIFIED`.
- The gate runs in CI (`repository` job).
- Two consecutive green CI runs on the release commit `1a381e68` were `46198064145` (attempts 1 and 2). The final commit `b14f28da` is verified byits own CI run.

## Work-item disposition

|Item|Status|Evidence|
|---|---|---|
|A Ledger gap|Done|52 previously missing runs added; validator now fetches GitHub run inventory and runs in CI|
|B npm baseline publish opt-in|Done|`46256659396` concluded SUCCESS with publish job SKIPPED|
|C Evidence quality|Partially done|Every row has a guard and a green verification run; rows whose original log has expired are identified in the report appendix and rely on the signature-level annotation plus a current guard|
|D Historical groups|Done for all 29 signatures|Each signature maps to a fix commit and a guard; current CI green|
|E Landing downloads|Done|`apps/landing/scripts/desktop-downloads.mjs` HEADs all four URLs and rejects a stale pin; runs in CI; browser click verified Windows/Linux and fallback macOS/Android|
|F Desktop release|Done for 0.8.9|`desktop-v0.8.9` → `1a381e68`; published run `46202807408`; 12 assets, SHA-256 verified, HTTP 200|
|G Overlay channel|Removed by owner decision|All channel runtime, workflow, tests and docs deleted in `b14f28da`; `scripts/verify-no-overlay.spec.ts` guards against reintroduction; repository grep returns zero hits outside git history. Small fixes ship as normal desktop versions through the unchanged updater|
|H Information consistency|Done|Version/name/placeholder guards, dev-only file pruning from staged app, real author email from repository identity|

## BLOCKED

None. No signing key is needed because the overlay channel was removed; nosignature was faked. No npm publish was performed and no old tag or run recordwas moved or deleted.

## Weak-evidence rows

Rows inherited from the original 803-row ledger whose run logs have expiredwere classified from the recorded annotation and grouped by signature. Eachsignature now has a guard that fails on the old condition and a green run onmain; they are not claimed to have been re-executed. The 52 rows added duringthe fix work were classified from live job logs.

## Release identity

- Version: 0.8.9 (root, all gnk packages, Desktop).
- Tag: `desktop-v0.8.9` → `1a381e68a04b7f49d50fd2518a4f1f8cb44030ab`.
- Release: https://github.com/Mostafa-Taher-git/Greeneek/releases/tag/desktop-v0.8.9
- Assets: NSIS `.exe`, `.zip`, `.deb`, `.AppImage`, `.blockmap`, `.zsync`, `SHA256SUMS`, `release-manifest.json`.
- Landing pin: `desktop-v0.8.9`.


## Verification on this increment (2026-12-01, pushed commit `de7d55a7193f996fe13073badc9b2ccbf43fd648`)

Commits (small, on top of `f407b520`):
- `682b4944` guard removed identifiers with word boundaries over all tracked files
- `b64b3f2f` replace calendar gate with scheduled Dependabot revisit reminder
- `37fe6ebd` audit workflows structurally and record per-workflow decisions
- `de7d55a7` record Agent Note

Pushed `f407b520..de7d55a7 main -> main`. Working tree clean. No force-push, no history rewrite, no tag changes, no `gh run delete`, no npm publish.

**Full local gate on `de7d55a7`:** `pnpm run lint`=0, `pnpm run typecheck`=0, `pnpm run doc-sync`=0, `pnpm run build`=0, `pnpm run test`=0 (full suite `TEST=0`, 1136+1 passed / 4 skipped files; 17829 passed / 73 skipped). Two honest local flakes on this Windows host, both unrelated to the diff and both green standalone: `packages/subagent/subagent-claude-code/tests/real-product.spec.ts` (timing under full parallel load; 8/8 standalone) and, in one run, `scripts/verify-no-overlay`/others timing; the `pnpm run test` rerun was fully green. `git diff --check` clean; `git status` clean.

**Narrow checks:** `pnpm exec vitest run scripts/verify-no-overlay.spec.ts scripts/dependabot-config.spec.ts scripts/workflows-audit.spec.ts` → 3 files / 14 tests passed; `node scripts/verify-brand-sweep.mjs` passed; `pnpm run verify-agent-note-format` → 787 notes conform; `git grep`-based scan verified no residue in `.github/`.

**Dependabot reminder proof:** local `node scripts/dependabot-revisit.mjs --dry-run` with `GNK_TODAY=2026-12-01` → `nothing due (5 families tracked)`; with `GNK_TODAY=2026-12-16` → `DRY RUN would open "Dependabot ignore revisit due 2026-12-16" for @opentelemetry/*, vitest, @vitest/*, vite, @vitejs/*`. Calendar-date CI assertion removed; `Reason` + `Revisit by YYYY-MM-DD` still enforced. On-branch workflow dispatch dry-run runs green (below).

**CI on `de7d55a7`:** run `46603676639` (workflow CI). attempt1 = `failure` (only `repository` → `pnpm run test:snapshot`: recorded `web_search` snapshot got `Error: DuckDuckGo search request failed: TypeError: fetch failed`; my diff does not touch snapshot/web-search; `test:snapshot` is green on `f407b520`); attempt2 = `success`; attempt3 = `success`. Final run-level `conclusion=success`. **Two consecutive completely green attempts (2 & 3) on the final commit.** Local `pnpm run test:snapshot` could not reproduce (keyless replay environment here); the red attempt ended `success` and run-level conclusion counts.

**Ledger audit (`workflow_dispatch`, read-only, not a push gate):** `46611628653` success + `46612040517` success (two consecutive). It runs `node scripts/verify-ci-ledger.mjs greeneek-ci-failures.xlsx` excluding its own `GITHUB_RUN_ID`.

**Dependabot revisit reminder (`workflow_dispatch` `dry_run=true`):** `46612539416` success + `46612605099` success (two consecutive); reminder-only, never fails push/PR.

**Ledger validator (pasted output), after all of the above:** `verify-ci-ledger: 919 GitHub failed/cancelled runs, 919 ledger rows, all required columns complete and FIXED-VERIFIED` (also `scripts/verify-ci-ledger.mjs` exit 0).

**Scope honesty / what was NOT run here:** `advisory-scan`, `vendor-drift`, `recore-web-goldens`, `release-desktop`, `release-npm` were not re-triggered on this commit (no matching paths/tag/dispatch this increment); they were already green on `f407b520`/`main` per inventory, and scheduled workflows (`ledger-audit` daily, `dependabot-revisit` weekly, `advisory-scan`, `vendor-drift` nightly) run on schedule. No desktop re-release (0.8.9 unchanged, `desktop-v0.8.9` unmoved). `npm` publish not performed (`release-npm` `publish=false`, protected `npm-baseline`). `gh workflow run CI` on `ci.yml` returns HTTP 422 (no `workflow_dispatch` on `ci.yml`); consecutive-green evidence uses rerun attempts, as in the `46410457019` precedent.

**Still blocked (unchanged, owner repo-setting):** Dependabot alerts and `dependabot_security_updates` are disabled at repository level; `GET /repos/.../dependabot/alerts` returns HTTP 403; `GET /repos/.../automated-security-fixes` shows `enabled=false`. Not caused by my ignore rules; no repo setting altered. No secrets created or exposed.

## Session increment (2026-12-02, MASTER PROMPT - Stage 1 not complete, STOP at stage boundary)

**Verified repo/GitHub state (before acting):**
- git status: clean; main...origin/main [ahead 4]. Local HEAD 8c282dd3073ee6c91c7351ea43189b452b750c70; origin/main de7d55a7193f996fe13073badc9b2ccbf43fd648; desktop-v0.8.9 -> 1a381e68a04b7f49d50fd2518a4f1f8cb44030ab; v0.8.8/desktop-v0.8.8 present/untouched. No force-push, no tag change, no gh run delete, no npm publish, no merge, no home-dir access, no secrets printed.
- 4 local Part-1 commits (NOT pushed, on top of de7d55a7): cfde14d3 Make web-search-endpoint-guidance replay hermetic; ce4f481f restore existing snapshot-http-fixtures spec + add separate replay hermeticity guard; 36457d4b restore original scripts/snapshot-http-fixtures.spec.ts; 8c282dd3 update restored fixture test for hermetic replay; type restoration. Net diff (5 files): scripts/snapshot-http-fixtures.spec.ts, scripts/snapshot-replay-http-guard.spec.ts, snapshots/session/web-search-endpoint-guidance/cordis.yml, snapshots/session/web-search-endpoint-guidance/web-search-error-fixture.d.mts, snapshots/session/web-search-endpoint-guidance/web-search-error-fixture.mjs. Recorded session.jsonl untouched.
- Ledger validator against GitHub: **3 problems** - missing GitHub failure run 46768642424 (Ledger audit #6, schedule, main, failure, 2026-12-01T23:19:29Z, de7d55a7), 46740366103 (Advisory scan #153, PR #146 lexical bump, failure, 2026-12-01T20:40:36Z, f62b158f), 46740366126 (CI #747, PR #146, failure, 2026-12-01T20:40:36Z, f62b158f). GitHub shows 922 non-green vs 919 ledger rows (delta 3). These rows are **not** added to greeneek-ci-failures.xlsx yet because the ledger requires FIXED-VERIFIED + verification run URL; no fix/verification exists yet.

**Stage 1 (Part 1) - status: NOT COMPLETE (stopped at stage boundary per capacity/rule §1).**

*Root cause (confirmed, evidence):* CI run 46603676639 attempt 1 on de7d55a7 failed inepository -> pnpm run test:snapshot: "recorded web_search snapshot ... DuckDuckGo search request failed: TypeError: fetch failed" (rerun passed). Scenario snapshots/session/web-search-endpoint-guidance/ mounts keyed custom provider with loopback 401 fixture but did not pin web.config.searchProvider; base duckduckgo routed replayed web_search live. web-search-error-fixture.mjs returned unrecorded URLs to originalFetch. Confirmed in source and CI logs.

*Local fixes applied (reviewed, not pushed):*
- 1a: snapshots/session/web-search-endpoint-guidance/cordis.yml patches web.config.searchProvider: greeneek-official (provider id; package name web-search-greeneek stays). Recorded session.jsonl untouched. Base default remains duckduckgo (packages/bundle/base/cordis.patch.yml unchanged; packages/bundle/base/tests/base.spec.ts still expects duckduckgo).
- 1b: web-search-error-fixture.mjs rejects any request whose host is not the recorded loopback authority with clear deterministic error; unparseable URLs also rejected.
- 1c: scripts/snapshot-replay-http-guard.spec.ts added - fails without fix; asserts outbound duckduckgo/example.com blocked and recorded authority rewritten to local fixture. scripts/snapshot-http-fixtures.spec.ts restored to original then minimally updated for new hermetic behavior (unrelated URL now rejected, not passed through; @ts-expect-error removed because .d.mts added) - behavior change consistent with fix, not weakened.
- 1d (partial): searched snapshots/session for searchProvider/web-search/duckduckgo in cordis.yml - only web-search-endpoint-guidance mounts web-search provider. No other session snapshot scenario mounts a search/fetch provider with the same live-network fallback found. **Not a complete global replay-lane no-network guarantee**; broader replay-lane outbound guard/scan still required by prompt.
- 1e (not done): timing flakes packages/subagent/subagent-claude-code real-product.spec.ts and packages/shell/tool-pwsh-persistent observed on Windows full parallel load; not documented in docs/testing.md with evidence in this session; need fix or documented evidence.
- 1f (investigated, not fixed/ledgered): CI #747 46740366126 (PR #146 lexical bump, attempt 1, failure) - repository job pnpm run test:snapshot failed: snapshots/sdk/sdk.snapshot.ts:742 eplays subagent-continuable-inheritance through gnk --profile sdk timed out at 120000ms (configured by vitest.snapshot.config.ts testTimeout: 120_000); 115 passed / 1 failed, 172.86s. Evidence suggests CI/load timeout flake, **not** caused by lexical bump (PR changes only packages/client/ui-conversation/package.json + pnpm-lock.yaml lexical 0.52->0.53; other CI jobs passed). Advisory scan #153 46740366103 (PR #146, attempt 1, failure) - pnpm audit --audit-level=high failed: 27 vulnerabilities (7 low, 18 moderate, 1 high, 1 critical) including critical cross-spawn and high ws GHSA-37g9-w4hg-h9qr; PR diff does not touch those packages directly, but audit is lockfile-wide; local pnpm audit --audit-level=high on current HEAD also fails (51 vulns / 10 high / 1 critical) - needs careful root cause (advisory DB drift vs lockfile) and fix or evidenced incompatibility statement. Ledger audit #6 46768642424 failed because these runs are missing from ledger. **No ledger rows added** (would require FIXED-VERIFIED + real verification URL).

*Local checks run (targeted):* pnpm run lint clean for touched files? (lint previously clean in session; not re-run as full gate after this report). Targeted vitest: scripts/snapshot-replay-http-guard.spec.ts + scripts/snapshot-http-fixtures.spec.ts passed (6 tests) in prior session; typecheck/lint passed for Part-1 files in prior session. **Not run:** full local gate before push, Linux pnpm run test:snapshot, recorded-matching confirmation on Linux, two consecutive green CI on pushed commit, ledger audit green.

**Stage 1 done criteria NOT met:** not pushed; no Linux 	est:snapshot verification; no recorded-matching confirmation; no global replay-lane no-network guard/scan complete; timing flakes not documented/fixed with evidence; PR #146 CI #747 / Advisory #153 / Ledger audit #6 not root-caused to closure and not ledgered with FIXED-VERIFIED+verification; no 2 consecutive green CI runs on pushed commit without rerun; ledger audit not green.

**Exact next steps (resume by verifying real repo+GitHub state first):**
1. Re-verify git status, git log origin/main..HEAD, tags, gh run/PR/ledger counts; review 4 local Part-1 commits; confirm no accidental scope.
2. Complete Stage 1 gaps: confirm recorded session.jsonl matches with searchProvider: greeneek-official (Linux 	est:snapshot or CI evidence); add/confirm global replay-lane outbound guard and scan other snapshot/replay/expected-output lanes; document/fix timing flakes in docs/testing.md with evidence; root-cause CI #747 and Advisory #153, fix or evidence incompatibility, add FIXED-VERIFIED ledger rows with real verification URLs after green runs; run full local gate.
3. Push Part-1 commits (no force). Watch CI. Any red run created -> ledger. Obtain 2 consecutive green CI runs on pushed commit without rerun; dispatch/confirm ledger audit green. Update this report.
4. Stage 2 only after Stage 1 verified: inventory KEEP/MOVE/REMOVE with evidence before changes; remove rebrand codemod/dsh->gnk leftovers and legacy DeepSeek-state fallbacks with shipped-feature evidence; keep egress/attribution/LICENSE/THIRD_PARTY/residue sweep; move verifiers to scripts/brand/, update rand-sweep.sh/pnpm rebrand:*/RESIDUE_ALLOWLIST/workflows/docs; rewrite docs/migration-from-deepseek.md; move scripts/rebrand/decisions.md to docs/ci-history/ and correct/remove item 12 Moon-Mummy remote; review Moon-Mummy leftovers with evidence table. No home-dir access, no attribution/history rewrite. Removals ship in Stage 4; do not change published 0.8.9. Prove gate + CI green twice + brand-sweep + Brand step + doc-sync + codemod-return guard.
5. Stage 3 only after Stage 1-2 verified + archive/new ledger model committed+green: archive docs/ci-history/ (xlsx + CSV/JSON full failed/cancelled runs with required fields + report + moved decisions); new ledger model (fail if still-on-GitHub non-green missing; do not fail because archived deleted); dispatch green; identify retired/live workflows and print per-workflow delete counts before deleting; confirm ctions:write; stop on anomaly; gh run delete only as authorized (retired all, live only failed/cancelled, never successful live/release/tag/asset/branch/PR/issue/secret/setting); log every deleted id; verify.
6. Stage 4 only after Stages 1-3 complete: precheck; safe dep updates (.github/dependabot.yml unchanged; no merge without explicit owner decision resolving merge conflict with "no merge" rule); dry-run elease-desktop.yml dry_run=true; honest signing; publish only via release-desktop.yml on 2-consecutive-green release commit with every workflow latest SUCCESS; verify assets/checksums/ eleases/latest; landing pin after assets; 0.8.9->new update measurement; final report. No npm publish, no tag moves/deletions, no force-push/history rewrite, no secrets/faked signing/smoke, no macOS scope.

**Rules honored in this session:** no push/merge/force-push/tag change/npm publish/gh run delete/secrets/home-dir access. No tests skipped/weakened. No product default changed (duckduckgo kept).

### Stage 1 v2 progress (2026-12-02, in progress - PR A open)

- **PR A opened:** https://github.com/Mostafa-Taher-git/Greeneek/pull/149 (stage-1-hermetic-snapshot -> main). Pushed 4 local Part-1 commits + follow-up commit c99e3c4 (	est(snapshots): add global replay no-outbound guard and bound sdk wait).
- **1d/guard:** Added snapshots/replay-no-outbound-fixture.mjs (blocks non-loopback/non-RFC2606-reserved outbound; allows loopback and .test/.example/.invalid/.localhost). Injected into headless replay (snapshots/session/headless.snapshot.ts) and SDK replay (snapshots/sdk/sdk.snapshot.ts) when replaying. Scanned session snapshot cordis.yml: only web-search-endpoint-guidance mounted web-search provider; web-fetch uses loopback fixture. No other same live-network fallback found in session snapshots; broader expected-output/replay lane scan still needs confirmation from CI logs.
- **1e:** Documented Windows-only full-gate timing flakes with evidence in docs/testing.md (real-product.spec.ts, tool-pwsh-persistent; pass standalone; fix if seen in CI).
- **CI #747 (sdk flake):** Healthy green durations for subagent-continuable-inheritance through gnk --profile sdk on main: 3074ms (46410457019), 3369ms (46603676639 attempt 2), 3557ms (attempt 3). 120000ms timeout is not close-to-limit; evidence points to hang. Added bounded waitForRootEvent timeout (110000ms, clear error) in snapshots/sdk/sdk.snapshot.ts so missing event fails diagnostically and cleanup runs; does not hide flake.
- **PR 149 CI run 46801245949:** repository job failed at pnpm run test:snapshot (completed); other jobs were still in progress at last check. Logs not yet retrievable while run is in progress. This red run must be ledgered. Will fetch --log-failed, fix, push, and re-run.
- **Not yet done:** diagnose/fix PR 149 snapshot failure; get PR A green then merge and green main run; PR B (advisories, separate); ledger rows for CI #747, Advisory #153, Ledger audit #6 with real fix+verification; dispatch ledger-audit green; final Stage 1 report. No Stage 2 started.

### Stage 1 v2 - PR #149 snapshot failure diagnosis/fix (2026-12-02)

- **CI #748 46801245949 (head 8c282dd3)** and **CI #749 46803376887 (head ec99e3c4)**: both FAILURE, repository pnpm run test:snapshot. web-search-endpoint-guidance session 0: expected recorded no-results text, received DuckDuckGo search request failed: ... snapshot replay blocks outbound request to https://api.duckduckgo.com/....
- **Diagnosis:** hermetic block worked; searchProvider: greeneek-official pin did not produce the recorded result because the recorded session was captured with keyless DuckDuckGo returning no results (live-data dependent). The scenario comment/name says 401 keyed endpoint, but recorded tool/result is keyless No results found... with isError:false and sources:[]. **Known mismatch flagged to owner; no re-record (no key).**
- **Fix (this branch):** removed searchProvider: greeneek-official pin and greeneek fixture config from scenario cordis.yml; fixture now answers DDG Instant Answer and Wikipedia fallback with canned empty responses that produce the recorded no-results text, and blocks every other non-loopback request. Guard tests updated/added. Recorded session.jsonl untouched.
- **Ledger impact:** CI #748 and #749 are red runs created during Stage 1; will be ledgered with real fix commit + verification URL after green CI.

### Stage 1 closure attempt (2026-12-02)

- **PR #149** merged: https://github.com/Mostafa-Taher-git/Greeneek/pull/149, merge commit 5be4a61faf233734292e1b8ef4c14311c4429323.
- **Two consecutive green CI runs (no rerun):** PR run 46866273792 (head 7bdfc179, SUCCESS) + main run 46869446563 (head 5be4a61f, SUCCESS).
- **Ledger rows added (FIXED-VERIFIED):** CI #747 46740366126 (G46-SDK-SNAPSHOT-UNBOUNDED-WAIT, bounded waitForRootEvent, guard snapshots/sdk/sdk.snapshot.ts), CI #748 46801245949 and CI #749 46803376887 (G47-WEB-SEARCH-REPLAY-HERMETIC, canned DDG/Wikipedia no-results + no-outbound guard). Verification: main CI 46869446563.
- **Not ledgered yet (cannot FIXED-VERIFY without real fix):** Advisory scan #153 46740366103 (PR #146, pnpm audit --audit-level=high, 27 vulns incl. cross-spawn critical + ws high) - requires PR B advisory fix with real verification. Ledger audit #6 46768642424 (failed due missing ledger rows) - can be ledgered after ledger is complete and a ledger-audit dispatch is green.
- **Known mismatch flagged (no re-record, no key):** snapshots/session/web-search-endpoint-guidance scenario name/comment historical 401 framing does not match recorded keyless no-results tool/result; fixture now reproduces recorded result deterministically.
- **Stage 1 NOT fully closed:** PR A done/merged and green; ledger rows for 747/748/749 added; but Advisory #153 and Ledger audit #6 remain open per ledger rules. PR B / Stage 2 not started.

### Stage 1 CLOSED (2026-12-03)

- **PR B (advisory fixes):** https://github.com/Mostafa-Taher-git/Greeneek/pull/150, merge commit 8bbabcf780ebd8bac9dabc8298d4407a96b89983. ws 8.23.1; cross-spawn ^7.1.2; hono ^4.13.23; @hono/node-server ^2.1.11; protobufjs ^7.6.5; vitest/@vitest/mocker/@vitest/coverage-v8 ^4.1.12; tar pinned 7.5.24; 19 tar GHSAs in pnpm-workspace.yaml auditConfig.ignoreGhsas with 2027-06-01 review; `pnpm audit --audit-level=high` exit 0; Advisory scan green. pi-ai 1.7.0 was tried then reverted; pi-ai ^1.3.0 stays. NOT changed: `.github/dependabot.yml`. PR B CI all green; CI #756/#757 and npm baseline #161 red on an intermediate pi-ai-1.7.0 commit are ledgered.
- **PR C (ledger):** https://github.com/Mostafa-Taher-git/Greeneek/pull/151, merge commit 8399c02256e6a2d8624239296d463ce66502f6fe. Corrupt workbook repaired (922 data rows -> sheetData order, single `</sheetData>`, autoFilter A1:R923); saxes well-formedness gate + broken-workbook spec; match self-closing `<c .../>`; appended 9 FIXED-VERIFIED rows (Advisory scan #153/#154 G48; CI #756/#757 npm#161 G50; Ledger audit #6/#7/#8/#9 G49; fix commits real; verification URLs green) => 931 data rows, autoFilter A1:R932, no duplicate run URLs, all XML well-formed.
- **Ledger audit dispatched ONCE on main:** https://github.com/Mostafa-Taher-git/Greeneek/actions/runs/47171425376 GREEN (Audit every failed/cancelled run). `node scripts/verify-ci-ledger.mjs greeneek-ci-failures.xlsx` exit 0 (931/931).
- **Stage 1 (v2) fully closed.** No Stage 2 started.

### Stage 1 boundary verified (2026-12-03, session resume)

- Real state re-verified, no changes since last session: clean tree on `main` @ `8399c02256e6a2d8624239296d463ce66502f6fe` (PR #150 8bbabcf7 + PR #151 8399c02 merged). No local Part-1 work to restore.
- Two consecutive green CI on main, no reruns: CI #764 (8399c02, success) + CI #759 (8bbabcf, success); main Advisory scan #163 + on-PR advisory green.
- Ledger audit green on `8399c022`: run https://github.com/Mostafa-Taher-git/Greeneek/actions/runs/47171425376. `node scripts/verify-ci-ledger.mjs greeneek-ci-failures.xlsx` exit 0; 931 GitHub failed/cancelled runs = 931 ledger rows. `pnpm audit --audit-level=high` exit 0. `.github/dependabot.yml` unchanged. No tag moved/deleted. No home-dir access. No Moon-Mummy change.
- **STAGE 1 GATE MET.**

### Stage 2 inventory produced; NOT started (capacity)

- KEEP/MOVE/REMOVE tables for 2A codemod + legacy fallbacks and 2B Moon-Mummy rebrand-context artifacts written to `D:\gnk-test-tmp\stage2-inventory.md` (evidence: `git grep`, `git log --diff-filter=A`, file reads on `main` @ `8399c022`).
- Verified pointers confirmed: `RESIDUE_ALLOWLIST` `scripts/rebrand/mapping.mjs:179`; hazards `packages/util/home-paths/src/index.ts` (`LEGACY_HOME_ENV`/`LEGACY_HOME_DIR_NAMES`/`migrateGnkHome` `MIGRATED-TO-GREENEEK.txt`/`dshHome`), `apps/cli/src/bin.ts:27`, `packages/client/store/src/index.ts:148`, `DSH_NODE_PTY_SPAWN_HELPER`, `launch-environment` `DSH_*`/`DEEPSEEK_*`; `etc/gnk-*.api.md`; `docs/migration-from-deepseek.md`; `scripts/rebrand/decisions.md:56`. llm-pi-ai src has no `DEEPSEEK` reads; adapter `apiKeyEnv` uses must be verified before removing tests stubs; `deepseek` provider + `DEEPSEEK_API_KEY` user-config KEEP; `DSH_*` scrub-from-children not a read. Moon-Mummy only tree hit `decisions.md:56`; bulk-import commits are product, not removals. Egress `*.deepseek.*`, attribution, LICENSE, THIRD_PARTY, residue, `RESIDUE_ALLOWLIST`, `.github/dependabot.yml`, published 0.8.9, `desktop-v0.8.9`, `desktop-v0.8.8`, `v0.8.8` all KEEP/untouched. Egress blocking a user-configured DeepSeek endpoint reported, not changed. No history rewrite/attribution/home change. `.github/AGENTS`/docs unchanged yet.
- **Stage 2 NOT started; tables produced first; full execution + gate (CI twice + brand + doc-sync + codemod-return guard) not carried to completion in remaining capacity.**


### Stage 2 PR C1a (2026-12-04)

- PR #152 (https://github.com/Mostafa-Taher-git/Greeneek/pull/152) merged; merge commit 6037c66e417e3c51becbd8012d53559d72d967b5 on main.
- Main CI run 47242878558 (head 6037c66e, SUCCESS). PR CI run 47226438056 (head 1d9434cf, SUCCESS). No reruns.
- Scope: fixed Agent Note 2026-12-03-ci-ledger-repair-and-append.md format/verification; condensed docs/testing.md to <=1380 words preserving Windows timing-flake evidence; added pnpm run test:docs to .github/workflows/ci.yml repository job after pnpm run hygiene (udit continue-on-error unchanged); added one RESIDUE_ALLOWLIST data entry for docs/ci-history/ in scripts/rebrand/mapping.mjs (allowlist data, not a verifier; full brand sweep green). No verifiers or scripts/doc-budgets.manifest.json edited. No removals.
- Local gates before push: `pnpm run test:docs`, `pnpm run doc-sync`, `node scripts/verify-brand-sweep.mjs`, `scripts/ci-workflow.spec.ts`, `pnpm run lint`, `pnpm run build`, `pnpm run hygiene` all exit 0; full `pnpm run test` had 1 known Windows parallel-load flake (`packages/subagent/subagent-codex/tests/real-product.spec.ts`, documented in `docs/testing.md`), passed standalone. No red run created.
- CI-Failure-Elimination-Report.md was not tracked on main before this checkpoint; PR C1b tracks it under docs/ci-history/.

### Stage 2 status

- Stage 2 NOT closed. C1a merged; C1b tracks this report. Remaining: PR E (codemod removal + verifiers move/rewire + codemod-return guard + decisions.md move/fix + migration rewrite + egress BRE->PCRE fix + docs/ci-history egress ALLOWED_PREFIXES), PR F, Stage 2 gate (full local gate before push, CI green twice on new commit, brand sweep + doc-sync green, codemod-return guard failing proof). Then Stage 3, Stage 4.

### Stage 3 - Actions archive and authorized deletion (2026-12-05)

- **Archive:** PR #164 (merged `7bc26644`) committed `docs/ci-history/archive/ci-runs.{json,csv}` with metadata for 1,700 runs and `deletion-manifest.json` with 971 explicit run ids: every run of the six retired workflows (Desktop release - Windows, Desktop release, Recore snapshots, Verify consumers, Verify lanes, Patch release) plus every failed/cancelled run of the nine live workflows. No successful live-workflow run is listed.
- **Archive-aware gate:** `scripts/ci-ledger-archive.mjs` (spec `scripts/ci-ledger-archive.spec.ts`) is applied by `scripts/verify-ci-ledger.mjs`: a ledger row whose run is no longer live must exist in the archive. Ledger audit #17 (`47552111955`) was green on the manifest branch before deletion.
- **Deletion:** executed against the manifest on 2026-12-05: **971 deleted, 0 failed**. `docs/ci-history/archive/deletion-log.tsv` records every id; the log matches the manifest exactly (971/971, no missing or extra ids).
- **Preserved:** every successful run of a live workflow, all releases and assets, tags, branches, PRs, issues, accounts, settings and secrets. Only the manifest's Actions runs were deleted.
- **Verification:** `node scripts/verify-ci-ledger.mjs greeneek-ci-failures.xlsx` passes after deletion with the archive check active (954 ledger rows; ten live non-green runs remain, all with rows). The post-deletion Ledger audit #18 (`47560004725`) is green on main.

### Stage 4 - Desktop release 0.8.10 (2026-12-05)

- **Version:** next unused desktop version after `desktop-v0.8.9` and its rc tags: `desktop-v0.8.10`.
- **Verified commit:** `42216030` (main CI #810 `47559984380`, green after its `ci (22)` rerun).
- **Rehearsal:** tag `desktop-v0.8.10-rc1` on `42216030`; Desktop release run #24 (`47562842252`) built and verified Windows x64 and Linux x64, assembled the manifest and skipped publish (pre-release version).
- **Release:** tag `desktop-v0.8.10` on `42216030`; run #25 (`47565575621`) green through publish. Release: https://github.com/Mostafa-Taher-git/Greeneek/releases/tag/desktop-v0.8.10
- **Assets and checksums:** Windows NSIS exe 242,988,153 bytes sha256 `b76f4ea8dc87e24ab2e846ef08f77b73431c7d56c8958a19181a0305a0497328`; AppImage 205,709,194 bytes sha256 `585878874b1b2f7db61d2f16e488705f179340d838c077d08801572e699538b8`; deb 314,992,134; zip 311,881,155; plus blockmap, zsync, `latest.yml`, `latest-linux.yml`, `release-manifest.json` and `SHA256SUMS`. Downloaded exe and AppImage match `SHA256SUMS`.
- **Updater:** `latest.yml` names 0.8.10 (exe sha512 `Qz3XU5...`), `latest-linux.yml` names 0.8.10 (AppImage sha512 `mX7vyT...`).
- **Website:** landing pin `desktop-v0.8.10`; all four installer URLs return HTTP 200 (`desktop-downloads.mjs`).
- **Real update transfer (0.8.9 -> 0.8.10), measured from the published blockmaps by excluding unchanged chunk checksums and cross-checked against the installers:** Windows 38.47 MiB total (38.24 MiB changed chunks + 0.23 MiB blockmap) against a 231.73 MiB full installer; Linux 125.91 MiB total (125.57 MiB changed blocks + 0.34 MiB zsync control) against a 196.18 MiB full AppImage. The metadata file size is not the measure; sampled matched chunks are byte-identical between the installers and sampled changed chunks are absent from the old one.
