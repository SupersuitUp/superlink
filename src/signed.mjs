// THE SIGNED FORM of a superlink (https://standards.supersuit.co/superlink/v2, "The wiki wire format").
// For a host with no database on its read path: a wiki, the Continental Works library. One link to one
// route, carrying an opaque id, the link it was passed on from, the forward setting at mint and an
// optional expiry, all under one signature, so the edge checks it with no lookup:
//
//   /s/<rid>.<parent|0>.<f><exp|0>.<sig>/<route>      f: n (off), s (signed-in), o (open)
//
// Moved here from @supersuit/docusaurus-preset-wiki src/share/superlink.ts and signedRoute.ts
// (canonicalRoute) on 2026-11-30, byte for byte in behaviour: every link a wiki already sent verifies
// the same (test/signed.test.mjs holds an independent HMAC vector).
//
// WHO IT IS FOR NEVER RIDES IN THE LINK. The id-to-person map is written once, at mint, into the
// sender's own store; every read names only the id.
//
// A FORWARD NEVER OUTLIVES ITS PARENT, AT ANY DEPTH (rule 7). The token signs only the immediate parent;
// the rest of the chain is the host's lineage map (rid -> parent rid). The walk starts from the SIGNED
// parent, follows the lineage at most MAX_FORWARD_DEPTH ancestors, and refuses past that bound or on a loop.
//
// SELF-CONTAINED ON PURPOSE: no imports, Web Crypto only, no top-level name beginning with anything a
// host is likely to define, so a static host's build may inline this file into its edge middleware
// (strip `export `) and run the same bytes the package tests prove.

export const SHARE_PREFIX = '/s/';
const SHARE_VIEW_PREFIX = '/share-view';
const SUPERLINK_FLAG = { off: 'n', 'signed-in': 's', open: 'o' };
const SUPERLINK_MODE = { n: 'off', s: 'signed-in', o: 'open' };
const SUPERLINK_DOMAIN = 'wiki-superlink:v1:';
const SUPERLINK_TOKEN = /^([a-z0-9]{12})\.([a-z0-9]{12}|0)\.([nso])([0-9a-z]{1,9})\.([A-Za-z0-9_-]{22})$/;
export const SUPERLINK_RID = /^[a-z0-9]{12}$/;
const superlinkEncoder = new TextEncoder();

/** How many ancestors the edge walks. A longer chain is refused unread (fail closed). */
export const MAX_FORWARD_DEPTH = 16;

/** A site-absolute route with one leading slash, no trailing slash (except the root), no query or
 *  fragment. Null for anything that is not a plain in-site route, or that is inside the share space. */
export function canonicalRoute(input) {
  if (typeof input !== 'string' || input === '') return null;
  let route = input;
  if (/^https?:\/\//i.test(route)) {
    try { route = new URL(route).pathname; } catch { return null; }
  }
  route = route.split('#')[0].split('?')[0];
  if (!route.startsWith('/')) return null;
  if (route.includes('//') || route.includes('..')) return null;
  if (!/^[A-Za-z0-9\-._~/%]*$/.test(route)) return null;
  if (route.length > 1) route = route.replace(/\/+$/, '');
  if (route === '/s' || route.startsWith(SHARE_PREFIX) || route.startsWith(SHARE_VIEW_PREFIX)) return null;
  return route || '/';
}

