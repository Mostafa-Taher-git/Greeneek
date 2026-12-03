# Agent Note: Dependency advisory remediation for the Stage 1 gate

Status: implemented

## Problem

The Advisory scan failed on high and critical lockfile advisories: `ws` memory exhaustion (GHSA-37g9-w4hg-h9qr), the Windows `cross-spawn` command injection (GHSA-ghv9-86vm-4v8m), and nineteen `tar` extraction advisories. The same tree also carried moderate advisories in `hono`, `@hono/node-server`, `protobufjs`, `vitest` and `@vitest/mocker`.

`pnpm audit --audit-level=high` must exit 0 for the Advisory scan. The gate fails on high and critical findings and has no `continue-on-error`.

## Decision

- Bump every direct `ws` declaration to `8.23.1`, and force the transitive `ws` copies (including happy-dom's) to the same release with a workspace override.
- Override `cross-spawn` to `^7.1.2` for the vulnerable `>=7.0.0 <7.1.0` range.
- Cover `hono`, `@hono/node-server` and `protobufjs` reached through `@earendil-works/pi-ai` with workspace overrides rather than a pi-ai bump; the `@earendil-works/pi-ai ^1.3.0` range is left unchanged.
- Override `hono` to `^4.13.23`, `@hono/node-server` to `^2.1.11`, `protobufjs` to `^7.6.5`, and `vitest`, `@vitest/mocker` and `@vitest/coverage-v8` to `^4.1.12`. Every workspace `vitest` declaration moves to `^4.1.12` so the Dependabot family lockstep gate sees one version per family.
- Pin `tar` to `7.5.24` for electron-builder, dmg-builder and node-gyp, and record the remaining tar advisories in `auditConfig.ignoreGhsas` with a 2027-06-01 review date.

The tar exception is required because tar 8 is a new API: it removes callbacks and Node streams, while node-gyp 12.4.0 still passes `tar.extract()` into `pipeline()` and electron-builder declares `tar ^7.5.7`. A global tar 8 override cannot satisfy those consumers. The exposed tar calls run only in desktop build tooling against the pinned Electron distribution and the app staging tree; no product runtime path or user-supplied archive reaches them. Remove the exception when electron-builder and node-gyp accept tar 8, or at the recorded review date.

## Alternatives considered

- **Keep the Advisory scan red until upstream releases.** Rejected: the gate is the enforcement lane, and a permanently red required check hides new advisories.
- **Force tar 8.1.0 globally.** Rejected: node-gyp's stream-based extraction fails at install time on native rebuilds, and electron-builder declares a tar 7 range.
- **Ignore the scan or lower `--audit-level`.** Rejected: both weaken the gate for every future advisory. The tar exception names exact GHSA ids and has an expiry instead.

## Consequences

- The Advisory scan can pass while the tar exception is in force; the workspace config is the single owner of the ignored ids.
- `@earendil-works/pi-ai` stays on its `^1.3.0` range; the pi-ai 1.7.0 bump was reverted because it pulled in compat-type drift and changed provider-catalog display names unrelated to these advisories.
- The dependabot ignore dates for vitest remain 2026-12-15; this change stays on vitest 4.1.x and does not reopen the vitest 5 migration.
