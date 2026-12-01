# AGENTS.md — GitHub Actions

This fork carries the workflows listed below; they are the whole check surface until
another is added here.

`ci.yml` runs on every push to `main`/`master` and every pull request against
them. Its `ci` job is one Ubuntu runner with Node 22: `pnpm lint`,
`pnpm typecheck`, the generated-catalog freshness check,
`pnpm test -- --coverage --reporter=verbose`, `pnpm build`, the landing build,
a gitleaks secret scan over the push range, a non-blocking
`pnpm audit --audit-level=high`, and the brand sweep. Its `repository` job is a
parallel Ubuntu runner carrying the release-verification layers `ci` never ran:
`pnpm run duplication`, read-only `pnpm run test:snapshot`, and — after its own
`pnpm build`, so the built-invariants gate sees artifacts — `pnpm run hygiene`.
Its `consumers` job runs the consumer verification matrix as one aggregate
(`pnpm run check:ci:consumers`): built-artifact checks, expected-output
processes, the browser snapshot suite, and the documentation typecheck, with
replay kept read-only. A fourth job runs the `pwsh` terminal lane on
`windows-latest`. The release gate looks for the whole workflow run, so every
job must be green. Every action is on a Node 24 major.

`release-desktop.yml` builds both desktop platforms on a `desktop-*` tag or a
manual dispatch that names one, then publishes a single GitHub Release. Its
`gate` job fails closed unless that commit carries a completed, successful push
run of the whole `CI` workflow and no failed `ci` check run, so a red suite on
the tagged commit cannot ship installers. Both unpacked trees boot before an
`assemble` job writes and re-verifies `SHA256SUMS` and `release-manifest.json`.
A dispatch with `dry_run: true` runs every gate and uploads the verified set
without publishing, and a tag whose version carries a pre-release suffix
(`desktop-v0.3.9-rc.1`) runs the same gates and stops before `publish`, so a
rehearsal never takes over `releases/latest`. Only the `publish` job holds `contents: write`; Windows
steps use native `pwsh`.

`release-npm.yml` publishes the artifact-first npm baseline. Its `pack-test`
job runs on pull requests without credentials: it packs the whole baseline
from one commit through `pnpm run publish:npm-baseline pack --yes`, installs
the tarballs into an isolated consumer, and uploads the bundle as a workflow
artifact. Its `publish` job runs only on manual dispatch behind the
`npm-baseline` environment: it downloads the same artifact, revalidates the
manifest, and publishes it — never rebuilding. There is no push trigger, so a
merge to main can never auto-publish. Only the `publish` job sees the registry
token; Windows steps remain native `pwsh` in the workflows that have them.

Older process notes in this repository describe a master-only `ci-master.yml`,
a Wine-based pull-request Windows job, self-hosted failover pools, and runner
benchmarks. None of those jobs exists here; a check panel that shows any
retired job from that matrix is wrong. Do not cite a run from that retired
matrix as evidence for this fork, and do not name a job in documentation before
the workflow that defines it exists.

Run Windows steps under native `pwsh`, never Bash. A `desktop-*` tag is the only
publish trigger for installers, and an existing tag is never moved or deleted:
its commit is what users installed. Read `.github/workflows/` before citing a
job, and `docs/release-runbook.md` before cutting a tag.

## Workflow inventory (audited 2026-12-01)

Structural validation is in `scripts/workflows-audit.spec.ts`, an actionlint-equivalent local check: every workflow parses, has triggers and jobs, pins actions to reviewed SHAs, and carries no old-brand tokens. `actionlint` itself is not installed in this environment. No workflow was removed: each protects a live requirement, and each had a green run on the release commit `f407b520`.

|Workflow|Purpose|Triggers|Required checks / last green run|
|---|---|---|---|
|`ci.yml`|Product gates: lint, typecheck, build, coverage, snapshot replay, Web consumers, Windows shell|Push and PR to `main`/`master`|`ci`, `repository`, `consumers`, `windows-shell` all green; `46410457019`|
|`advisory-scan.yml`|Dependency advisories|Weekly, push affecting manifests, PR|`audit`; `46399458410`|
|`vendor-drift.yml`|Vendored Cordis sources match pinned patches|Nightly, PR touching `vendor/**`|`drift`; `46257197036`|
|`recore-web-goldens.yml`|Manual golden refresh after intentional output change|`workflow_dispatch`|`recore`; `43722285429`|
|`release-desktop.yml`|Build, verify and publish installers|`desktop-*` tags or dispatch|`gate`, `linux`, `windows`, `assemble`, `publish`; `46202807408`|
|`release-npm.yml`|Pack and verify npm baseline; publish opt-in|PR and dispatch (`publish=false`)|`pack-test`; `46399458325`|
|`ledger-audit.yml`|Compare failure ledger with GitHub; never a push gate|Daily schedule and dispatch|`audit`; `46410461560`|
|`dependabot-revisit.yml`|Weekly reminder issue when an ignore date passes|Weekly schedule and dispatch (`dry_run`)|Reminder only, never fails a push|

No dead jobs, duplicated steps or old-brand names were found in `.github/workflows` by the audit spec.
