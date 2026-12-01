/** Pins for the Dependabot configuration that keeps lockstep families together. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as yaml from 'js-yaml'

const root = resolve(import.meta.dirname, '..')
const source = readFileSync(resolve(root, '.github/dependabot.yml'), 'utf8')
const config = yaml.load(source) as {
  version: number
  updates: readonly Record<string, unknown>[]
}

describe('Dependabot configuration', () => {

  it('declares version 2 and validates as an object with updates', () => {
    expect(config.version).toBe(2)
    expect(Array.isArray(config.updates)).toBe(true)
    expect(config.updates.length).toBeGreaterThan(0)
  })

  it('keeps npm and uv ecosystems with explicit schedules', () => {
    const ecosystems = config.updates.map(entry => entry['package-ecosystem'])
    expect(ecosystems).toContain('npm')
    expect(ecosystems).toContain('uv')
    for (const entry of config.updates) {
      expect(entry.schedule).toMatchObject({ interval: 'cron' })
      expect(entry.labels).toContain('dependencies')
      expect(entry.labels).toContain('build')
    }
  })

  it('groups the lockstep dependency families', () => {
    const npm = config.updates.find(entry => entry['package-ecosystem'] === 'npm')
    if (npm === undefined) throw new TypeError('npm ecosystem is missing')
    const groups = npm.groups as Record<string, { patterns: readonly string[] }>
    for (const family of ['lexical', 'tailwind', 'opentelemetry', 'vite', 'electron', 'pi-ai']) {
      expect(groups[family]?.patterns?.length, family).toBeGreaterThan(0)
    }
  })

  it('never asks Dependabot to update vendored sources', () => {
    expect(source).toContain('"vendor/**"')
  })

  it('gives every ignored family its own reason and revisit date', () => {
    const lines = source.split('\n')
    const ignore = ignoreEntries()
    expect(ignore.length, 'at least one ignored family is expected').toBeGreaterThan(0)
    for (const entry of ignore) {
      const name = String(entry['dependency-name'])
      const index = lines.findIndex(line => line.trim() === `- dependency-name: "${name}"`)
      expect(index, `dependency entry for ${name}`).toBeGreaterThanOrEqual(0)
      const block = commentBlockBefore(lines, index)
      expect(block, `${name} must have a reason comment`).toMatch(/Reason:/)
      const revisit = /Revisit by (\d{4}-\d\d-\d\d)/.exec(block)
      if (revisit === null) throw new Error(`${name} must have a Revisit by YYYY-MM-DD date`)
      // Passing the date is a reminder, not a CI failure: the scheduled
      // dependabot-revisit workflow opens an issue weekly until the date is
      // updated. Tests must not fail on every branch after a calendar date.
      expect(/^\d{4}-\d\d-\d\d$/.test(revisit[1] ?? '')).toBe(true)
    }
    expect(source).toMatch(/#platform/)
  })

  it('ignores vite and @vitejs/* exactly, not just vitest', () => {
    const workspace = readFileSync(resolve(root, 'pnpm-workspace.yaml'), 'utf8')
    const pinned = /^\s+vite: '[^']+'$/m.test(workspace)
    const names = new Set(ignoreEntries().map(entry => String(entry['dependency-name'])))
    if (pinned) {
      for (const name of ['vite', '@vitejs/*']) {
        expect(names.has(name), `exact pin requires ignoring ${name}`).toBe(true)
      }
    }
    // Ignoring only vitest must not satisfy the vite pin agreement.
    expect(names.has('vitest')).toBe(true)
  })

  it('keeps security updates unaffected by version-update ignores', () => {
    const npm = config.updates.find(entry => entry['package-ecosystem'] === 'npm')
    if (npm === undefined) throw new TypeError('npm ecosystem is missing')
    expect(npm['open-pull-requests-limit']).not.toBe(0)
    for (const entry of ignoreEntries()) {
      const types = (entry['update-types'] as readonly string[] | undefined) ?? []
      for (const type of types) {
        expect(type).toMatch(/^version-update:semver-(major|minor|patch)$/)
      }
    }
  })
})

function ignoreEntries(): readonly Record<string, unknown>[] {
  const npm = config.updates.find(entry => entry['package-ecosystem'] === 'npm')
  if (npm === undefined) throw new TypeError('npm ecosystem is missing')
  return (npm.ignore as readonly Record<string, unknown>[] | undefined) ?? []
}

/** Comment lines directly above an ignore entry, stopping at the previous entry or key. */
function commentBlockBefore(lines: readonly string[], index: number): string {
  const block: string[] = []
  for (let i = index - 1; i >= 0; i -= 1) {
    const line = (lines[i] ?? '').trim()
    if (line.startsWith('#')) { block.unshift(line); continue }
    if (line === '') continue
    break
  }
  return block.join('\n')
}
