// THE STORED-TOKEN FORM of a superlink (https://standards.supersuit.co/superlink/v2, "The stored-token
// wire format"). For a host that reads its own store on every open: books.garysheng.com, a reading app.
// The link is /<prefix>/<token>; the token is the link's own id, unguessable, and the store holds what it
// means. Generalized from garysheng-books apps/web/lib/tokens.ts (generateShareToken) on 2026-11-30.

/** The alphabets a stored token may be drawn from, in the standard's order, and the characters each allows. */
export const TOKEN_ALPHABETS = {
  hex: /^[0-9a-f]+$/,
  base36: /^[0-9a-z]+$/,
  base62: /^[0-9A-Za-z]+$/,
  base64url: /^[0-9A-Za-z_-]+$/,
};
const CHARS = {
  hex: '0123456789abcdef',
  base36: '0123456789abcdefghijklmnopqrstuvwxyz',
  base62: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
  base64url: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',
};
/** The least entropy a stored token may carry: length x log2(alphabet size). */
export const MIN_TOKEN_BITS = 96;
const DEFAULT_LENGTH = { hex: 24, base36: 19, base62: 20, base64url: 16 };
const STORED_PATH = /^\/([a-z0-9-]{1,32})\/([^/?#]+)$/;

/** The bits a token carries over its alphabet; 0 when the alphabet is unknown or a character is outside it. */
export function tokenBits(token, alphabet) {
  if (!Object.hasOwn(TOKEN_ALPHABETS, alphabet ?? '') || typeof token !== 'string' || !TOKEN_ALPHABETS[alphabet].test(token)) return 0;
  return token.length * Math.log2(CHARS[alphabet].length);
}

/** A new stored token, uniform over its alphabet (rejection sampling), from a cryptographic source.
 *  Refuses an unknown alphabet or a length under 96 bits rather than mint a guessable link.
 *  opts: { alphabet = 'base62', length = that alphabet's default, bytes?: (n) => Uint8Array } */
export function mintStoredToken({ alphabet = 'base62', length, bytes } = {}) {
  if (!Object.hasOwn(CHARS, alphabet)) throw new Error(`mintStoredToken: unknown alphabet ${alphabet}; one of ${Object.keys(CHARS).join(', ')}`);
  const chars = CHARS[alphabet];
  const n = length ?? DEFAULT_LENGTH[alphabet];
  if (n * Math.log2(chars.length) < MIN_TOKEN_BITS) throw new Error(`mintStoredToken: ${n} ${alphabet} characters is under ${MIN_TOKEN_BITS} bits`);
  const source = bytes ?? ((k) => crypto.getRandomValues(new Uint8Array(k)));
  const limit = 256 - (256 % chars.length);
  let out = '';
  while (out.length < n) {
    for (const b of source(32)) {
      if (b < limit) {
        out += chars[b % chars.length];
        if (out.length === n) break;
      }
    }
  }
  return out;
}

/** /<prefix>/<token> -> { prefix, token }, or null when anything follows the token. */
export function parseStoredPath(path) {
  const m = typeof path === 'string' ? STORED_PATH.exec(path) : null;
  return m ? { prefix: m[1], token: m[2] } : null;
}
