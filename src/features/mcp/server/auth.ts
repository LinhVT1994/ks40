import 'server-only';

import { db } from '@/lib/db';
import { hashApiKey } from '../lib/keys';
import { isLoginToken } from '../lib/oauth';

/** Who is calling the MCP server, resolved from their key (or OAuth token, which is stored the same way). */
export type Viewer = {
  id: string;
  name: string | null;
  username: string | null;
  role: string;
  /** The account may write articles (ADMIN or canWrite). */
  isWriter: boolean;
  /** The key was granted write access. Writing needs both. */
  keyCanWrite: boolean;
  /** The account may design books over MCP: an admin, or the author of a book. */
  designsBooks?: boolean;
  /** An admin let the account sell in the shop (User.canSell). */
  canSell?: boolean;
  /** What is calling: the OAuth app's name (e.g. "Claude"), or the name the member gave the key. Shown on feed posts. */
  clientName?: string;
};

const TOUCH_EVERY_MS = 5 * 60_000;

/** The viewer for a bearer token, or null when the token is unknown, expired, a login token, or its account is locked. */
export async function viewerFromToken(token: string): Promise<Viewer | null> {
  const row = await db.apiKey.findUnique({
    where: { hash: hashApiKey(token) },
    select: {
      id: true, name: true, canWrite: true, lastUsedAt: true, expiresAt: true, scopes: true, client: { select: { name: true } },
      user: { select: { id: true, name: true, username: true, role: true, status: true, canWrite: true, canSell: true, _count: { select: { books: true } } } },
    },
  });
  if (!row || row.user.status !== 'ACTIVE') return null;
  // A login token (an app signing someone in with Lenote) reads the profile only, never MCP or the other bearer APIs.
  if (isLoginToken(row.scopes)) return null;
  if (row.expiresAt && row.expiresAt <= new Date()) return null;
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
    await db.apiKey.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  }
  const { user } = row;
  return {
    id: user.id, name: user.name, username: user.username, role: user.role,
    isWriter: user.role === 'ADMIN' || user.canWrite,
    keyCanWrite: row.canWrite,
    canSell: user.canSell,
    designsBooks: user.role === 'ADMIN' || user._count.books > 0,
    clientName: (row.client?.name ?? row.name).slice(0, 40),
  };
}
