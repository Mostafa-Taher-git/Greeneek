/** Staging must hand electron-builder a hook that resolves inside --project. */
import { readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const packageDir = fileURLToPath(new URL('..', import.meta.url))

describe('desktop electron-builder staging', () => {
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
})
