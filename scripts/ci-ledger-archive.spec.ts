/** Archive cross-check for ledger rows whose runs were deleted from GitHub. */
import { describe, expect, it } from 'vitest'
import { archiveProblems } from './ci-ledger-archive.mjs'

const set = (...ids: string[]) => new Set(ids)

describe('archiveProblems', () => {
  it('accepts ledger runs that are still live', () => {
    expect(archiveProblems({ ledgerIds: set('1', '2'), liveIds: set('1', '2'), archivedIds: set(), inventoryFetched: true }))
      .toEqual([])
  })

  it('accepts ledger runs that were deleted but archived', () => {
    expect(archiveProblems({ ledgerIds: set('1'), liveIds: set(), archivedIds: set('1'), inventoryFetched: true }))
      .toEqual([])
  })

  it('rejects a ledger run that is neither live nor archived', () => {
    expect(archiveProblems({ ledgerIds: set('1', '2'), liveIds: set('1'), archivedIds: set(), inventoryFetched: true }))
      .toEqual(['ledger row references run 2, which is deleted from GitHub and missing from the archive'])
  })

  it('defers to the inventory error when GitHub could not be fetched', () => {
    expect(archiveProblems({ ledgerIds: set('1'), liveIds: set(), archivedIds: set(), inventoryFetched: false }))
      .toEqual([])
  })
})
