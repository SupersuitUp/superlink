# Changelog

## 0.1.0 (2026-11-30)

The first release. One package for every superlink host and the standard's checker.

- The signed form, moved from `@supersuit/docusaurus-preset-wiki` with the same behaviour, so every link a wiki already sent still verifies. `signSuperlink` rebuilds a link from its record, so an export never stores a token.
- The stored-token form: `mintStoredToken` (uniform, at least 96 bits, refuses less), `tokenBits`, `parseStoredPath`.
- `shutWithDescendants` and `isChainShut` for rule 7, and `liveShutList`, which reads a host's shut list from a live store at the edge so a shut needs no deploy.
- `approvalLines` and `approvalRow` for rule 8.
- `superlinkRecord`, the export of one send as a v2 record.
- The checker (`checkRecord`, `checkFile`, the `superlink-check` command), moved from the standard's own folder.
