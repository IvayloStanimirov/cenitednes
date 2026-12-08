// In-memory cache for JSON fetched by client components. `null` = the file does not exist (404),
// which the v2 contract uses for "no history for this area".
const cache = new Map<string, Promise<unknown>>();

export function getJson<T>(url: string, opts: { allowMissing?: boolean } = {}): Promise<T | null> {
  const key = `${opts.allowMissing ? "?" : "!"}${url}`;
  let p = cache.get(key);
  if (!p) {
    p = fetch(url).then((r) => {
      if (opts.allowMissing && r.status === 404) return null;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    });
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p as Promise<T | null>;
}