function superlinkB64url(bytes) {
  let binary = '';
  const view = new Uint8Array(bytes);
  for (let i = 0; i < view.length; i += 1) binary += String.fromCharCode(view[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function superlinkSign(secret, message) {
  const key = await crypto.subtle.importKey('raw', superlinkEncoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return superlinkB64url(await crypto.subtle.sign('HMAC', key, superlinkEncoder.encode(SUPERLINK_DOMAIN + message))).slice(0, 22);
}

function superlinkNewRid() {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

const superlinkBody = (route, rid, parent, flag, exp) => `${route}\n${rid}.${parent}.${flag}${exp}`;

/** The path of the link with this rid, parent, setting and expiry: the same bytes mintSuperlink made, so a
 *  host or an export rebuilds a link from its record and never stores the token. Null with no secret, an
 *  unshareable route, or a rid or parent outside the form. opts: { rid, parent?, forward, expires?: Date } */
export async function signSuperlink(secret, route, opts = {}) {
  const canonical = canonicalRoute(route);
  if (!secret || canonical === null || !SUPERLINK_RID.test(opts.rid ?? '')) return null;
  if (opts.parent != null && !SUPERLINK_RID.test(opts.parent)) return null;
  const parent = opts.parent ?? '0';
  const exp = opts.expires ? Math.floor(opts.expires.getTime() / 1000).toString(36) : '0';
  const flag = SUPERLINK_FLAG[opts.forward] ?? 'n';
  const sig = await superlinkSign(secret, superlinkBody(canonical, opts.rid, parent, flag, exp));
  const token = `${opts.rid}.${parent}.${flag}${exp}.${sig}`;
  return canonical === '/' ? `${SHARE_PREFIX}${token}` : `${SHARE_PREFIX}${token}${canonical}`;
}

/** A new superlink to one route: { rid, path }. Null with no secret or an unshareable route.
 *  opts: { forward: 'off'|'signed-in'|'open', parent?: rid, expires?: Date }. A parent outside the form is
 *  dropped, as the wiki always did. */
export async function mintSuperlink(secret, route, opts = {}) {
  if (!secret || canonicalRoute(route) === null) return null;
  const rid = superlinkNewRid();
  const parent = opts.parent && SUPERLINK_RID.test(opts.parent) ? opts.parent : null;
  return { rid, path: await signSuperlink(secret, route, { ...opts, rid, parent }) };
}

/** /s/<token>/<route> -> { rid, parent, flag, exp, sig, route }, or null when it is not shaped like one. */
export function parseSuperlink(pathname) {
  if (typeof pathname !== 'string' || !pathname.startsWith(SHARE_PREFIX)) return null;
  const rest = pathname.slice(SHARE_PREFIX.length);
  const slash = rest.indexOf('/');
  const m = SUPERLINK_TOKEN.exec(slash === -1 ? rest : rest.slice(0, slash));
  if (!m) return null;
  const route = canonicalRoute(slash === -1 ? '/' : rest.slice(slash));
  if (route === null) return null;
  return { rid: m[1], parent: m[2], flag: m[3], exp: m[4], sig: m[5], route };
}

/** Whether a link, or any link up its chain, no longer opens. `parent` is the signed parent ('0' or
 *  null for none); every hop above it comes from `parents` (rid -> parent rid). */
function superlinkChainShut(rid, parent, shut, parents) {
  if (shut.includes(rid)) return true;
  const seen = new Set([rid]);
  let at = parent === '0' || parent == null ? undefined : parent;
  for (let depth = 1; at; depth += 1) {
    if (depth > MAX_FORWARD_DEPTH || seen.has(at) || shut.includes(at)) return true;
    seen.add(at);
    at = Object.prototype.hasOwnProperty.call(parents, at) ? parents[at] : undefined;
  }
  return false;
}

/** The verdict on a superlink path: { state: 'open', route, rid, parent, forward }, { state: 'shut' |
 *  'expired', rid }, or null when it is not a genuine superlink under this secret.
 *  opts: { now?: ms, shut?: rid[], parents?: { rid: parentRid } } */
export async function verifySuperlink(secret, pathname, opts = {}) {
  const p = parseSuperlink(pathname);
  if (!p || !secret) return null;
  const expected = await superlinkSign(secret, superlinkBody(p.route, p.rid, p.parent, p.flag, p.exp));
  if (expected.length !== p.sig.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= expected.charCodeAt(i) ^ p.sig.charCodeAt(i);
  if (diff !== 0) return null;
  if (superlinkChainShut(p.rid, p.parent, opts.shut ?? [], opts.parents ?? {})) return { state: 'shut', rid: p.rid };
  if (p.exp !== '0' && parseInt(p.exp, 36) * 1000 <= (opts.now ?? Date.now())) return { state: 'expired', rid: p.rid };
  return { state: 'open', route: p.route, rid: p.rid, parent: p.parent === '0' ? null : p.parent, forward: SUPERLINK_MODE[p.flag] };
}
