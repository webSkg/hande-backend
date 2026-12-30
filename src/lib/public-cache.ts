type Entry = { expires: number; result: Promise<unknown> };

// Route handlers can live in separate module bundles in the same Node process.
// Only fixed public section names are used as keys, never URLs, slugs, or cookies.
const shared = globalThis as typeof globalThis & { hemtPublicReads?: Map<string, Entry> };
const entries = shared.hemtPublicReads ??= new Map<string, Entry>();
const ttl = 60_000;

export function publicRead<T>(key: string, read: () => Promise<T>): Promise<T> {
  const hit = entries.get(key);
  if (hit && hit.expires > Date.now()) return hit.result as Promise<T>;

  // Share a pending query. A write can remove this entry even before it finishes.
  const result = read();
  const entry = { expires: Infinity, result };
  entries.set(key, entry);
  result.then(
    () => { entry.expires = Date.now() + ttl; },
    () => { if (entries.get(key) === entry) entries.delete(key); },
  );
  return result;
}

export function invalidatePublic(section: string) {
  entries.delete(section);
  if (["programs", "events", "causes"].includes(section)) entries.delete("campaigns");
  if (section === "causes") entries.delete("gallery");
  if (section === "gallery" || section === "causes") entries.delete("gallery-page");
  if (section === "resources") entries.delete("documents");
  if (section === "team") {
    entries.delete("board");
    entries.delete("gen-z");
  }
}

// Invalidate only after the handler has completed its writes, including transactions.
export function refreshAfter<Args extends unknown[], Result extends Response>(
  section: string, handler: (...args: Args) => Promise<Result>,
) {
  return async (...args: Args) => {
    const response = await handler(...args);
    if (response.ok) invalidatePublic(section);
    return response;
  };
}
