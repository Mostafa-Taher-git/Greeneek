/**
 * Validate the CI failure ledger workbook against the live GitHub Actions run
 * inventory.
 *
 * Every failed/cancelled Actions run on every workflow must have a row in
 * `All Failures` carrying a group id, root cause, fix commit, regression guard,
 * verification run URL and a status of FIXED-VERIFIED. The run list is fetched
 * from GitHub (not trusted from the workbook), so a newly red run cannot hide
 * from this gate. The .xlsx is read directly with fflate so the gate needs no
 * spreadsheet service.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { SaxesParser } from 'saxes'
import { archiveProblems } from './ci-ledger-archive.mjs'

const WORKFLOWS = [
  '348713640', // CI
  '414869445', // Advisory scan
  '403968850', // Recore web goldens
  '396503477', // Desktop release
  '414869446', // npm baseline release
  '414869447', // Vendor drift
  '348131331', // Dependabot Updates
  '435509973', // Ledger audit
  // The removed Patch release workflow is intentionally absent. Its historical
  // runs are still fetched by the repository-wide query above and stay in the
  // ledger; a 404 from a deleted workflow must not fail the gate.
]
const REPO = process.env.GITHUB_REPOSITORY ?? 'Mostafa-Taher-git/Greeneek'

const path = resolve(process.argv[2] ?? process.env.CI_LEDGER ?? 'greeneek-ci-failures.xlsx')
const zip = unzipSync(new Uint8Array(readFileSync(path)))
const xml = (name) => (zip[name] === undefined ? '' : strFromU8(zip[name]))
const decode = (value) => value
  .replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>')
  .replaceAll('&quot;', '"').replaceAll('&apos;', "'")
  .replaceAll('&#8212;', '—').replaceAll('&#8230;', '…').replaceAll('&#183;', '·')

// The workbook stores inline strings; keep the tolerant fallback for shared
// strings and numeric cells so the gate works with either producer.
const shared = [...xml('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)]
  .map(match => decode([...match[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')))

const required = [
  'Group ID', 'Root Cause', 'Fix Commit SHA', 'Guard (file/test)',
  'Verification Run URL', 'Status',
]

const sheets = Object.keys(zip).filter(name => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))

// The row reader below is regex-based so the gate needs no spreadsheet
// service. That reader still finds every row in a workbook whose sheet XML is
// malformed, so parse each sheet with a strict XML parser first: Excel and
// openpyxl reject such a file even though the row checks would pass.
function assertWellFormedSheet(name, content) {
  try {
    new SaxesParser({ xmlns: false }).write(content).close()
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    console.error(`verify-ci-ledger: malformed XML in ${name}: ${reason}`)
    process.exit(1)
  }
}

for (const name of sheets) assertWellFormedSheet(name, xml(name))
let header = null
let rows = []
for (const name of sheets) {
  const parsed = [...xml(name).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(match => {
    const cells = [...match[1].matchAll(/<c[^>]*?(?:t="([^"]*)")?[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)]
    return cells.map(cell => {
      const body = cell[2] ?? ''
      const raw = (body.match(/<v>([\s\S]*?)<\/v>/)
        ?? body.match(/<t[^>]*>([\s\S]*?)<\/t>/)
        ?? body.match(/<is><t[^>]*>([\s\S]*?)<\/t><\/is>/))?.[1] ?? ''
      return cell[1] === 's' ? (shared[Number(raw)] ?? '') : decode(raw)
    })
  })
  const candidate = parsed[0] ?? []
  if (candidate.includes('Failure group') && candidate.includes('Run URL')) {
    header = candidate
    rows = parsed.slice(1).filter(row => row.some(cell => cell.trim() !== ''))
    break
  }
}
const errors = []
if (header === null) {
  console.error('verify-ci-ledger: no All Failures sheet found')
  process.exit(1)
}

/**
 * Fetch every run from GitHub. Two endpoint families are unioned because each
 * misses a few runs: repository-wide queries cap at 1000 results, while a
 * workflow-scoped query occasionally omits runs whose branch was deleted.
 */
