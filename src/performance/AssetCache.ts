/** IndexedDB cache for geodata. Entries are keyed by data version, so a rebuilt world invalidates itself. */
const DB = 'west-bengaluru-twin';
const STORE = 'assets';
let dbp: Promise<IDBDatabase | null> | undefined;
let version = '';

function open(): Promise<IDBDatabase | null> {
  return (dbp ??= new Promise((res) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null); // private windows: fall back to the network
    } catch {
      res(null);
    }
  }));
}

function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return open().then(
    (db) =>
      new Promise((res) => {
        if (!db) return res(undefined);
        const q = run(db.transaction(STORE, mode).objectStore(STORE));
        q.onsuccess = () => res(q.result);
        q.onerror = () => res(undefined);
      }),
  );
}

export const cacheStats = { hits: 0, misses: 0, hitBytes: 0, netBytes: 0 };

/** Workers share the store but must not clear it. */
export function useCacheVersion(v: string) {
  version = v;
}

/** Drop everything cached under an older data version. */
export async function setCacheVersion(v: string) {
  version = v;
  const prev = await tx<string>('readonly', (s) => s.get('version'));
  if (prev !== v) {
    await tx('readwrite', (s) => s.clear());
    await tx('readwrite', (s) => s.put(v, 'version'));
  }
}

export async function cachedFetch(url: string): Promise<ArrayBuffer> {
  const key = `${version}|${url}`;
  const hit = await tx<ArrayBuffer>('readonly', (s) => s.get(key));
  if (hit) {
    cacheStats.hits++; cacheStats.hitBytes += hit.byteLength;
    return hit;
  }
  cacheStats.misses++;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const buf = await r.arrayBuffer(); cacheStats.netBytes += buf.byteLength;
  void tx('readwrite', (s) => s.put(buf, key));
  return buf;
}
