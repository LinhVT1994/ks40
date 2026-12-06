'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { ArrowUpRight, BookOpen, Brain, ChevronRight, Files, FolderKanban, Lightbulb, PanelLeftClose, PanelLeftOpen, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SIDEBAR_COOKIE } from '../lib/ui';

/*
 * The Brain app's navigation. It needs the current path to mark where you are, so it is a client component:
 *  - BrainSidebar: the sidebar on wide screens. It folds down to an icon rail; the choice is kept in a
 *    cookie so the server renders it the same way on the next visit (no jump on load).
 *  - BrainTabs (default): a row of tabs under the top bar on small screens.
 * Paths are compared without the /brain prefix, so the same code works on brain.lenote.dev (/map) and on
 * the main host (/brain/map).
 */

export type NavProject = { id: string; name: string; error: boolean; href: string };
/** `admin` is set for administrators only: the page with every user's Brain. */
export type NavLinks = { home: string; map: string; files: string; memory: string; admin?: string };

const strip = (p: string) => p.replace(/^\/brain(?=\/|$)/, '') || '/';
const pathOf = (href: string) => strip(new URL(href, 'http://x').pathname);

function initials(name: string) {
  const w = name.split(/[\s\-_–—/.]+/).filter(x => /[\p{L}\p{N}]/u.test(x));
  return ((w[0]?.[0] ?? '') + (w[1]?.[0] ?? '')).toUpperCase() || '·';
}

function useSections(links: NavLinks, counts?: { projects: number; files: number; memories: number }) {
  const path = strip(usePathname() ?? '/');
  const inMap = path.startsWith('/map'), inFiles = path.startsWith('/files'), inMemory = path.startsWith('/memory');
  const inAdmin = path === '/admin' || path.startsWith('/admin/');
  return {
    path,
    sections: [
      { href: links.home, label: 'Dự án', icon: FolderKanban, on: !inMap && !inFiles && !inMemory && !inAdmin, count: counts?.projects },
      { href: links.map, label: 'Bộ não', icon: Brain, on: inMap, count: undefined },
      { href: links.memory, label: 'Memory', icon: Lightbulb, on: inMemory, count: counts?.memories },
      { href: links.files, label: 'File', icon: Files, on: inFiles, count: counts?.files },
      ...(links.admin ? [{ href: links.admin, label: 'Quản trị', icon: ShieldCheck, on: inAdmin, count: undefined }] : []),
    ],
  };
}

type SidebarProps = {
  links: NavLinks;
  projects: NavProject[];
  counts?: { projects: number; files: number; memories: number };
  storage?: { used: string; total: string; percent: number };
  docs: string;
  site: string;
  account: { name: string; avatar: React.ReactNode; href: string } | null;
  login: string;
  logo: React.ReactNode;
  mark: React.ReactNode;
  initialCollapsed: boolean;
};

