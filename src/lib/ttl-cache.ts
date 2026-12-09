/** A small in-memory cache whose entries expire, for answers from outside services. */
export type TtlCache<V> = {
  get(key: string): V | undefined;
  set(key: string, value: V): void;
};

/**
 * Keeps each entry for `ttlMs`, and at most `maxEntries` of them: past that, the oldest goes.
 * Per process, so it empties on restart; fine for answers that are only saved quota.
 */
export function createTtlCache<V>(options: { ttlMs: number; maxEntries: number }): TtlCache<V> {
  const entries = new Map<string, { value: V; expiresAt: number }>();
  return {
    get(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (entry.expiresAt <= Date.now()) {
        entries.delete(key);
        return undefined;
      }
      return entry.value;
    },
    set(key, value) {
      entries.delete(key);
      entries.set(key, { value, expiresAt: Date.now() + options.ttlMs });
      if (entries.size > options.maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
    },
  };
}
