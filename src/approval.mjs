// RULE 8, THE SENDER SEES WHAT THE LINK ALLOWS BEFORE IT IS SENT: the four lines every send card shows,
// one per allowance, and the matching approval row for the record. Moved here from garysheng-books
// apps/web/lib/link-reads.ts (approvalLines) and the library's mint-guest.mjs on 2026-11-30, so every host
// shows the same four lines in the same words.

const PASS = {
  off: 'no, only the person it is for reads it',
  'signed-in': 'yes, after the reader signs in',
  open: 'yes, anyone holding the link',
};

/** opts: { forward, expires (ISO string or null), signInToComment = false, commentNote?, seenNote? } */
export function approvalLines({ forward, expires, signInToComment = false, commentNote, seenNote }) {
  if (!Object.hasOwn(PASS, forward ?? '')) throw new Error(`approvalLines: forward must be off, signed-in or open, got ${forward}`);
  const with_ = (head, note) => (note ? `${head}, ${note}` : head);
  return [
    `Can pass it on: ${PASS[forward]}`,
    with_(`Signs in to comment: ${signInToComment ? 'yes' : 'no'}`, commentNote),
    `Expires: ${expires ? String(expires).slice(0, 10) : 'never'}`,
    with_('Opens are seen: yes', seenNote),
  ];
}

/** The record's approval entry for one link: what approvalLines showed, as data. */
export function approvalRow(rid, { forward, expires, signInToComment = false }) {
  approvalLines({ forward, expires });
  return { rid, can_forward: forward !== 'off', sign_in_to_comment: signInToComment, expires: expires ?? null, opens_seen: true };
}
