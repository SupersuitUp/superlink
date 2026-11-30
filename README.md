# @supersuit/superlink

A superlink is a link made for one reader or one thread. It knows who it was made for, who made it, and what its holder may do. This package is the one implementation of [the superlink standard](https://standards.supersuit.co/superlink/v2). Every host and the standard's checker import it, so they cannot drift.

## Which form

The host decides the form, not the link ([the standard's "Which form"](https://standards.supersuit.co/superlink/v2#which-form)).

| The host | The form | In this package |
|---|---|---|
| No database on its read path (a wiki, a static library) | signed: `/s/<rid>.<parent>.<f><exp>.<sig>/<route>` | `mintSuperlink`, `verifySuperlink`, `parseSuperlink`, `canonicalRoute` |
| Reads its own store on every open (a books site, a reading app) | stored-token: `/<prefix>/<token>` | `mintStoredToken`, `tokenBits`, `parseStoredPath` |

## Install

```sh
npm install @supersuit/superlink
```

Node 20 or later. ESM only. No dependencies. The signed form uses Web Crypto only, so it runs in an edge runtime, a browser and Node unchanged.

## Use

```js
import { mintSuperlink, verifySuperlink, liveShutList, mintStoredToken, shutWithDescendants, approvalLines, superlinkRecord, checkRecord } from '@supersuit/superlink';

// The signed form: mint at send time, verify at the edge with no database.
const link = await mintSuperlink(secret, '/library/a-book', { forward: 'signed-in' });
const verdict = await verifySuperlink(secret, link.path, { shut, parents });
// { state: 'open', route, rid, parent, forward } | { state: 'shut' | 'expired', rid } | null

// The stored-token form: 20 base62 characters (about 119 bits) by default. It refuses under 96 bits.
const token = mintStoredToken();

// Rule 7, with no deploy: read the shut list from a live store at the edge.
const shutList = liveShutList({ url: process.env.EDGE_CONFIG, item: 'wiki_shut', floor: committedShut });

// Rule 7: shut a link and every link passed on below it.
const rids = shutWithDescendants(rid, forwards); // forwards: [{ rid, parent }] or { rid: parent }

// Rule 8: the four lines a sender sees before a send.
approvalLines({ forward: 'off', expires: null });

// One send as the standard's record, and the checker.
const findings = await checkRecord(superlinkRecord({ host: 'stored-token', tokenAlphabet: 'base62', /* ... */ }));
```

## The checker

```sh
npx superlink-check <record.json | folder> [--json]
```

Exit 0: nothing to report. Exit 1: findings. Exit 2: usage, or a path that cannot be read. `--help` prints the usage.

## A static host that inlines its edge code

`@supersuit/superlink/signed.mjs` has no imports. A build that inlines its edge middleware as one file may read it with `require.resolve('@supersuit/superlink/signed.mjs')`, strip `export `, and inline it. The tests prove the same bytes.

## What this package does not do

It holds no secret and no store. Each host keeps its own shut list, its own lineage map and its own reads, because the holon that mints a link owns what it learns (rule 10).

## License

MIT
