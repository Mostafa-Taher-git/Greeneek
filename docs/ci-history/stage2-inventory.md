# Stage 2 inventory — KEEP / MOVE / REMOVE (evidence; no changes applied)

Repo `Mostafa-Taher-git/Greeneek`, `main` @ `8399c022`. Stage 1 verified closed. Generated before any Stage 2 change.

Legend: evidence = `git grep` / `git log` / file reads on `main`. "owner:" = master-prompt direction.

## 2A.1 Rebrand codemod + rename leftovers (`scripts/rebrand/`)

| Item | Evidence | Decision | Notes |
|---|---|---|---|
| `scripts/rebrand/rebrand.mjs` | codemod; `pnpm rebrand:dry/apply`; `scripts/rebrand/mapping.mjs`; `RESIDUE_ALLOWLIST` read; not imported by shipped runtime | REMOVE | one-time rename tooling; master §2A.3 |
| `scripts/rebrand/rename-paths.mjs` | `pnpm rebrand:rename-paths`; `rebrand:apply` chains it; `RESIDUE_ALLOWLIST` read | REMOVE | path renamer |
| `scripts/rebrand/mapping.mjs` | `RESIDUE_ALLOWLIST` at `:179`; `LEGACY_ENV_PREFIX` mapping; imported by `rebrand.mjs`,`rename-paths.mjs`,`verify-residue.mjs`; allowlist entries incl `rebrand:keep`, `rebrand:ignore-*`, `handshake`, D16, `sign-in-dialog`, `DSH_NODE_PTY...` patch line | MOVE + split | keep residue allowlist as `scripts/brand/RESIDUE_ALLOWLIST`; drop rename RULES; update `verify-residue.mjs` import; rewire 7 `rebrand:*`; existing note `2026-10-31-untracked-rebrand-parity-snapshots` says don't delete whole rig — Stage 2 refines: remove codemod, keep verifiers |
| `scripts/rebrand/capture-surface.mjs` | `pnpm rebrand:capture-after`; `.rebrand/baseline` `.rebrand/after`; read by `parity-check.mjs` only | REMOVE | surface capture for finished rebrand; note `2026-10-31-untracked-rebrand-parity-snapshots` |
| `scripts/rebrand/parity-check.mjs` | `pnpm rebrand:parity`; reads `.rebrand/{baseline,after}`; only reader | REMOVE | parity vs upstream rename |
| `scripts/rebrand/gen-badge-png.mjs`, `scripts/rebrand/gen-logomark-png.mjs` | generate brand PNGs from SVG; outputs committed; not rename-fallback; no shipped runtime read | REMOVE or KEEP? | not codemod; **KEEP** (brand asset tooling) — but under `scripts/rebrand`; move to `scripts/brand/` if cleaning home |
| `scripts/rebrand/verify-attribution.mjs` | `brand-sweep.sh`; `scripts/verify-brand-sweep.mjs`; CI Brand; LICENSE/`README` MIT + notices; `rebrand:ignore-*` | KEEP + MOVE to `scripts/brand/` | attribution/licence |
| `scripts/rebrand/verify-egress.mjs` | `brand-sweep.sh`; `pnpm rebrand:egress`; `packages/util/egress` blocklist `*.deepseek.*` | KEEP + MOVE `scripts/brand/` | **report only:** egress guard would block a user who configures DeepSeek's own API endpoint; do NOT change |
| `scripts/rebrand/verify-residue.mjs` | `brand-sweep.sh`; `pnpm rebrand:verify`; `RESIDUE_ALLOWLIST` | KEEP + MOVE `scripts/brand/` | residue sweep + allowlist |
| `scripts/rebrand/decisions.md` | `D18` refs; `scripts/rebrand` sync; item 12 `github.com/Moon-Mummy/Greeneek` (`:56`); `DSH_NODE_PTY_SPAWN_HELPER` (`:74`); `rebrand/mapping.mjs` (`:147`); mapping moved... | MOVE to `docs/ci-history/`, fix item 12 | §2A.8; remove `Moon-Mummy/Greeneek` canonical remote; fix `scripts/rebrand/mapping.mjs` ref after mapping removal |
| `scripts/brand-sweep.sh` | CI Brand step; Lefthook `scripts/verify-brand-sweep.mjs`; calls 3 verifiers under `scripts/rebrand/`; mentions mapping/decisions | KEEP + update paths | → `scripts/brand/`; `scripts/brand-sweep.sh` name kept; `RESIDUE_ALLOWLIST` path |
| `scripts/verify-brand-sweep.mjs` | `node scripts/rebrand/verify-residue.mjs`; `pnpm verify-brand-sweep`; Lefthook `node scripts/verify-brand-sweep.mjs`; `brand sweep wrapper` | KEEP + update path | residue path → `scripts/brand/verify-residue.mjs` |
| `pnpm rebrand:*` (7) | `rebrand:dry`,`rebrand:apply`,`rebrand:rename-paths`,`rebrand:verify`,`rebrand:egress`,`rebrand:capture-after`,`rebrand:parity` | REWIRE | remove codemod ones; keep `rebrand:verify→brand verify`... `pnpm rebrand:verify`→`pnpm brand:residue` etc.; `rebrand:egress→brand:egress`; verify-attribution invoked by shell only. **codemod-return guard** test |
| `docs/migration-from-deepseek.md` | contradicts itself (dsh alias removed v1.0 vs fallbacks go v1.0 vs 0.8.9); references removed fallbacks + `pnpm rebrand:parity`; `DSH_NODE_PTY_SPAWN_HELPER` | REWRITE | state: derives from DeepSeek Harness MIT; old→new name map; no automatic read of DeepSeek Harness data; manual steps only; no v1.0 contradiction |
| `apps/cli` dsh alias / bin | `apps/cli/src/bin.ts` no `dsh` alias found; `docs/migration...` says alias removed v1.0 but **code has no `dsh` bin**; `apps/cli/src/bin.ts:27` dsh home seeding (legacy fallback, separate) | REMOVE home-seeding fallback | bin name `gnk`; no `dsh` command |
| `DSH_*` env reads | see 2A.4 | REMOVE legacy reads | keep scrub-from-children `LEGACY_ENV_PREFIX='DSH_'` (`packages/subprocess/subprocess`, not a read) |

