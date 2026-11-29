/**
 * Node ESM loader hook that applies a verified patch overlay at startup.
 *
 * The overlay lives in userData, never in the installed app directory. Files
 * not present in the overlay resolve normally. A missing or invalid overlay
 * is ignored so a patch can never make the app unbootable by itself; boot
 * health still records repeated service failures and rolls back.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join, isAbsolute, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isPatchablePath } from './patch-channel.js'

function overlayRoot() {
  const userData = process.env.GNK_PATCH_USER_DATA
  if (!userData) return null
  try {
    const active = JSON.parse(readFileSync(join(userData, 'patches', 'active.json'), 'utf8'))
    if (typeof active?.id !== 'string' || !/^[A-Za-z0-9._-]+$/.test(active.id)) return null
    return join(userData, 'patches', active.id)
  } catch {
    return null
  }
}

export async function resolve(specifier, context, nextResolve) {
  const appDir = process.env.GNK_PATCH_APP_DIR
  const overlay = overlayRoot()
  if (!appDir || !overlay || !specifier.startsWith('file:')) return nextResolve(specifier, context)
  let path
  try { path = fileURLToPath(specifier) } catch { return nextResolve(specifier, context) }
  const rel = relative(appDir, path).split(sep).join('/')
  if (rel.startsWith('..') || isAbsolute(rel) || !isPatchablePath(rel)) return nextResolve(specifier, context)
  const candidate = join(overlay, ...rel.split('/'))
  if (!existsSync(candidate)) return nextResolve(specifier, context)
  return { url: pathToFileURL(candidate).href, shortCircuit: true }
}
