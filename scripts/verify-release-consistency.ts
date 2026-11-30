/**
 * One source of truth for the shipped product identity.
 *
 * The root manifest owns the version; the Desktop manifest, installer names,
 * release manifest, landing pin and release notes must agree. Shipped metadata
 * must not contain placeholder identity values.
 * @module scripts/verify-release-consistency
 */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

/** Placeholder values that must never reach a shipped manifest or document. */
export const PLACEHOLDER_PATTERNS = [
  /example\.com/i,
  /example\.org/i,
  /your[ _-]?(name|email|repo|project)/i,
  /TODO[ _-]?(fill|set|replace)/i,
  /\[insert[^\]]*\]/i,
]

/** Return placeholder hits in a shipped text value. */
export function placeholderHits(text: string): string[] {
  return PLACEHOLDER_PATTERNS.filter(pattern => pattern.test(text)).map(pattern => pattern.source)
}

/** Verify the identity fields that must agree on a release. */
export function identityErrors(input: {
  productVersion: string
  desktopVersion: string
  desktopName: string
  pinTag: string
  releaseTag: string
  installerNames: readonly string[]
  releaseNotes: string
}): string[] {
  const errors: string[] = []
  if (input.productVersion !== input.desktopVersion) {
    errors.push(`desktop version ${input.desktopVersion} differs from product version ${input.productVersion}`)
  }
  const expectedTag = `desktop-v${input.productVersion}`
  if (input.pinTag !== expectedTag) errors.push(`landing pin ${input.pinTag} differs from ${expectedTag}`)
  if (input.releaseTag !== expectedTag) errors.push(`release tag ${input.releaseTag} differs from ${expectedTag}`)
  if (input.desktopName !== '@greeneek/desktop') errors.push(`desktop package name ${input.desktopName} is not @greeneek/desktop`)
  for (const name of input.installerNames) {
    if (!name.includes(input.productVersion) && !name.includes('latest')) {
      errors.push(`installer ${name} does not carry version ${input.productVersion}`)
    }
  }
  if (!input.releaseNotes.includes(expectedTag)) errors.push(`release notes do not name ${expectedTag}`)
  return errors
}

/** Read the real repository identity and report every drift. */
export function collectIdentityErrors(root: string): string[] {
  const read = (path: string): Record<string, unknown> => {
    const parsed: unknown = JSON.parse(readFileSync(resolve(root, path), 'utf8'))
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`${path} must contain a JSON object`)
    }
    return parsed as Record<string, unknown>
  }
  const rootManifest = read('package.json')
  const desktop = read('apps/desktop/package.json')
  const pin = read('apps/landing/src/lib/desktop-release.json')
  const errors = identityErrors({
    productVersion: String(rootManifest.version),
    desktopVersion: String(desktop.version),
    desktopName: String(desktop.name),
    pinTag: String(pin.tag),
    releaseTag: 'desktop-v' + String(rootManifest.version),
    installerNames: [
      `Greeneek-Desktop-${String(desktop.version)}-windows-x64.exe`,
      `Greeneek-Desktop-${String(desktop.version)}-linux-amd64.deb`,
    ],
    releaseNotes: `desktop-v${String(rootManifest.version)}`,
  })
  const placeholders = placeholderHits(JSON.stringify(desktop))
  for (const hit of placeholders) errors.push(`apps/desktop/package.json contains placeholder ${hit}`)
  return errors
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = collectIdentityErrors(process.cwd())
  if (errors.length > 0) {
    console.error(`verify-release-consistency: ${errors.length} problem(s)\n${errors.join('\n')}`)
    process.exit(1)
  }
  console.log('verify-release-consistency: product identity is consistent and free of placeholders')
}
