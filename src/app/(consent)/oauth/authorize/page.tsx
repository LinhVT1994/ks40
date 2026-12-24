import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { Check, ShieldAlert, ShieldCheck } from 'lucide-react';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import BrandLogo from '@/components/shared/BrandLogo';
import Avatar from '@/components/shared/Avatar';
import { approvedRedirect, checkAuthorizeRequest, originFromHeaders } from '@/features/mcp/server/oauth';
import { wantsWrite } from '@/features/mcp/lib/oauth';
import { decideOAuthAction } from '@/features/mcp/actions/oauth';
import SwitchAccount from '@/features/mcp/components/SwitchAccount';
import AppIcon from '@/features/mcp/components/AppIcon';

export const metadata: Metadata = { title: 'Cho phép truy cập', robots: { index: false, follow: false } };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** The asking app and Lenote side by side, joined by a dotted line. */
function Pair({ host }: { host: string | null }) {
  return (
    <div className="flex items-center justify-center gap-3" aria-hidden>
      <AppIcon host={host} />
      <span className="flex items-center gap-1.5">
        {[0, 1, 2].map(i => <span key={i} style={{ '--i': i } as React.CSSProperties} className="consent-dot h-1 w-1 rounded-full bg-primary" />)}
        <span className="relative mx-1 flex h-7 w-7 items-center justify-center">
          <span className="consent-halo absolute inset-0 rounded-full bg-emerald-400/40" />
          <span className="consent-shield relative flex h-7 w-7 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
            <ShieldCheck className="h-4 w-4" />
          </span>
        </span>
        {[3, 4, 5].map(i => <span key={i} style={{ '--i': i } as React.CSSProperties} className="consent-dot h-1 w-1 rounded-full bg-primary" />)}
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
  const user = await db.user.findUnique({ where: { id: session.user.id }, select: { name: true, email: true, image: true, role: true, canWrite: true, status: true } });
  if (!user) redirect('/login');

  if (check.login) {
    // Lenote's own app (Cộng đồng): signed in is enough, no consent screen; it only learns who this is.
    const issuer = originFromHeaders(await headers());
    if (user.status !== 'ACTIVE') {
      const back = new URL(check.redirectUri);
      back.searchParams.set('error', 'access_denied');
      if (p.state) back.searchParams.set('state', p.state);
      back.searchParams.set('iss', issuer);
      redirect(back.toString());
    }
    redirect(await approvedRedirect(check, { userId: session.user.id, canWrite: false, state: p.state, issuer }));
  }

  const isWriter = user.role === 'ADMIN' || user.canWrite;
  const askWrite = wantsWrite(p.scope);
  const target = new URL(check.redirectUri);
  const targetLabel = target.protocol === 'http:' || target.protocol === 'https:' ? target.host : target.protocol.replace(':', '');
  const app = check.client.name;

  return (
    <div className="w-full max-w-[30rem]">
    <div className="ui-auth-card !max-w-none !px-6 !py-8 text-center sm:!px-11 sm:!py-11">
      <Pair host={target.protocol === 'https:' ? target.host : null} />
      <h1 className="mt-8 font-display text-2xl text-balance font-semibold leading-snug tracking-tight sm:text-[1.625rem] text-zinc-900 dark:text-white">
        <span className="whitespace-nowrap">{app} muốn truy cập</span> <span className="whitespace-nowrap">tài khoản Lenote của bạn</span>
      </h1>
      <p className="mx-auto mt-3 max-w-[23rem] text-balance text-sm leading-relaxed text-zinc-500 dark:text-slate-400">
        Ứng dụng sẽ có thể truy cập thông tin và nội dung trong tài khoản của bạn, như bài viết và hoạt động trên Lenote.
        Bạn có thể ngắt kết nối bất cứ lúc nào trong <span className="whitespace-nowrap">Cài đặt.</span>
      </p>

      <div className="mt-8 flex items-center gap-3.5 rounded-2xl bg-white/80 p-3 pr-4 text-left shadow-[0_1px_2px_rgba(0,0,0,.04),0_6px_16px_-8px_rgba(0,0,0,.12)] ring-1 ring-zinc-900/[0.06] dark:bg-white/[0.04] dark:shadow-none dark:ring-white/10">
        <span className="relative shrink-0">
          <span className="block rounded-full ring-2 ring-white dark:ring-white/10">
            <Avatar src={user.image} name={user.name} size={44} />
          </span>
          <span className="absolute -bottom-0.5 -right-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-emerald-500 text-white ring-2 ring-white dark:ring-zinc-900">
            <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-zinc-900 dark:text-white">{user.name}</p>
          <p className="truncate text-xs text-zinc-500 dark:text-slate-400">{user.email}</p>
        </div>
      </div>

      <form action={decideOAuthAction} className="mt-8 space-y-3">
        {(['client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state'] as const).map(k => p[k] !== undefined && <input key={k} type="hidden" name={k} value={p[k]} />)}
        {/* Writing is granted when the app asks for it and the account may write, as the switch did by default. */}
        {isWriter && askWrite && <input type="hidden" name="write" value="on" />}
        <button type="submit" name="decision" value="allow"
          className="group relative flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-full bg-primary text-[15px] font-medium text-white shadow-[0_4px_12px_-4px_rgba(0,113,227,.35)] transition duration-200 hover:-translate-y-px hover:brightness-105 hover:shadow-[0_8px_18px_-6px_rgba(0,113,227,.4)] active:translate-y-0 active:scale-[.99] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25">
          <span aria-hidden className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 -skew-x-12 bg-white/25 opacity-0 transition-all duration-700 group-hover:left-[120%] group-hover:opacity-100" />
          <Check className="h-4 w-4" strokeWidth={2} />
          Cho phép
        </button>
        <button type="submit" name="decision" value="deny"
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-[15px] font-semibold text-zinc-700 ring-1 ring-zinc-200 transition duration-200 hover:bg-zinc-50 hover:text-zinc-900 hover:ring-zinc-300 active:scale-[.99] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-zinc-300/50 dark:bg-white/5 dark:text-slate-200 dark:ring-white/10 dark:hover:bg-white/10 dark:hover:text-white">
          Từ chối
        </button>
      </form>

      <p className="mt-7 text-xs leading-relaxed text-zinc-400">
        Cho phép xong, bạn quay lại <b className="font-semibold text-zinc-600 dark:text-slate-300">{targetLabel}</b>.
      </p>
    </div>

      <p className="mt-6 text-center text-sm text-zinc-500 dark:text-slate-400">
        <SwitchAccount back={here} />
      </p>
    </div>
  );
}
