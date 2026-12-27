type OwnershipStore = {
  owner: () => Promise<string | null>;
  count: () => Promise<number>;
  /** Removes what the last account left beside its journals: emergency contacts, UPI IDs, packing lists, drafts. */
  clear: () => Promise<void>;
  adopt: (userId: string) => Promise<void>;
};

/** Runs under the journal lock; stale account attempts must not adopt or expose a journal. */
export async function resolveJournalOwnership(userId: string, current: () => boolean, store: OwnershipStore) {
  if (!current()) return 'stale' as const;
  const owner = await store.owner();
  if (!current()) return 'stale' as const;
  if (owner && owner !== userId) {
    const count = await store.count();
    if (!current()) return 'stale' as const;
    if (count > 0) return 'conflict' as const;
    // No journey is left, but the person's own details are: the next account must not see (or text) them.
    await store.clear();
    if (!current()) return 'stale' as const;
  }
  if (owner !== userId) {
    await store.adopt(userId);
    if (!current()) return 'stale' as const;
  }
  return 'ready' as const;
}