## 2A.4 Legacy DeepSeek-Harness state fallbacks

| Item | Location / evidence | Decision |
|---|---|---|
| one-time `~/.dsh`→`~/.gnk` copy + `MIGRATED-TO-GREENEEK.txt` | `packages/util/home-paths/src/index.ts:124-162` `migrateGnkHome`; `MIGRATED...` write `:158`; `LEGACY_HOME_DIR_NAMES=['.dsh']` `:27`; called `apps/cli/src/bin.ts:27`; `packages/util/launch-environment` ... tests `home-paths/tests/legacy-compat.spec.ts`; `etc/gnk-home-paths.api.md` | REMOVE copy + `MIGRATED-TO-GREENEEK.txt` + `LEGACY_HOME_DIR_NAMES`; keep `GNK_HOME`. Never read/copy any home dir here — evidence only |
| `DSH_HOME` fallback | `packages/util/home-paths/src/index.ts:25,:112-116` `LEGACY_HOME_ENV`; `resolveGnkHome` reads `env[LEGACY_HOME_ENV]`; `GNK_HOME` precedence; tests; `etc/gnk-home-paths.api.md`; `docs/migration` | REMOVE `LEGACY_HOME_ENV` + read; keep `GNK_HOME`. **no home access performed** |
| `dshHome` config key | `packages/util/home-paths/src/index.ts:168-177` `readGnkHomeConfig` `(config as {dshHome?}).dshHome`; `gnkHome` rename; tests | REMOVE `dshHome`; keep `gnkHome` |
| `DSH_NODE_PTY_SPAWN_HELPER` fallback | node-pty patch `patches/node-pty@1.2.0-beta.15.patch:14` reads only `GNK_NODE_PTY_SPAWN_HELPER`; `DSH_NODE_PTY_SPAWN_HELPER` is honored only via `launch-environment` `DSH_*→GNK_*` alias (if env passed through); `docs/migration` says `GNK_` takes precedence; `scripts/rebrand/mapping.mjs:147` mentions it (mapping removed); no source read of `DSH_NODE_PTY_SPAWN_HELPER`. `etc/gnk-subprocess.api.md` `LEGACY_ENV_PREFIX` | REMOVE `DSH_NODE_PTY_SPAWN_HELPER` alias with `DSH_*→GNK_*`; keep `GNK_NODE_PTY_SPAWN_HELPER`; no patch change needed beyond alias removal; regen API doc; rewrite `docs/migration`. Reviewer-verified KEEP `DSH_*` scrub-from-children `LEGACY_ENV_PREFIX='DSH_'` (not a state read) |
| `DEEPSEEK_API_KEY` fallback→`GREENEEK_API_KEY` | `packages/util/launch-environment/src/index.ts:101-108` `GREENEEK_*→DEEPSEEK_*`; `legacy-alias.spec.ts`; `docs/migration`; `.env` examples. **llm-pi-ai src has NO DEEPSEEK reads**; `deepseek` provider `apiKeyEnv:'DEEPSEEK_API_KEY'` (pi-ai provider, `packages/client/ui-settings-models` `sign-in-dialog` `deepseek` KEEP); `packages/llm/llm-pi-ai` tests stub ambient `DEEPSEEK_API_KEY` for `apiKeyEnv`, not a Greeneek fallback. **verify adapter before removing.** | REMOVE `DEEPSEEK_API_KEY→GREENEEK_API_KEY` fallback in `launch-environment`; keep `deepseek` provider own `apiKeyEnv`. `packages/client/ui-settings-models` `deepseek` `DEEPSEEK_API_KEY` KEEP (user config) |
| `DEEPSEEK_BASE_URL` fallback→`GREENEEK_BASE_URL` | `launch-environment` `GREENEEK_*→DEEPSEEK_*`; `docs/migration` | REMOVE fallback; keep `GREENEEK_BASE_URL` |
| `DEEPSEEK_SEARCH_BASE_URL` fallback→`GREENEEK_SEARCH_BASE_URL` | `launch-environment`; `docs/migration`. NOTE checkpoint also says egress blocks `*.deepseek.*` incl user-configured DeepSeek endpoint — **do not change egress**; this is env-name alias only | REMOVE alias; keep egress |
| `DSH_*`→`GNK_*` alias | `packages/util/launch-environment/src/index.ts:108` `name.startsWith('GNK_') ? 'DSH_'+...`; `DSH_TOKEN`...; `legacy-alias.spec.ts`; `GNK_TOKEN` vs `DSH_TOKEN deprecated` | REMOVE `DSH_*→GNK_*`; keep `GNK_*`. NOTE `LEGACY_ENV_PREFIX='DSH_'` scrub-from-children (`packages/subprocess`) is not a read; `DSH_*` scrubbed; **report**; keep unless "legacy-only DSH_* handling" removal intended |
| `DSH_TOKEN`→`GNK_TOKEN` | `launch-environment`; `docs/migration`; `DSH_TOKEN is deprecated; set GNK_TOKEN instead` | REMOVE alias; keep `GNK_TOKEN` |
| legacy config-dir migration | `~/.dsh`→`~/.gnk` above; any `dsh`→`gnk` config-dir copy; `MIGRATED...`; `docs/migration`. ~/.dsh is a SEPARATE DeepSeek Harness install; never touch it | REMOVE; manual steps only in docs |
| `localStorage dsh.*` read-through | `packages/client/store/src/index.ts:142-148` `LEGACY_STORAGE_PREFIX='dsh.'`; `persisted-key-legacy.client.spec.ts`; `dsh.web-theme` etc | REMOVE `dsh.` read-through; keep `gnk.*` |
| `rebrand:keep` markers | throughout; `handshake` false-positive allowlist | cleanup after removals; keep `rebrand:keep` for genuinely attribution/licence lines (`rebrand:ignore-*`, MIT, `Moon-Mummy` attribution unaffected) |
| `rebrand:ignore-start/end` | `README.md:116-120` upstream MIT block | KEEP (attribution) |
| `rebrand:keep` attribution in LICENSE/THIRD_PARTY | `verify-attribution`; `rebrand:ignore` | KEEP. No attribution change |

