/** Identity guard for versions, installer names, pins and placeholders. */
import { describe, expect, it } from 'vitest'
import { identityErrors, placeholderHits } from './verify-release-consistency.ts'

const base = {
  productVersion: '0.8.9',
  desktopVersion: '0.8.9',
  desktopName: '@greeneek/desktop',
  pinTag: 'desktop-v0.8.9',
  releaseTag: 'desktop-v0.8.9',
  installerNames: ['Greeneek-Desktop-0.8.9-windows-x64.exe', 'Greeneek-Desktop-latest-linux-amd64.deb'],
  releaseNotes: 'Published desktop-v0.8.9',
}

describe('release identity consistency', () => {
  it('accepts a consistent release', () => {
    expect(identityErrors(base)).toEqual([])
  })

  it('rejects version, pin, tag, name and installer drift', () => {
    expect(identityErrors({ ...base, desktopVersion: '0.8.8' })).toContain('desktop version 0.8.8 differs from product version 0.8.9')
    expect(identityErrors({ ...base, pinTag: 'desktop-v0.4.4' })).toContain('landing pin desktop-v0.4.4 differs from desktop-v0.8.9')
    expect(identityErrors({ ...base, releaseTag: 'desktop-v0.8.8' })).toContain('release tag desktop-v0.8.8 differs from desktop-v0.8.9')
    expect(identityErrors({ ...base, desktopName: '@greeneek/desktop-x' })).toContain('desktop package name @greeneek/desktop-x is not @greeneek/desktop')
    expect(identityErrors({ ...base, installerNames: ['Greeneek-Desktop-0.7.0-win.exe'] })).toHaveLength(1)
    expect(identityErrors({ ...base, releaseNotes: 'nothing here' })).toContain('release notes do not name desktop-v0.8.9')
  })

  it('rejects placeholder identity values', () => {
    expect(placeholderHits('Mostafa <mostafa.taher@example.com>')).toContain('example\\.com')
    expect(placeholderHits('Your Name')).toContain('your[ _-]?(name|email|repo|project)')
    expect(placeholderHits('Mostafa Taher Ahmed <mostafa.taher.c1@gmail.com>')).toEqual([])
  })
})
