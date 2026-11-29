/** Guard: the removed payload overlay mechanism must not return to the tree. */
import { globSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..')
const self = ['verify', '-no', '-overlay', '.spec.ts'].join('')

// Built from fragments so the forbidden identifiers never appear literally in
// this guard, which would make a repository-wide grep report a false positive.
const forbidden = [
  ['patch', '-', 'channel'].join(''),
  ['patch', '-', 'key'].join(''),
  ['PATCH', '_', 'SIGNING', '_', 'KEY'].join(''),
  ['PATCH', '_', 'PUBLIC', '_', 'KEY'].join(''),
  ['PATCH', '_', 'CHANNEL', '_', 'URL'].join(''),
  ['revert', 'Patches'].join(''),
  ['desktop', '-', 'patches'].join(''),
]

const files = globSync(
  [
    '**/*.{ts,tsx,js,mjs,cjs,jsx,json,yml,yaml,md,html,sh}',
    '!node_modules/**',
    '!.git/**',
    '!lib/**',
    '!dist/**',
    '!apps/web/dist/**',
    '!**/*.map',
  ],
  { cwd: root },
).map(path => resolve(root, path))
  .filter(path => !path.endsWith(self) && statSync(path).isFile())

describe('no payload overlay channel', () => {
  it('keeps every removed identifier out of the shipped tree', () => {
    const hits: string[] = []
    for (const path of files) {
      const text = readFileSync(path, 'utf8')
      for (const identifier of forbidden) {
        if (text.includes(identifier)) hits.push(`${relative(path)}: ${identifier}`)
      }
    }
    expect(hits).toEqual([])
  })
})

function relative(path: string): string {
  return path.slice(root.length + 1).replaceAll('\\', '/')
}
