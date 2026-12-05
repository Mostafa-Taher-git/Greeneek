# Agent Note: CI run archive and explicit deletion manifest

Status: implemented

## Problem

GitHub Actions holds 1,700 runs for this repository, including 971 failed, cancelled or retired-workflow runs. The owner authorized an archive-then-delete cleanup, but `greeneek-ci-failures.xlsx` rows cite run URLs: deleting a run would leave those rows pointing at nothing, and the ledger gate only checks runs that are still on GitHub, so it would not notice.

## Decision

`docs/ci-history/archive/ci-runs.json` and `ci-runs.csv` record every run's metadata (id, workflow, run number, conclusion, event, branch, commit, title, timestamps, URL, attempt), fetched with the same union of weekly repository windows and workflow-scoped pages the ledger gate uses. `deletion-manifest.json` lists the exact authorized ids: every run of a workflow that no longer exists on the repository, and every failed or cancelled run of a live workflow. Successful runs of live workflows are never listed. The repository is authorized for deletion only after the archive and manifest are committed and the archive-aware gate is green.

`scripts/ci-ledger-archive.mjs` adds the missing link: every ledger row whose run is no longer live must exist in the archive. `scripts/verify-ci-ledger.mjs` applies it after the live-inventory check, so a deleted run cannot silently orphan its row and a row cannot reference a run that never existed.

## Alternatives considered

Keeping the runs leaves the storage and history as is. Archiving only failed runs would lose the successful runs of retired workflows, which are also deleted. Trusting the workbook alone gives no complete run inventory and no record of runs that never had a row.

## Testing

`scripts/ci-ledger-archive.spec.ts` covers live, archived, missing and unfetched inventories. An independent consistency check over the committed archive and manifest reports zero problems: every manifest id is archived, no preserved live success is selected, and every deletable run is listed. After deletion, `verify-ci-ledger` exercises the archive check against the committed archive and a Ledger audit verifies the dispatch path.

## Consequences

Ledger run URLs for deleted runs stop resolving; the archive is their record. The manifest is the deletion authorization, and a new red run needs a fresh archive build before any later cleanup.
