// Rule 8: the sender sees what each link allows before it is sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approvalLines, approvalRow } from '../src/approval.mjs';

test('four lines, one per allowance, in the standard order', () => {
  assert.deepEqual(approvalLines({ forward: 'off', expires: null }), [
    'Can pass it on: no, only the person it is for reads it',
    'Signs in to comment: no',
    'Expires: never',
    'Opens are seen: yes',
  ]);
  const l = approvalLines({ forward: 'signed-in', expires: '2027-01-31T23:59:59.000Z', signInToComment: true });
  assert.equal(l[0], 'Can pass it on: yes, after the reader signs in');
  assert.equal(l[1], 'Signs in to comment: yes');
  assert.equal(l[2], 'Expires: 2027-01-31');
  assert.equal(approvalLines({ forward: 'open', expires: null })[0], 'Can pass it on: yes, anyone holding the link');
});

test('a host may say how a reader comments and how opens are seen', () => {
  const l = approvalLines({ forward: 'off', expires: null, commentNote: 'the guestbook signs with this link', seenNote: 'how far it is read and how' });
  assert.equal(l[1], 'Signs in to comment: no, the guestbook signs with this link');
  assert.equal(l[3], 'Opens are seen: yes, how far it is read and how');
});

test('an unknown forward setting is refused, never shown as something it is not', () => {
  assert.throws(() => approvalLines({ forward: 'everyone', expires: null }), /forward/);
});

test('approvalRow is the record\'s approval entry for the same four facts', () => {
  assert.deepEqual(approvalRow('abc', { forward: 'open', expires: null }), { rid: 'abc', can_forward: true, sign_in_to_comment: false, expires: null, opens_seen: true });
});
