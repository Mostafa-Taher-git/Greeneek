import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..')

// Stage 2: codemod was removed. This guard fails if codemod files return.
const REMOVED_CODEMOD = [
  'scripts/rebrand/rebrand.mjs',
  'scripts/rebrand/rename-paths.mjs',
  'scripts/rebrand/capture-surface.mjs',
  'scripts/rebrand/parity-check.mjs',
  'scripts/rebrand/mapping.mjs',
]

describe('brand codemod return guard', () => {
  it('removed codemod files stay removed', () => {
    const present = REMOVED_CODEMOD.filter(p => existsSync(resolve(root, p)))
    expect(present).toEqual([])
  })

  it('brand verifiers live under scripts/brand', () => {
    for (const name of ['verify-attribution.mjs', 'verify-residue.mjs', 'verify-egress.mjs', 'mapping.mjs']) {
      expect(existsSync(resolve(root, 'scripts/brand', name))).toBe(true)
    }
  })
})
