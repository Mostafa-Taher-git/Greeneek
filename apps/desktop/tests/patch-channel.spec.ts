/** Patch channel verification: fail-closed against tampering and incompatibility. */
import { createServer, type Server } from 'node:http'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  activePatchId,
  canonicalPatch,
  compatibilityError,
  isPatchablePath,
  revertPatches,
  selectPatch,
  stagePatch,
  verifyPatchFiles,
  verifyPatchSignature,
} from '../src/patch-channel.js'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const publicKeyHex = publicKey.export({ type: 'spki', format: 'der' }).toString('hex')
const patched = 'export const answer = 42\n'

interface SignedPatch {
  id: string
  baseVersion: string
  minShell: string
  maxShell: string
  files: Record<string, string>
  signature: string
}

const stage = stagePatch as unknown as (
  patch: SignedPatch,
  options: Record<string, unknown>,
) => Promise<string | null>
const select = selectPatch as unknown as (
  channel: Record<string, unknown>,
  context: Record<string, unknown>,
) => SignedPatch | null

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

function makePatch(overrides: Record<string, unknown> = {}) {
  const base: Record<string, unknown> = {
    id: '2026-11-29-fix-1',
    baseVersion: '0.8.9',
    minShell: '0.8.9',
    maxShell: '0.8.9',
    files: { 'src/answer.js': digest(patched) },
  }
  const manifest = { ...base, ...overrides }
  manifest.signature = sign(null, canonicalPatch(manifest), privateKey).toString('base64')
  return manifest as SignedPatch
}

let server: Server
let feed: string
let root: string
let userData: string

beforeEach(async () => {
  feed = mkdtempSync(join(tmpdir(), 'gnk-patch-feed-'))
  root = mkdtempSync(join(tmpdir(), 'gnk-patch-app-'))
  userData = join(root, 'userData')
  mkdirSync(join(feed, 'files', '2026-11-29-fix-1', 'src'), { recursive: true })
  writeFileSync(join(feed, 'files', '2026-11-29-fix-1', 'src', 'answer.js'), patched)
  server = createServer((req, res) => {
    const path = join(feed, 'files', decodeURIComponent((req.url ?? '').replace(/^\//, '')))
    if (!path.startsWith(join(feed, 'files'))) { res.writeHead(403); res.end(); return }
    try { res.writeHead(200); res.end(readFileSync(path)) } catch { res.writeHead(404); res.end() }
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
})

afterEach(async () => {
  await new Promise<void>((resolve) => { server.close(() => { resolve() }) })
  rmSync(feed, { recursive: true, force: true })
  rmSync(root, { recursive: true, force: true })
})

function baseUrl() {
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('no feed address')
  return `http://127.0.0.1:${address.port}`
}

describe('signed patch channel', () => {
  it('accepts a correctly signed compatible patch and stages only changed files', async () => {
    const patch = makePatch()
    expect(verifyPatchSignature(patch, patch.signature, publicKeyHex)).toBe(true)
    expect(compatibilityError(patch, { appVersion: '0.8.9', shellVersion: '0.8.9' })).toBeNull()
    const id = await stage(patch, { userData, baseUrl: baseUrl(), publicKeyHex, appVersion: '0.8.9', shellVersion: '0.8.9' })
    expect(id).toBe(patch.id)
    expect(await activePatchId(userData)).toBe(patch.id)
    expect(readFileSync(join(userData, 'patches', patch.id, 'src', 'answer.js'), 'utf8')).toBe(patched)
  })

  it('rejects a tampered payload by hash', async () => {
    writeFileSync(join(feed, 'files', '2026-11-29-fix-1', 'src', 'answer.js'), 'export const answer = 99\n')
    const patch = makePatch()
    const id = await stage(patch, { userData, baseUrl: baseUrl(), publicKeyHex, appVersion: '0.8.9', shellVersion: '0.8.9' })
    expect(id).toBeNull()
    expect(await activePatchId(userData)).toBeNull()
  })

  it('rejects a wrong signature', async () => {
    const patch = makePatch()
    patch.signature = sign(null, canonicalPatch({ ...patch, id: 'other' }), privateKey).toString('base64')
    expect(verifyPatchSignature(patch, patch.signature, publicKeyHex)).toBe(false)
    expect(await stage(patch, { userData, baseUrl: baseUrl(), publicKeyHex, appVersion: '0.8.9', shellVersion: '0.8.9' })).toBeNull()
  })

  it('rejects an incompatible shell and non-patchable paths', () => {
    expect(compatibilityError(makePatch(), { appVersion: '0.8.9', shellVersion: '0.8.8' })).toMatch(/older/)
    expect(compatibilityError(makePatch(), { appVersion: '0.8.9', shellVersion: '0.9.0' })).toMatch(/newer/)
    expect(isPatchablePath('node_modules/koffi/build/Release/koffi.node')).toBe(false)
    expect(isPatchablePath('src/updater.js')).toBe(true)
  })

  it('skips revoked patches when selecting from a channel', () => {
    const patch = makePatch()
    const channel = { patches: [patch], revoked: [patch.id], assets: baseUrl() }
    expect(select(channel, { appVersion: '0.8.9', shellVersion: '0.8.9', publicKeyHex })).toBeNull()
    expect(select({ ...channel, revoked: [] }, { appVersion: '0.8.9', shellVersion: '0.8.9', publicKeyHex })?.id).toBe(patch.id)
  })

  it('reverts an applied patch and keeps bundled files untouched', async () => {
    const patch = makePatch()
    await stage(patch, { userData, baseUrl: baseUrl(), publicKeyHex, appVersion: '0.8.9', shellVersion: '0.8.9' })
    expect(await activePatchId(userData)).toBe(patch.id)
    await revertPatches(userData)
    expect(await activePatchId(userData)).toBeNull()
    expect(readFileSync(join(feed, 'files', patch.id, 'src', 'answer.js'), 'utf8')).toBe(patched)
  })

  it('fails closed when a declared file is missing locally', async () => {
    const patch = makePatch()
    expect(await verifyPatchFiles(patch, join(root, 'missing'))).toBe(false)
  })
})
