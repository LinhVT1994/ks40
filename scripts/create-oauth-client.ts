/*
 * Make a login client: one of Lenote's own apps (Cộng đồng) that signs people in with their Lenote account. It gets a
 * secret, skips the consent screen, and may only read the profile (scopes profile, email). The secret is printed once
 * and only its hash is kept; run again with --rotate <client_id> for a new one.
 *
 *   npx tsx scripts/create-oauth-client.ts --name "Cộng đồng" \
 *     --redirect https://community.lenote.dev/api/auth/callback/lenote \
 *     --redirect http://localhost:3001/api/auth/callback/lenote
 *   npx tsx scripts/create-oauth-client.ts --rotate <client_id>
 */
import { randomBytes } from 'node:crypto';
import { db } from '@/lib/db';
import { hashApiKey } from '@/features/mcp/lib/keys';
import { isAllowedRedirectUri } from '@/features/mcp/lib/oauth';

function args() {
  const out: { name?: string; rotate?: string; redirects: string[] } = { redirects: [] };
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--name') out.name = a[++i];
    else if (a[i] === '--redirect') out.redirects.push(a[++i]);
    else if (a[i] === '--rotate') out.rotate = a[++i];
    else throw new Error(`Unknown argument: ${a[i]}`);
  }
  return out;
}

async function main() {
  const { name, rotate, redirects } = args();
  const secret = 'lns_' + randomBytes(32).toString('base64url');
  if (rotate) {
    const c = await db.oAuthClient.update({ where: { id: rotate }, data: { secretHash: hashApiKey(secret) } });
    console.log(`New secret for "${c.name}" (${c.id}); the old one stops working now.\nclient_secret: ${secret}`);
    return;
  }
  if (!name?.trim()) throw new Error('--name is required');
  if (!redirects.length || !redirects.every(isAllowedRedirectUri)) throw new Error('Give one or more valid --redirect URIs');
  const c = await db.oAuthClient.create({ data: { name: name.trim(), redirectUris: [...new Set(redirects)], secretHash: hashApiKey(secret) } });
  console.log(`Login client "${c.name}"\nclient_id:     ${c.id}\nclient_secret: ${secret}\nKeep the secret in the app's env; it is not shown again.`);
}

main().then(() => db.$disconnect(), async e => { console.error(e instanceof Error ? e.message : e); await db.$disconnect(); process.exit(1); });
