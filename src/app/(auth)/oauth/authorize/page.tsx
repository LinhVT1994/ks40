import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { BookOpen, Check, FileText, PenLine, ShieldAlert } from 'lucide-react';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import BrandLogo from '@/components/shared/BrandLogo';
import Avatar from '@/components/shared/Avatar';
import { checkAuthorizeRequest } from '@/features/mcp/server/oauth';
import { wantsWrite } from '@/features/mcp/lib/oauth';
import { decideOAuthAction } from '@/features/mcp/actions/oauth';

export const metadata: Metadata = { title: 'Cho phép truy cập', robots: { index: false, follow: false } };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** "Sign in with Lenote" consent screen for MCP clients (Claude, Cursor, VS Code…). */
export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Search> }) {
  const raw = await searchParams;
  const p = Object.fromEntries(Object.keys(raw).map(k => [k, one(raw[k])])) as Record<string, string | undefined>;
  const check = await checkAuthorizeRequest(p);

  if (!check.ok && check.fatal) {
    return (
      <div className="ui-auth-card relative z-10">
        <BrandLogo size={40} />
        <h1 className="mt-6 text-2xl font-semibold font-display text-zinc-900 dark:text-white">Không thể kết nối</h1>
        <p className="mt-3 flex items-start gap-2 text-sm text-zinc-600 dark:text-slate-300"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" /> {check.error} Hãy thử kết nối lại từ ứng dụng.</p>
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

  const session = await auth();
  if (!session?.user?.id) {
    const here = `/oauth/authorize?${new URLSearchParams(p as Record<string, string>)}`;
    redirect(`/login?callbackUrl=${encodeURIComponent(here)}`);
  }
  const user = await db.user.findUnique({ where: { id: session.user.id }, select: { name: true, email: true, image: true, role: true, canWrite: true } });
  if (!user) redirect('/login');

  const isWriter = user.role === 'ADMIN' || user.canWrite;
  const askWrite = wantsWrite(p.scope);
  const target = new URL(check.redirectUri);
  const targetLabel = target.protocol === 'http:' || target.protocol === 'https:' ? target.host : target.protocol.replace(':', '');

  const perms = [
    { icon: BookOpen, text: 'Đọc bài viết, thuật ngữ và sản phẩm với quyền của tài khoản bạn (gồm bài dành cho hội viên nếu bạn đọc được).' },
    { icon: FileText, text: 'Xem danh sách bài viết của bạn, kể cả bản nháp.' },
  ];

  return (
    <div className="ui-auth-card relative z-10">
      <BrandLogo size={40} />
      <h1 className="mt-6 text-2xl font-semibold tracking-tight font-display text-zinc-900 dark:text-white">Cho phép truy cập</h1>
      <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-slate-300">
        <b className="text-zinc-900 dark:text-white">{check.client.name}</b> muốn kết nối với tài khoản Lenote của bạn qua MCP.
      </p>

      <div className="mt-5 flex items-center gap-3 rounded-xl border border-zinc-200 dark:border-white/10 px-3.5 py-3">
        <Avatar src={user.image} name={user.name} size={32} />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-zinc-800 dark:text-white">{user.name}</p>
          <p className="truncate text-xs text-zinc-500">{user.email}</p>
        </div>
      </div>

      <form action={decideOAuthAction} className="mt-5 space-y-5">
        {(['client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state'] as const).map(k => p[k] !== undefined && <input key={k} type="hidden" name={k} value={p[k]} />)}

        <ul className="space-y-2.5">
          {perms.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-2.5 text-sm text-zinc-700 dark:text-slate-200"><Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> {text}</li>
          ))}
          {isWriter && (
            <li>
              <label className="flex items-start gap-2.5 text-sm text-zinc-700 dark:text-slate-200 cursor-pointer">
                <input type="checkbox" name="write" defaultChecked={askWrite} className="mt-0.5 h-4 w-4 accent-[var(--color-primary,#b4532a)]" />
                <span><PenLine className="mr-1 inline h-4 w-4 text-primary" /> {user.role === 'ADMIN'
                  ? 'Viết và đăng bài: tạo bản nháp, sửa và đăng thẳng bài của bạn (quản trị viên không cần duyệt).'
                  : 'Viết bài: tạo bản nháp, sửa và gửi duyệt bài của bạn. Bài chỉ lên trang sau khi quản trị viên duyệt.'}</span>
              </label>
            </li>
          )}
        </ul>

        <p className="text-xs leading-relaxed text-zinc-500">
          Sau khi cho phép, bạn sẽ được chuyển về <b className="text-zinc-700 dark:text-slate-300 break-all">{targetLabel}</b>. Chỉ cho phép nếu bạn vừa kết nối Lenote từ ứng dụng này.
          Bạn có thể ngắt kết nối bất cứ lúc nào trong Cài đặt → MCP & API.
        </p>

        <div className="grid grid-cols-2 gap-3">
          <button type="submit" name="decision" value="deny" className="ui-button ui-button-secondary justify-center">Từ chối</button>
          <button type="submit" name="decision" value="allow" className="ui-button justify-center"><Check className="h-4 w-4" /> Cho phép</button>
        </div>
      </form>
    </div>
  );
}
