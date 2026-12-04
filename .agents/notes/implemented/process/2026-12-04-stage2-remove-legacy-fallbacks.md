# Agent Note: Stage 2 PR F - remove legacy DeepSeek/dsh state fallbacks rebrand:keep

Status: implemented

## Problem

Stage 2 inventory 2A.4 lists shipped legacy fallbacks that keep reading DeepSeek/dsh state: one-time `~/.dsh`->`~/.gnk` copy + `MIGRATED-TO-GREENEEK.txt`, `$DSH_HOME`, `dshHome`, `DSH_*`->`GNK_*`, `DEEPSEEK_*`->`GREENEEK_*`, `DSH_TOKEN`, `DSH_NODE_PTY_SPAWN_HELPER`, and browser `localStorage` `dsh.*` read-through. rebrand:keep

## Decision

Remove fallbacks; canonical names only.

- `gnk-home-paths`: drop `migrateGnkHome`, `LEGACY_HOME_ENV`, `LEGACY_HOME_DIR_NAMES`, `legacyHomeConfig`, `MIGRATED-TO-GREENEEK.txt`; `resolveGnkHome` reads only `GNK_HOME`; `dshHome` no longer accepted. CLI no longer seeds `~/.gnk`. `credentials-local`/`settings-file` read only `gnkHome`. rebrand:keep
- `launch-environment`: drop `DSH_*`->`GNK_*` and `DEEPSEEK_*`->`GREENEEK_*` aliases + deprecation warnings; resolve canonical only. Keep `DSH_*` scrub-from-children `LEGACY_ENV_PREFIX='DSH_'` (not a read). `DSH_NODE_PTY_SPAWN_HELPER` no longer aliased; only `GNK_NODE_PTY_SPAWN_HELPER`. Keep `deepseek` provider own `apiKeyEnv`. rebrand:keep
- `client-store`: drop `dsh.*` read-through; read/clear `gnk.*` only. rebrand:keep
- Migration docs remain manual; no automatic reads of DeepSeek Harness data. rebrand:keep
- Remove obsolete legacy tests; regenerate API reports.

## Consequences

Legacy installs must rename env/config/keys manually (see `docs/migration-from-deepseek.md`); no back-compat reads. No attribution change; `deepseek` provider unaffected. Brand sweep remains green. rebrand:keep

## Alternatives considered

- **Keep one-release fallbacks.** Rejected: Stage 2 removes legacy state fallbacks; canonical-only reduces dsh residue. rebrand:keep
