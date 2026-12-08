import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import BrandLogo from '@/components/shared/BrandLogo';
import Avatar from '@/components/shared/Avatar';
import { checkAuthorizeRequest } from '@/features/mcp/server/oauth';
import { wantsWrite } from '@/features/mcp/lib/oauth';
import { decideOAuthAction } from '@/features/mcp/actions/oauth';
import SwitchAccount from '@/features/mcp/components/SwitchAccount';

export const metadata: Metadata = { title: 'Cho phép truy cập', robots: { index: false, follow: false } };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** The asking app and Lenote side by side, joined by a dotted line. The app has no logo here, so it gets its initial. */
function Pair({ name }: { name: string }) {
  return (
    <div className="flex items-center justify-center gap-3" aria-hidden>
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-zinc-900 font-display text-2xl font-semibold text-white shadow-sm dark:bg-white dark:text-zinc-900">
        {name.trim().charAt(0).toUpperCase() || '?'}
      </span>
      <span className="flex items-center gap-1">
        {[0, 1, 2].map(i => <span key={i} className="h-1 w-1 rounded-full bg-zinc-300 dark:bg-white/20" />)}
        <span className="mx-1 flex h-7 w-7 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400">
          <ShieldCheck className="h-4 w-4" />
        </span>
        {[0, 1, 2].map(i => <span key={i} className="h-1 w-1 rounded-full bg-zinc-300 dark:bg-white/20" />)}
      </span>
      <span className="flex h-14 w-14 items-center justify-center">
        <BrandLogo size={56} />
      </span>
    </div>
  );
}

/** "Sign in with Lenote" consent screen for MCP clients (Claude, Cursor, VS Code…). */
export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Search> }) {
  const raw = await searchParams;
  const p = Object.fromEntries(Object.keys(raw).map(k => [k, one(raw[k])])) as Record<string, string | undefined>;
  const check = await checkAuthorizeRequest(p);

  if (!check.ok && check.fatal) {
    return (
      <div className="ui-auth-card text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-500/10"><ShieldAlert className="h-6 w-6" /></span>
        <h1 className="mt-5 font-display text-xl font-semibold text-zinc-900 dark:text-white">Không thể kết nối</h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-slate-300">{check.error} Hãy thử kết nối lại từ ứng dụng.</p>
      </div>
    );
  }
  if (!check.ok) {
    // The app is known and its redirect URI checks out: report the error back to it.
    const back = new URL(p.redirect_uri!);
    back.searchParams.set('error', check.error);
    if (p.state) back.searchParams.set('state', p.state);
    redirect(back.toString());
  }

  const here = `/oauth/authorize?${new URLSearchParams(p as Record<string, string>)}`;
  const session = await auth();
  if (!session?.user?.id) redirect(`/login?callbackUrl=${encodeURIComponent(here)}`);
  const user = await db.user.findUnique({ where: { id: session.user.id }, select: { name: true, email: true, image: true, role: true, canWrite: true } });
  if (!user) redirect('/login');

  const isWriter = user.role === 'ADMIN' || user.canWrite;
  const askWrite = wantsWrite(p.scope);
  const target = new URL(check.redirectUri);
  const targetLabel = target.protocol === 'http:' || target.protocol === 'https:' ? target.host : target.protocol.replace(':', '');
  const app = check.client.name;

  return (
    <div className="w-full max-w-[26rem]">
    <div className="ui-auth-card !max-w-none !p-7 text-center sm:!p-9">
      <Pair name={app} />
      <h1 className="mt-7 font-display text-2xl font-semibold leading-snug tracking-tight text-zinc-900 dark:text-white">
        {app} muốn truy cập tài khoản Lenote của bạn
      </h1>

      <div className="mt-6 flex items-center gap-3 rounded-2xl bg-zinc-50 px-3.5 py-3 text-left dark:bg-white/5">
        <Avatar src={user.image} name={user.name} size={36} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-zinc-900 dark:text-white">{user.name}</p>
          <p className="truncate text-xs text-zinc-500">{user.email}</p>
        </div>
      </div>

      <form action={decideOAuthAction} className="mt-6 space-y-2.5">
        {(['client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state'] as const).map(k => p[k] !== undefined && <input key={k} type="hidden" name={k} value={p[k]} />)}
        {/* Writing is granted when the app asks for it and the account may write, as the switch did by default. */}
        {isWriter && askWrite && <input type="hidden" name="write" value="on" />}
        <button type="submit" name="decision" value="allow" className="ui-button w-full justify-center">Cho phép</button>
        <button type="submit" name="decision" value="deny" className="w-full rounded-full py-2.5 text-sm font-semibold text-zinc-600 transition hover:bg-zinc-900/5 hover:text-zinc-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white">Từ chối</button>
      </form>

      <div className="mt-7 flex items-center justify-between gap-3 border-t border-zinc-100 pt-5 dark:border-white/5">
        <Link href="/" aria-label="Lenote — Trang chủ" className="flex items-center gap-1.5">
          <BrandLogo size={22} /><span className="ui-wordmark !text-[15px]">Lenote<span>.dev</span></span>
        </Link>
        <p className="truncate text-xs text-zinc-400">Quay lại <b className="font-semibold text-zinc-600 dark:text-slate-300">{targetLabel}</b></p>
      </div>
    </div>

      <p className="mt-5 text-center text-sm text-zinc-500 dark:text-slate-400">
        Không phải bạn? <SwitchAccount back={here} />
      </p>
    </div>
  );
}
