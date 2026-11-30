// The signed form: what a host with no database on its read path uses (a wiki, the library).
// Ported from @supersuit/docusaurus-preset-wiki src/share/superlink.test.ts, where it was born, plus
// an independent HMAC check, so the format cannot drift from what every sent link already carries.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mintSuperlink, verifySuperlink, parseSuperlink, canonicalRoute, MAX_FORWARD_DEPTH } from '../src/signed.mjs';

const S = 'secret-for-tests';
const NOW = Date.parse('2026-10-26T12:00:00Z');

test('a minted superlink opens its one route and says which link it is', async () => {
  const m = await mintSuperlink(S, '/concepts/kenosis', { forward: 'off' });
  assert.match(m.rid, /^[a-z0-9]{12}$/);
  assert.match(m.path, /^\/s\/[a-z0-9]{12}\.0\.n0\.[A-Za-z0-9_-]{22}\/concepts\/kenosis$/);
  assert.deepEqual(await verifySuperlink(S, m.path, { now: NOW }), { state: 'open', route: '/concepts/kenosis', rid: m.rid, parent: null, forward: 'off' });
});

test('the signature is HMAC-SHA256 over the domain, the route and the claims (the published wire)', async () => {
  const m = await mintSuperlink(S, '/library/the-superintelligent-ceo', { forward: 'signed-in' });
  const p = parseSuperlink(m.path);
  const want = createHmac('sha256', S).update(`wiki-superlink:v1:/library/the-superintelligent-ceo\n${p.rid}.0.s0`).digest('base64url').slice(0, 22);
  assert.equal(p.sig, want);
});

test('a token a wiki minted before this package still verifies (fixed vector)', async () => {
  const sig = createHmac('sha256', S).update('wiki-superlink:v1:/concepts/kenosis\nabcdefabcdef.0.n0').digest('base64url').slice(0, 22);
  const v = await verifySuperlink(S, `/s/abcdefabcdef.0.n0.${sig}/concepts/kenosis`, { now: NOW });
  assert.deepEqual(v, { state: 'open', route: '/concepts/kenosis', rid: 'abcdefabcdef', parent: null, forward: 'off' });
});

test('the name of who it is for never rides in the link', async () => {
  const m = await mintSuperlink(S, '/x', { forward: 'off' });
  assert.ok(!/tim/i.test(m.path));
  assert.ok(m.path.length < 80);
});

test('a changed route, rid, setting, or a wrong secret, is not a superlink', async () => {
  const m = await mintSuperlink(S, '/a', { forward: 'off' });
  assert.equal(await verifySuperlink(S, m.path.replace('/a', '/b'), { now: NOW }), null);
  assert.equal(await verifySuperlink(S, m.path.replace('.n0.', '.o0.'), { now: NOW }), null);
  assert.equal(await verifySuperlink('other', m.path, { now: NOW }), null);
  const t = m.path.split('/')[2];
  assert.equal(await verifySuperlink(S, m.path.replace(t.slice(0, 12), 'zzzzzzzzzzzz'), { now: NOW }), null);
  assert.equal(await verifySuperlink('', m.path, { now: NOW }), null);
});

test('a shut link, and every link made from it, answers shut; an expired link answers expired', async () => {
  const parent = await mintSuperlink(S, '/a', { forward: 'signed-in' });
  const child = await mintSuperlink(S, '/a', { forward: 'signed-in', parent: parent.rid });
  assert.equal((await verifySuperlink(S, child.path, { now: NOW })).state, 'open');
  assert.deepEqual(await verifySuperlink(S, child.path, { now: NOW, shut: [parent.rid] }), { state: 'shut', rid: child.rid });
  const old = await mintSuperlink(S, '/a', { forward: 'off', expires: new Date(NOW - 1000) });
  assert.deepEqual(await verifySuperlink(S, old.path, { now: NOW }), { state: 'expired', rid: old.rid });
  const later = await mintSuperlink(S, '/a', { forward: 'off', expires: new Date(NOW + 86_400_000) });
  assert.equal((await verifySuperlink(S, later.path, { now: NOW })).state, 'open');
});

test('a route that is not shareable mints nothing, and canonicalRoute keeps one spelling', async () => {
  assert.equal(await mintSuperlink(S, '/s/abc', { forward: 'off' }), null);
  assert.equal(await mintSuperlink('', '/a', { forward: 'off' }), null);
  assert.equal(canonicalRoute('/concepts/x/'), '/concepts/x');
  assert.equal(canonicalRoute('https://example.wiki/concepts/x?k=1#t'), '/concepts/x');
  assert.equal(canonicalRoute('/a//b'), null);
  assert.equal(canonicalRoute('/../etc'), null);
  assert.equal(parseSuperlink('/s/Q2h1cmNoT2ZUaGVSZWFsTGlm/a'), null);
  assert.equal(parseSuperlink('/s/mint'), null);
});

async function chain() {
  const a = await mintSuperlink(S, '/a', { forward: 'open' });
  const b = await mintSuperlink(S, '/a', { forward: 'open', parent: a.rid });
  const c = await mintSuperlink(S, '/a', { forward: 'open', parent: b.rid });
  return { a, b, c, parents: { [b.rid]: a.rid, [c.rid]: b.rid } };
}

test('a forward of a forward is shut when the original is shut; shutting the middle never shuts above', async () => {
  const { a, b, c, parents } = await chain();
  for (const l of [a, b, c]) assert.equal((await verifySuperlink(S, l.path, { now: NOW, shut: [a.rid], parents })).state, 'shut');
  assert.equal((await verifySuperlink(S, c.path, { now: NOW, shut: [b.rid], parents })).state, 'shut');
  assert.equal((await verifySuperlink(S, a.path, { now: NOW, shut: [b.rid], parents })).state, 'open');
  const lying = { ...parents, [c.rid]: 'zzzzzzzzzzzz' };
  assert.equal((await verifySuperlink(S, c.path, { now: NOW, shut: [a.rid], parents: lying })).state, 'shut');
});

test('a chain deeper than the bound, or a loop, fails closed', async () => {
  const leaf = await mintSuperlink(S, '/a', { forward: 'open', parent: 'p00000000001' });
  const deep = (n) => Object.fromEntries(Array.from({ length: n - 1 }, (_, i) => [`p${String(i + 1).padStart(11, '0')}`, `p${String(i + 2).padStart(11, '0')}`]));
  assert.equal((await verifySuperlink(S, leaf.path, { now: NOW, parents: deep(MAX_FORWARD_DEPTH) })).state, 'open');
  assert.equal((await verifySuperlink(S, leaf.path, { now: NOW, parents: deep(MAX_FORWARD_DEPTH + 1) })).state, 'shut');
  assert.equal((await verifySuperlink(S, leaf.path, { now: NOW, parents: { p00000000001: 'p00000000002', p00000000002: 'p00000000001' } })).state, 'shut');
});

test('signSuperlink rebuilds the exact path of a link from its record, so an export never stores a token', async () => {
  const { signSuperlink } = await import('../src/signed.mjs');
  const m = await mintSuperlink(S, '/library/a-book', { forward: 'signed-in', parent: 'abcdefabcdef', expires: new Date(NOW + 86_400_000) });
  const p = parseSuperlink(m.path);
  const again = await signSuperlink(S, '/library/a-book', { rid: m.rid, parent: 'abcdefabcdef', forward: 'signed-in', expires: new Date(parseInt(p.exp, 36) * 1000) });
  assert.equal(again, m.path);
  assert.equal(await signSuperlink(S, '/library/a-book', { rid: 'NotLower1234', forward: 'off' }), null, 'a rid outside the form is refused');
});
