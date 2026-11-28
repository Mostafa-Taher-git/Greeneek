/** Installed-bundle smoke helpers: install paths, bin discovery, smoke registry. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { binEntries, installedPackagePath, PACKAGE_BIN_SMOKE_PACKAGES, resolveBinSmoke } from './publish-npm-baseline.ts'

describe('installed bundle smoke helpers', () => {
  it('places scoped packages under node_modules', () => {
    expect(installedPackagePath('/consumer', '@greeneek/gnk')).toBe(resolve('/consumer', 'node_modules/@greeneek/gnk'))
    expect(installedPackagePath('/consumer', '@greeneek/cordis')).toBe(resolve('/consumer', 'node_modules/@greeneek/cordis'))
  })

  it('reads the gnk object bin form', () => {
    expect(binEntries('@greeneek/gnk', { bin: { gnk: 'lib/bin.js' } })).toEqual([
      { name: 'gnk', entry: 'lib/bin.js' },
    ])
  })

  it('reads the cordis string bin form with the unscoped name', () => {
    expect(binEntries('@greeneek/cordis', { bin: 'bin.js' })).toEqual([
      { name: 'cordis', entry: 'bin.js' },
    ])
  })

  it('returns no bins for libraries and non-object manifests', () => {
    expect(binEntries('@greeneek/gnk-tools', {})).toEqual([])
    expect(binEntries('@greeneek/gnk-tools', null)).toEqual([])
    expect(binEntries('@greeneek/gnk-tools', 'nope')).toEqual([])
  })

  it('registers a smoke for every published bin package', () => {
    expect([...PACKAGE_BIN_SMOKE_PACKAGES].sort()).toEqual(['@greeneek/cordis', '@greeneek/gnk'])
    expect(resolveBinSmoke('@greeneek/gnk')).toBe('gnk')
    expect(resolveBinSmoke('@greeneek/cordis')).toBe('cordis')
  })

  it('fails loud on a bin package without a registered smoke', () => {
    expect(() => { resolveBinSmoke('@greeneek/new-tool') }).toThrow(/no package-owned smoke/)
  })
})

describe('baseline pack filters', () => {
  it('excludes trees outside the published family from the recursive pack', () => {
    const source = readFileSync(new URL('./publish-npm-baseline.ts', import.meta.url), 'utf8')
    const recursive = source.indexOf("'--recursive'")
    expect(recursive).toBeGreaterThan(0)
    const pack = source.slice(recursive - 900, recursive + 80)
    // The immutable bundle rejects tarballs outside the published family, so
    // deployment roots and experimental prototypes must never be packed.
    for (const filter of ['!./apps/desktop', '!./apps/landing', '!./packages/experimental/**']) {
      expect(pack).toContain(`'${filter}'`)
    }
  })

  it('resolves credential-free smoke dependencies from public npm, not the publication registry', () => {
    const source = readFileSync(new URL('./publish-npm-baseline.ts', import.meta.url), 'utf8')
    expect(source).toContain("const PACK_TEST_REGISTRY = 'https://registry.npmjs.org'")
    const install = source.slice(source.indexOf('publish-npm-baseline: installing'), source.indexOf('publish-npm-baseline: installing') + 700)
    expect(install).toContain("this.runner.run('pnpm', [")
    expect(source).toContain("resolve(consumerRoot, 'pnpm-workspace.yaml')")
    expect(source).toContain('externalInternalNames')
    expect(source).toContain("mkdtempSync(join(tmpdir(), 'gnk-baseline-stubs-'))")
    expect(install).toContain('`--registry=${PACK_TEST_REGISTRY}`')
    expect(install).not.toContain('`--registry=${this.bundle.manifest.registry}`')
    // The protected publish path must still use the manifest's registry.
    expect(source).toContain('`--registry=${this.bundle.manifest.registry}`')
  })
})
