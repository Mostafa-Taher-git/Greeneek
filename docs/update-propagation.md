# Update propagation matrix

How a change reaches each shipped surface, and what it costs.

|Change|Surface that receives it|Mechanism|New installer version?|Full installer download?|
|---|---|---|---|---|
|Landing copy, links, images|https://greeneek.org (or deployed Vercel site)|Auto-deploy from `main`; `apps/landing/scripts/desktop-downloads.mjs` gates every installer URL and pin freshness in CI|No|No|
|Web frontend, client UI copy, harness JS inside `resources/app`|Installed desktop app (Windows `.exe`/`.zip`, Linux `.deb`/`.AppImage`)|Signed payload patch on the rolling `desktop-patches-*` release; files land in userData and activate at next restart|No|No|
|Electron shell, native addons (`koffi`, landlock), bundled Node, installer packaging|All desktop installs|Full `desktop-vX.Y.Z` release plus NSIS blockmap / AppImage zsync differential update|Yes|Only changed blocks|
|CLI, npm packages, Python SDK|npm/registry consumers|Normal npm version publish (requires explicit owner approval; this pipeline never publishes to npm)|Yes (npm version)|Package tarball|
|Docs shipped inside `resources/app`|Installed desktop app|Signed payload patch (same channel as frontend JS)|No|No|
|`.deb` users|Linux installed app|Payload patches reach `resources/app` in the installed tree at next restart; shell/native changes need a new `.deb` with update through the system package manager|Only for shell/native|New `.deb` for shell/native, changed files only for payload patches|

## Patch channel safety

The channel is a remote-code channel and is treated as one:

- HTTPS only; the public key is embedded at build time, never read from a runtime environment variable.
- Each patch carries an id, base version, compatible shell range, per-file SHA-256 and a detached Ed25519 signature over the canonical manifest.
- Revoked ids in the channel are skipped. Wrong signatures, hash mismatches, incompatible shells and non-patchable paths fail closed.
- Overlays are stored in `userData/patches`, never in the installed app directory. The ESM loader maps an overlay path only for `src/`, `config/`, `dist/` and `docs/` files that are not native/binary.
- Repeated boot failures roll back to the bundled files. Tray and IPC offer "Check for updates" and "Revert patches".
- Until `PATCH_SIGNING_KEY` exists, `PATCH_PUBLIC_KEY` is empty and the channel is inert.

## Differential full updates

Windows installers ship an NSIS blockmap; AppImages ship `.zsync`. Electron-updater transfers only changed blocks when moving between versions. The legacy `.deb` path downloads the new package through the package manager and is reported honestly in the matrix above.
