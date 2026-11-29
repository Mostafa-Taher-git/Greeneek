# Update propagation matrix

How a change reaches each shipped surface, and what it costs.

|Change|Surface that receives it|Mechanism|New installer version?|Full installer download?|
|---|---|---|---|---|
|Landing copy, links, images|Deployed landing site|Auto-deploy from `main`; `apps/landing/scripts/desktop-downloads.mjs` gates every installer URL and the pin in CI|No|No|
|Any Desktop change (frontend, UI, config, harness JS)|Installed desktop app on Windows and Linux|A normal `desktop-vX.Y.Z` version through `.github/workflows/release-desktop.yml`; installed apps are updated by the existing `apps/desktop/src/updater.js` (electron-updater)|Yes|No for the Windows NSIS installer and the AppImage — only changed blocks transfer; yes for `.deb`|
|Electron shell or native modules (`koffi`, landlock)|All desktop installs|Same normal desktop version; the updater handles the shell change|Yes|Per the install kind above|
|CLI, npm packages, Python SDK|npm/registry consumers|Normal npm version publish — owner approval required; this pipeline never publishes to npm|Yes (npm version)|Package tarball|
|Docs shipped inside the app|Installed desktop app|Ships with the normal desktop version|Yes|Per the install kind above|
|`.deb` users|Linux installed app|New `.deb` installed through the system package manager; the updater downloads the full package and verifies its hash before privileged install|Yes|Yes|

## Differential full updates

Windows NSIS installers publish a `.blockmap` and AppImages publish a `.zsync` alongside each version. The existing updater uses those files to fetch only changed blocks. The `.deb` path has no differential format and downloads the new package in full. No other update channel exists.

## No payload overlay channel

There is no signed payload overlay channel and no signing key. Small fixes ship as a normal desktop version. `scripts/verify-no-overlay.spec.ts` rejects the identifiers of the removed mechanism if they are reintroduced anywhere in the shipped tree.