function fetchRuns() {
  const runs = new Map()
  const jq = '.workflow_runs[]|[.id,(.name // ""),(.run_number|tostring),(.conclusion // "none"),.created_at]|@tsv'
  const fetch = (url) => {
    try {
      return execFileSync('gh', ['api', '--paginate', url, '--jq', jq], {
        encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
      })
    } catch (error) {
      errors.push(`GitHub fetch failed (${url}): ${String(error).slice(0, 160)}`)
      return ''
    }
  }
  // Repository-wide, bounded by week so no window reaches the 1000 cap.
  const start = Date.parse('2026-08-25T00:00:00Z')
  const end = Date.parse('2026-12-15T00:00:00Z')
  for (let from = start; from < end; from += 7 * 864e5) {
    const to = Math.min(from + 7 * 864e5, end)
    fetch(`repos/${REPO}/actions/runs?per_page=100&status=completed&created=${new Date(from).toISOString().slice(0, 10)}..${new Date(to).toISOString().slice(0, 10)}`)
      .split('\n').forEach(line => add(line, runs))
  }
  fetch(`repos/${REPO}/actions/runs?per_page=100`)
    .split('\n').forEach(line => add(line, runs))
  // Workflow-scoped, without filters, as the second source.
  for (const id of WORKFLOWS) {
    fetch(`repos/${REPO}/actions/workflows/${id}/runs?per_page=100`)
      .split('\n').forEach(line => add(line, runs))
  }
  return runs
}

function add(line, runs) {
  const parts = line.trim().split('\t')
  if (parts.length < 5 || !/^\d+$/.test(parts[0])) return
  const [id, name, number, conclusion, created] = parts
  const prior = runs.get(id)
  if (prior === undefined || (prior.conclusion === 'none' && conclusion !== 'none')) {
    runs.set(id, { id, name, number, conclusion, created })
  }
}

const runs = fetchRuns()
const nonGreen = [...runs.values()].filter(run => run.conclusion === 'failure' || run.conclusion === 'cancelled')
// A run cannot record itself: the ledger file is immutable for that run.
// Exclude the current Actions run so a red ledger check does not cascade.
const currentRun = process.env.GITHUB_RUN_ID
// Every failed or cancelled run is required. The only exemption is the audit
// run itself: a run cannot add its own id to the committed workbook while it is
// executing. No time cutoff is applied — new red runs are reported loudly.
const githubIds = new Set(nonGreen.filter(run => run.id !== currentRun).map(run => run.id))

for (const column of required) {
  if (!header.includes(column)) errors.push(`missing column: ${column}`)
}
const index = Object.fromEntries(required.map(column => [column, header.lastIndexOf(column)]))
const urlIndex = header.indexOf('Run URL')
const ledgerIds = new Set()
if (urlIndex >= 0) {
  for (const row of rows) {
    const match = /\/actions\/runs\/(\d+)/.exec(row[urlIndex] ?? '')
    if (match !== null) ledgerIds.add(match[1])
  }
}
for (const id of githubIds) {
  if (!ledgerIds.has(id)) {
    const run = nonGreen.find(r => r.id === id)
    errors.push(`missing GitHub ${run?.conclusion} run ${id} (${run?.name} #${run?.number})`)
  }
}
// Runs deleted by the authorized Actions cleanup must remain in the committed
// archive, so a ledger row cannot point at a run that never existed.
const archivePath = resolve(process.env.CI_ARCHIVE ?? 'docs/ci-history/archive/ci-runs.json')
const archivedIds = existsSync(archivePath)
  ? new Set(JSON.parse(readFileSync(archivePath, 'utf8')).runs.map(run => String(run.id)))
  : new Set()
errors.push(...archiveProblems({ ledgerIds, liveIds: new Set(runs.keys()), archivedIds, inventoryFetched: runs.size > 0 }))
if (errors.length === 0) {
  for (const [rowNumber, row] of rows.entries()) {
    const id = row[0] ?? `#${rowNumber + 2}`
    for (const column of required) {
      const value = row[index[column]]?.trim() ?? ''
      if (value === '') errors.push(`row ${id}: empty ${column}`)
      else if (column === 'Status' && value !== 'FIXED-VERIFIED') errors.push(`row ${id}: status ${value}`)
      else if (column === 'Verification Run URL' && !value.startsWith('https://github.com/')) errors.push(`row ${id}: invalid verification URL`)
    }
  }
}
if (errors.length > 0) {
  console.error(`verify-ci-ledger: ${String(errors.length)} problem(s)`)
  console.error(errors.slice(0, 30).join('\n'))
  process.exit(1)
}
console.log(`verify-ci-ledger: ${String(githubIds.size)} GitHub failed/cancelled runs, ${String(rows.length)} ledger rows, all required columns complete and FIXED-VERIFIED`)
