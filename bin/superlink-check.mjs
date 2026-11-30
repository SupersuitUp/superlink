#!/usr/bin/env node
// superlink-check <record.json | folder> [--json]: check superlink records against the standard.
// Exit 0 nothing to report, 1 findings, 2 usage or a path that cannot be read.
import { STANDARD, STANDARDS, checkFile, jsonFiles } from '../src/check.mjs';

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log('usage: superlink-check <record.json | folder> [--json]\n\nChecks each superlink record (one send as JSON) against https://standards.supersuit.co/superlink/v2.\nExit 0 nothing to report, 1 findings, 2 usage or unreadable path.');
  process.exit(0);
}
const asJson = args.includes('--json');
const target = args.find((a) => !a.startsWith('--'));
if (!target) { console.error('usage: superlink-check <file.json | folder> [--json]'); process.exit(2); }
let files;
try { files = jsonFiles(target); } catch (err) { console.error(`superlink: cannot read ${target}: ${err.message}`); process.exit(2); }
const report = [];
for (const f of files) for (const finding of await checkFile(f)) report.push({ file: f, ...finding });
if (asJson) console.log(JSON.stringify({ standard: STANDARD, implements: STANDARDS, files: files.length, findings: report }, null, 2));
else if (!report.length) console.log(`superlink: ${files.length} record(s), nothing to report`);
else for (const r of report) console.log(`${r.file}: ${r.code} at ${r.where}: ${r.message}`);
process.exit(report.length ? 1 : 0);

