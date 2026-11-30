/** Guard: the removed payload overlay mechanism must not return to the tree. */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs'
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

const TEXT_FILE = /\.(ts|tsx|js|mjs|cjs|jsx|json|yml|yaml|md|html|sh|toml|txt)$/

/**
 * Scan tracked files, including dot directories such as .github/ and .agents/.
 * A glob walker skips dot directories on Node 22, which left the workflow
 * and agent-note trees unguarded.
 * @param repoRoot - git working tree to scan.
 * @returns "path: identifier" for every hit.
 */
export function scan(repoRoot: string): string[] {
  const listed = execFileSync('git', ['ls-files', '-z'], {
    cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  })
  const hits: string[] = []
  for (const relativePath of listed.split('\0')) {
    if (relativePath === '' || relativePath.endsWith(self)) continue
    if (!TEXT_FILE.test(relativePath)) continue
    const absolute = resolve(repoRoot, relativePath)
    if (!statSync(absolute).isFile()) continue
    const text = readFileSync(absolute, 'utf8')
    for (const identifier of forbidden) {
      if (text.includes(identifier)) hits.push(`${relativePath.replaceAll('\\', '/')}: ${identifier}`)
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
})
