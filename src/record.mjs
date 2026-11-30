// THE EXPORT: one send as the superlink standard's record (v2), the JSON its checker reads. A host gives
// its links, whether the four lines were shown, the reads by device and the shut list; this writes the
// events the rules read. The name sits on the mint event only; every other event names the link id.
// Generalized from garysheng-books lib/shelf/links.ts and the library's superlink-export.mjs (2026-11-30).
import { approvalRow } from './approval.mjs';

export const STANDARD_V2 = 'https://hypercontext.wiki/standards/superlink/v2';

/**
 * o: { host: 'wiki' | 'page-host' | 'stored-token', tokenAlphabet?, owner, page: { route, forward },
 *      links: [{ rid, kind, parent, path, labelFrom, made, label?, expires?, signInToComment? }],
 *      sentAt, shown (the sender saw the four lines), reads: [{ rid, device, at, served? }],
 *      shut?: [{ rid, at }], secret? (a test send only; a real record never carries one) }
 */
export function superlinkRecord(o) {
  const sent = o.sentAt ? Date.parse(o.sentAt) : NaN;
  const reads = [...(o.reads ?? [])].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const early = new Set(Number.isNaN(sent) ? [] : reads.filter((r) => Date.parse(r.at) < sent).map((r) => r.device));
  const rec = {
    standard: STANDARD_V2,
    host: o.host,
    ...(o.host === 'stored-token' ? { token_alphabet: o.tokenAlphabet } : {}),
    owner: o.owner,
    page: { route: o.page.route, forward: o.page.forward },
    links: o.links.map((l) => ({
      rid: l.rid, kind: l.kind, parent: l.parent ?? null, path: l.path,
      label_from: l.labelFrom, reports_to: o.owner, made: l.made,
    })),
    send: {
      sent_at: o.sentAt ?? null,
      approval: o.shown
        ? o.links.filter((l) => l.kind !== 'forward').map((l) => approvalRow(l.rid, { forward: o.page.forward, expires: l.expires ?? null, signInToComment: l.signInToComment ?? false }))
        : [],
    },
    events: [
      ...o.links.map((l) => ({ type: 'mint', rid: l.rid, ...(l.label != null ? { label: l.label } : {}), at: l.made?.at ?? null })),
      ...reads.map((r) => ({
        type: 'read', rid: r.rid, device: r.device, route: o.page.route, at: r.at,
        sign_in_required: false, served: r.served !== false, counted: !early.has(r.device),
      })),
    ],
    shut: o.shut ?? [],
  };
  if (o.secret) rec.secret = o.secret;
  return rec;
}
