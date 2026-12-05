/** Archive cross-check for ledger rows whose runs were deleted from GitHub. */
export declare function archiveProblems(options: {
  ledgerIds: ReadonlySet<string>
  liveIds: ReadonlySet<string>
  archivedIds: ReadonlySet<string>
  inventoryFetched: boolean
}): string[]
