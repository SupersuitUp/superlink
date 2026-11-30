// The stored-token form: what a host with its own database uses (books.garysheng.com, an artifacts hub).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mintStoredToken, tokenBits, parseStoredPath, TOKEN_ALPHABETS, MIN_TOKEN_BITS } from '../src/stored.mjs';

test('a stored token defaults to 20 base62 characters, about 119 bits', () => {
  const t = mintStoredToken();
  assert.match(t, /^[A-Za-z0-9]{20}$/);
  assert.ok(tokenBits(t, 'base62') > 119 && tokenBits(t, 'base62') < 120);
  assert.notEqual(mintStoredToken(), t);
});

test('every alphabet mints at least 96 bits by default, and only its own characters', () => {
  assert.deepEqual(Object.keys(TOKEN_ALPHABETS), ['hex', 'base36', 'base62', 'base64url']);
  for (const a of Object.keys(TOKEN_ALPHABETS)) {
    const t = mintStoredToken({ alphabet: a });
    assert.ok(TOKEN_ALPHABETS[a].test(t), `${a}: ${t}`);
    assert.ok(tokenBits(t, a) >= MIN_TOKEN_BITS, `${a}: ${tokenBits(t, a)} bits`);
  }
});

test('a token under 96 bits is refused at mint, never made', () => {
  assert.throws(() => mintStoredToken({ alphabet: 'base62', length: 16 }), /96/);
  assert.throws(() => mintStoredToken({ alphabet: 'base1000' }), /alphabet/);
});

test('tokenBits is 0 for a token outside its alphabet or an unknown alphabet', () => {
  assert.equal(tokenBits('abc_', 'base62'), 0);
  assert.equal(tokenBits('abc', 'nope'), 0);
  assert.equal(tokenBits('0123456789abcdef01234567', 'hex'), 96);
});

test('uniform: rejection sampling, so no character is favoured (bytes past the last whole alphabet are dropped)', () => {
  // A source that returns only 255s would bias base62 toward a few characters; it must be skipped, not used.
  let calls = 0;
  const bytes = (n) => { calls += 1; return calls === 1 ? new Uint8Array(n).fill(255) : new Uint8Array(n).fill(1); };
  assert.equal(mintStoredToken({ bytes }), 'B'.repeat(20));
});

test('parseStoredPath reads /<prefix>/<token> and nothing more', () => {
  assert.deepEqual(parseStoredPath('/s/4hM8B2hKSYelOqBg4MHX'), { prefix: 's', token: '4hM8B2hKSYelOqBg4MHX' });
  for (const p of ['/s/4hM8/x', '/s/4hM8?x=1', '/4hM8', '/S/4hM8', '/a/b/4hM8']) assert.equal(parseStoredPath(p), null, p);
});
