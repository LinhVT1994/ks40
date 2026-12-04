import { createHash, randomBytes } from 'node:crypto';
import { KEY_NAME_MAX } from './key-limits';

export { KEY_NAME_MAX };

/* Personal API keys: `lnt_` + 32 random bytes. Only the SHA-256 is stored, so a leaked DB can't be replayed. */

export const KEY_PREFIX = 'lnt_';
export const KEYS_PER_USER = 10;

export function generateApiKey() {
  const key = KEY_PREFIX + randomBytes(32).toString('base64url');
  return { key, hash: hashApiKey(key), prefix: key.slice(0, KEY_PREFIX.length + 6) };
}

export const hashApiKey = (key: string) => createHash('sha256').update(key).digest('hex');

/** The token in an `Authorization: Bearer …` header; null when there is none (an empty one counts as none). */
export function bearerToken(header: string | null): string | null {
  if (!header) return null;
  const m = header.match(/^Bearer\s*(.*)$/i);
  if (!m) return header.trim() || null;
  return m[1].trim() || null;
}

export function parseKeyName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.replace(/\s+/g, ' ').trim();
  return name.length >= 1 && name.length <= KEY_NAME_MAX ? name : null;
}
