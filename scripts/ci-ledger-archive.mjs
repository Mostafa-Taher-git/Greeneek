/**
 * Cross-check ledger rows against the committed CI run archive.
 *
 * A ledger row may reference a run that the authorized Actions cleanup deleted
 * from GitHub. Deleted runs must survive in the archive; live runs are checked
 * against the live inventory instead.
 *
 * @param options - ledger run ids, live run ids, archived run ids, and whether the live inventory was fetched.
 * @returns one message per ledger row that is neither live nor archived.
 */
export function archiveProblems({ ledgerIds, liveIds, archivedIds, inventoryFetched }) {
  if (!inventoryFetched) return []
  return [...ledgerIds]
    .filter(id => !liveIds.has(id) && !archivedIds.has(id))
    .map(id => `ledger row references run ${id}, which is deleted from GitHub and missing from the archive`)
}
