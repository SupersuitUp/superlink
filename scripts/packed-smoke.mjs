// The packed-install check (publish-npm-package section 0, steps 5 and 6): pack the package, install THAT
// tarball into a fresh folder outside this repo, and run the README's example and the CLI through it.
// Refuses a tarball that carries tests, scripts or anything outside the allow-list.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scratch = mkdtempSync(join(tmpdir(), 'superlink-smoke-'));
try {
  const [packed] = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', scratch], { cwd: root, encoding: 'utf8' }));
  const files = packed.files.map((f) => f.path).sort();
  const allowed = /^(src\/[a-z0-9-]+\.(mjs|d\.ts|json)|bin\/superlink-check\.mjs|README\.md|CHANGELOG\.md|LICENSE|package\.json)$/;
  const stray = files.filter((f) => !allowed.test(f));
  if (stray.length) throw new Error(`the tarball carries files outside the allow-list: ${stray.join(', ')}`);
  for (const need of ['src/index.mjs', 'src/signed.mjs', 'src/check.mjs', 'src/index.d.ts', 'bin/superlink-check.mjs']) {
    if (!files.includes(need)) throw new Error(`the tarball is missing ${need}`);
  }
  const app = join(scratch, 'app');
  execFileSync('mkdir', ['-p', app]);
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'smoke', private: true, type: 'module' }));
  execFileSync('npm', ['install', '--no-audit', '--no-fund', '--silent', join(scratch, packed.filename)], { cwd: app });
  writeFileSync(join(app, 'run.mjs'), `
import { mintSuperlink, verifySuperlink, mintStoredToken, superlinkRecord, checkRecord, approvalLines } from '@supersuit/superlink';
const m = await mintSuperlink('s', '/library/a-book', { forward: 'open' });
const v = await verifySuperlink('s', m.path);
if (v.state !== 'open' || v.route !== '/library/a-book') throw new Error('signed form did not round-trip');
const t = mintStoredToken();
const made = { actor: 'agent', authority: 'smoke', at: '2026-11-30T00:00:00.000Z' };
const rec = superlinkRecord({ host: 'stored-token', tokenAlphabet: 'base62', owner: 'o', page: { route: '/b', forward: 'off' },
  links: [{ rid: t, kind: 'personal', path: '/s/' + t, labelFrom: 'sender-records', made }], sentAt: null, shown: true, reads: [] });
const f = await checkRecord(rec);
if (f.length) throw new Error('record export failed the checker: ' + JSON.stringify(f));
if (approvalLines({ forward: 'off', expires: null }).length !== 4) throw new Error('rule 8 lines');
console.log('import ok');
`);
  console.log(execFileSync('node', ['run.mjs'], { cwd: app, encoding: 'utf8' }).trim());
  cpSync(join(root, 'test', 'examples', 'good', 'stored-token-send.json'), join(app, 'rec.json'));
  console.log(execFileSync(join(app, 'node_modules', '.bin', 'superlink-check'), ['rec.json'], { cwd: app, encoding: 'utf8' }).trim());
  console.log(execFileSync(join(app, 'node_modules', '.bin', 'superlink-check'), ['--help'], { cwd: app, encoding: 'utf8' }).split('\n')[0]);
  console.log(`packed ${packed.filename}: ${files.length} files, installed and run outside the repo`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
