/**
 * Build a signed application-payload patch from the diff against a base tag.
 *
 * Only resources/app payload paths may enter a patch. The detached signature
 * covers the canonical manifest; with no private key the build stops loudly
 * instead of publishing an unsigned remote-code artifact.
 */
import { execFileSync } from 'node:child_process'
import { createHash, createPrivateKey, sign } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'

const PATCHABLE = /^apps\/desktop\/(src|config|docs)\//
const FORBIDDEN = /\.(node|dll|so|dylib|exe|msi|deb|AppImage|bin)$|node_modules|native|electron-builder/i

function run(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}

function canonical(manifest) {
  return Buffer.from(JSON.stringify({
    id: manifest.id,
    baseVersion: manifest.baseVersion,
    minShell: manifest.minShell,
    maxShell: manifest.maxShell,
    files: Object.fromEntries(Object.entries(manifest.files).sort(([a], [b]) => a.localeCompare(b))),
  }))
}

function main() {
  const args = process.argv.slice(2)
  const value = (flag, fallback) => {
    const i = args.indexOf(flag)
    return i < 0 ? fallback : args[i + 1]
  }
  const root = resolve(value('--root', process.cwd()))
  const id = value('--id', '')
  const baseTag = value('--base-tag', '')
  const out = resolve(value('--out', join(root, '.artifacts', 'patch')))
  const dryRun = args.includes('--dry-run')
  if (!/^[A-Za-z0-9._-]+$/.test(id)) throw new Error('patch id must be a safe slug')
  if (!/^desktop-v\d+\.\d+\.\d+$/.test(baseTag)) throw new Error('base tag must be desktop-vX.Y.Z')
  const baseVersion = baseTag.slice('desktop-v'.length)
  const changed = run(['diff', '--name-only', `${baseTag}..HEAD`, '--', 'apps/desktop/src', 'apps/desktop/config', 'apps/desktop/docs'], root)
    .split('\n').filter(Boolean)
  const candidates = changed.filter(path => PATCHABLE.test(path) && !FORBIDDEN.test(path))
  if (candidates.length === 0) throw new Error('no patchable files changed since the base tag')

  rmSync(out, { recursive: true, force: true })
  const filesDir = join(out, 'files', id)
  mkdirSync(filesDir, { recursive: true })
  const files = {}
  for (const path of candidates) {
    const source = join(root, path)
    if (!existsSync(source)) continue
    const relativePath = path.startsWith('apps/desktop/')
      ? path.slice('apps/desktop/'.length)
      : path
    const target = join(filesDir, ...relativePath.split('/'))
    mkdirSync(dirname(target), { recursive: true })
    copyFileSync(source, target)
    files[relativePath] = createHash('sha256').update(readFileSync(source)).digest('hex')
  }
  const manifest = {
    id,
    baseVersion,
    minShell: baseVersion,
    maxShell: baseVersion,
    files,
  }
  if (!dryRun) {
    const keyPem = process.env.PATCH_SIGNING_KEY
    if (!keyPem) throw new Error('PATCH_SIGNING_KEY secret is required to publish a signed patch')
    const privateKey = createPrivateKey(keyPem)
    manifest.signature = sign(null, canonical(manifest), privateKey).toString('base64')
  }
  const channel = {
    schemaVersion: 1,
    channel: value('--channel', 'test'),
    patches: dryRun ? [] : [manifest],
    revoked: [],
    assets: './files',
  }
  writeFileSync(join(out, 'channel.json'), JSON.stringify(channel, null, 2) + '\n')
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  console.log(`build-patch: ${Object.keys(files).length} payload file(s) for ${id} (dry_run=${dryRun})`)
}

main()
