/* What the public pages read from the database (products, categories, page text, translations, settings), kept in
   memory for a few minutes so the next visitor gets it without asking the database again (cache-aside with an expiry).

   - Each answer is kept as a promise from the moment it is asked, so the same question asked twice while the first
     answer is on its way (the layout and the page, or two visitors at once) goes to the database once.
   - Every admin save that changes something the public sees calls publicDataChanged() after writing, so the next page
     shows the change at once (a guard test in tests/unit/public-cache.test.ts checks every action in
     src/app/(admin)/admin/actions.ts). The expiry is only a safety net.
   - An answer that failed, or found nothing, is not kept.
   - At most MAX_ENTRIES answers; the one used least recently goes first.
   - Held in globalThis, like the rate limits: one store per server process, shared by every page and action. One
     server: exact. Several servers: each clears its own on its own saves and the others catch up within the expiry
     (docs/SECURITY.md).
   - PUBLIC_CACHE=off turns it off (every call asks the database). Never anything per visitor here: account pages,
     the admin, sign-ins and the quotation form read the database directly. */

type Entry = { value: Promise<unknown>; expires: number };
type Store = { entries: Map<string, Entry> };

const g = globalThis as unknown as { __monolithPublicCache?: Store };
const store: Store = g.__monolithPublicCache ?? (g.__monolithPublicCache = { entries: new Map() });

export const TTL_MS = 5 * 60_000;
export const MAX_ENTRIES = 500;

const off = () => process.env.PUBLIC_CACHE === 'off';

/** The answer to `key`, from memory while it is fresh, otherwise from `load()` (and then kept). */
export function cached<T>(key: string, load: () => Promise<T>, ttlMs = TTL_MS): Promise<T> {
  if (off()) return load();
  const now = Date.now();
  const hit = store.entries.get(key);
  if (hit && hit.expires > now) {
    // most recently used goes to the end: the oldest is dropped first when the store is full
    store.entries.delete(key);
    store.entries.set(key, hit);
    return hit.value as Promise<T>;
  }
  // asked at once; a load that throws becomes a failed promise like one that rejects
  const entry: Entry = { value: (async () => load())(), expires: now + ttlMs };
  store.entries.delete(key);
  store.entries.set(key, entry);
  while (store.entries.size > MAX_ENTRIES) store.entries.delete(store.entries.keys().next().value as string);
  // not kept: a failure (the next call asks again) or an empty answer (a mistyped address must not fill the store)
  const drop = () => { if (store.entries.get(key) === entry) store.entries.delete(key); };
  entry.value.then((v) => { if (v == null) drop(); }, drop);
  return entry.value as Promise<T>;
}

/** Call after any write the public can see: everything kept is forgotten, so the next page reads the new data. */
export function publicDataChanged(): void {
  store.entries.clear();
}

/** For tests and checks: how many answers are kept now. */
export function publicCacheSize(): number {
  return store.entries.size;
}
