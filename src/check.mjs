#!/usr/bin/env node
// The superlink standard's checker (https://standards.supersuit.co/superlink/v2, and v1), the one copy.
// Moved here from supersuit-standards standards/superlink/check.mjs on 2026-11-30; the standard's site
// imports it from this package.
//
// A superlink record is one send, as JSON: the page and how far it may travel, every link made for it,
// the approval the sender saw, and what happened through the links afterwards (mint, read and act events,
// and the shut list). This checker proves every one of the ten rules and the wire format of the record's
// host. A signed token is checked with the SAME verifySuperlink every host imports from this package, so
// the checker and the edge cannot disagree about what a valid link is.
//
//   superlink-check <file.json | folder> [--json]
//
// Exit codes: 0 nothing to report, 1 at least one finding, 2 usage or a path that cannot be read.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { verifySuperlink, parseSuperlink } from './signed.mjs';
import { TOKEN_ALPHABETS, MIN_TOKEN_BITS, tokenBits } from './stored.mjs';

export const STANDARD = 'https://hypercontext.wiki/standards/superlink/v2';
const V1 = 'https://hypercontext.wiki/standards/superlink/v1';
/** Every version this checker implements. A published version stays accepted. */
export const STANDARDS = [V1, STANDARD];
/** Codes v2 added; the v1 manifest does not list them. */
export const V2_ONLY = ['wire:entropy'];
const KIND_PREFIX = 'https://hypercontext.wiki/standards/superlink/v';
const FORWARD = ['off', 'signed-in', 'open'];
const FLAG = { off: 'n', 'signed-in': 's', open: 'o' };
const KINDS = ['personal', 'thread', 'forward'];
const RID = /^[a-z0-9]{12}$/;
const PAGE_HOST_PATH = /^\/[^?#]*\?r=([a-z0-9]{12})\.[A-Za-z0-9_-]{16,}$/;
const ALLOWANCES = ['can_forward', 'sign_in_to_comment', 'expires', 'opens_seen'];
// The stored-token form (v2): /<prefix>/<token>, the prefix one lowercase segment, nothing after.
const STORED_TOKEN_PATH = /^\/[a-z0-9-]{1,32}\/([^/?#]+)$/;
// The alphabets and the 96-bit floor come from ./stored.mjs, the code every stored-token host mints with.

/** Every code this checker can report, in the order of the standard. */
export const CODES = [
  'record:parse',
  'self-doc:missing',
  'self-doc:version',
  'superlink:identity-typed',
  'superlink:name-in-link',
  'superlink:provenance',
  'superlink:read-wall',
  'superlink:act-unsigned',
  'superlink:forward-setting',
  'superlink:forward-outlives',
  'superlink:send-unseen',
  'superlink:prerender-counted',
  'superlink:holon-crossed',
  'wire:shape',
  'wire:signature',
  'wire:claims',
  'wire:entropy',
];

const time = (s) => (typeof s === 'string' && !Number.isNaN(Date.parse(s)) ? Date.parse(s) : NaN);
const nonEmpty = (s) => typeof s === 'string' && s.trim().length > 0;

/** Check one parsed record. Returns findings: { code, where, message }. */
export async function checkRecord(rec) {
  const out = [];
  const add = (code, where, message) => out.push({ code, where, message });

  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
    add('record:parse', '$', 'a superlink record is one JSON object');
    return out;
  }

  // The shared property: the record names this version of this kind.
  if (typeof rec.standard !== 'string' || !rec.standard.startsWith(KIND_PREFIX) || !/^v\d+$/.test(rec.standard.slice(KIND_PREFIX.length - 1))) {
    add('self-doc:missing', 'standard', `the record must name ${STANDARD}`);
    return out;
  }
  if (!STANDARDS.includes(rec.standard)) {
    add('self-doc:version', 'standard', `${rec.standard} is not a version this checker implements; it implements ${STANDARDS.join(' and ')}`);
    return out;
  }
  const v2 = rec.standard === STANDARD;

  const page = rec.page ?? {};
  const links = Array.isArray(rec.links) ? rec.links : [];
  const events = Array.isArray(rec.events) ? rec.events : [];
  const shut = Array.isArray(rec.shut) ? rec.shut : [];
  const byRid = new Map(links.map((l) => [l.rid, l]));
  const mintLabels = events.filter((e) => e.type === 'mint' && nonEmpty(e.label)).map((e) => e.label);

  // Rule 6, the page's setting.
  if (!FORWARD.includes(page.forward)) add('superlink:forward-setting', 'page.forward', `forward must be one of ${FORWARD.join(' | ')}`);

  links.forEach((l, i) => {
    const at = `links[${i}]`;

    // Rule 1. Identity is never typed.
    if (l.kind === 'personal' && l.label_from !== 'sender-records') {
      add('superlink:identity-typed', `${at}.label_from`, `a personal link's label comes from the sender's records, never "${l.label_from ?? 'nothing'}"`);
    }

    // Rule 2. A link names an id, never a name.
    if ('label' in l || 'name' in l) add('superlink:name-in-link', at, 'the link itself carries a label or name; only the mint event may');
    if (typeof l.path === 'string') {
      for (const label of mintLabels) {
        const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        if (slug.length >= 3 && l.path.toLowerCase().includes(slug)) add('superlink:name-in-link', `${at}.path`, `the path carries the label "${label}"`);
      }
    }

    // Rule 3. Who made it, on whose authority, and when.
    const made = l.made ?? {};
    if (!nonEmpty(made.actor) || !nonEmpty(made.authority) || Number.isNaN(time(made.at))) {
      add('superlink:provenance', `${at}.made`, 'every link records actor, authority and at; an agent with no request it can point to does not mint');
    }

    // Rule 6. How far it may travel, and a forward traces back.
    if (!KINDS.includes(l.kind)) add('superlink:forward-setting', `${at}.kind`, `kind must be one of ${KINDS.join(' | ')}`);
    if (l.kind === 'forward') {
      if (!byRid.has(l.parent)) add('superlink:forward-setting', `${at}.parent`, 'a forward names the link it came from');
      if (page.forward === 'off') add('superlink:forward-setting', at, 'a forward was made from a page whose forward setting is off');
      if (page.forward === 'signed-in' && made.signed_in !== true) add('superlink:forward-setting', `${at}.made.signed_in`, 'under signed-in, a forward is made only after its reader signs in');
    } else if (l.parent != null) {
      add('superlink:forward-setting', `${at}.parent`, `a ${l.kind} link has no parent; only a forward does`);
    }

    // Rule 10. The minting holon owns what it learns.
    if (l.reports_to !== rec.owner) add('superlink:holon-crossed', `${at}.reports_to`, `the link reports to ${l.reports_to ?? 'nothing'}, not the holon that minted it (${rec.owner ?? 'none named'})`);
  });

  // Rule 2, the events: only the mint event carries a label.
  events.forEach((e, i) => {
    if (e.type !== 'mint' && ('label' in e || 'name' in e)) add('superlink:name-in-link', `events[${i}]`, `a ${e.type} event carries a label; it names the link id only`);
  });

  const linkFor = (e) => byRid.get(e.rid);
  const ancestors = (rid) => {
    const seen = [];
    let cur = byRid.get(rid);
    while (cur && cur.parent && !seen.includes(cur.parent)) { seen.push(cur.parent); cur = byRid.get(cur.parent); }
    return seen;
  };
  const shutAt = (rid) => {
    const hits = shut.filter((s) => s.rid === rid || ancestors(rid).includes(s.rid)).map((s) => time(s.at));
    return hits.length ? Math.min(...hits) : Infinity;
  };

  events.forEach((e, i) => {
    const at = `events[${i}]`;
    const link = linkFor(e);
    if (!link) return;

    // Rule 4. Reading through a valid link needs no sign-in, and opens its one page and nothing else.
    if (e.type === 'read' && e.served !== false) {
      if (e.sign_in_required === true) add('superlink:read-wall', at, 'a read through a valid link was asked to sign in');
      if (e.route != null && e.route !== page.route) add('superlink:read-wall', `${at}.route`, `the link opened ${e.route}, not its one page ${page.route}`);
    }

    // Rule 5. Acting needs sign-in, except on a personal link.
    if (e.type === 'act' && link.kind !== 'personal' && e.signed_in !== true) {
      add('superlink:act-unsigned', at, `a ${e.action ?? 'act'} through a ${link.kind} link without signing in`);
    }

    // Rule 7. A forward never outlives the link it came from.
    if (e.type === 'read' && e.served !== false && time(e.at) >= shutAt(e.rid)) {
      add('superlink:forward-outlives', at, `link ${e.rid} served a read after it, or a link it came from, was shut`);
    }
  });

  // Rule 8. The sender sees what each link allows before it is sent.
  const sent = rec.send ?? null;
  const approved = new Map((Array.isArray(sent?.approval) ? sent.approval : []).map((a) => [a.rid, a]));
  links.filter((l) => l.kind !== 'forward').forEach((l) => {
    const a = approved.get(l.rid);
    const missing = a ? ALLOWANCES.filter((k) => !(k in a)) : ALLOWANCES;
    if (missing.length) add('superlink:send-unseen', `send.approval[${l.rid}]`, `the approval did not show ${missing.join(', ')}`);
  });

  // Rule 9. A render before the send is never the reader.
  const sentAt = time(sent?.sent_at);
  if (!Number.isNaN(sentAt)) {
    const early = new Set(events.filter((e) => e.type === 'read' && time(e.at) < sentAt).map((e) => e.device));
    events.forEach((e, i) => {
      if (e.type === 'read' && early.has(e.device) && e.counted !== false) {
        add('superlink:prerender-counted', `events[${i}]`, `device ${e.device} opened the link before the send was marked, and one of its visits was counted`);
      }
    });
  }

  // The wire format.
  const alphabet = rec.token_alphabet;
  for (const [i, l] of links.entries()) {
    const at = `links[${i}].path`;
    if (v2 && rec.host === 'stored-token') {
      const m = typeof l.path === 'string' ? STORED_TOKEN_PATH.exec(l.path) : null;
      if (!m) { add('wire:shape', at, 'a stored-token superlink is /<prefix>/<token>: one lowercase prefix segment, then the token, and nothing after'); continue; }
      const token = m[1];
      if (token !== l.rid) add('wire:claims', at, `the token is ${token}, the record's id ${l.rid}; a stored token is its own id`);
      if (!Object.hasOwn(TOKEN_ALPHABETS, alphabet ?? '')) {
        add('wire:entropy', 'token_alphabet', `a stored-token record declares its token alphabet, one of ${Object.keys(TOKEN_ALPHABETS).join(' | ')}; got ${alphabet ?? 'none'}`);
      } else if (!TOKEN_ALPHABETS[alphabet].test(token)) {
        add('wire:entropy', at, `the token holds a character outside ${alphabet}`);
      } else {
        const bits = tokenBits(token, alphabet);
        if (bits < MIN_TOKEN_BITS) add('wire:entropy', at, `${token.length} ${alphabet} characters carry ${bits.toFixed(1)} bits; a stored token needs at least ${MIN_TOKEN_BITS}`);
      }
      continue;
    }
    if (rec.host === 'page-host') {
      const m = typeof l.path === 'string' ? PAGE_HOST_PATH.exec(l.path) : null;
      if (!m) add('wire:shape', at, 'a page-host superlink is /<page>?r=<rid>.<sig>');
      else if (m[1] !== l.rid) add('wire:claims', at, `the token names ${m[1]}, the record ${l.rid}`);
      continue;
    }
    const parsed = typeof l.path === 'string' ? parseSuperlink(l.path) : null;
    if (!parsed) { add('wire:shape', at, 'a wiki superlink is /s/<rid>.<parent>.<f><exp>.<sig>/<route>'); continue; }
    const now = time(l.made?.at);
    const verdict = await verifySuperlink(rec.secret ?? '', l.path, { now: Number.isNaN(now) ? 0 : now });
    if (!verdict) { add('wire:signature', at, 'the signature does not cover this route, id, parent, setting and expiry under the share secret'); continue; }
    const claims = [];
    if (parsed.rid !== l.rid) claims.push(`id ${parsed.rid} != ${l.rid}`);
    if ((parsed.parent === '0' ? null : parsed.parent) !== (l.parent ?? null)) claims.push(`parent ${parsed.parent} != ${l.parent ?? '0'}`);
    if (parsed.flag !== FLAG[page.forward]) claims.push(`forward flag ${parsed.flag} != ${FLAG[page.forward] ?? '?'}`);
    if (parsed.route !== page.route) claims.push(`route ${parsed.route} != ${page.route}`);
    if (claims.length) add('wire:claims', at, `the signed token disagrees with the record: ${claims.join('; ')}`);
  }

  return out;
}

/** Read and check one file. A file that is not JSON is record:parse. */
export async function checkFile(file) {
  let rec;
  try {
    rec = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    return [{ code: 'record:parse', where: '$', message: `not JSON: ${err.message}` }];
  }
  return checkRecord(rec);
}


export function jsonFiles(p) {
  if (statSync(p).isFile()) return [p];
  return readdirSync(p).sort().flatMap((n) => jsonFiles(join(p, n))).filter((f) => f.endsWith('.json'));
}
