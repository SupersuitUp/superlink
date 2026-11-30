// The export: one send as the standard's record, which the checker in this package reads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { superlinkRecord } from '../src/record.mjs';
import { checkRecord } from '../src/check.mjs';
import { mintSuperlink } from '../src/signed.mjs';
import { mintStoredToken } from '../src/stored.mjs';

const made = { actor: 'agent', authority: 'test send, run for the sender', at: '2026-11-30T10:00:00.000Z' };

test('a stored-token send exports as a v2 record with nothing to report', async () => {
  const token = mintStoredToken();
  const rec = superlinkRecord({
    host: 'stored-token', tokenAlphabet: 'base62', owner: 'holon:test', page: { route: '/a-book', forward: 'off' },
    links: [{ rid: token, kind: 'personal', parent: null, path: `/s/${token}`, labelFrom: 'sender-records', made, label: 'Reader A' }],
    sentAt: '2026-11-30T11:00:00.000Z', shown: true,
    reads: [{ rid: token, device: 'd1', at: '2026-11-30T12:00:00.000Z' }, { rid: token, device: 'd0', at: '2026-11-30T10:30:00.000Z' }],
  });
  assert.equal(rec.standard, 'https://hypercontext.wiki/standards/superlink/v2');
  assert.deepEqual(await checkRecord(rec), []);
  assert.equal(rec.events.filter((e) => 'label' in e).length, 1, 'the name sits on the mint event only');
  assert.equal(rec.events.find((e) => e.device === 'd0').counted, false, 'a device seen before the send is set aside');
});

test('a signed send with a forward exports with nothing to report, and a shut root shuts its forward', async () => {
  const secret = 's3cret';
  const route = '/library/the-superintelligent-ceo';
  const root = await mintSuperlink(secret, route, { forward: 'open' });
  const fwd = await mintSuperlink(secret, route, { forward: 'open', parent: root.rid });
  const rec = superlinkRecord({
    host: 'wiki', owner: 'holon:company', page: { route, forward: 'open' }, secret,
    links: [
      { rid: root.rid, kind: 'personal', parent: null, path: root.path, labelFrom: 'sender-records', made, label: 'Reader A' },
      { rid: fwd.rid, kind: 'forward', parent: root.rid, path: fwd.path, labelFrom: 'sender-records', made: { ...made, signed_in: true } },
    ],
    sentAt: '2026-11-30T11:00:00.000Z', shown: true,
    reads: [{ rid: fwd.rid, device: 'd2', at: '2026-11-30T12:00:00.000Z' }],
    shut: [{ rid: root.rid, at: '2026-11-30T13:00:00.000Z' }],
  });
  assert.deepEqual(await checkRecord(rec), []);
  rec.events.push({ type: 'read', rid: fwd.rid, device: 'd2', route, at: '2026-11-30T14:00:00.000Z', sign_in_required: false, served: true, counted: true });
  assert.deepEqual([...new Set((await checkRecord(rec)).map((f) => f.code))], ['superlink:forward-outlives']);
});

test('a send whose four lines were not shown exports honestly, and the checker says so', async () => {
  const token = mintStoredToken();
  const rec = superlinkRecord({
    host: 'stored-token', tokenAlphabet: 'base62', owner: 'holon:test', page: { route: '/b', forward: 'off' },
    links: [{ rid: token, kind: 'personal', parent: null, path: `/s/${token}`, labelFrom: 'sender-records', made }],
    sentAt: null, shown: false, reads: [],
  });
  assert.deepEqual([...new Set((await checkRecord(rec)).map((f) => f.code))], ['superlink:send-unseen']);
});