## KEEP (explicitly protected)

- egress guard `*.deepseek.*` blocklist; **report only:** a user who one day configures DeepSeek's own API endpoint would be blocked. Not changing.
- attribution + licence checks `scripts/brand/verify-attribution.mjs`; `LICENSE`, `THIRD_PARTY_NOTICES.md`.
- `LICENSE`, `THIRD_PARTY_NOTICES.md` intact.
- residue/brand sweep + `RESIDUE_ALLOWLIST` (moved to `scripts/brand/`); `scripts/brand-sweep.sh`, `scripts/verify-brand-sweep.mjs`.
- keyless DuckDuckGo default `searchProvider: duckduckgo`; `greeneek-official` real id; `web-search-greeneek` pkg. Not changing. `packages/bundle/base/tests/base.spec.ts` keeps `duckduckgo`.
- `deepseek` provider (`pi-ai`, `sign-in-dialog` `apiKeyEnv:'DEEPSEEK_API_KEY'`) = legitimate user config. KEEP.
- `.github/dependabot.yml`. no published 0.8.9 change. no home access. no history rewrite. no attribution change.

## 2B. Moon-Mummy second-account leftovers

Identities: `Moon Mummy <kingmos2030@gmail.com>` and `Moon-Mummy <323402728+Moon-Mummy@users.noreply.github.com>`.

