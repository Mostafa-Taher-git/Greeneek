/** Structural guards for the signed patch release workflow. */
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..')
const workflow = readFileSync(resolve(root, '.github/workflows/patch-release.yml'), 'utf8')

describe('patch release workflow', () => {
  it('defaults to a dry run and test channel', () => {
    expect(workflow).toMatch(/dry_run:\s*\n\s*description:[^\n]*\n\s*required: false\s*\n\s*default: true/)
    expect(workflow).toContain('default: \'test\'')
  })

  it('never publishes in a dry run', () => {
    expect(workflow).toContain('if: ${{ inputs.dry_run == false }}')
    expect(workflow).not.toContain('if: ${{ inputs.dry_run == true }}')
  })

  it('runs the same quality gates before building a patch', () => {
    for (const gate of ['pnpm run lint', 'pnpm run typecheck', 'pnpm run test', 'pnpm run build']) {
      expect(workflow).toContain(gate)
    }
  })

  it('keeps the signing key out of the repository', () => {
    expect(existsSync(resolve(root, 'apps/desktop/src/patch-key.js'))).toBe(true)
    const key = readFileSync(resolve(root, 'apps/desktop/src/patch-key.js'), 'utf8')
    expect(key).toContain("export const PATCH_PUBLIC_KEY = ''")
  })
})
