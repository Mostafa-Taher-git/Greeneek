/**
 * Reminder for ignored Dependabot families whose revisit date has passed.
 *
 * Opens (at most) one issue per due date and reopens nothing while that issue
 * remains open. Never fails CI: this runs on a schedule, not on pushes.
 * `--dry-run` reports the decision without touching GitHub state.
 */
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

const configPath = resolve(process.cwd(), '.github/dependabot.yml')
const source = readFileSync(configPath, 'utf8')
const dryRun = process.argv.includes('--dry-run')
const today = (process.env.GNK_TODAY ?? new Date().toISOString().slice(0, 10))

const families = []
const lines = source.split('\n')
for (let i = 0; i < lines.length; i += 1) {
  const dependency = /dependency-name:\s*"([^"]+)"/.exec(lines[i] ?? '')
  if (dependency === null) continue
  const block = []
  for (let j = i - 1; j >= 0 && block.length < 12; j -= 1) {
    const line = (lines[j] ?? '').trim()
    if (line.startsWith('#')) { block.unshift(line); continue }
    if (line === '') continue
    break
  }
  const revisit = /Revisit by (\d{4}-\d\d-\d\d)/.exec(block.join('\n'))
  if (revisit !== null) families.push({ name: dependency[1], due: revisit[1] })
}

if (families.length === 0) throw new Error('dependabot-revisit: no ignored family has a Revisit by date')
const due = families.filter(family => family.due <= today)
const title = `Dependabot ignore revisit due ${today}`

const gh = (args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

if (due.length === 0) {
  console.log(`dependabot-revisit: nothing due on ${today} (${families.length} families tracked)`)
  process.exit(0)
}
if (dryRun) {
  console.log(`dependabot-revisit: DRY RUN would open "${title}" for ${due.map(f => f.name).join(', ')}`)
  process.exit(0)
}

const existing = gh(['issue', 'list', '--state', 'open', '--search', title, '--json', 'number', '--jq', '.[0].number // ""']).trim()
if (existing !== '') {
  console.log(`dependabot-revisit: issue #${existing} already open for ${title}`)
  process.exit(0)
}
const body = [
  'The following ignored Dependabot families have reached their revisit date:',
  ...due.map(f => `- \`${f.name}\` — due ${f.due}`),
  '',
  'Review each ignore in `.github/dependabot.yml`, update the reason and date if the incompatibility still stands, or remove the ignore and land the upgrade.',
].join('\n')
const url = gh(['issue', 'create', '--title', title, '--body', body, '--label', 'dependencies']).trim()
console.log(`dependabot-revisit: opened ${url}`)
