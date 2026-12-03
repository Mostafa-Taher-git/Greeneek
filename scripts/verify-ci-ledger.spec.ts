/** The ledger gate must reject a workbook whose sheet XML is malformed. */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { afterAll, describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..')
const script = resolve(root, 'scripts/verify-ci-ledger.mjs')
const workbook = resolve(root, 'greeneek-ci-failures.xlsx')
const scratch = mkdtempSync(join(tmpdir(), 'gnk-ci-ledger-'))

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true })
})

/** Duplicate the sheetData close tag: every row still matches the row regex. */
function brokenWorkbook() {
  const zip = unzipSync(new Uint8Array(readFileSync(workbook)))
  const name = 'xl/worksheets/sheet2.xml'
  const source = zip[name]
  if (source === undefined) throw new Error(`fixture workbook has no ${name}`)
  const xml = strFromU8(source)
  const broken = xml.replace('</worksheet>', '</sheetData></worksheet>')
  if (broken === xml) throw new Error('fixture sheet2.xml has no worksheet close tag')
  zip[name] = strToU8(broken)
  const path = join(scratch, 'broken.xlsx')
  writeFileSync(path, Buffer.from(zipSync(zip)))
  return path
}

describe('verify-ci-ledger', () => {
  it('fails on malformed worksheet XML instead of trusting row regexes', () => {
    const result = spawnSync(process.execPath, [script, brokenWorkbook()], {
      encoding: 'utf8',
      timeout: 60_000,
      env: { ...process.env, GITHUB_REPOSITORY: 'example/example' },
    })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('malformed XML')
    expect(result.stderr).toContain('xl/worksheets/sheet2.xml')
  })
})
