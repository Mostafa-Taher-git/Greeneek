import {
  accessSync,
  chmodSync,
  constants,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  rmdirSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { builtinModules, createRequire } from 'node:module'

/**
 * Stage a self-contained app dir for electron-builder from the already-
 * installed workspace `node_modules`, avoiding `pnpm deploy`/`pnpm install`
 * TTY/interactive blockers. Asserts runtime closure, applies platform
 * fixups, and renders the builder config.
 */

const packageDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = resolve(packageDir, '..', '..')
const staging = join(packageDir, '.staging', 'app')

function fail(message) {
  console.error(`stage: ${message}`)
  process.exit(1)
}

function run(command, args, cwd, env) {
  const result = spawnSync(command, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  if (result.status !== 0) {
    fail(`${command} ${args.join(' ')} failed:\n${result.stderr || result.stdout}`)
  }
  return result.stdout
}

function assertPresent(path, why) {
  if (!existsSync(path)) fail(`missing ${path} (${why})`)
  return path
}

/**
 * Separator-agnostic path segment check. `realpathSync` returns backslashes
 * on Windows, so a raw `.includes('/packages/')` never matches there: every
 * workspace package is then fully duplicated with its nested `node_modules`
 * until staging exhausts the disk (ENOSPC after hours of copying).
 */
/**
 * Whether `candidate` resolves inside `root`. A relative path that climbs out
 * and an absolute path on another volume both fail; `root` itself counts as
 * inside so a staging root can be passed to itself.
 * @param root - directory that must contain the candidate.
 * @param candidate - path to test, already resolved.
 * @returns true when the candidate is at or below the root.
 */
export function isPathInside(root, candidate) {
  const rel = relative(root, candidate)
  return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`))
}

function pathContainsSegment(candidate, segment) {
  return candidate.replace(/\\/g, '/').includes(`/${segment}/`)
}

function main() {
  const platform = process.platform
  console.log(`stage: platform=${platform} arch=${process.arch}`)

  // 1. Preconditions: the harness must be built before it can be staged.
  assertPresent(
    join(repoRoot, 'apps', 'cli', 'lib', 'bin.js'),
    'run `pnpm run build` first',
  )
  assertPresent(
    join(repoRoot, 'apps', 'web', 'dist', 'index.html'),
    'run `pnpm run build` first',
  )
  for (const tool of ['electron', 'node', 'pnpm']) {
    try {
      const toolManifest = JSON.parse(readFileSync(join(packageDir, 'node_modules', tool, 'package.json'), 'utf8'))
      console.log(`stage: ${tool} ${toolManifest.version}`)
    } catch {
      console.log(`stage: ${tool} version unreadable`)
    }
  }

  // 2. Stage a production closure by copying the already-installed
  // workspace `node_modules` and pruning devDependency leaves. This
  // avoids `pnpm deploy`/`pnpm install` TTY prompts entirely.
  console.log(`stage: copy node_modules → ${staging}`)
  // A failed or interrupted stage leaves a half-built closure behind. Starting
  // from it would preserve files the next copy deliberately omits.
  rmSync(staging, { recursive: true, force: true })
  mkdirSync(staging, { recursive: true })
  copyFileSync(join(packageDir, 'package.json'), join(staging, 'package.json'))
  copyFileSync(join(repoRoot, 'pnpm-lock.yaml'), join(staging, 'pnpm-lock.yaml'))
  writeFileSync(join(staging, 'pnpm-workspace.yaml'), 'packages:\n', 'utf8')

  const desktopPackage = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'))
  const rootPackage = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'))
  const rootDev = new Set([
    ...Object.keys(rootPackage.devDependencies || {}),
    'electron',
    'electron-builder',
  ])
  for (const pkg of ['koffi', 'node', 'node-pty']) rootDev.delete(pkg)

  copyPrunedModules(join(packageDir, 'node_modules'), join(staging, 'node_modules'), rootDev, new Set(), false, staging)

  console.log(`stage: copy desktop runtime files`)
  // Whole directories, never a file list: a cherry-picked list silently
  // drops new modules (main.js imports eight files the old list missed,
  // which crashed the packaged app on launch).
  copyDirRecursive(join(packageDir, 'src'), join(staging, 'src'))
  copyDirRecursive(join(packageDir, 'config'), join(staging, 'config'))
  for (const asset of [
    'assets/tray.png',
    'assets/logo-splash.png',
    'assets/bin/pnpm',
    'assets/bin/pnpm.cmd',
    'LICENSE',
  ]) {
    copyFileEnsureDir(join(packageDir, asset), join(staging, asset))
  }
  assertStagedDirMatches(join(packageDir, 'src'), join(staging, 'src'))
  assertStagedShellImports(join(staging, 'src'))
  mkdirSync(join(staging, 'third-party-licenses'), { recursive: true })

  // 2b. Workspace closure: the pruned copy skips nested `@greeneek`
  // scopes, so transitive workspace deps resolved in-source through a
  // package's own directory would be missing at runtime (smoke caught
  // `@greeneek/gnk-atomic-write` this way). Walk staged manifests to a
  // fixpoint, materializing every missing `@greeneek` dependency from
  // the workspace source.
  // 2b. Links that point at the build checkout cannot travel to a user
  // machine. Materialize them before the closure walks the tree, so the walk
  // sees the bytes that will actually ship instead of the builder's source
  // layout. A second pass after the closures catches links the closure copies
  // create while hoisting workspace packages.
  dereferenceEscapingSymlinks(staging)

  const workspaceIndex = workspaceSourceIndex(repoRoot)
  materializeWorkspaceClosure(staging, workspaceIndex, rootDev)

  // 2c. External closure: nested external copies may miss their own
  // transitive deps (smoke caught `safe-buffer` under `compression`),
  // which pnpm resolves through the store layout. Walk every staged
  // manifest to a fixpoint, materializing missing externals from the
  // workspace source; version conflicts nest under the importer.
  materializeExternalClosure(staging, repoRoot, workspaceIndex)

  if (dereferenceEscapingSymlinks(staging) > 0) {
    materializeWorkspaceClosure(staging, workspaceIndex, rootDev)
    materializeExternalClosure(staging, repoRoot, workspaceIndex)
  }

  // 2c2. Dev-only files ride along when workspace sources are materialized.
  // Ship none of them: they are not executable product code and inflate the
  // installed app (tests/*.spec.ts were present in the 0.8.9 .deb).
  pruneDevOnlyFiles(staging)

  // 2d. Prove the property the release depends on: nothing in the staged tree
  // resolves outside it, and every hard external edge resolves from the
  // importer. The installed v0.3.6 build failed exactly here, at boot.
  assertSelfContainedStaging(staging)
  assertRequiredExternalDeps(staging)

  const gnkEntry = assertPresent(
    join(staging, 'node_modules', '@greeneek', 'gnk', 'lib', 'bin.js'),
    'staging dropped the CLI entry; check @greeneek/gnk `files`',
  )
  assertPresent(
    join(staging, 'node_modules', '@greeneek', 'gnk-web-frontend', 'dist', 'index.html'),
    'staging dropped the frontend; check @greeneek/gnk-web-frontend `files`',
  )
  const pnpmCandidates = ['pnpm.cjs', 'pnpm.mjs']
    .map((file) => join(staging, 'node_modules', 'pnpm', 'bin', file))
    .filter((file) => existsSync(file))
  if (pnpmCandidates.length === 0) fail('staging dropped the pnpm CLI')
  console.log(`stage: gnk entry ${gnkEntry}`)
  console.log(`stage: pnpm entry ${pnpmCandidates[0]}`)
  assertPresent(join(staging, 'node_modules', 'electron-updater', 'out', 'AppUpdater.js'), 'staging dropped electron-updater')
  assertPresent(join(staging, 'node_modules', 'koffi'), 'staging dropped koffi (it must be a direct dependency)')
  stageKoffiBinary(staging, repoRoot, platform, process.arch)
  try {
    run(process.execPath, ['-e', `import('koffi').then(() => console.log('stage: koffi loads'))`], staging)
  } catch {
    fail('koffi does not load from staging')
  }

  // 3. Bundled-node probe: executable, matching platform/arch.
  const nodeBinary = join(staging, 'node_modules', 'node', 'bin', platform === 'win32' ? 'node.exe' : 'node')
  assertPresent(nodeBinary, 'the `node` package did not stage its binary')
  try {
    accessCheck(nodeBinary)
  } catch {
    fail(`staged node is not executable: ${nodeBinary}`)
  }
  const probe = spawnSync(nodeBinary, ['-p', 'JSON.stringify({ platform: process.platform, arch: process.arch })'], { encoding: 'utf8' })
  if (probe.status !== 0) fail(`staged node does not start: ${probe.stderr}`)
  const runtime = JSON.parse(probe.stdout.trim())
  if (runtime.platform !== platform || runtime.arch !== process.arch) {
    fail(`staged node targets ${runtime.platform}/${runtime.arch}, expected ${platform}/${process.arch}`)
  }
  console.log(`stage: staged node ${runtime.platform}/${runtime.arch} probes clean`)

  // 4. The entry wrapper loads under the staged node (no-arg run must exit
  // with the usage error, proving the wrapper plus its koffi chain resolve).
  const wrapper = spawnSync(nodeBinary, [join(staging, 'src', 'gnk-node-entry.mjs')], { encoding: 'utf8' })
  const wrapperOut = `${wrapper.stdout || ''}${wrapper.stderr || ''}`
  if (wrapper.status === 0 || !wrapperOut.includes('missing gnk entry path')) {
    fail(`entry wrapper misbehaves under staged node (status ${wrapper.status}):\n${wrapperOut}`)
  }
  console.log('stage: entry wrapper loads under staged node')

  // 5. Linux fixups: packaged pty works without rebuild; landlock keeps +x.
  if (platform === 'linux') {
    const pty = spawnSync(nodeBinary, ['-e', `import('node-pty').then((pty) => { const p = pty.spawn('echo', ['OK'], {}); p.onData((d) => { process.stdout.write(d); p.kill() }) })`], {
      cwd: join(staging, 'node_modules', '@greeneek', 'gnk'),
      encoding: 'utf8',
      timeout: 30_000,
    })
    if (pty.status !== 0 || !`${pty.stdout || ''}`.includes('OK')) {
      fail(`node-pty does not spawn under staged node:\n${pty.stderr || pty.stdout}`)
    }
    console.log('stage: node-pty spawns under staged node')
    const landlock = join(staging, 'node_modules', '@greeneek', 'node-addon-landlock-run-linux-x64')
    if (existsSync(landlock)) {
      for (const file of landlockBinaries(landlock)) {
        try {
          accessCheck(file)
        } catch {
          chmodSync(file, 0o755)
          accessCheck(file)
        }
      }
      console.log('stage: landlock binaries executable')
    }
  }

  // 6. Third-party licenses for the bundled runtimes.
  copyLicense(join(staging, 'node_modules', 'node'), staging)
  copyLicense(join(staging, 'node_modules', 'koffi'), staging)
  copyLicense(join(staging, 'node_modules', 'pnpm'), staging)

  // 7. Build icons into staging buildResources.
  mkdirSync(join(staging, 'assets'), { recursive: true })
  copyFileEnsureDir(join(packageDir, 'assets', 'icon.png'), join(staging, 'assets', 'icon.png'))
  copyFileEnsureDir(join(packageDir, 'assets', 'icon.ico'), join(staging, 'assets', 'icon.ico'))

  // 8. Shim line-endings and exec bit.
  const shim = join(staging, 'assets', 'bin', 'pnpm')
  try {
    chmodSync(shim, 0o755)
  } catch {
    fail(`cannot chmod the pnpm shim: ${shim}`)
  }

  // 9. Render the builder config.
  renderBuilderConfig(staging)
  console.log(`stage: complete → ${staging}`)
}

function accessCheck(path) {
  accessSync(path, constants.X_OK)
}

function copyFileEnsureDir(from, to) {
  mkdirSync(dirname(to), { recursive: true })
  copyFileSync(from, to)
}

/** Every relative import inside the staged shell must resolve: main.js loads under Electron with no unit coverage, so a typo'd path crashes the packaged app on launch. */
function assertStagedShellImports(shellDir) {
  const sources = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory() && !entry.isSymbolicLink()) walk(full)
      else if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) sources.push(full)
    }
  }
  walk(shellDir)
  for (const file of sources) {
    const content = readFileSync(file, 'utf8')
    const specifiers = [
      ...content.matchAll(/\bfrom\s+['"](\.[^'"]+)['"]/g),
      ...content.matchAll(/\bimport\s*\(\s*['"](\.[^'"]+)['"]/g),
    ].map((match) => match[1])
    for (const spec of new Set(specifiers)) {
      const base = resolve(dirname(file), spec)
      const target = existsSync(base) ? base
        : existsSync(`${base}.js`) ? `${base}.js`
        : existsSync(`${base}.mjs`) ? `${base}.mjs`
        : undefined
      if (target === undefined) fail(`staged shell import does not resolve: ${spec} (imported from ${file})`)
    }
  }
}

/** Every file under the source dir must exist in staging: fails the build if runtime files ever regress to a cherry-picked list. */
function assertStagedDirMatches(fromDir, toDir) {
  for (const entry of readdirSync(fromDir, { withFileTypes: true })) {
    const to = join(toDir, entry.name)
    if (entry.isDirectory() && !entry.isSymbolicLink()) assertStagedDirMatches(join(fromDir, entry.name), to)
    else if (!existsSync(to)) fail(`staging dropped desktop runtime file: ${to}`)
  }
}

function landlockBinaries(dir) {
  const found = []
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (!entry.name.endsWith('.md') && !entry.name.endsWith('.json')) found.push(full)
    }
  }
  walk(dir)
  return found
}
const srcToDest = new Map()

/**
 * True when a real path lives in a first-party source tree whose staged
 * copies must share the single top-level module instances: `packages/`,
 * `apps/`, or `vendor/`. pnpm addresses workspace sources through symlinks
 * but staging dereferences them into real directories, so a second real
 * copy under another package's `node_modules` would load duplicate module
 * instances — distinct class identities, distinct symbols — and cross-copy
 * reads (like the tool scheduler symbol) fail. Nested `@greeneek` scopes
 * under workspace trees are therefore skipped during staging and resolve
 * by walk-up to the one top-level copy.
 * @param realPath - resolved filesystem path.
 * @returns true for workspace source trees.
 */
export function isWorkspaceTree(realPath) {
  return pathContainsSegment(realPath, 'packages')
    || pathContainsSegment(realPath, 'apps')
    || pathContainsSegment(realPath, 'vendor')
}

function copyPrunedModules(src, dest, rootDev, visited, isWorkspacePkg, hoistDest) {
  let srcReal
  try {
    srcReal = realpathSync(src)
  } catch {
    return
  }
  const srcIsStagingSymlink = lstatSync(src).isSymbolicLink()
  const alreadyVisited = visited.has(srcReal)
  if (alreadyVisited && !srcIsStagingSymlink) return
  visited.add(srcReal)
  mkdirSync(dest, { recursive: true })
  try {
    for (const entry of readdirSync(src, { withFileTypes: true })) {
      const from = join(src, entry.name)
      const to = join(dest, entry.name)
      try {
        if (!shouldCopyModule(entry, rootDev)) continue
        if (entry.isSymbolicLink()) {
          let targetIsDir = false
          try {
            targetIsDir = statSync(from).isDirectory()
          } catch {
            continue
          }
          if (!targetIsDir) {
            copySymlink(from, to)
            continue
          }
          const targetReal = realpathSync(from)
          srcToDest.set(srcReal, to)
          if (alreadyVisited) {
            const stagingTarget = srcToDest.get(targetReal)
            if (stagingTarget) {
              const rel = relative(dirname(to), stagingTarget)
              try { symlinkSync(rel, to) } catch {}
            }
            continue
          }
          mkdirSync(to, { recursive: true })
          const nestedIsWorkspace = isWorkspaceTree(targetReal) || pathContainsSegment(targetReal, 'node_modules/.pnpm')
          copyPrunedModules(from, to, rootDev, visited, nestedIsWorkspace, hoistDest)
          if (nestedIsWorkspace && entry.name.startsWith('@') === false) {
            const wsPkgTarget = join(hoistDest, 'node_modules', '@greeneek', entry.name)
            mkdirSync(wsPkgTarget, { recursive: true })
            copyDirRecursive(from, wsPkgTarget, new Set(), true)
          }
          const rel = readlinkSync(from)
          const norm = rel.startsWith('/') ? rel : join(dirname(to), rel)
          try { symlinkSync(norm, to) } catch {}
          continue
        }
        if (entry.isDirectory()) {
          if (isWorkspacePkg && entry.name === 'node_modules') {
            for (const inner of readdirSync(from, { withFileTypes: true })) {
              const innerFrom = join(from, inner.name)
              const innerTo = join(to, inner.name)
              try {
                // Nested `@greeneek` scopes stay empty by design: every
                // workspace dependency is hoisted to the staging top level
                // (plus the closure pass below), so nested copies would only
                // duplicate bytes and stall NTFS checkouts. Resolution walks
                // up to the top level; the single lockstep version makes
                // flat hoisting sound.
                if (inner.name === '@greeneek') continue
                if (!shouldCopyModule(inner, rootDev)) continue
                if (inner.isSymbolicLink()) {
                  let targetIsDir = false
                  try {
                    targetIsDir = statSync(innerFrom).isDirectory()
                  } catch {
                    continue
                  }
                  if (!targetIsDir) {
                    copySymlink(innerFrom, innerTo)
                    continue
                  }
                  const innerTargetReal = realpathSync(innerFrom)
                  srcToDest.set(innerTargetReal, innerTo)
                  if (alreadyVisited) {
                    const stagingTarget = srcToDest.get(innerTargetReal)
                    if (stagingTarget) {
                      const rel = relative(dirname(innerTo), stagingTarget)
                      try { symlinkSync(rel, innerTo) } catch {}
                    }
                    continue
                  }
                  const isExternalPkg = pathContainsSegment(innerTargetReal, 'node_modules/.pnpm')
                  if (isExternalPkg) {
                    const hoistedTo = join(hoistDest, inner.name)
                    mkdirSync(hoistedTo, { recursive: true })
                    srcToDest.set(innerTargetReal, hoistedTo)
                    copyPrunedModules(innerFrom, hoistedTo, rootDev, visited, true, hoistDest)
                    const wsRoot = resolve(innerTo, '..', '..', '..', '..')
                    const wsTarget = join(wsRoot, inner.name)
                    mkdirSync(wsTarget, { recursive: true })
                    copyDirRecursive(innerFrom, wsTarget, new Set(), true)
                  } else {
                    mkdirSync(innerTo, { recursive: true })
                    const nestedIsWorkspace = isWorkspaceTree(innerTargetReal)
                    copyPrunedModules(innerFrom, innerTo, rootDev, visited, nestedIsWorkspace, hoistDest)
                    const rel = readlinkSync(innerFrom)
                    const norm = rel.startsWith('/') ? rel : join(dirname(innerTo), rel)
                    try { symlinkSync(norm, innerTo) } catch {}
                    const wsPkgTarget = join(hoistDest, 'node_modules', '@greeneek', inner.name)
                    mkdirSync(wsPkgTarget, { recursive: true })
                    copyDirRecursive(innerFrom, wsPkgTarget, new Set(), true)
                  }
                  continue
                }
                if (inner.isDirectory()) {
                  mkdirSync(innerTo, { recursive: true })
                  copyPrunedModules(innerFrom, innerTo, rootDev, visited, true, hoistDest)
                } else {
                  copyFileSync(innerFrom, innerTo)
                }
              } catch (e) {
                if (e.code !== 'ENOENT') throw e
              }
            }
            continue
          }
          copyPrunedModules(from, to, rootDev, visited, isWorkspacePkg, hoistDest)
        } else {
          copyFileSync(from, to)
        }
      } catch (e) {
        if (e.code !== 'ENOENT') throw e
      }
    }
  } finally {
    visited.delete(srcReal)
  }
}

function shouldCopyModule(entry, rootDev) {
  if (rootDev.has(entry.name)) return false
  if (entry.name === '.bin' || entry.name === '.pnpm') return false
  if (entry.name.startsWith('@')) return true
  if (entry.name === 'node_modules') return true
  if (entry.isDirectory()) return true
  return true
}

/**
 * Copy a directory tree, dereferencing every symlink so the destination holds
 * real files. `skipNodeModules` keeps a hoisted workspace or external package
 * from embedding its own dependency tree: the staging top level already carries
 * every dependency, and following one package's `node_modules` links there
 * expands the whole workspace graph under each package.
 * @param src - directory to copy.
 * @param dest - destination directory.
 * @param ancestors - real paths on the current descent, used to break cycles.
 * @param skipNodeModules - omit any `node_modules` entry from the copy.
 */
/** Whether a staged path is a test/fixture artifact that must not ship. */
export function isDevOnlyPath(relative) {
  const posix = relative.split(sep).join('/')
  return /(^|\/)(tests?|__tests__|__fixtures__|fixtures|coverage)(\/|$)/.test(posix)
    || /\.(spec|test)\.(ts|tsx|js|mjs|cjs|jsx)$/.test(posix)
    || posix.endsWith('.tsbuildinfo')
    || posix.endsWith('.map')
}

/** Remove dev-only files from a staged app tree in place. */
export function pruneDevOnlyFiles(root) {
  let removed = 0
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (isDevOnlyPath(relative(root, full))) {
          rmSync(full, { recursive: true, force: true })
          removed += 1
          continue
        }
        walk(full)
      } else if (isDevOnlyPath(relative(root, full))) {
        rmSync(full, { force: true })
        removed += 1
      }
    }
  }
  walk(root)
  return removed
}

export function copyDirRecursive(src, dest, ancestors = new Set(), skipNodeModules = false) {
  let real
  try {
    real = realpathSync(src)
  } catch {
    return
  }
  // A workspace graph links back to directories already on this descent. The
  // guard is what makes that graph terminate even when node_modules is kept.
  if (ancestors.has(real)) return
  ancestors.add(real)
  try {
    mkdirSync(dest, { recursive: true })
    for (const entry of readdirSync(src, { withFileTypes: true })) {
      if (skipNodeModules && entry.name === 'node_modules') continue
      const from = join(src, entry.name)
      const to = join(dest, entry.name)
      try {
        if (entry.isSymbolicLink()) {
          let absTarget
          try {
            absTarget = realpathSync(from)
          } catch {
            continue
          }
          if (statSync(absTarget).isDirectory()) {
            copyDirRecursive(absTarget, to, ancestors, skipNodeModules)
          } else {
            copyFileSync(absTarget, to)
          }
        } else if (entry.isDirectory()) {
          copyDirRecursive(from, to, ancestors, skipNodeModules)
        } else {
          copyFileSync(from, to)
        }
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
    }
  } finally {
    ancestors.delete(real)
  }
}

/** Remove a symlink or junction itself, never the tree it points at. */
function removeLink(full) {
  try {
    unlinkSync(full)
    return
  } catch {
    // Directory junctions on Windows reject unlink; rmdir removes the link.
  }
  try {
    rmdirSync(full)
    return
  } catch {
    rmSync(full, { force: true })
  }
}

/** Whether an entry is a link, including a Windows directory junction Dirent may report as a plain directory. */
function isLinkEntry(entry, full) {
  if (entry.isSymbolicLink()) return true
  if (!entry.isDirectory()) return false
  try {
    return lstatSync(full).isSymbolicLink()
  } catch {
    return false
  }
}

/**
 * Replace every staged link whose target escapes the staging root with a real
 * copy, and rewrite absolute in-root links to relative ones so the tree still
 * works after the app is installed elsewhere. Dangling links are removed: they
 * cannot resolve on any machine, and they are the residue of a pruned tree.
 * @param root - staging root to rewrite in place.
 * @returns how many links were rewritten or removed.
 */
export function dereferenceEscapingSymlinks(root) {
  let changed = 0
  const walk = (dir) => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      if (isLinkEntry(entry, full)) {
        let target
        try {
          target = readlinkSync(full)
        } catch {
          continue
        }
        let real
        try {
          real = realpathSync(full)
        } catch {
          removeLink(full)
          changed++
          console.log(`stage: removed dangling link ${relative(root, full)}`)
          continue
        }
        if (!isPathInside(root, real)) {
          removeLink(full)
          if (statSync(real).isDirectory()) {
            // The dependency tree is hoisted separately; copying it here would
            // re-expand the workspace graph under this one link.
            copyDirRecursive(real, full, new Set(), true)
            walk(full)
          } else {
            copyFileSync(real, full)
          }
          changed++
          console.log(`stage: materialized escaping link ${relative(root, full)} -> ${real}`)
          continue
        }
        if (isAbsolute(target)) {
          const isDirectory = statSync(real).isDirectory()
          const relativeTarget = relative(dirname(full), real)
          removeLink(full)
          try {
            symlinkSync(relativeTarget, full, isDirectory ? 'dir' : 'file')
            console.log(`stage: rewrote absolute link ${relative(root, full)} -> ${relativeTarget}`)
          } catch {
            if (isDirectory) {
              copyDirRecursive(real, full, new Set(), true)
              walk(full)
            } else {
              copyFileSync(real, full)
            }
            console.log(`stage: materialized absolute link ${relative(root, full)}`)
          }
          changed++
        }
        continue
      }
      if (entry.isDirectory()) walk(full)
    }
  }
  walk(root)
  return changed
}

/**
 * Fail unless every link in the staged tree resolves to a real path inside it
 * and is expressible relative to its own directory. This is the last line of
 * defence before electron-builder turns the tree into an artifact.
 * @param root - staging root to inspect.
 * @returns true when the tree is self-contained.
 * @throws when a link escapes, dangles, or keeps an absolute target.
 */
export function assertSelfContainedStaging(root) {
  const problems = []
  const walk = (dir) => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      const rel = relative(root, full)
      if (isLinkEntry(entry, full)) {
        let target
        try {
          target = readlinkSync(full)
        } catch {
          problems.push(`${rel} (unreadable link)`)
          continue
        }
        let real
        try {
          real = realpathSync(full)
        } catch {
          problems.push(`${rel} -> ${target} (dangling)`)
          continue
        }
        if (!isPathInside(root, real)) problems.push(`${rel} -> ${real} (escapes staging)`)
        else if (isAbsolute(target)) problems.push(`${rel} -> ${target} (absolute target)`)
        continue
      }
      if (entry.isDirectory()) walk(full)
    }
  }
  walk(root)
  if (problems.length > 0) {
    const shown = problems.slice(0, 20).join('\n')
    const more = problems.length > 20 ? `\n… ${problems.length - 20} more` : ''
    throw new Error(`staging is not self-contained (${problems.length} links):\n${shown}${more}`)
  }
  return true
}

/**
 * Fail when a staged package declares a hard external dependency that Node
 * cannot resolve from that package inside staging. Optional and peer-only
 * edges are deliberately excluded: they are allowed to be absent when the
 * platform or the consumer does not install them.
 * @param root - staging root to inspect.
 * @returns true when every hard external edge resolves.
 * @throws naming each importer and missing dependency.
 */
export function assertRequiredExternalDeps(root) {
  const problems = []
  for (const { dir, manifest, symlinked } of collectAllStagedManifests(root)) {
    if (symlinked) continue
    for (const dep of Object.keys(manifest.dependencies ?? {})) {
      if (dep.startsWith('@greeneek/') || dep.startsWith('node:') || BUILTIN_DEP_NAMES.has(dep)) continue
      if (!resolvesInStaging(root, dir, dep)) {
        problems.push(`${manifest.name ?? relative(root, dir)} requires ${dep}`)
      }
    }
  }
  if (problems.length > 0) {
    const shown = problems.slice(0, 20).join('\n')
    const more = problems.length > 20 ? `\n… ${problems.length - 20} more` : ''
    throw new Error(`staging dropped required external dependencies (${problems.length}):\n${shown}${more}`)
  }
  return true
}

function workspaceSourceIndex(repoRoot) {
  const index = new Map()
  const candidateDirs = []
  for (const group of ['packages', 'apps', 'vendor', 'native']) {
    let entries
    try {
      entries = readdirSync(join(repoRoot, group), { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'node_modules') continue
      candidateDirs.push(join(repoRoot, group, entry.name))
    }
  }
  const packageDirs = []
  for (const dir of candidateDirs) {
    if (pathContainsSegment(dir, 'packages')) {
      let pkgs
      try {
        pkgs = readdirSync(dir, { withFileTypes: true })
      } catch {
        continue
      }
      for (const pkg of pkgs) {
        if (pkg.isDirectory() && !pkg.name.startsWith('.') && pkg.name !== 'node_modules') {
          packageDirs.push(join(dir, pkg.name))
        }
      }
    } else {
      packageDirs.push(dir)
      // Workspace roots that host their own packages dir (native builders).
      let nested
      try {
        nested = readdirSync(join(dir, 'packages'), { withFileTypes: true })
      } catch {
        continue
      }
      for (const pkg of nested) {
        if (pkg.isDirectory() && !pkg.name.startsWith('.') && pkg.name !== 'node_modules') {
          packageDirs.push(join(dir, 'packages', pkg.name))
        }
      }
    }
  }
  for (const dir of packageDirs) {
    let manifest
    try {
      manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    } catch {
      continue
    }
    if (typeof manifest.name === 'string' && !index.has(manifest.name)) index.set(manifest.name, dir)
  }
  return index
}

function readStagedManifest(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  } catch {
    return undefined
  }
}

function collectStagedWorkspacePackages(top) {
  const found = new Map()
  let scopes
  try {
    scopes = readdirSync(top, { withFileTypes: true })
  } catch {
    return found
  }
  const nested = []
  for (const entry of scopes) {
    const dir = join(top, entry.name)
    const manifest = readStagedManifest(dir)
    if (manifest?.name) {
      found.set(manifest.name, { dir, manifest })
      nested.push(join(dir, 'node_modules', '@greeneek'))
    }
  }
  for (const scope of nested) {
    let entries
    try {
      entries = readdirSync(scope, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const dir = join(scope, entry.name)
      const manifest = readStagedManifest(dir)
      if (manifest?.name && !found.has(manifest.name)) found.set(manifest.name, { dir, manifest })
    }
  }
  return found
}

/** Remove a staging entry left as an absolute symlink by the pruned copy: it would dangle on user machines, so the closure replaces it with a real copy. */
function replaceStagingSymlink(dest) {
  try {
    if (lstatSync(dest).isSymbolicLink()) rmSync(dest, { recursive: true, force: true })
  } catch {
    // Absent or unreadable: the caller re-checks existence.
  }
}

/** Node builtins need no staging: bare imports resolve to core, which shadows any same-named shim exactly as in the source workspace. */
const BUILTIN_DEP_NAMES = new Set(builtinModules.map((name) => name.replace(/^node:/, '')))

/** External (non-`@greeneek`, non-builtin) dependency names a staged manifest may import, mapped to whether any non-optional field declares them. Uninstalled optionals are another platform's build (koffi/landlock impls) and only warn. */
function externalDeps(manifest) {
  const required = new Set()
  const optionalOnly = new Set()
  const peerOnly = new Set()
  const hard = new Set(Object.keys(manifest.dependencies ?? {}))
  for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const dep of Object.keys(manifest[field] ?? {})) {
      if (dep.startsWith('@greeneek/') || dep.startsWith('node:') || BUILTIN_DEP_NAMES.has(dep)) continue
      if (field === 'optionalDependencies' && !required.has(dep)) optionalOnly.add(dep)
      else {
        required.add(dep)
        optionalOnly.delete(dep)
      }
    }
  }
  for (const dep of Object.keys(manifest.peerDependencies ?? {})) {
    if (dep.startsWith('@greeneek/') || dep.startsWith('node:') || BUILTIN_DEP_NAMES.has(dep)) continue
    if (!hard.has(dep)) peerOnly.add(dep)
  }
  return { required, optionalOnly, peerOnly }
}

/** Whether Node's walk-up from `importerDir` finds `depName` as a real package inside staging. A link that resolves back into the checkout is not a hit: it disappears when the artifact is installed elsewhere. */
export function resolvesInStaging(staging, importerDir, depName) {
  const parts = depName.split('/')
  let dir = importerDir
  for (;;) {
    // Node does not append `node_modules` when the ancestor already is one:
    // from `.../node_modules` it looks for `.../node_modules/<dep>` directly.
    // Without this branch a package is invisible to its siblings in the same
    // hoisted `node_modules`, which is how staging lost the OTel transformer.
    const modules = basename(dir) === 'node_modules' ? dir : join(dir, 'node_modules')
    const manifest = join(modules, ...parts, 'package.json')
    if (existsSync(manifest)) {
      try {
        if (isPathInside(staging, realpathSync(manifest))) return true
      } catch {
        // Unreadable or dangling: keep walking; the assertion names it if nothing else resolves.
      }
    }
    if (dir === staging) return false
    const parent = dirname(dir)
    if (parent === dir || !isPathInside(staging, parent)) return false
    dir = parent
  }
}

/** First source directory resolving `depName` from any anchor (workspace layout, store included). */
function findExternalSourceDir(anchors, depName) {
  for (const anchor of anchors) {
    let searchPaths
    try {
      searchPaths = createRequire(anchor).resolve.paths(depName)
    } catch {
      continue
    }
    for (const searchPath of searchPaths ?? []) {
      const candidate = join(searchPath, ...depName.split('/'))
      if (existsSync(join(candidate, 'package.json'))) return candidate
    }
  }
  return undefined
}

/** Every staged manifest (workspace and external), top level plus one nesting level. Symlinked importers resolve through their source tree, so callers skip nesting under them. */
function collectAllStagedManifests(staging) {
  const found = []
  const topModules = join(staging, 'node_modules')
  const nestedScopes = []
  const visitScope = (scopeDir) => {
    let entries
    try {
      entries = readdirSync(scopeDir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const dir = join(scopeDir, entry.name)
      if (entry.name.startsWith('@')) {
        visitScope(dir)
        continue
      }
      const manifest = readStagedManifest(dir)
      if (manifest?.name !== undefined) {
        let symlinked = false
        try {
          symlinked = lstatSync(dir).isSymbolicLink()
        } catch {
          continue
        }
        found.push({ dir, manifest, symlinked })
        nestedScopes.push(join(dir, 'node_modules'))
      }
    }
  }
  visitScope(topModules)
  for (const scope of nestedScopes) visitScope(scope)
  return found
}

/**
 * Every store copy of `depName`, matched through the package manifest rather
 * than the directory name. pnpm shortens long names and appends a content
 * hash (`@opentelemetry+otlp-transfo_<hash>`), so a name prefix alone misses
 * exactly the packages with the longest names. Results are cached for the
 * process because each lookup walks the store root.
 * @param stores - `.pnpm` roots to search.
 * @param depName - package name to find.
 * @returns store copies with their directory, manifest version, and entry name.
 */
const storeEntryCache = new Map()
function storePackageEntries(stores, depName) {
  const key = `${stores.join('\0')}\0${depName}`
  const cached = storeEntryCache.get(key)
  if (cached !== undefined) return cached
  const parts = depName.split('/')
  const scopePrefix = depName.startsWith('@') ? `${parts[0]}+` : ''
  const found = []
  for (const store of stores) {
    let entries
    try {
      entries = readdirSync(store)
    } catch {
      continue
    }
    for (const entryName of entries) {
      if (scopePrefix !== '' && !entryName.startsWith(scopePrefix)) continue
      const dir = join(store, entryName, 'node_modules', ...parts)
      const manifestPath = join(dir, 'package.json')
      if (!existsSync(manifestPath)) continue
      let manifest
      try {
        manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      } catch {
        continue
      }
      if (manifest.name !== depName) continue
      let version = typeof manifest.version === 'string' ? manifest.version : undefined
      if (version === undefined) {
        const escaped = depName.replace(/\//g, '+')
        const at = entryName.indexOf('@', escaped.length)
        if (at > 0) version = entryName.slice(at + 1).split('_')[0]
      }
      found.push({ dir, version, entryName })
    }
  }
  storeEntryCache.set(key, found)
  return found
}

/** Exact store copy of an installed external, preferring the unsuffixed directory. */
function storeDirFor(stores, depName, version) {
  const entries = storePackageEntries(stores, depName)
  const exactName = `${depName.replace(/\//g, '+')}@${version}`
  const hit = entries.find((entry) => entry.entryName === exactName) ?? entries.find((entry) => entry.version === version)
  if (hit === undefined) return undefined
  if (hit.entryName !== exactName) console.log(`stage: store fallback ${depName}@${version} → ${hit.entryName}`)
  return hit.dir
}

/** All store copies of `depName` grouped by version core (peer-suffixed and hashed variants grouped; unsuffixed preferred). */
function storeVersionDirs(stores, depName) {
  const versions = new Map()
  for (const { dir, version, entryName } of storePackageEntries(stores, depName)) {
    if (version === undefined) continue
    if (!versions.has(version) || !entryName.includes('_')) versions.set(version, dir)
  }
  return versions
}

/** Whether a store `version` satisfies an importer's `wanted` range. Exact pins, carets, and tildes only; anything else resolves to nothing so the caller still fails loud. */
function satisfiesWanted(version, wanted) {
  const parts = version.split('.').map(Number)
  if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n))) return false
  const range = wanted.trim()
  const atLeast = (base) => parts[0] > base[0] || (parts[0] === base[0] && (parts[1] > base[1] || (parts[1] === base[1] && parts[2] >= base[2])))
  const below = (cap) => parts[0] < cap[0] || (parts[0] === cap[0] && (parts[1] < cap[1] || (parts[1] === cap[1] && parts[2] < cap[2])))
  const parse = (text) => {
    const nums = text.split('.').map(Number)
    return nums.length === 3 && nums.every((n) => Number.isInteger(n)) ? nums : undefined
  }
  if (range.startsWith('^')) {
    const base = parse(range.slice(1))
    if (base === undefined) return false
    const cap = base[0] === 0 ? (base[1] === 0 ? [0, 0, base[2] + 1] : [0, base[1] + 1, 0]) : [base[0] + 1, 0, 0]
    return atLeast(base) && below(cap)
  }
  if (range.startsWith('~')) {
    const base = parse(range.slice(1))
    if (base === undefined) return false
    return atLeast(base) && below([base[0], base[1] + 1, 0])
  }
  const exact = parse(range)
  return exact !== undefined && parts[0] === exact[0] && parts[1] === exact[1] && parts[2] === exact[2]
}

/** Direct store copy of `depName` when the store carries exactly one version of it. */
function soleStoreSource(stores, depName) {
  const versions = storeVersionDirs(stores, depName)
  return versions.size === 1 ? [...versions.values()][0] : undefined
}

/** Direct store copy of `depName` at the importer's `wanted` version. pnpm on Windows sometimes leaves a store entry unlinkable from every anchor (its tree shows link warnings at install); the store copy is then the same bytes other platforms resolve. Anything but a single unambiguous match stays unresolved so the caller still fails loud. */
function rangedStoreSource(stores, depName, wanted) {
  const versions = storeVersionDirs(stores, depName)
  if (versions.size === 1) return [...versions.values()][0]
  if (typeof wanted !== 'string') return undefined
  const hits = [...versions].filter(([version]) => satisfiesWanted(version, wanted))
  return hits.length === 1 ? hits[0][1] : undefined
}

/** Whether any workspace store carries `depName` at any version: absent everywhere means an unmet peer the source tree itself cannot resolve. */
function installedInStores(stores, depName) {
  return storePackageEntries(stores, depName).length > 0
}

function materializeExternalClosure(staging, repoRoot, workspaceIndex) {
  const skippedOptionals = new Set()
  const skippedUnmetPeers = new Set()
  // Loop-invariant inputs stay in the closure so the per-importer helper keeps three parameters.
  const sourceAnchorsFor = (stagedDir, manifestName, manifestVersion) => {
    const anchors = []
    if (manifestName?.startsWith('@greeneek/') === true) {
      const wsSource = workspaceIndex.get(manifestName)
      if (wsSource !== undefined) anchors.push(join(wsSource, 'package.json'))
    }
    const rel = relative(join(staging, 'node_modules'), stagedDir)
    if (rel !== '' && !rel.startsWith('..')) {
      for (const base of [join(repoRoot, 'apps', 'desktop', 'node_modules'), join(repoRoot, 'node_modules')]) {
        const mapped = join(base, rel)
        if (existsSync(join(mapped, 'package.json'))) {
          anchors.push(join(mapped, 'package.json'))
          try {
            anchors.push(join(realpathSync(mapped), 'package.json'))
          } catch {
            // Non-resolvable link target: the literal anchor already covers it.
          }
          break
        }
      }
    }
    if (manifestName !== undefined && manifestVersion !== undefined && !manifestName.startsWith('@greeneek/')) {
      const stores = [join(repoRoot, 'apps', 'desktop', 'node_modules', '.pnpm'), join(repoRoot, 'node_modules', '.pnpm')]
      const stored = storeDirFor(stores, manifestName, manifestVersion)
      if (stored !== undefined) anchors.push(join(stored, 'package.json'))
    }
    anchors.push(join(repoRoot, 'package.json'), join(repoRoot, 'apps', 'desktop', 'package.json'))
    return anchors
  }
  const stores = [join(repoRoot, 'apps', 'desktop', 'node_modules', '.pnpm'), join(repoRoot, 'node_modules', '.pnpm')]
  for (let round = 0; round < 50; round++) {
    const importers = collectAllStagedManifests(staging)
    let progressed = false
    for (const { dir, manifest, symlinked } of importers) {
      if (symlinked) continue
      const anchors = sourceAnchorsFor(dir, manifest.name, manifest.version)
      const { required, optionalOnly, peerOnly } = externalDeps(manifest)
      for (const dep of new Set([...required, ...optionalOnly])) {
        if (resolvesInStaging(staging, dir, dep)) continue
        let source = findExternalSourceDir(anchors, dep)
        if (source === undefined) {
          if (!required.has(dep)) {
            if (!skippedOptionals.has(dep)) {
              skippedOptionals.add(dep)
              console.log(`stage: skipping uninstallable optional ${dep} (required by ${manifest.name ?? dir})`)
            }
            continue
          }
          // Unmet peers resolve to nothing in the source tree either; warn once and mirror that behavior.
          if (!installedInStores(stores, dep)) {
            if (!skippedUnmetPeers.has(dep)) {
              skippedUnmetPeers.add(dep)
              console.log(`stage: skipping unmet peer ${dep} (required by ${manifest.name ?? dir})`)
            }
            continue
          }
          source = rangedStoreSource(stores, dep, manifest.dependencies?.[dep] ?? manifest.peerDependencies?.[dep] ?? manifest.optionalDependencies?.[dep])
          if (source === undefined) {
            // Peers are optional by contract: the source tree on this machine
            // does not resolve them either, so mirror that instead of dying.
            // The packaged smoke test still proves the service boots.
            if (peerOnly.has(dep)) {
              if (!skippedUnmetPeers.has(dep)) {
                skippedUnmetPeers.add(dep)
                console.log(`stage: skipping unresolvable peer ${dep} (required by ${manifest.name ?? dir})`)
              }
              continue
            }
            const wanted = manifest.dependencies?.[dep] ?? manifest.peerDependencies?.[dep] ?? manifest.optionalDependencies?.[dep] ?? 'unknown'
            const inStore = [...storeVersionDirs(stores, dep).keys()].join(', ') || 'none'
            fail(`staging dropped external ${dep} (required by ${manifest.name ?? dir}, wanted ${wanted}, store versions: ${inStore}) and it is not resolvable from the workspace`)
          }
          console.log(`stage: closure materialized external ${dep} from the store direct (unlinkable from every anchor)`)
        }
        const sourceManifest = readStagedManifest(source)
        const topDest = join(staging, 'node_modules', ...dep.split('/'))
        replaceStagingSymlink(topDest)
        const topManifest = readStagedManifest(topDest)
        const dest = topManifest !== undefined && topManifest.version !== sourceManifest?.version
          ? join(dir, 'node_modules', ...dep.split('/'))
          : topDest
        if (existsSync(join(dest, 'package.json'))) continue
        copyDirRecursive(source, dest, new Set(), true)
        console.log(`stage: closure materialized external ${dep}@${sourceManifest?.version ?? '?'} (required by ${manifest.name ?? dir})`)
        progressed = true
      }
    }
    if (!progressed) {
      console.log('stage: external closure complete')
      return
    }
  }
  fail('external closure did not converge after 50 rounds')
}

function materializeWorkspaceClosure(staging, workspaceIndex, rootDev) {
  const top = join(staging, 'node_modules', '@greeneek')
  const destFor = (dep) => join(staging, 'node_modules', ...dep.split('/'))
  const skippedOptionals = new Set()
  for (let round = 0; round < 50; round++) {
    const staged = collectStagedWorkspacePackages(top)
    const missing = new Map()
    for (const [name, { manifest }] of staged) {
      const required = new Set()
      const optionalOnly = new Set()
      for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
        for (const dep of Object.keys(manifest[field] ?? {})) {
          if (!dep.startsWith('@greeneek/') || dep === name || staged.has(dep)) continue
          if (existsSync(join(destFor(dep), 'package.json'))) continue
          if (field === 'optionalDependencies' && !required.has(dep)) optionalOnly.add(dep)
          else {
            required.add(dep)
            optionalOnly.delete(dep)
          }
        }
      }
      for (const dep of required) if (!missing.has(dep)) missing.set(dep, { importer: name, required: true })
      for (const dep of optionalOnly) {
        if (missing.has(dep) || existsSync(join(destFor(dep), 'package.json'))) continue
        // Uninstallable optionals (another platform's native build) never join the map, so the fixpoint still converges.
        if (!workspaceIndex.has(dep)) {
          if (!skippedOptionals.has(dep)) {
            skippedOptionals.add(dep)
            console.log(`stage: skipping uninstallable optional ${dep} (required by ${name})`)
          }
          continue
        }
        missing.set(dep, { importer: name, required: false })
      }
    }
    if (missing.size === 0) {
      console.log(`stage: workspace closure complete (${staged.size} packages)`)
      return
    }
    for (const [dep, { importer }] of missing) {
      const source = workspaceIndex.get(dep)
      // Uninstallable optionals never reach this map (filtered above); anything left without a source is a real gap.
      if (!source) fail(`staging dropped ${dep} (required by ${importer}) and it is not a workspace package`)
      const dest = destFor(dep)
      replaceStagingSymlink(dest)
      if (!existsSync(join(dest, 'package.json'))) {
        // Same pruned machinery as the main copy: nested `@greeneek`
        // scopes are skipped (they resolve by walk-up to this top level)
        // while external deps ride along, so the copy stays bounded.
        copyPrunedModules(source, dest, rootDev, new Set(), true, staging)
        const copied = readStagedManifest(dest)
        if (!copied) fail(`staging dropped ${dep} (required by ${importer}): copy produced no manifest`)
        if (copied.main && !existsSync(join(dest, copied.main))) {
          fail(`staged ${dep} is missing its built entry ${copied.main} (run \`pnpm run build\` before staging)`)
        }
        console.log(`stage: closure materialized ${dep} (required by ${importer})`)
      }
    }
  }
  fail('workspace closure did not converge after 50 rounds')
}

