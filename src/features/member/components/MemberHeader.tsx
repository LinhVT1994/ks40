'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Session } from 'next-auth';
import {
  ArrowUpRight, Bell, BookOpen, Bookmark, Compass, FolderOpen, History,
  Menu, PenLine, Search, Settings, ShieldCheck, Store, Users, Workflow, X,
  type LucideIcon,
} from 'lucide-react';
import AnnouncementBanner from '@/components/AnnouncementBanner';
import type { SiteAnnouncement } from '@/features/admin/actions/config';
import { ThemeToggle } from '@/components/ThemeToggle';
import BrandLogo from '@/components/shared/BrandLogo';
import NotificationBell from '@/features/notifications/components/NotificationBell';
import HeaderSearch from './HeaderSearch';
import UserMenu from './UserMenu';
import CartButton from '@/features/shop/components/CartButton';

type NavItem = { href: string; label: string; icon: LucideIcon };

export default function MemberHeader({
  announcement,
  session,
}: {
  announcement?: SiteAnnouncement | null;
  session?: Session | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const user = session?.user as (NonNullable<Session['user']> & { canWrite?: boolean; role?: string }) | undefined;
  const isLoggedIn = !!user;
  const isWriting = pathname.startsWith('/write');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const sidebarRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const topbarRef = useRef<HTMLElement>(null);

  // The bar starts clear and frosts up over the first 120px of scroll; CSS reads --bar-p (0 → 1).
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      topbarRef.current?.style.setProperty('--bar-p', String(Math.min(window.scrollY / 120, 1)));
    };
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); if (frame) window.cancelAnimationFrame(frame); };
  }, [pathname]);

  useEffect(() => {
    setMobileMenuOpen(false);
    setMobileSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    const focusFrame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
      if (event.key !== 'Tab') return;
      const focusable = Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), [tabindex="0"]',
      ) ?? []).filter(element => element.getClientRects().length > 0);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!sidebarRef.current?.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    const desktop = window.matchMedia('(min-width: 1024px)');
    const onResize = () => { if (desktop.matches) setMobileMenuOpen(false); };
    document.addEventListener('keydown', onKeyDown);
    desktop.addEventListener('change', onResize);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      desktop.removeEventListener('change', onResize);
      previousFocus?.focus();
    };
  }, [mobileMenuOpen]);

  if (isWriting) return null;

  const mainNav: NavItem[] = [
    { href: isLoggedIn ? '/' : '/explore', label: 'Khám phá', icon: Compass },
    { href: '/topics', label: 'Chủ đề', icon: FolderOpen },
    { href: '/glossary', label: 'Thuật ngữ', icon: BookOpen },
    { href: '/authors', label: 'Cộng đồng', icon: Users },
    { href: '/shop', label: 'Cửa hàng', icon: Store },
    { href: '/mcp', label: 'MCP', icon: Workflow },
  ];
  const personalNav: NavItem[] = [
    { href: '/bookmarks', label: 'Bài viết đã lưu', icon: Bookmark },
    { href: '/history', label: 'Lịch sử đọc', icon: History },
    { href: '/notifications', label: 'Thông báo', icon: Bell },
  ];
  const active = (href: string) => pathname === href || (href !== '/' && pathname.startsWith(href + '/'));

  const renderNav = (item: NavItem) => (
    <Link key={item.href} href={item.href} title={item.label}
      aria-current={active(item.href) ? 'page' : undefined}
      onClick={() => setMobileMenuOpen(false)}
      className={`ui-sidebar-link ${active(item.href) ? 'is-active' : ''}`}>
      <item.icon size={17} strokeWidth={1.7} />
      <span className="ui-sidebar-label">{item.label}</span>
    </Link>
  );

  return (
    <>
      {mobileMenuOpen && <button type="button" className="ui-sidebar-backdrop" aria-label="Đóng menu điều hướng" onClick={() => setMobileMenuOpen(false)} />}
      <aside id="member-sidebar" ref={sidebarRef} data-focus-hide
        data-open={mobileMenuOpen}
        onTransitionEnd={event => {
          if (event.target === event.currentTarget && event.propertyName === 'transform' && mobileMenuOpen) closeButtonRef.current?.focus();
        }}
        className="ui-sidebar" aria-label="Điều hướng Lenote" role={mobileMenuOpen ? 'dialog' : undefined} aria-modal={mobileMenuOpen ? true : undefined}>
        <div className="ui-sidebar-brand">
          <Link href="/" onClick={() => setMobileMenuOpen(false)} className="flex min-w-0 items-center gap-2.5" aria-label="Lenote — Trang chủ">
            <BrandLogo size={28} /><span className="ui-sidebar-label ui-wordmark">Lenote<span>.dev</span></span>
          </Link>
          <button ref={closeButtonRef} type="button" onClick={() => setMobileMenuOpen(false)}
            className="ui-icon-button" aria-label="Đóng thanh điều hướng"><X size={18} /></button>
        </div>

        <div className="px-3 pb-5">
          <Link href={user?.canWrite ? '/write' : '/explore'} onClick={() => setMobileMenuOpen(false)}
            title={user?.canWrite ? 'Viết bài mới' : 'Khám phá bài viết'} className="ui-sidebar-create">
            {user?.canWrite ? <PenLine size={17} /> : <Compass size={17} />}
            <span className="ui-sidebar-label">{user?.canWrite ? 'Viết bài mới' : 'Khám phá bài viết'}</span>
          </Link>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3">
          <nav aria-label="Thư viện" className="space-y-1">
            <p className="ui-sidebar-label ui-sidebar-heading">Thư viện</p>
            {mainNav.map(renderNav)}
            <button type="button" disabled className="ui-sidebar-link w-full text-left opacity-60" title="Sách & lộ trình — Sắp có">
              <BookOpen size={17} strokeWidth={1.7} />
              <span className="ui-sidebar-label flex flex-1 items-center justify-between gap-2">Sách & lộ trình <span className="text-[10px] text-muted">Sắp có</span></span>
            </button>
          </nav>
          {isLoggedIn && <nav aria-label="Không gian cá nhân" className="mt-7 space-y-1">
            <p className="ui-sidebar-label ui-sidebar-heading">Không gian của bạn</p>
            {personalNav.map(renderNav)}
          </nav>}
          {!isLoggedIn && <div className="ui-sidebar-label mt-9 px-3 text-xs leading-6 text-muted">
            <p className="mb-2 font-medium text-ink">Một chút mỗi ngày.</p>
            <p>Đọc, ghi chú và lưu giữ những điều có ý nghĩa với bạn.</p>
          </div>}
        </div>

        <div className="border-t border-line p-3">
          {user?.role === 'ADMIN' && renderNav({href:'/admin/overview',label:'Quản trị nội dung',icon:ShieldCheck})}
          {isLoggedIn && renderNav({href:'/settings',label:'Cài đặt',icon:Settings})}
          <Link href={isLoggedIn ? '/me' : '/login'} onClick={() => setMobileMenuOpen(false)}
            className="ui-sidebar-link mt-1" title={isLoggedIn ? 'Hồ sơ của bạn' : 'Đăng nhập'}>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{user?.name?.charAt(0).toUpperCase() || 'L'}</span>
            <span className="ui-sidebar-label min-w-0 flex-1 truncate text-xs">{user?.name || 'Đăng nhập để lưu tri thức'}</span>
            <ArrowUpRight className="ui-sidebar-label h-3.5 w-3.5 text-muted" />
          </Link>
        </div>
      </aside>

      <header ref={topbarRef} className="ui-member-topbar" data-focus-hide>
        {announcement && <AnnouncementBanner announcement={announcement} />}
        <div className="ui-topbar-inner">
          {/* lg:min-w-max: in the 3-column grid the logo column must not shrink under the nav. */}
          <div className="flex min-w-0 items-center gap-1 lg:min-w-max">
            <button type="button" className="ui-icon-button lg:hidden"
              aria-label="Mở menu điều hướng" aria-controls="member-sidebar" aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(true)}><Menu size={19} /></button>
            <Link href="/" className="flex items-center gap-2" aria-label="lenote.dev — Trang chủ">
              <BrandLogo size={28} /><span className="ui-wordmark">Lenote<span>.dev</span></span>
            </Link>
          </div>
          <nav aria-label="Điều hướng chính" className="ui-topnav">
            {mainNav.map(item => (
              <Link key={item.href} href={item.href} aria-current={active(item.href) ? 'page' : undefined}
                className={active(item.href) ? 'is-active' : undefined}>{item.label}</Link>
            ))}
          </nav>
          <div className="flex shrink-0 items-center justify-end gap-1 md:gap-1.5">
            <div className="hidden 2xl:block"><HeaderSearch /></div>
            <button type="button" className="ui-icon-button 2xl:hidden" aria-label={mobileSearchOpen ? 'Đóng tìm kiếm' : 'Mở tìm kiếm'}
              aria-expanded={mobileSearchOpen} onClick={() => setMobileSearchOpen(value => !value)}>
              {mobileSearchOpen ? <X size={18} /> : <Search size={18} />}
            </button>
            <ThemeToggle />
            {isLoggedIn && <CartButton />}
            {isLoggedIn && <NotificationBell />}
            {isLoggedIn && user?.canWrite && <Link href="/write" className="ui-topbar-cta hidden md:inline-flex"><PenLine size={14} /> Viết bài</Link>}
            {isLoggedIn ? <UserMenu /> : <Link href="/login" className="ui-topbar-cta">Đăng nhập</Link>}
          </div>
        </div>
        {mobileSearchOpen && <form role="search" className="border-t border-line px-4 py-3 2xl:hidden"
          onSubmit={event => { event.preventDefault(); if (query.trim()) { router.push(`/search?q=${encodeURIComponent(query.trim())}`); setMobileSearchOpen(false); } }}>
          <label htmlFor="mobile-search" className="sr-only">Tìm kiếm bài viết</label>
          <div className="flex items-center gap-2 rounded-xl border border-line bg-panel p-2">
            <Search size={16} className="ml-2 text-muted" />
            <input id="mobile-search" autoFocus value={query} onChange={event => setQuery(event.target.value)}
              onKeyDown={event => { if (event.key === 'Escape') setMobileSearchOpen(false); }}
              className="min-w-0 flex-1 bg-transparent p-1 text-base text-ink outline-none" placeholder="Bạn muốn tìm điều gì?" />
            <button type="submit" className="rounded-lg bg-brand p-2 text-white" aria-label="Tìm kiếm"><ArrowUpRight size={16} /></button>
          </div>
        </form>}
      </header>
    </>
  );
}
