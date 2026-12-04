# Migrating from DeepSeek Harness (`dsh`) to Greeneek Harness (`gnk`)

Greeneek derives from DeepSeek Harness under the MIT license. This document maps old names to new names and gives manual migration steps.

> Legal note: the MIT license text and copyright notices are retained verbatim (see `LICENSE` and `THIRD_PARTY_NOTICES.md`). Renaming branding is required by trademark law; removing attribution is not allowed.

## Name map

Names not listed below changed by the mechanical rule: `deepseek` -> `greeneek` and `dsh` -> `gnk`, at every capitalization (`DSH` -> `GNK`, `Dsh` -> `Gnk`, `DeepSeek` -> `Greeneek`, `DEEPSEEK` -> `GREENEEK`).

| Surface | Old | New |
| --- | --- | --- |
| Binary | `dsh` | `gnk` |
| npm scope | `@deepseek-ai/dsh-*` | `@greeneek/gnk-*` |
| CLI package | `@deepseek-ai/dsh` | `@greeneek/gnk` |
| Config dir | `~/.dsh/` | `~/.gnk/` |
| Env vars | `DSH_*` / `DEEPSEEK_*` | `GNK_*` / `GREENEEK_*` |
| Settings section keys | `llm-deepseek`, `web-search-deepseek`, ... | `llm-greeneek`, `web-search-greeneek`, ... |
| Python SDK | `deepseek-harness-sdk` (`deepseek_harness`) | `greeneek-harness-sdk` (`greeneek_harness`) |
| Python runtime | `deepseek-harness-runtime-bin` (`deepseek_harness_runtime`) | `greeneek-harness-runtime-bin` (`greeneek_harness_runtime`) |
| Web CSS custom properties | `--dsh-*` | `--gnk-*` |
| Browser storage keys | `dsh.*` | `gnk.*` |
| Git merge driver | `merge.dsh-translation-pairing` | `merge.gnk-translation-pairing` |
| Docs site | `docs.deepseek.com` | No hosted docs site - read docs in this repository (`docs/`, package READMEs) |

## Manual migration steps

Greeneek does not automatically read DeepSeek Harness data. Migrate manually:

```bash
# copy config/data from the old home to the new home (review before deleting old data)
cp -a ~/.dsh/. ~/.gnk/

# update env vars in your shell/profile/.env
# DSH_*        -> GNK_*
# DEEPSEEK_*   -> GREENEEK_*

# rename settings sections in cordis.yml / settings.yaml
# llm-deepseek: -> llm-greeneek:
# web-search-deepseek: -> web-search-greeneek:
```

If a session stored old model ids (for example `deepseek-official` / `deepseek-chat`), re-pick a model once in that session; the stored value is then rewritten to the Greeneek ids.

## What did not change

- Command, flag, subcommand, tool, setting key family, and theme behavior, except where renamed as listed above.
- The MIT license and third-party attributions (`LICENSE`, `THIRD_PARTY_NOTICES.md`, vendored `LICENSE` files).
- Wire protocol shape: the adapter remains OpenAI-compatible chat-completions (plus the files API and the Anthropic-compatible search endpoint) - only canonical host placeholders and catalog ids are Greeneek's. The placeholder host names no operated service: always configure a reachable endpoint.
