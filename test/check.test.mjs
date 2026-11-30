// Ported from supersuit-standards standards/superlink/check.test.mjs (2026-11-30); STANDARD.md and the
// published pages stay there, so the tests that read them stay there too.
// The superlink superstandard's folder test: every valid example passes with nothing to report,
// every code the checker can report has an example under examples/bad that fails with exactly that
// code and nothing else, the manifest lists exactly the checker's codes, and every requirement in
// STANDARD.md names an example that exists. Removing an example, or a rule drifting from its
// example, fails here, and this runs in the site's prebuild, so it fails the build too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CODES, V2_ONLY, checkFile, checkRecord } from '../src/check.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const good = join(here, 'examples', 'good');
const src = join(here, '..', 'src');
const bad = join(here, 'examples', 'bad');
const fileFor = (code) => `${code.replace(':', '-')}.json`;

// A code no file can show would be named here, with the reason. Superlink has none.
const EXEMPT = {};

test('every valid example passes with nothing to report', async () => {
  const files = readdirSync(good).filter((f) => f.endsWith('.json'));
  assert.ok(files.length >= 1, 'at least one valid example');
  for (const f of files) assert.deepEqual(await checkFile(join(good, f)), [], `${f} should pass`);
});

for (const code of CODES) {
  test(`${code} has an example that fails with exactly that code`, async () => {
    if (EXEMPT[code]) return;
    const file = join(bad, fileFor(code));
    assert.ok(existsSync(file), `missing examples/bad/${fileFor(code)}`);
    const codes = [...new Set((await checkFile(file)).map((f) => f.code))];
    assert.deepEqual(codes, [code]);
  });
}

test('examples/bad holds nothing but one file per code', () => {
  const want = CODES.filter((c) => !EXEMPT[c]).map(fileFor).sort();
  assert.deepEqual(readdirSync(bad).filter((f) => !f.startsWith('.')).sort(), want);
});

test('the current manifest (v2) lists exactly the codes the checker reports', () => {
  const manifest = JSON.parse(readFileSync(join(src, 'v2.json'), 'utf8'));
  assert.deepEqual(manifest.codes.map((c) => c.code), CODES);
});

test('the v1 manifest lists every code but the ones v2 added, and says v2 superseded it', () => {
  const manifest = JSON.parse(readFileSync(join(src, 'v1.json'), 'utf8'));
  assert.deepEqual(manifest.codes.map((c) => c.code), CODES.filter((c) => !V2_ONLY.includes(c)));
  assert.equal(manifest.status, 'superseded');
  assert.equal(manifest.superseded_by, 'https://hypercontext.wiki/standards/superlink/v2');
});

// The stored-token form (v2). Each case starts from the valid stored-token send and changes one
// thing, so a finding can only come from that change.
const storedGood = () => JSON.parse(readFileSync(join(good, 'stored-token-send.json'), 'utf8'));
const codesOf = async (rec) => [...new Set((await checkRecord(rec)).map((f) => f.code))];
const setToken = (rec, i, token) => {
  const old = rec.links[i].rid;
  rec.links[i].rid = token;
  rec.links[i].path = `/s/${token}`;
  for (const a of rec.send.approval) if (a.rid === old) a.rid = token;
  for (const e of rec.events) if (e.rid === old) e.rid = token;
  for (const s of rec.shut) if (s.rid === old) s.rid = token;
  return rec;
};

test('stored-token: v1 does not know the form, so a v1 record using it fails wire:shape', async () => {
  const rec = storedGood();
  rec.standard = 'https://hypercontext.wiki/standards/superlink/v1';
  assert.deepEqual(await codesOf(rec), ['wire:shape']);
});

test('stored-token: the path is /<prefix>/<token> and nothing more', async () => {
  for (const path of ['/s/4hM8B2hKSYelOqBg4MHX/honest-primer-on-ai', '/s/4hM8B2hKSYelOqBg4MHX?x=1', '/4hM8B2hKSYelOqBg4MHX', '/S/4hM8B2hKSYelOqBg4MHX', '/a/b/4hM8B2hKSYelOqBg4MHX']) {
    const rec = storedGood();
    rec.links[0].path = path;
    assert.deepEqual(await codesOf(rec), ['wire:shape'], path);
  }
  const rec = storedGood();
  rec.links[0].path = '/share/4hM8B2hKSYelOqBg4MHX';
  assert.deepEqual(await codesOf(rec), [], 'any one lowercase segment is a prefix');
});

test('stored-token: the token is the record id, or wire:claims', async () => {
  const rec = storedGood();
  rec.links[0].path = '/s/DJacm4p7ss3zCk6oHF5z';
  assert.deepEqual(await codesOf(rec), ['wire:claims']);
});

test('stored-token: entropy is length x log2(alphabet size), at least 96 bits', async () => {
  assert.deepEqual(await codesOf(setToken(storedGood(), 0, 'LrrS9xaleaVXkjALa')), [], '17 base62 characters is 101.2 bits');
  assert.deepEqual(await codesOf(setToken(storedGood(), 0, 'nDVR1eZC2kuLRlZL')), ['wire:entropy'], '16 base62 characters is 95.3 bits');
  const hex = storedGood();
  hex.token_alphabet = 'hex';
  setToken(hex, 0, '0123456789abcdef01234567');
  setToken(hex, 1, '89abcdef0123456789abcdef');
  assert.deepEqual(await codesOf(hex), [], '24 hex characters is 96 bits');
});

test('stored-token: the alphabet is declared, known, and every character is in it', async () => {
  const none = storedGood();
  delete none.token_alphabet;
  assert.deepEqual(await codesOf(none), ['wire:entropy']);
  const unknown = storedGood();
  unknown.token_alphabet = 'base1000';
  assert.deepEqual(await codesOf(unknown), ['wire:entropy']);
  assert.deepEqual(await codesOf(setToken(storedGood(), 0, '4hM8B2hKSYelOqBg4MH_')), ['wire:entropy'], '_ is not base62');
});

test('stored-token: a name in the path is still superlink:name-in-link', async () => {
  const rec = storedGood();
  rec.links[0].path = '/reader-a/4hM8B2hKSYelOqBg4MHX';
  assert.deepEqual(await codesOf(rec), ['superlink:name-in-link']);
});

test('stored-token: a read served after the link was shut is superlink:forward-outlives', async () => {
  const rec = storedGood();
  const refused = rec.events.find((e) => e.served === false);
  refused.served = true;
  refused.sign_in_required = false;
  assert.deepEqual(await codesOf(rec), ['superlink:forward-outlives']);
});


