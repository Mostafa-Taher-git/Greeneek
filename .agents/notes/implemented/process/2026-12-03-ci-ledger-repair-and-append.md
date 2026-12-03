# Agent Note: CI failure ledger repair, self-closing-cell reading, and Stage 1 backfill

Status: implemented

## Problem

`greeneek-ci-failures.xlsx` was corrupt: `sheet2.xml` held a duplicate trailing `</sheetData>`, `autoFilter` did not cover the full range, and some rows sat outside `<sheetData>`. The `ledger-audit.yml` workflow reads the regex row reader first, so a malformed sheet could pass row checks while Excel/openpyxl rejected the file.

The GitHub failed/cancelled inventory had nine runs with no ledger row: Advisory scan #153/#154, CI #756/#757, npm baseline release #161, and Ledger audit #6/#7/#8/#9. Once the workbook was produced with `openpyxl`, empty cells are self-closing `<c ... />`, which the raw-XML cell regex did not match, so `Run URL` cells shifted.

## Decision

- Replace the workbook with the repaired copy; `saxes` parses every worksheet before the regex row reader so malformed sheets fail loudly, with a spec feeding a deliberately broken workbook. `saxes` is a direct devDependency.
- Match self-closing `<c ... />` cells in `scripts/verify-ci-ledger.mjs` (`<c ... />` or `<c ...>...</c>`, body defaulting to `''`). This widens reading; it does not weaken any check.
- Append nine `FIXED-VERIFIED` rows with `openpyxl` only (no hand-edited XML), `autoFilter` `A1:R932`:
  - `G48-ADVISORY-LOCKFILE`: Advisory scan #153, #154; fix `8bbabcf780ebd8bac9dabc8298d4407a96b89983`; verify Advisory scan #158.
  - `G50-PI-AI-170-DRIFT`: CI #756, #757, npm baseline release #161 (an intermediate pi-ai 1.7.0 commit, reverted); fix `8bbabcf7...`; verify CI #758 / npm baseline #163 on PR B.
  - `G49-LEDGER-MISSING-ROWS`: Ledger audit #6, #7, #8, #9; fix `4f4b09a6728508128ff9eb3a5526137c95a527ad`.

The final ledger-audit verification run is dispatched once on `main` after merge; it cannot verify itself inside the committed file.

## Verification

- `node scripts/verify-ci-ledger.mjs greeneek-ci-failures.xlsx` exits 0: 931 GitHub failed/cancelled runs, 931 ledger rows.
- openpyxl loads the workbook; all sheet XML is well-formed; no duplicate run URLs.
- `scripts/verify-ci-ledger.spec.ts`, `scripts/ledger-audit-workflow.spec.ts` pass; `pnpm run verify-agent-note-format`.