Evidence: `git log --diff-filter=A --author=Moon-Mummy --author=kingmos2030`: `6df25d95` Import rebranded DeepSeek Harness, `28199a88` rebrand P0-P10, `cb8714f4` remove fictional greeneek-official; plus bulk-import commits. **Owner: 2B scopes to rebrand-context artifacts only; the ~15 bulk-import commits are the imported product itself, NOT removals.**

| Leftover | Evidence | Decision |
|---|---|---|
| `scripts/rebrand/decisions.md` item 12 canonical remote `github.com/Moon-Mummy/Greeneek` (`:56`) | `git grep Moon-Mummy` only tree hit (besides attribution/history) | correct → `Mostafa-Taher-git/Greeneek`; or remove item 12. Move file to `docs/ci-history/`. **no attribution change; no Moon-Mummy account change** |
| rebrand-context comments `rebrand`,`fork`,`upstream`,`dsh`,`port`,`TODO(rebrand)` | `git grep TODO(rebrand)`; `rebrand:keep` (mostly KEEP attribution/legacy markers); `apps/cli/src/bin.ts` `rebrand:keep` (removed fallback); `.agents/notes` (history) | REWRITE rebrand-context comments to describe current behavior; KEEP `rebrand:keep` on attribution + not-yet-removed; `.agents` archived notes not edited (archive policy) |
| rebrand-era scripts/workflows leftovers | `scripts/rebrand/*`, `pnpm rebrand:*`, workflow `scripts/rebrand` refs (`.github/workflows/*` Brand step uses `scripts/brand-sweep.sh`→verifiers paths), `RESIDUE_ALLOWLIST` | REMOVE codemod; MOVE verifiers; update workflows. No CLI rebuild needed; rebuild only if it protects something real (none found) |
| `Moon-Mummy`-authored rebrand docs/notes | `.agents/notes/implemented/process/*rebrand*`, `2026-10-31-untracked-rebrand-parity-snapshots`, `scripts/rebrand/decisions.md` | KEEP notes (history; archive policy); move `decisions.md` only. No history rewrite; no attribution change. Existing note `2026-10-31...` says don't delete whole rig — Stage 2 removes codemod + moves verifiers instead |
| `README` upstream attribution block `rebrand:ignore-*` | `README.md:116-120`; `verify-attribution` | KEEP |
| `fork`/`port`/`upstream` historical notes | `.agents`, `docs`, comments; `packages/deep-agent` `executor/{dsh,...}` `rebrand:keep` literal source filenames; `packages/util/...dsh...` history | rewrite rebrand-context; KEEP literal source references + history |

**No history rewrite, no attribution change, no Moon-Mummy account change, no access to user home directories.**

## Gate (Stage 2, per master §3)

full local gate before push; CI green twice on new commit; `verify-brand-sweep` + CI Brand green; `doc-sync` green; **guard test that fails if removed codemod files return**; `etc/*.api.md` regen (`gnk-home-paths`, `gnk-subprocess`); `RESIDUE_ALLOWLIST` moved with imports; `docs/migration-from-deepseek.md` rewritten; `decisions.md`→`docs/ci-history/`. Removals ship in Stage 4; published 0.8.9 unchanged.

## Capacity note

Tables produced BEFORE any change. Full Stage 2 execution + proof (CI twice + brand + doc-sync + codemod-return guard) cannot be verified in remaining capacity; **not starting changes half-way.**
