import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { BookOpen, FileText, PenLine, ShieldAlert, ShieldCheck } from 'lucide-react';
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
    <div className="flex items-center justify-center gap-3 lg:justify-start" aria-hidden>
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
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-sm ring-1 ring-black/[0.06] dark:bg-white/5 dark:ring-white/10">
        <BrandLogo size={32} />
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

  const perms = [
    { icon: BookOpen, title: 'Đọc nội dung trên Lenote', text: 'Bài viết, thuật ngữ và sản phẩm, với quyền của tài khoản bạn (gồm bài dành cho hội viên nếu bạn đọc được).' },
    { icon: FileText, title: 'Xem bài viết của bạn', text: 'Danh sách bài của bạn, kể cả bản nháp.' },
  ];

  return (
    // Phones: one column. Laptops: a wide card in two halves, who is connecting on the left, what it may do on the right.
    <div className="ui-auth-card !max-w-[28rem] overflow-hidden !p-7 sm:!p-9 lg:grid lg:!max-w-[60rem] lg:grid-cols-[23rem_minmax(0,1fr)] lg:!p-0">
      <section className="lg:flex lg:flex-col lg:border-r lg:border-zinc-100 lg:bg-gradient-to-b lg:from-primary/[0.06] lg:to-transparent lg:p-10 dark:lg:border-white/5">
      <Pair name={app} />
      <h1 className="mt-6 text-center font-display text-[1.375rem] font-semibold leading-snug tracking-tight text-zinc-900 dark:text-white lg:mt-8 lg:text-left lg:text-[1.75rem] lg:leading-tight">
        Kết nối {app} với Lenote
      </h1>
      <p className="mt-1.5 text-center text-sm text-zinc-500 dark:text-slate-400 lg:mt-3 lg:text-left lg:text-[0.9375rem] lg:leading-relaxed">{app} xin quyền truy cập tài khoản Lenote của bạn.</p>

      <div className="mt-6 flex items-center gap-3 rounded-2xl bg-zinc-50 px-3.5 py-3 dark:bg-white/5 lg:mt-8 lg:bg-white lg:shadow-sm lg:ring-1 lg:ring-black/[0.05] dark:lg:bg-white/5 dark:lg:ring-white/10">
        <Avatar src={user.image} name={user.name} size={36} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-zinc-900 dark:text-white">{user.name}</p>
          <p className="truncate text-xs text-zinc-500">{user.email}</p>
        </div>
        <SwitchAccount back={here} />
      </div>
      <p className="mt-auto hidden pt-10 text-xs leading-relaxed text-zinc-400 lg:block">
        Ngắt kết nối bất cứ lúc nào trong <span className="whitespace-nowrap">Cài đặt → MCP &amp; API</span>.
      </p>
      </section>

      <form action={decideOAuthAction} className="mt-6 lg:mt-0 lg:flex lg:flex-col lg:p-10">
        <p className="mb-5 hidden text-sm font-semibold text-zinc-900 dark:text-white lg:block">Quyền được cấp</p>
        {(['client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state'] as const).map(k => p[k] !== undefined && <input key={k} type="hidden" name={k} value={p[k]} />)}

        <ul className="divide-y divide-zinc-100 dark:divide-white/5">
          {perms.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3 py-3 first:pt-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-zinc-900 dark:text-white">{title}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-zinc-500 dark:text-slate-400">{text}</span>
              </span>
            </li>
          ))}
          {isWriter && (
            <li className="py-3">
              <label className="flex cursor-pointer gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400"><PenLine className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-zinc-900 dark:text-white">Viết và {user.role === 'ADMIN' ? 'đăng' : 'gửi duyệt'} bài <span className="ml-1 font-normal text-zinc-400">· tuỳ chọn</span></span>
                  <span className="mt-0.5 block text-xs font-normal leading-relaxed text-zinc-500 dark:text-slate-400">{user.role === 'ADMIN'
                    ? 'Tạo bản nháp, sửa và đăng thẳng bài của bạn (quản trị viên không cần duyệt).'
                    : 'Tạo bản nháp, sửa và gửi duyệt bài của bạn. Bài chỉ lên trang sau khi được duyệt.'}</span>
                </span>
                <input type="checkbox" name="write" defaultChecked={askWrite} className="peer sr-only" />
                <span aria-hidden className="relative mt-1 h-5 w-9 shrink-0 rounded-full bg-zinc-200 transition peer-checked:bg-primary dark:peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40 dark:bg-white/10 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-4" />
              </label>
            </li>
          )}
        </ul>

        <div className="mt-5 grid grid-cols-2 gap-3 lg:mt-auto lg:pt-8">
          <button type="submit" name="decision" value="deny" className="ui-button ui-button-secondary justify-center">Từ chối</button>
          <button type="submit" name="decision" value="allow" className="ui-button justify-center">Cho phép</button>
        </div>

        <p className="mt-5 text-center text-xs leading-relaxed text-zinc-400 lg:mt-4 lg:text-left">
          Cho phép xong, bạn quay lại <b className="font-semibold text-zinc-600 dark:text-slate-300">{targetLabel}</b>. Chỉ cho phép nếu bạn vừa kết nối Lenote từ ứng dụng này.
          <span className="lg:hidden"> Ngắt kết nối bất cứ lúc nào trong <span className="whitespace-nowrap">Cài đặt → MCP &amp; API</span>.</span>
        </p>
      </form>
    </div>
  );
}
