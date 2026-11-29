/** Patch manager: disabled by default, checks the channel, rolls back on failure. */
import { createServer, type Server } from 'node:http'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { canonicalPatch } from '../src/patch-channel.js'
import { createPatchManager } from '../src/patch-runtime.js'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const publicKeyHex = publicKey.export({ type: 'spki', format: 'der' }).toString('hex')
const payload = 'export const answer = 42\n'
const hash = createHash('sha256').update(payload).digest('hex')

function portOf(serverInstance: Server): number {
  const address = serverInstance.address()
  if (address === null || typeof address === 'string') throw new Error('no feed address')
  return address.port
}

function patch(id = '2026-11-29-fix-1') {
  const manifest: Record<string, unknown> = {
    id, baseVersion: '0.8.9', minShell: '0.8.9', maxShell: '0.8.9',
    files: { 'src/answer.js': hash }, signature: '',
  }
  manifest.signature = sign(null, canonicalPatch(manifest), privateKey).toString('base64')
  return manifest
}

let server: Server
let root: string
let userData: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'gnk-patch-runtime-'))
  userData = join(root, 'userData')
  mkdirSync(join(root, 'feed', 'files', '2026-11-29-fix-1', 'src'), { recursive: true })
  writeFileSync(join(root, 'feed', 'files', '2026-11-29-fix-1', 'src', 'answer.js'), payload)
  server = createServer((req, res) => {
    const url = req.url ?? ''
    if (url === '/channel.json') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({
        patches: [patch()], revoked: [], assets: `http://127.0.0.1:${portOf(server)}/files`,
      }))
      return
    }
    try {
      res.writeHead(200)
      res.end(readFileSync(join(root, 'feed', decodeURIComponent(url))))
    } catch {
      res.writeHead(404)
      res.end()
    }
  })
})

afterEach(async () => {
  await new Promise<void>((resolve) => { server.close(() => { resolve() }) })
  rmSync(root, { recursive: true, force: true })
})

describe('patch runtime', () => {
  it('is inert without a channel and key', async () => {
    const manager = createPatchManager({ userData, channelUrl: '', publicKeyHex: '', appVersion: '0.8.9', shellVersion: '0.8.9' })
    expect(manager.enabled).toBe(false)
    expect((await manager.check()).status).toBe('disabled')
    manager.startPeriodic()
    manager.stopPeriodic()
  })

  it('stages a signed patch from the channel and can revert it', async () => {
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
    const port = portOf(server)
    const manager = createPatchManager({
      userData, channelUrl: `http://127.0.0.1:${port}/channel.json`, publicKeyHex,
      appVersion: '0.8.9', shellVersion: '0.8.9', allowInsecureChannel: true,
    })
    expect(manager.enabled).toBe(true)
    expect((await manager.check()).status).toBe('staged')
    expect(await manager.activeId).toBe('2026-11-29-fix-1')
    expect((await manager.revert()).status).toBe('reverted')
    expect(await manager.activeId).toBeNull()
  })
})
