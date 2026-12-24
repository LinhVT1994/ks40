'use server';

import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { approvedRedirect, checkAuthorizeRequest, originFromHeaders } from '../server/oauth';

/** The consent screen's answer: back to the app with a code (or access_denied). Everything is re-checked here. */
export async function decideOAuthAction(form: FormData) {
  const get = (k: string) => { const v = form.get(k); return typeof v === 'string' ? v : undefined; };
  const p = {
    client_id: get('client_id'), redirect_uri: get('redirect_uri'), response_type: 'code',
    code_challenge: get('code_challenge'), code_challenge_method: get('code_challenge_method'), scope: get('scope'),
  };
  const check = await checkAuthorizeRequest(p);
  if (!check.ok) throw new Error(check.error);

  const session = await auth();
  if (!session?.user?.id) redirect('/login');
  const user = await db.user.findUnique({ where: { id: session.user.id }, select: { id: true, status: true, role: true, canWrite: true } });
  if (!user || user.status !== 'ACTIVE') throw new Error('Tài khoản không hoạt động');

  const h = await headers();
  const issuer = originFromHeaders(h);
  const state = get('state');
  if (get('decision') !== 'allow') {
    const back = new URL(check.redirectUri);
    if (state) back.searchParams.set('state', state);
    back.searchParams.set('iss', issuer);
    back.searchParams.set('error', 'access_denied');
    redirect(back.toString());
  }
  const canWrite = get('write') === 'on' && (user.role === 'ADMIN' || user.canWrite);
  redirect(await approvedRedirect(check, { userId: user.id, canWrite, state, issuer }));
}
