/** actionlint-equivalent local validation of every workflow in the repository. */
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { assertWorkflowActionsPinned, isRecord, loadWorkflow } from './lib/workflow-assertions.ts'

const root = resolve(import.meta.dirname, '..')
const directory = resolve(root, '.github/workflows')
const files = readdirSync(directory).filter(file => file.endsWith('.yml')).sort()

describe('workflow audit', () => {
  it('parses every workflow with a name, triggers and at least one job', () => {
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      const workflow = loadWorkflow(`.github/workflows/${file}`)
      expect(workflow.name, file).toEqual(expect.any(String))
      expect(workflow.on, file).toBeDefined()
      const jobs = workflow.jobs
      expect(isRecord(jobs), file).toBe(true)
      expect(Object.keys(jobs as Record<string, unknown>).length, file).toBeGreaterThan(0)
    }
  })

  it('pins every action in every workflow to a reviewed commit SHA', () => {
    for (const file of files) {
      expect(() => { assertWorkflowActionsPinned(`.github/workflows/${file}`) }, file).not.toThrow()
    }
  })

  it('carries no old-brand tokens in workflow definitions', () => {
    for (const file of files) {
      const text = readFileSync(resolve(directory, file), 'utf8')
      expect(text, file).not.toMatch(/deep[\s_-]?seek|\bdsh\b/i)
    }
  })

  it('does not gate pushes on the standalone ledger audit', () => {
    const ci = readFileSync(resolve(directory, 'ci.yml'), 'utf8')
    expect(ci).not.toContain('node scripts/verify-ci-ledger.mjs')
  })
})
