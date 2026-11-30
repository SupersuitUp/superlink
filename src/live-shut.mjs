// THE LIVE SHUT LIST (step 5 of the share-links audit, 2026-11-30): a signed host has no database on its read
// path, so its shut list used to be a committed file and a shut waited for a deploy. This reads a small list of
// rids from a live store at the edge (a Vercel Edge Config item, read through its REST address with no package),
// adds it to the committed floor, keeps the answer a few seconds per instance, and falls back to the floor alone
// when the store cannot be read. Moved here from the Continental Works library's middleware, which reads
// library_shut the same way. Pass the result to verifySuperlink's `shut`, with the host's lineage as `parents`, and
// a forward of a forward is shut with its root at once.
//
// Self-contained (no imports, fetch and Web Crypto only) so a static host can inline it beside signed.mjs.

const LIVE_SHUT_RID = /^[A-Za-z0-9_-]{6,64}$/;

/** opts: { url (the store's connection string, e.g. process.env.EDGE_CONFIG), item, floor = [], cacheMs = 5000,
 *  fetch = globalThis.fetch, now = Date.now }. Returns an async function answering { list, source: 'live' | 'floor' }. */
export function liveShutList({ url, item, floor = [], cacheMs = 5000, fetch: get = globalThis.fetch, now = Date.now } = {}) {
  let cache = { at: 0, list: null };
  return async function shutList() {
    if (!url || !item) return { list: [...floor], source: 'floor' };
    if (cache.list && now() - cache.at < cacheMs) return { list: cache.list, source: 'live' };
    try {
      const store = new URL(url);
      const r = await get(`${store.origin}${store.pathname.replace(/\/$/, '')}/item/${encodeURIComponent(item)}?token=${encodeURIComponent(store.searchParams.get('token') || '')}`);
      if (!r.ok) return { list: [...floor], source: 'floor' };
      const extra = await r.json();
      const list = [...new Set([...floor, ...(Array.isArray(extra) ? extra.filter((x) => typeof x === 'string' && LIVE_SHUT_RID.test(x)) : [])])];
      cache = { at: now(), list };
      return { list, source: 'live' };
    } catch {
      return { list: [...floor], source: 'floor' };
    }
  };
}
