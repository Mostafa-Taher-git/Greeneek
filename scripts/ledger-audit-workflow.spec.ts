/** The ledger check must be an audit, never a per-push gate that can self-fail. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as yaml from 'js-yaml'

const root = resolve(import.meta.dirname, '..')
const source = readFileSync(resolve(root, '.github/workflows/ledger-audit.yml'), 'utf8')
const config = yaml.load(source) as Record<string, unknown>
const ci = readFileSync(resolve(root, '.github/workflows/ci.yml'), 'utf8')

describe('ledger audit workflow', () => {
  it('runs on a schedule and on demand, never on push or pull_request', () => {
    const on = config.on as Record<string, unknown>
    expect(on.schedule).toBeDefined()
    expect(on.workflow_dispatch).toBeDefined()
    expect(on.push).toBeUndefined()
    expect(on.pull_request).toBeUndefined()
  })

  it('runs the full ledger validator without a cutoff flag', () => {
    expect(source).toContain('node scripts/verify-ci-ledger.mjs greeneek-ci-failures.xlsx')
    expect(source).not.toMatch(/--cutoff|--since/)
  })

  it('is not invoked as a CI push gate', () => {
    expect(ci).not.toContain('node scripts/verify-ci-ledger.mjs greeneek-ci-failures.xlsx')
    expect(ci).toContain('ledger-audit.yml')
  })
})
