/** The npm baseline workflow must never block a pack-only run on approval. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..')

describe('npm baseline workflow', () => {
  const source = readFileSync(resolve(root, '.github/workflows/release-npm.yml'), 'utf8')

  it('makes publishing opt-in with a false default', () => {
    expect(source).toMatch(/publish:\s*\n\s*description:[^\n]*\n\s*required: false\s*\n\s*default: false\s*\n\s*type: boolean/)
  })

  it('skips the protected publish job unless publishing was requested', () => {
    const job = source.slice(source.indexOf('  publish:'))
    expect(job).toContain("github.event_name == 'workflow_dispatch' && inputs.publish == true")
    // The old condition made every dispatch enter an approval-waiting job.
    expect(job).not.toMatch(/if:\s*\$\{\{\s*github\.event_name == 'workflow_dispatch'\s*\}\}\s*$/m)
  })

  it('keeps the credential-free pack-test gate unconditional', () => {
    const job = source.slice(source.indexOf('  pack-test:'), source.indexOf('  publish:'))
    expect(job).not.toMatch(/^\s*if:\s*\$\{\{/m)
  })
})
