/** Staging must hand electron-builder a hook that resolves inside --project. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { isDevOnlyPath } from '../scripts/stage.mjs'

const packageDir = fileURLToPath(new URL('..', import.meta.url))

describe('desktop electron-builder staging', () => {
  it('excludes tests and dev-only artifacts from the packaged tree', () => {
    expect(isDevOnlyPath('tests/stage.spec.ts')).toBe(true)
    expect(isDevOnlyPath('node_modules/@greeneek/gnk/tests/cli.spec.ts')).toBe(true)
    expect(isDevOnlyPath('src/updater.js')).toBe(false)
    expect(isDevOnlyPath('node_modules/@greeneek/gnk/lib/bin.js')).toBe(false)
  })

  it('resolves the afterPack hook inside the staged project root', () => {
    const template = readFileSync(join(packageDir, 'electron-builder.template.yml'), 'utf8')
    const hook = /^afterPack:\s*(\S+)/m.exec(template)?.[1]
    expect(hook).toBeDefined()
    // app-builder-lib resolves relative hooks from the invoking CWD, which is
    // apps/desktop for both dist scripts, and rejects paths outside --project.
    const resolved = resolve(packageDir, hook ?? '')
    const stagedRoot = join(packageDir, '.staging', 'app')
    expect(relative(stagedRoot, resolved).startsWith('..')).toBe(false)
  })

  it('replaces a builder-shipped node_modules with the staged closure', async () => {
    const root = mkdtempSync(join(tmpdir(), 'gnk-after-pack-'))
    try {
      const appOutDir = join(root, 'out', 'dist', 'linux-unpacked')
      // The hook derives staging as two levels above appOutDir.
      const stagedModules = join(root, 'out', 'node_modules')
      const app = join(appOutDir, 'resources', 'app')
      const shippedModules = join(app, 'node_modules')
      mkdirSync(stagedModules, { recursive: true })
      mkdirSync(shippedModules, { recursive: true })
      writeFileSync(join(stagedModules, 'verified.js'), 'staged')
      writeFileSync(join(shippedModules, 'builder.js'), 'builder')

      const hook = createRequire(import.meta.url)(join(packageDir, 'config', 'after-pack.cjs')) as {
        default: (context: { appOutDir: string }) => Promise<void>
      }
      await hook.default({ appOutDir })

      expect(existsSync(join(app, 'node_modules', 'builder.js'))).toBe(false)
      expect(readFileSync(join(app, 'node_modules', 'verified.js'), 'utf8')).toBe('staged')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
