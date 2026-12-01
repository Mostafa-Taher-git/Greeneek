/** Guard: the removed payload overlay mechanism must not return to the tree. */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..')
const self = ['verify', '-no', '-overlay', '.spec.ts'].join('')

// Built from fragments so the forbidden identifiers never appear literally in
// this guard, which would make a repository-wide grep report a false positive.
export const forbidden = [
  ['patch', '-', 'channel'].join(''),
  ['patch', '-', 'key'].join(''),
  ['PATCH', '_', 'SIGNING', '_', 'KEY'].join(''),
  ['PATCH', '_', 'PUBLIC', '_', 'KEY'].join(''),
  ['PATCH', '_', 'CHANNEL', '_', 'URL'].join(''),
  ['revert', 'Patches'].join(''),
  ['desktop', '-', 'patches'].join(''),
]

/**
 * Scan tracked files, including dot directories such as .github/ and .agents/.
 * A glob walker skips dot directories on Node 22, which left the workflow
 * and agent-note trees unguarded.
 * @param repoRoot - git working tree to scan.
 * @returns "path: identifier" for every hit.
 */
export function scan(repoRoot: string): string[] {
  // git grep covers dot directories and binary-skips with -I. Delegating the
  // walk to git keeps this guard well inside the test timeout on a large tree.
  const patterns = forbidden.map(id => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const regex = `(?<![A-Za-z0-9_-])(${patterns.join('|')})(?![A-Za-z0-9_-])`
  let out = ''
  try {
    out = execFileSync('git', ['grep', '-n', '-I', '-P', '-e', regex, '--', '.'], {
      cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    })
  } catch (error) {
    const status = (error as { status?: number }).status
    if (status !== 1) throw error
    out = (error as { stdout?: string }).stdout ?? ''
  }
  const hits: string[] = []
  for (const line of out.split('\n')) {
    if (line === '') continue
    const file = line.slice(0, line.indexOf(':')).replace(/^\.\//, '')
    if (file.endsWith(self)) continue
    for (const identifier of forbidden) {
      const escaped = identifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const boundary = new RegExp(`(?<![A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_-])`)
      if (boundary.test(line)) hits.push(`${file.replaceAll('\\', '/')}: ${identifier}`)
    }
  }
  return hits
}

describe('no payload overlay channel', () => {
  it('keeps every removed identifier out of the tracked tree', () => {
    expect(scan(root)).toEqual([])
  })

  it('detects a forbidden identifier planted inside a dot directory', () => {
    const sandbox = mkdtempSync(join(tmpdir(), 'guard-dot-'))
    try {
      execFileSync('git', ['init', '-q'], { cwd: sandbox })
      mkdirSync(join(sandbox, '.github', 'workflows'), { recursive: true })
      const planted = join(sandbox, '.github', 'workflows', 'planted.yml')
      writeFileSync(planted, `name: planted\nrun: ${forbidden[0]}\n`)
      execFileSync('git', ['add', '.github/workflows/planted.yml'], { cwd: sandbox })
      const hits = scan(sandbox)
      expect(hits).toEqual([`.github/workflows/planted.yml: ${forbidden[0]}`])
    } finally {
      rmSync(sandbox, { recursive: true, force: true })
    }
  })

  it('ignores unrelated identifiers that merely contain a forbidden word', () => {
    const sandbox = mkdtempSync(join(tmpdir(), 'guard-harmless-'))
    try {
      execFileSync('git', ['init', '-q'], { cwd: sandbox })
      mkdirSync(join(sandbox, '.github', 'workflows'), { recursive: true })
      const harmless = join(sandbox, '.github', 'workflows', 'harmless.yml')
      writeFileSync(harmless, 'name: harmless\ndispatch-channel: true\ndispatch-key: true\n')
      execFileSync('git', ['add', '.github/workflows/harmless.yml'], { cwd: sandbox })
      expect(scan(sandbox)).toEqual([])
    } finally {
      rmSync(sandbox, { recursive: true, force: true })
    }
  })
})