export function BrainSidebar({ links, projects, counts, storage, docs, site, account, login, logo, mark, initialCollapsed }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const { path, sections } = useSections(links, counts);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? 'collapsed' : 'open'}; path=/; max-age=31536000; samesite=lax`;
  };
  const label = cn('truncate transition-opacity', collapsed && 'sr-only');

  return (
    <aside data-collapsed={collapsed}
      className={cn('relative z-20 hidden shrink-0 flex-col border-r border-[var(--glass-edge)] bg-[var(--glass-fill-strong)] backdrop-blur-xl transition-[width] duration-300 ease-out lg:flex',
        collapsed ? 'w-[76px]' : 'w-[264px]')}>
      {/* A soft colour wash at the top, like the app's icon. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-violet-500/[0.07] via-sky-500/[0.04] to-transparent" />

      <div className={cn('relative flex h-16 shrink-0 items-center', collapsed ? 'justify-center px-2' : 'justify-between pl-5 pr-3')}>
        {collapsed ? mark : logo}
        {!collapsed && (
          <button type="button" onClick={toggle} title="Thu gọn thanh bên" aria-label="Thu gọn thanh bên"
            className="grid h-8 w-8 place-items-center rounded-lg text-zinc-400 transition hover:bg-zinc-500/10 hover:text-zinc-700 dark:hover:text-white">
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className={cn('relative space-y-1', collapsed ? 'px-3' : 'px-3')} aria-label="Brain">
        {!collapsed && <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Không gian</p>}
        {sections.map(s => (
          <Link key={s.href} href={s.href} aria-current={s.on ? 'page' : undefined} title={collapsed ? s.label : undefined}
            className={cn('group flex h-11 items-center gap-3 rounded-2xl text-sm font-medium transition',
              collapsed ? 'justify-center' : 'px-2',
              s.on ? 'bg-white text-zinc-900 shadow-[0_1px_2px_rgb(0_0_0/0.06),0_4px_12px_-4px_rgb(0_0_0/0.08)] ring-1 ring-black/[0.04] dark:bg-white/10 dark:text-white dark:ring-white/10'
                : 'text-zinc-600 hover:bg-white/60 hover:text-zinc-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white')}>
            <span className="grid h-8 w-8 shrink-0 place-items-center">
              <s.icon className={cn('h-[18px] w-[18px] transition', s.on ? 'text-primary' : 'text-zinc-400 group-hover:text-zinc-600 dark:group-hover:text-slate-200')} strokeWidth={s.on ? 2.2 : 1.8} />
            </span>
            <span className={cn(label, 'flex-1')}>{s.label}</span>
            {!collapsed && s.count !== undefined && (
              <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
                s.on ? 'bg-zinc-900/[0.06] text-zinc-700 dark:bg-white/10 dark:text-white' : 'text-zinc-400')}>{s.count.toLocaleString('vi-VN')}</span>
            )}
          </Link>
        ))}
      </nav>

      <div className="relative mt-6 min-h-0 flex-1 overflow-y-auto px-3 pb-2">
        {projects.length > 0 && (
          <>
            {collapsed ? <div className="mx-auto mb-3 h-px w-8 bg-line" /> : (
              <div className="mb-1.5 flex items-center justify-between px-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Gần đây</p>
                <Link href={links.home} className="text-[11px] font-medium text-zinc-400 hover:text-primary">Tất cả</Link>
              </div>
            )}
            <ul className="space-y-0.5">
              {projects.map(p => {
                const at = pathOf(p.href);
                const on = path === at || path.startsWith(`${at}/`);
                return (
                  <li key={p.id}>
                    <Link href={p.href} aria-current={on ? 'page' : undefined} title={p.name}
                      className={cn('relative flex h-9 items-center gap-2.5 rounded-xl text-[13px] transition',
                        collapsed ? 'justify-center' : 'px-2.5',
                        on ? 'bg-zinc-900/[0.05] font-medium text-zinc-900 dark:bg-white/10 dark:text-white' : 'text-zinc-600 hover:bg-white/60 hover:text-zinc-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white')}>
                      {on && !collapsed && <span aria-hidden className="absolute -left-3 top-2 bottom-2 w-[3px] rounded-r-full bg-primary" />}
                      <span className="relative shrink-0">
                        <span className={cn('grid h-6 w-6 place-items-center rounded-lg text-[9.5px] font-semibold ring-1 ring-inset transition',
                          on ? 'bg-primary/10 text-primary ring-primary/20' : 'bg-zinc-500/[0.07] text-zinc-500 ring-zinc-500/10 dark:text-slate-400')}>{initials(p.name)}</span>
                        {p.error && collapsed && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white dark:ring-zinc-900" />}
                      </span>
                      <span className={cn(label, 'min-w-0 flex-1')}>{p.name}</span>
                      {p.error && !collapsed && (
                        <span className="relative flex h-2 w-2 shrink-0" title="Có lỗi trong 24 giờ qua">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-60 motion-reduce:hidden" />
                          <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      <div className="relative shrink-0 space-y-2 p-3">
        {storage && !collapsed && (
          <div className="rounded-2xl border border-line bg-white/50 px-3.5 py-3 dark:bg-white/[0.03]">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-medium text-zinc-700 dark:text-slate-200">Dung lượng</span>
              <span className="text-[11px] tabular-nums text-zinc-400">{storage.percent < 1 ? '< 1' : Math.round(storage.percent)}%</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-500/15">
              <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(3, Math.min(100, storage.percent))}%` }} />
            </div>
            <p className="mt-1.5 text-[11px] tabular-nums text-zinc-500">{storage.used} / {storage.total}</p>
          </div>
        )}

        <div className={cn('flex', collapsed ? 'flex-col items-center gap-1' : 'gap-1')}>
          <a href={docs} target="_blank" rel="noopener" title="Tài liệu API"
            className={cn('flex h-9 items-center gap-2 rounded-xl text-[13px] text-zinc-500 transition hover:bg-white/60 hover:text-zinc-900 dark:hover:bg-white/5 dark:hover:text-white', collapsed ? 'w-9 justify-center' : 'flex-1 px-3')}>
            <BookOpen className="h-4 w-4 shrink-0" /><span className={label}>Tài liệu API</span>
          </a>
          <a href={site} title="Về lenote.dev"
            className={cn('flex h-9 items-center gap-1.5 rounded-xl text-[13px] text-zinc-500 transition hover:bg-white/60 hover:text-zinc-900 dark:hover:bg-white/5 dark:hover:text-white', collapsed ? 'w-9 justify-center' : 'px-3')}>
            <ArrowUpRight className="h-4 w-4 shrink-0" /><span className={label}>lenote.dev</span>
          </a>
        </div>

        {account ? (
          <a href={account.href} title="Tài khoản Lenote"
            className={cn('group flex items-center gap-2.5 rounded-2xl border border-line bg-white/50 transition hover:bg-white dark:bg-white/[0.03] dark:hover:bg-white/[0.07]',
              collapsed ? 'justify-center border-transparent bg-transparent p-1' : 'px-2.5 py-2')}>
            <span className="shrink-0">{account.avatar}</span>
            <span className={cn(label, 'min-w-0 flex-1')}>
              <span className="block truncate text-sm font-semibold text-zinc-800 dark:text-white">{account.name}</span>
              <span className="block text-[11px] text-zinc-500">Tài khoản Lenote</span>
            </span>
            {!collapsed && <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400 transition group-hover:translate-x-0.5" />}
          </a>
        ) : (
          <a href={login} className={cn('ui-pill ui-pill-primary h-9 text-sm', collapsed ? 'w-full px-0' : 'w-full')}>{collapsed ? '→' : 'Đăng nhập'}</a>
        )}

        {collapsed && (
          <button type="button" onClick={toggle} title="Mở rộng thanh bên" aria-label="Mở rộng thanh bên"
            className="mx-auto grid h-9 w-9 place-items-center rounded-xl text-zinc-400 transition hover:bg-white/60 hover:text-zinc-700 dark:hover:bg-white/5 dark:hover:text-white">
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}
      </div>
    </aside>
  );
}

/** Small screens: the three sections as tabs. */
export default function BrainTabs({ links }: { links: NavLinks }) {
  const { sections } = useSections(links);
  return (
    <nav className="flex gap-1" aria-label="Brain">
      {sections.map(s => (
        <Link key={s.href} href={s.href} aria-current={s.on ? 'page' : undefined}
          className={cn('inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm font-medium transition',
            s.on ? 'bg-white text-zinc-900 shadow-sm ring-1 ring-black/5 dark:bg-white/10 dark:text-white' : 'text-zinc-600 hover:bg-zinc-500/10 dark:text-slate-300')}>
          <s.icon className={cn('h-4 w-4', s.on ? 'text-primary' : 'text-zinc-400')} />
          {s.label}
        </Link>
      ))}
    </nav>
  );
}
