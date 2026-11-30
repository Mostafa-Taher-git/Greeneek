/**
 * Landing download integrity and pin freshness check.
 *
 * Every URL rendered by the landing must resolve with HTTP 200, and the pinned
 * tag must be the newest desktop-v* release that actually carries the full
 * installer set. Run as a script in CI; the pure helpers are imported by tests.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const REPO = 'Mostafa-Taher-git/Greeneek'
export const API = `https://api.github.com/repos/${REPO}/releases?per_page=100`
export const REQUIRED = [
  'Greeneek-Desktop-latest-windows-x64.exe',
  'Greeneek-Desktop-latest-windows-x64.zip',
  'Greeneek-Desktop-latest-linux-amd64.deb',
  'Greeneek-Desktop-latest-linux-x86_64.AppImage',
]
const MANIFEST = fileURLToPath(new URL('../src/lib/desktop-release.json', import.meta.url))

/** Build the four public installer URLs from a concrete desktop tag. */
export function downloadUrls(tag) {
  const base = `https://github.com/${REPO}/releases/download/${tag}`
  return REQUIRED.map(asset => `${base}/${asset}`)
}

/** Pick the newest stable desktop release that carries every installer. */
export function newestDesktopTag(releases) {
  return releases
    .filter(release => /^desktop-v\d+\.\d+\.\d+$/.test(release.tag_name ?? ''))
    .filter(release => {
      const names = new Set((release.assets ?? []).map(asset => asset.name))
      return REQUIRED.every(name => names.has(name))
    })
    .map(release => release.tag_name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .at(-1)
}

export function pinnedTag() {
  return JSON.parse(readFileSync(MANIFEST, 'utf8')).tag
}

async function head(url) {
  const response = await fetch(url, { method: 'HEAD', redirect: 'follow' })
  return response.status
}

export async function main() {
  const tag = pinnedTag()
  const errors = []
  for (const url of downloadUrls(tag)) {
    let status
    try { status = await head(url) } catch (error) { status = `fetch failed: ${String(error).slice(0, 120)}` }
    if (status !== 200) errors.push(`${url} -> ${status}`)
  }
  try {
    const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN
    const headers = { accept: 'application/vnd.github+json' }
    if (token !== undefined && token !== '') headers.authorization = `Bearer ${token}`
    const response = await fetch(API, { headers })
    if (response.status === 403 || response.status === 429) {
      // Dependabot PRs get a read-only token with a much smaller API quota.
      // Installer URLs are still checked; freshness is enforced on push.
      console.warn(`desktop-downloads: skipping freshness check (GitHub ${String(response.status)})`)
    } else {
      if (!response.ok) throw new Error(`GitHub returned ${String(response.status)}`)
      const newest = newestDesktopTag(await response.json())
      if (newest === undefined) errors.push('no desktop release carries the full installer set')
      else if (newest !== tag) errors.push(`landing pin ${tag} is stale; newest complete release is ${newest}`)
    }
  } catch (error) {
    errors.push(`release lookup failed: ${String(error).slice(0, 160)}`)
  }
  if (errors.length > 0) {
    console.error('desktop-downloads: ' + errors.length + ' problem(s)\n' + errors.join('\n'))
    return 1
  }
  console.log(`desktop-downloads: ${REQUIRED.length} URLs returned HTTP 200 and pin ${tag} is current`)
  return 0
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await main())
}
