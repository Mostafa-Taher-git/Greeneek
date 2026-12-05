import { EventEmitter } from 'node:events'
import { Context } from '@greeneek/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'

const httpMock = vi.hoisted(() => ({ createServer: vi.fn() }))

vi.mock('node:http', () => ({ createServer: httpMock.createServer }))

// Snapshot plugins are plain runtime JavaScript loaded by cordis.yml.
import * as searchFixtureModule from '../snapshots/session/web-search-endpoint-guidance/web-search-error-fixture.mjs'
import * as replayGuardModule from '../snapshots/replay-no-outbound-fixture.mjs'
// @ts-expect-error The fixture intentionally has no declaration artifact.
import * as loopbackFixtureModule from '../snapshots/session/loopback-fixture-server.mjs'

interface FixturePlugin {
  readonly name: string
  readonly inject?: readonly string[]
  apply(ctx: Context): Promise<void>
}

interface LoopbackFixtureOptions {
  readonly label: string
  readonly onCleanup: () => void
  readonly onListening: (address: { port: number }) => void
  readonly requestListener: () => void
}

const searchFixture = searchFixtureModule as unknown as FixturePlugin
const replayGuard = replayGuardModule as unknown as FixturePlugin
const typedLoopbackFixtureModule = loopbackFixtureModule as unknown as {
  readonly applyLoopbackServerEffect: (ctx: Context, options: LoopbackFixtureOptions) => Promise<void>
}
const { applyLoopbackServerEffect } = typedLoopbackFixtureModule
const nativeFetch = globalThis.fetch

class FixtureServer extends EventEmitter {
  readonly started = Promise.withResolvers<undefined>()
  listening = false
  closed = false
  connectionsClosed = false
  unreferenced = false
  private listenCallback: (() => void) | undefined
  private port = 0

  listen(_port: number, _host: string, callback: () => void): this {
    this.listenCallback = callback
    this.started.resolve(undefined)
    return this
  }

  finishListening(port = 54321): void {
    this.port = port
    this.listening = true
    this.listenCallback?.()
  }

  address(): { address: string; family: string; port: number } | null {
    return this.listening ? { address: '127.0.0.1', family: 'IPv4', port: this.port } : null
  }

  unref(): this {
    this.unreferenced = true
    return this
  }

  close(callback: (error?: Error) => void): this {
    this.listening = false
    this.closed = true
    callback()
    return this
  }

  closeAllConnections(): void {
    this.connectionsClosed = true
  }
}

function nextServer(): FixtureServer {
  const server = new FixtureServer()
  httpMock.createServer.mockReturnValueOnce(server)
  return server
}

function captureErrors(ctx: Context): unknown[] {
  const errors: unknown[] = []
  ctx.logger.error = ((error: unknown) => { errors.push(error) }) as typeof ctx.logger.error
  return errors
}

async function disposeWhileStarting(fiber: { dispose(): Promise<unknown> }, server: FixtureServer): Promise<void> {
  await server.started.promise
  const disposal = fiber.dispose()
  const settled = vi.fn()
  void disposal.then(settled)
  await Promise.resolve()
  expect(settled).not.toHaveBeenCalled()
  server.finishListening()
  await disposal
}

afterEach(() => {
  globalThis.fetch = nativeFetch
  httpMock.createServer.mockReset()
})

describe('snapshot HTTP fixture lifecycle', () => {
  it('restores fetch when the replay guard fiber is disposed', async () => {
    const fetchMock = vi.fn(async () => new Response('{}'))
    globalThis.fetch = fetchMock
    const ctx = new Context()
    const errors = captureErrors(ctx)
    const fiber = ctx.plugin(replayGuard)
    await fiber
    expect(globalThis.fetch).not.toBe(fetchMock)
    await fiber.dispose()
    expect(globalThis.fetch).toBe(fetchMock)
    expect(errors).toEqual([])
  })

  it('runs owner cleanup and closes the listener when disposal wins the startup race', async () => {
    const server = nextServer()
    const ctx = new Context()
    const errors = captureErrors(ctx)
    const onCleanup = vi.fn()
    const onListening = vi.fn()
    const fiber = ctx.plugin({
      name: 'loopback-fixture-lifecycle-test',
      apply: testCtx => applyLoopbackServerEffect(testCtx, {
        label: 'loopback-fixture-lifecycle-test',
        onCleanup,
        onListening,
        requestListener: () => {},
      }),
    })
    await disposeWhileStarting(fiber, server)

    expect(server).toMatchObject({ closed: true, connectionsClosed: true, unreferenced: true })
    expect(onListening).toHaveBeenCalledWith(expect.objectContaining({ port: 54321 }))
    expect(onCleanup).toHaveBeenCalledOnce()
    expect(errors).toEqual([])
  })

  it('returns canned empty DuckDuckGo/Wikipedia responses and blocks other outbound requests', async () => {
    const fetchMock = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => new Response('network', { status: 500 }))
    globalThis.fetch = fetchMock
    const ctx = new Context()
    const guardFiber = ctx.plugin(replayGuard)
    await guardFiber
    const fixtureFiber = ctx.plugin(searchFixture)
    await fixtureFiber

    try {
      const ddg = await globalThis.fetch('https://api.duckduckgo.com/?q=GNK+endpoint+configuration+snapshot&format=json&no_html=1&skip_disambig=1')
      expect(ddg.status).toBe(200)
      await expect(ddg.json()).resolves.toMatchObject({ Answer: '', AbstractURL: '', RelatedTopics: [] })

      const wiki = await globalThis.fetch('https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=GNK&format=json&srlimit=10')
      expect(wiki.status).toBe(200)
      await expect(wiki.json()).resolves.toMatchObject({ query: { search: [] } })

      // Hermetic replay: an unrecorded outbound request must reject
      // deterministically and never reach the underlying fetch.
      const unrelated = new URL('https://example.com/')
      const callsBefore = fetchMock.mock.calls.length
      await expect(globalThis.fetch(unrelated)).rejects.toThrow('snapshot replay blocks outbound request')
      expect(fetchMock.mock.calls.length).toBe(callsBefore)

      // Loopback requests are allowed through to the wrapped fetch.
      await globalThis.fetch('http://127.0.0.1:43118/anything')
      expect(fetchMock.mock.calls.at(-1)?.[0]).toBe('http://127.0.0.1:43118/anything')
    } finally {
      await fixtureFiber.dispose()
      await guardFiber.dispose()
    }

    expect(globalThis.fetch).toBe(fetchMock)
  })

  it('reports ownership error when another fetch wrapper replaces the replay guard', async () => {
    const fetchMock = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => new Response('{}'))
    globalThis.fetch = fetchMock
    const ctx = new Context()
    const errors = captureErrors(ctx)
    const fiber = ctx.plugin(replayGuard)
    await fiber

    const guardFetch = globalThis.fetch
    const laterFetch = vi.fn((input: string | URL | Request, init?: RequestInit) => guardFetch(input, init))
    globalThis.fetch = laterFetch
    await fiber.dispose()

    expect(globalThis.fetch).toBe(laterFetch)
    expect(errors.map(String).join('\n')).toContain('replay-no-outbound-fixture: global fetch owner changed before cleanup')
  })
})
