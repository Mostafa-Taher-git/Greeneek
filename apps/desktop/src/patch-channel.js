/**
 * Signed, fail-closed application payload patches.
 *
 * A patch changes only files under `resources/app` (JS, web frontend, config,
 * docs). The Electron shell, native addons and binaries are never patchable.
 * Patches are downloaded from a dedicated rolling release channel, verified
 * against an embedded Ed25519 public key, stored under userData and activated
 * on the next restart. Any failure leaves the bundled application untouched.
 */
import { createHash, createPublicKey, verify as verifySignature } from 'node:crypto'
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join, isAbsolute, sep } from 'node:path'

/** Canonical bytes covered by the detached signature. */
export function canonicalPatch(manifest) {
  const ordered = {
    id: manifest.id,
    baseVersion: manifest.baseVersion,
    minShell: manifest.minShell,
    maxShell: manifest.maxShell,
    files: Object.fromEntries(Object.entries(manifest.files ?? {}).sort(([a], [b]) => a.localeCompare(b))),
  }
  return Buffer.from(JSON.stringify(ordered))
}

/** Path prefixes that are never patchable: shell, native addons, binaries. */
const FORBIDDEN = [
  /^(electron|node|node\.exe|pnpm|pnpm\.cjs|pnpm\.mjs)$/i,
  /(^|\/)(node_modules\/)?koffi(\/|$)/i,
  /(^|\/)node_modules\/@greeneek\/node-addon-/i,
  /\.(node|dll|so|dylib|exe|msi|deb|AppImage|bin|pdb)$/i,
  /(^|\/)node_modules\/(electron|@electron)(\/|$)/i,
]

/** Whether a relative resources/app path may be replaced by a patch. */
export function isPatchablePath(relative) {
  const posix = String(relative).replaceAll('\\', '/')
  if (posix.startsWith('/') || posix.includes('..') || posix.includes('\0')) return false
  if (!posix.startsWith('src/') && !posix.startsWith('config/') && !posix.startsWith('dist/') && !posix.startsWith('docs/')) return false
  return !FORBIDDEN.some(pattern => pattern.test(posix))
}

/** Compare dotted numeric versions without pulling in semver. */
export function compareVersion(a, b) {
  const left = String(a).split('.').map(Number)
  const right = String(b).split('.').map(Number)
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0)
    if (diff !== 0) return diff < 0 ? -1 : 1
  }
  return 0
}

/** Reject patches whose base or shell range does not include this install. */
export function compatibilityError(patch, { appVersion, shellVersion }) {
  if (patch.baseVersion !== appVersion) return `patch base ${patch.baseVersion} differs from app ${appVersion}`
  if (compareVersion(shellVersion, patch.minShell) < 0) return `shell ${shellVersion} is older than ${patch.minShell}`
  if (compareVersion(shellVersion, patch.maxShell) > 0) return `shell ${shellVersion} is newer than ${patch.maxShell}`
  for (const path of Object.keys(patch.files ?? {})) {
    if (!isPatchablePath(path)) return `path ${path} is not patchable`
  }
  return null
}

/** Verify the detached Ed25519 signature over the canonical manifest. */
export function verifyPatchSignature(patch, signatureBase64, publicKeyHex) {
  try {
    const key = createPublicKey({
      key: Buffer.from(publicKeyHex, 'hex'),
      format: 'der',
      type: 'spki',
    })
    return verifySignature(null, canonicalPatch(patch), key, Buffer.from(signatureBase64, 'base64'))
  } catch {
    return false
  }
}

/** Verify every declared SHA-256 after download. */
export async function verifyPatchFiles(patch, directory, readImpl = readFile) {
  for (const [relative, expected] of Object.entries(patch.files ?? {})) {
    if (!isPatchablePath(relative)) return false
    const target = join(directory, ...relative.split('/'))
    if (!target.startsWith(directory + sep)) return false
    try {
      const digest = createHash('sha256').update(await readImpl(target)).digest('hex')
      if (digest !== expected) return false
    } catch {
      return false
    }
  }
  return true
}

/** Choose the newest compatible, non-revoked, correctly signed patch. */
export function selectPatch(channel, context) {
  const revoked = new Set(channel.revoked ?? [])
  const candidates = (channel.patches ?? [])
    .filter(patch => !revoked.has(patch.id))
    .filter(patch => compatibilityError(patch, context) === null)
    .filter(patch => verifyPatchSignature(patch, patch.signature, context.publicKeyHex))
    .sort((a, b) => compareVersion(a.baseVersion, b.baseVersion) || a.id.localeCompare(b.id))
  return candidates.at(-1) ?? null
}

/**
 * Download, verify and stage a patch. Returns the activated id or null.
 * Never writes outside userData; a failed verification removes the staging dir.
 */
export async function stagePatch(patch, options) {
  const {
    userData, baseUrl, publicKeyHex, appVersion, shellVersion,
    fetchImpl = fetch, writeImpl = writeFile, mkdirImpl = mkdir, rmImpl = rm,
  } = options
  if (!verifyPatchSignature(patch, patch.signature, publicKeyHex)) return null
  if (compatibilityError(patch, { appVersion, shellVersion }) !== null) return null
  const stage = join(userData, 'patches', 'staging', patch.id)
  await rmImpl(stage, { recursive: true, force: true })
  const writes = []
  for (const relative of Object.keys(patch.files)) {
    const url = `${baseUrl.replace(/\/$/, '')}/${patch.id}/${relative}`
    try {
      const response = await fetchImpl(url)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      writes.push([relative, Buffer.from(await response.arrayBuffer())])
    } catch {
      await rmImpl(stage, { recursive: true, force: true })
      return null
    }
  }
  for (const [relative, bytes] of writes) {
    const target = join(stage, ...relative.split('/'))
    await mkdirImpl(join(target, '..'), { recursive: true })
    await writeImpl(target, bytes)
  }
  if (!await verifyPatchFiles(patch, stage)) {
    await rmImpl(stage, { recursive: true, force: true })
    return null
  }
  const installed = join(userData, 'patches', patch.id)
  await rmImpl(installed, { recursive: true, force: true })
  await mkdirImpl(installed, { recursive: true })
  await writeImpl(join(installed, 'manifest.json'), Buffer.from(canonicalPatch(patch)))
  for (const [relative] of writes) {
    const target = join(installed, ...relative.split('/'))
    await mkdirImpl(join(target, '..'), { recursive: true })
    await writeImpl(target, await readFile(join(stage, ...relative.split('/'))))
  }
  await writeImpl(join(userData, 'patches', 'active.json'), Buffer.from(JSON.stringify({ id: patch.id })))
  await rmImpl(stage, { recursive: true, force: true })
  return patch.id
}

/** Clear the active overlay. Bundle files are never touched. */
export async function revertPatches(userData, rmImpl = rm) {
  await rmImpl(join(userData, 'patches', 'active.json'), { force: true })
}

/** Read the active patch id, or null when none is selected. */
export async function activePatchId(userData, readImpl = readFile) {
  try {
    const parsed = JSON.parse(await readImpl(join(userData, 'patches', 'active.json'), 'utf8'))
    return typeof parsed?.id === 'string' ? parsed.id : null
  } catch {
    return null
  }
}
