import Link from 'next/link';
import { cookies } from 'next/headers';
import { Brain } from 'lucide-react';
import { auth } from '@/auth';
import BrandLogo from '@/components/shared/BrandLogo';
import Avatar from '@/components/shared/Avatar';
import { SITE_URL } from '@/lib/seo';
import { brainLinks } from '../server/base';
import { sidebarData, usage } from '../server/store';
import { SIDEBAR_COOKIE } from '../lib/ui';
import BrainTabs, { BrainSidebar } from './BrainNav';
import { fmtBytes } from './format';

/*
 * The frame of the Brain app, laid out like a desktop app: a fixed sidebar (navigation, recent projects,
 * storage, account) and a content area that fills the rest of the window and scrolls on its own.
 * Below lg the sidebar becomes a top bar with tabs.
 */

/** A page in the content area: comfortable margins, capped so text lines stay readable on wide screens. */
export const BRAIN_PAGE = 'mx-auto w-full max-w-[1440px] px-5 py-7 lg:px-10 lg:py-9 animate-in fade-in duration-500';
/** A page that is one canvas filling the content area (the brain map). */
export const BRAIN_PAGE_WIDE = 'w-full p-3 animate-in fade-in duration-500';

function Logo({ href }: { href: string }) {
  return (
    <Link href={href} className="flex min-w-0 items-center gap-2.5" aria-label="Lenote Brain — Dự án">
      <span className="relative shrink-0">
        <BrandLogo size={28} />
        <span className="absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-full bg-violet-600 text-white ring-2 ring-white dark:ring-zinc-900">
          <Brain className="h-2.5 w-2.5" />
        </span>
      </span>
      <span className="truncate text-[15px] font-semibold tracking-tight">
        Lenote <span className="text-violet-600 dark:text-violet-400">Brain</span>
      </span>
    </Link>
  );
}

/** The app's mark alone, for the folded sidebar. */
function Mark({ href }: { href: string }) {
  return (
    <Link href={href} className="relative" aria-label="Lenote Brain — Dự án">
      <BrandLogo size={30} />
      <span className="absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-full bg-violet-600 text-white ring-2 ring-white dark:ring-zinc-900">
        <Brain className="h-2.5 w-2.5" />
      </span>
    </Link>
  );
}

export default async function BrainShell({ children }: { children: React.ReactNode }) {
  const [session, links, jar] = await Promise.all([auth(), brainLinks(), cookies()]);
  const site = links.onBrainHost ? SITE_URL : '';
  const user = session?.user;
  const [recent, use] = user?.id ? await Promise.all([sidebarData(user.id), usage(user.id)]) : [[], null];
  const projects = recent.map(p => ({ ...p, href: links.href(`/${p.id}`) }));
  const nav = {
    home: links.href('/'), map: links.href('/map'), files: links.href('/files'), memory: links.href('/memory'),
    ...(user?.role === 'ADMIN' && user.status !== 'LOCKED' ? { admin: links.href('/admin') } : {}),
  };
  const stored = use ? use.usage.recordBytes + use.usage.fileBytes : 0;
  const quota = use ? use.limits.recordBytes + use.limits.fileBytes : 1;

  return (
    <div className="ui-member-shell flex h-dvh overflow-hidden font-sans text-zinc-800 dark:text-slate-100">
      {/* BrandLogo's gradients have fixed ids and the first copy wins. Keep that copy rendered (zero-size, not
          display:none), or the logo loses its colours on small screens, where the sidebar is hidden. */}
      <BrandLogo size={0} className="absolute" />
      <BrainSidebar
        links={nav}
        projects={projects}
        counts={use ? { projects: use.usage.projects, files: use.usage.files, memories: use.usage.memories } : undefined}
        storage={use ? { used: fmtBytes(stored), total: fmtBytes(quota), percent: (stored / quota) * 100 } : undefined}
        docs={`${site}/docs/brain-api.md`}
        site={`${site}/`}
        account={user ? { name: user.name ?? 'Tài khoản', avatar: <Avatar src={user.image} name={user.name} size={32} />, href: `${site}/settings` } : null}
        login={`${site}/login`}
        logo={<Logo href={nav.home} />}
        mark={<Mark href={nav.home} />}
        initialCollapsed={jar.get(SIDEBAR_COOKIE)?.value === 'collapsed'}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Small screens: logo and account on top, the sections as tabs below. */}
        <header className="z-20 shrink-0 border-b border-[var(--glass-edge)] bg-[var(--glass-fill-strong)] px-3 backdrop-blur-xl lg:hidden">
          <div className="flex h-14 items-center gap-3">
            <Logo href={nav.home} />
            <div className="ml-auto">
              {user ? (
                <a href={`${site}/settings`} title="Tài khoản Lenote"><Avatar src={user.image} name={user.name} size={30} /></a>
              ) : (
                <a href={`${site}/login`} className="ui-pill ui-pill-primary h-9 px-4 text-sm">Đăng nhập</a>
              )}
            </div>
          </div>
          <div className="-mx-3 overflow-x-auto px-3 pb-2"><BrainTabs links={nav} /></div>
        </header>

        <main id="main-content" className="relative z-10 min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
