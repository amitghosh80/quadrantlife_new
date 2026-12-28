// Guardrail: idempotency keys for create_tasks. This is a process-local,
// in-memory cache — it survives for the lifetime of this server process, not
// across restarts. That's intentional: the server is a stateless layer and
// owns no durable storage of its own (see spec architecture notes).
type CacheEntry = { result: unknown; expiresAt: number };

const TTL_MS = 60 * 60 * 1000;
const cache = new Map<string, CacheEntry>();

export function getIdempotentResult(key: string): unknown | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return entry.result;
}

export function storeIdempotentResult(key: string, result: unknown): void {
  cache.set(key, { result, expiresAt: Date.now() + TTL_MS });
}
