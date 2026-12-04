'use server';

import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { checkAuthorizeRequest, issueCode, originFromHeaders } from '../server/oauth';

/** The consent screen's answer: back to the app with a code (or access_denied). Everything is re-checked here. */
export async function decideOAuthAction(form: FormData) {
  const get = (k: string) => { const v = form.get(k); return typeof v === 'string' ? v : undefined; };
  const p = {
    client_id: get('client_id'), redirect_uri: get('redirect_uri'), response_type: 'code',
    code_challenge: get('code_challenge'), code_challenge_method: get('code_challenge_method'),
  };
  const check = await checkAuthorizeRequest(p);
  if (!check.ok) throw new Error(check.error);

  const session = await auth();
  if (!session?.user?.id) redirect('/login');
  const user = await db.user.findUnique({ where: { id: session.user.id }, select: { id: true, status: true, role: true, canWrite: true } });
  if (!user || user.status !== 'ACTIVE') throw new Error('Tài khoản không hoạt động');

  const h = await headers();
  const issuer = originFromHeaders(h);
  // TEMP debug (remove)
  (await import('node:fs')).appendFileSync('/private/tmp/claude-501/-Users-rin-Desktop-Workspace-ks40/023190b2-d4e6-43cc-b67d-909aa3ba89bd/scratchpad/mcp-trace.log', JSON.stringify({ t: new Date().toISOString(), name: 'consent', issuer, host: h.get('host'), xfh: h.get('x-forwarded-host'), xfp: h.get('x-forwarded-proto'), head: {}, body: '', out: '', m: 'ACTION', url: '', status: 0 }) + '\n');
  const back = new URL(check.redirectUri);
  const state = get('state');
  if (state) back.searchParams.set('state', state);
  back.searchParams.set('iss', issuer);

  if (get('decision') !== 'allow') {
    back.searchParams.set('error', 'access_denied');
    redirect(back.toString());
  }
  const canWrite = get('write') === 'on' && (user.role === 'ADMIN' || user.canWrite);
  const code = await issueCode({ clientId: check.client.id, userId: user.id, redirectUri: check.redirectUri, codeChallenge: check.codeChallenge, canWrite });
  back.searchParams.set('code', code);
  redirect(back.toString());
}