function copyLicense(packageDir, staging) {
  let entries = []
  try {
    entries = readdirSync(packageDir)
  } catch {
    return
  }
  const license = entries.find((name) => /^LICENSE/i.test(name))
  if (!license) return
  copyFileSync(join(packageDir, license), join(staging, 'third-party-licenses', `${basename(packageDir)}-${license}`))
}

function renderBuilderConfig(staging) {
  const template = readFileSync(join(packageDir, 'electron-builder.template.yml'), 'utf8')
  const manifest = JSON.parse(readFileSync(join(staging, 'package.json'), 'utf8'))
  const rendered = template.replaceAll('__DESKTOP_VERSION__', manifest.version)
  writeFileSync(join(staging, 'electron-builder.yml'), rendered, 'utf8')
}

function stageKoffiBinary(staging, repoRoot, platform, arch) {
  const archMap = { x64: 'x64', arm64: 'arm64', arm: 'arm', ia32: 'ia32' }
  const koffiArch = archMap[arch] ?? arch
  const pkgName = `@koromix/koffi-${platform}-${koffiArch}`
  const pkgPrefix = `${pkgName.replace('/', '+')}@`
  const pnpmDir = join(repoRoot, 'node_modules', '.pnpm')
  let matched
  try {
    matched = readdirSync(pnpmDir).find((name) => name.startsWith(pkgPrefix))
  } catch {
    return
  }
  if (matched === undefined) return
  const sourceDir = join(pnpmDir, matched, 'node_modules', pkgName)
  if (!existsSync(sourceDir)) return
  const entries = readdirSync(sourceDir)
  const triplet = entries.find((name) => statSync(join(sourceDir, name)).isDirectory())
  if (triplet === undefined) return
  const tripletDir = join(sourceDir, triplet)
  const binary = readdirSync(tripletDir).find((name) => statSync(join(tripletDir, name)).isFile() && name.endsWith('.node'))
  if (binary === undefined) return
  const destDir = join(staging, 'node_modules', 'koffi', 'build', 'koffi', triplet)
  mkdirSync(destDir, { recursive: true })
  copyFileSync(join(tripletDir, binary), join(destDir, binary))
  console.log(`stage: koffi native binary ${triplet}/${binary}`)
}

function copySymlink(from, to) {
  let target
  try {
    target = readlinkSync(from)
  } catch {
    return
  }
  if (!target.startsWith('/')) {
    target = join(dirname(from), target)
  }
  try {
    accessSync(target)
  } catch {
    return
  }
  try {
    symlinkSync(target, to)
  } catch {
    copyFileSync(from, to)
  }
}

const isMainModule = process.argv[1] !== undefined
  && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMainModule) main()

export {
  externalDeps,
  pathContainsSegment,
  rangedStoreSource,
  satisfiesWanted,
  soleStoreSource,
  staging,
}
