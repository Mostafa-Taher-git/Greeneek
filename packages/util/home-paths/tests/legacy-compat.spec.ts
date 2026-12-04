import { describe, expect, it } from 'vitest'

import { resolveGnkHome } from '@greeneek/gnk-home-paths'

describe('no legacy home fallbacks', () => {
  it('does not read DSH_HOME', () => { // rebrand:keep
    expect(resolveGnkHome(undefined, { DSH_HOME: '/legacy' })).toBe(resolveGnkHome(undefined, {})) // rebrand:keep
  })

  it('respects GNK_HOME over DSH_HOME', () => { // rebrand:keep
    expect(resolveGnkHome(undefined, { GNK_HOME: '/canonical', DSH_HOME: '/legacy' })).toBe(resolveGnkHome(undefined, { GNK_HOME: '/canonical' })) // rebrand:keep
  })
})
