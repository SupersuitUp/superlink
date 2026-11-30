// RULE 7, A FORWARD NEVER OUTLIVES THE LINK IT CAME FROM, for whoever shuts a link: list it and every link
// passed on below it, at any depth, so a host that keeps a shut list (an Edge Config item, a committed
// file) refuses the whole chain. Moved here from the library's mint-guest.mjs --revoke (2026-11-30).

/** `links` is [{ rid, parent }] or a map { rid: parentRid }. Returns the rid and every descendant, once each. */
export function shutWithDescendants(rid, links) {
  const pairs = Array.isArray(links) ? links.map((l) => [l.rid, l.parent ?? null]) : Object.entries(links ?? {});
  const children = new Map();
  for (const [child, parent] of pairs) {
    if (parent == null) continue;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(child);
  }
  const out = [];
  const seen = new Set();
  const queue = [rid];
  while (queue.length) {
    const at = queue.shift();
    if (seen.has(at)) continue;
    seen.add(at);
    out.push(at);
    for (const c of children.get(at) ?? []) queue.push(c);
  }
  return out;
}

/** Whether `rid`, or any link up its chain, is on `shut`. `parent` is its own parent (null for none);
 *  `parents` (rid -> parent rid) gives the rest. Fails closed on a loop or a chain past 16 links. */
export function isChainShut(rid, parent, shut, parents = {}) {
  if (shut.includes(rid)) return true;
  const seen = new Set([rid]);
  let at = parent ?? undefined;
  for (let depth = 1; at; depth += 1) {
    if (depth > 16 || seen.has(at) || shut.includes(at)) return true;
    seen.add(at);
    at = Object.prototype.hasOwnProperty.call(parents, at) ? parents[at] : undefined;
  }
  return false;
}
