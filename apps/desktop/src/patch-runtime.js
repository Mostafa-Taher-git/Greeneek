/**
 * Runtime integration for the signed patch channel.
 *
 * The channel is optional and configured by build/release settings. With no
 * channel URL or no embedded public key the manager is inert: patches are a
 * remote-code channel and must fail closed.
 */
import { activePatchId, revertPatches, selectPatch, stagePatch } from './patch-channel.js'
import { readBootFailures, SAFE_MODE_FAILURE_THRESHOLD } from './boot-health.js'

/** Default interval between channel checks (six hours). */
export const PATCH_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000

/**
 * Create a patch manager. All external effects are injectable for tests.
 * @param options - userData, channel URL, embedded public key and versions.
 */
export function createPatchManager({
  userData,
  channelUrl,
  publicKeyHex,
  appVersion,
  shellVersion,
  fetchImpl = fetch,
  now = () => Date.now(),
  allowInsecureChannel = false,
}) {
  const secure = typeof channelUrl === 'string'
    && (channelUrl.startsWith('https://') || (allowInsecureChannel && channelUrl.startsWith('http://')))
  const enabled = secure && typeof publicKeyHex === 'string' && publicKeyHex.length > 0
  let timer = null
  let lastResult = { status: enabled ? 'idle' : 'disabled', at: now() }

  async function check() {
    if (!enabled) return lastResult
    try {
      const response = await fetchImpl(channelUrl, { headers: { accept: 'application/json' } })
      if (!response.ok) throw new Error(`channel HTTP ${response.status}`)
      const channel = await response.json()
      const patch = selectPatch(channel, { appVersion, shellVersion, publicKeyHex })
      if (patch === null) {
        lastResult = { status: 'no-patch', at: now() }
        return lastResult
      }
      const assets = channel.assets ?? channelUrl.replace(/channel\.json$/, '')
      const id = await stagePatch(patch, {
        userData,
        baseUrl: assets,
        publicKeyHex,
        appVersion,
        shellVersion,
        fetchImpl,
      })
      lastResult = id === null ? { status: 'rejected', at: now() } : { status: 'staged', id, at: now() }
    } catch (error) {
      lastResult = { status: 'error', message: String(error).slice(0, 160), at: now() }
    }
    return lastResult
  }

  async function revert() {
    await revertPatches(userData)
    lastResult = { status: 'reverted', at: now() }
    return lastResult
  }

  /** Roll back a bad overlay after the boot-failure threshold is reached. */
  async function rollbackIfUnhealthy() {
    const failures = await readBootFailures(userData)
    if (failures < SAFE_MODE_FAILURE_THRESHOLD) return false
    if (await activePatchId(userData) === null) return false
    await revert()
    return true
  }

  function startPeriodic() {
    if (!enabled || timer !== null) return
    timer = setInterval(() => { void check() }, PATCH_CHECK_INTERVAL_MS)
    timer.unref?.()
  }

  function stopPeriodic() {
    if (timer === null) return
    clearInterval(timer)
    timer = null
  }

  return {
    enabled,
    check,
    revert,
    rollbackIfUnhealthy,
    startPeriodic,
    stopPeriodic,
    get lastResult() { return lastResult },
    get activeId() { return activePatchId(userData) },
  }
}
