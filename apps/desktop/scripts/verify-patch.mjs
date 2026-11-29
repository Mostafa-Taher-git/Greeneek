/** Verify a built patch locally: paths, hashes and signature when present. */
import { createHash, createPublicKey, verify } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { canonicalPatch, isPatchablePath } from '../src/patch-channel.js'

function main() {
  const dir = resolve(process.argv[process.argv.indexOf('--dir') + 1] ?? '.artifacts/patch')
  const channel = JSON.parse(readFileSync(join(dir, 'channel.json'), 'utf8'))
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
  const errors = []
  for (const path of Object.keys(manifest.files ?? {})) {
    if (!isPatchablePath(path)) errors.push(`non-patchable path: ${path}`)
    const file = join(dir, 'files', manifest.id, ...path.split('/'))
    if (!existsSync(file)) { errors.push(`missing file: ${path}`); continue }
    const digest = createHash('sha256').update(readFileSync(file)).digest('hex')
    if (digest !== manifest.files[path]) errors.push(`hash mismatch: ${path}`)
  }
  if (manifest.signature !== undefined) {
    const keyHex = process.env.PATCH_PUBLIC_KEY
    if (!keyHex) errors.push('signed patch has no PATCH_PUBLIC_KEY to verify against')
    else {
      try {
        const key = createPublicKey({ key: Buffer.from(keyHex, 'hex'), format: 'der', type: 'spki' })
        if (!verify(null, canonicalPatch(manifest), key, Buffer.from(manifest.signature, 'base64'))) errors.push('invalid signature')
      } catch (error) { errors.push(`signature check failed: ${String(error).slice(0, 120)}`) }
    }
  }
  if (channel.patches.length === 0 && process.env.PATCH_ALLOW_UNSIGNED !== '1') {
    // Dry runs publish no signed patch, but the file set must still be valid.
    console.log('verify-patch: dry-run channel carries no signed patch entry')
  }
  if (errors.length > 0) {
    console.error('verify-patch:\n' + errors.join('\n'))
    process.exit(1)
  }
  console.log(`verify-patch: ${Object.keys(manifest.files).length} file(s) verified`)
}
main()
