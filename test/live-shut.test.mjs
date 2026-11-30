// The live shut list (step 5 of the share-links audit): a signed host with no database reads its shut list
// from a live store at the edge, so a shut needs no deploy. Moved from the library's middleware (2026-11-30),
// where it reads the Edge Config item library_shut; a wiki names its own item.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveShutList } from '../src/live-shut.mjs';

const EC = 'https://edge-config.vercel.com/ecfg_test?token=read-token';
const answering = (body, ok = true) => { const calls = []; const f = async (u) => { calls.push(String(u)); return new Response(JSON.stringify(body), { status: ok ? 200 : 500 }); }; f.calls = calls; return f; };

test('reads the item through the store\'s REST address and adds it to the committed floor, ids only', async () => {
  const fetch = answering(['abcdefabcdef', 'not an id', 42]);
  const read = liveShutList({ url: EC, item: 'wiki_shut', floor: ['zzzzzzzzzzzz'], fetch, now: () => 0 });
  assert.deepEqual(await read(), { list: ['zzzzzzzzzzzz', 'abcdefabcdef'], source: 'live' });
  assert.equal(fetch.calls[0], 'https://edge-config.vercel.com/ecfg_test/item/wiki_shut?token=read-token');
});

test('keeps the answer for a few seconds, then asks again', async () => {
  let t = 0;
  const fetch = answering(['abcdefabcdef']);
  const read = liveShutList({ url: EC, item: 'wiki_shut', fetch, now: () => t, cacheMs: 5000 });
  await read(); t = 4999; await read();
  assert.equal(fetch.calls.length, 1);
  t = 5000; await read();
  assert.equal(fetch.calls.length, 2);
});

test('when the store cannot be read, the floor alone decides, and it says so', async () => {
  const down = async () => { throw new Error('offline'); };
  assert.deepEqual(await liveShutList({ url: EC, item: 'x', floor: ['zzzzzzzzzzzz'], fetch: down })(), { list: ['zzzzzzzzzzzz'], source: 'floor' });
  assert.deepEqual(await liveShutList({ url: EC, item: 'x', floor: [], fetch: answering([], false) })(), { list: [], source: 'floor' });
  assert.deepEqual(await liveShutList({ url: '', item: 'x', floor: ['zzzzzzzzzzzz'] })(), { list: ['zzzzzzzzzzzz'], source: 'floor' }, 'no store configured');
});
