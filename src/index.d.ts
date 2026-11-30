export type ForwardMode = 'off' | 'signed-in' | 'open';
export type Alphabet = 'hex' | 'base36' | 'base62' | 'base64url';

// The signed form (a host with no database on its read path).
export const SHARE_PREFIX: '/s/';
export const MAX_FORWARD_DEPTH: number;
export const SUPERLINK_RID: RegExp;
export function canonicalRoute(input: string): string | null;
export function mintSuperlink(secret: string, route: string, opts: { forward: ForwardMode; parent?: string; expires?: Date }): Promise<{ rid: string; path: string } | null>;
export function signSuperlink(secret: string, route: string, opts: { rid: string; parent?: string | null; forward: ForwardMode; expires?: Date }): Promise<string | null>;
export function parseSuperlink(pathname: string): { rid: string; parent: string; flag: string; exp: string; sig: string; route: string } | null;
export type SuperlinkVerdict =
  | { state: 'open'; route: string; rid: string; parent: string | null; forward: ForwardMode }
  | { state: 'shut' | 'expired'; rid: string };
export function verifySuperlink(secret: string, pathname: string, opts?: { now?: number; shut?: readonly string[]; parents?: Readonly<Record<string, string>> }): Promise<SuperlinkVerdict | null>;

// The stored-token form (a host with its own store).
export const TOKEN_ALPHABETS: Record<Alphabet, RegExp>;
export const MIN_TOKEN_BITS: number;
export function tokenBits(token: string, alphabet: string): number;
export function mintStoredToken(opts?: { alphabet?: Alphabet; length?: number; bytes?: (n: number) => Uint8Array }): string;
export function parseStoredPath(path: string): { prefix: string; token: string } | null;

// Rule 7.
export function shutWithDescendants(rid: string, links: ReadonlyArray<{ rid: string; parent?: string | null }> | Readonly<Record<string, string>>): string[];
export function isChainShut(rid: string, parent: string | null, shut: readonly string[], parents?: Readonly<Record<string, string>>): boolean;

export function liveShutList(o: { url: string | undefined; item: string; floor?: readonly string[]; cacheMs?: number; fetch?: typeof fetch; now?: () => number }): () => Promise<{ list: string[]; source: 'live' | 'floor' }>;

// Rule 8.
export function approvalLines(o: { forward: ForwardMode; expires: string | null; signInToComment?: boolean; commentNote?: string; seenNote?: string }): string[];
export function approvalRow(rid: string, o: { forward: ForwardMode; expires: string | null; signInToComment?: boolean }): { rid: string; can_forward: boolean; sign_in_to_comment: boolean; expires: string | null; opens_seen: true };

// The record export.
export const STANDARD_V2: string;
export type Made = { actor: string; authority: string; at: string; signed_in?: boolean };
export function superlinkRecord(o: {
  host: 'wiki' | 'page-host' | 'stored-token';
  tokenAlphabet?: Alphabet;
  owner: string;
  page: { route: string; forward: ForwardMode };
  links: Array<{ rid: string; kind: 'personal' | 'thread' | 'forward'; parent?: string | null; path: string; labelFrom: 'sender-records' | 'typed'; made: Made; label?: string | null; expires?: string | null; signInToComment?: boolean }>;
  sentAt: string | null;
  shown: boolean;
  reads: Array<{ rid: string; device: string; at: string; served?: boolean }>;
  shut?: Array<{ rid: string; at: string }>;
  secret?: string;
}): Record<string, unknown>;

// The checker.
export type Finding = { code: string; where: string; message: string };
export const CODES: string[];
export const V2_ONLY: string[];
export const STANDARD: string;
export const STANDARDS: string[];
export function checkRecord(rec: unknown): Promise<Finding[]>;
export function checkFile(file: string): Promise<Finding[]>;
export function jsonFiles(path: string): string[];
