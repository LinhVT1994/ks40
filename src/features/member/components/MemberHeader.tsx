'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent as ReactMouseEvent } from 'react';
import { usePathname } from 'next/navigation';
import type { Session } from 'next-auth';
import {
  ArrowUpRight, Bookmark, Brain, Clapperboard, Compass, FolderOpen, History,
  Library, LayoutGrid, Menu, MessagesSquare, Moon, PenLine, Search, Settings, ShieldCheck, ShoppingCart, Store, Sun, Users, X,
  type LucideIcon, NotebookPen } from 'lucide-react';
import { useTheme } from 'next-themes';
import { notesEntryUrl } from '@/features/notes/host';
import { communityEntryUrl } from '@/features/community/lib/host';
import { communityEnabled } from '@/features/community/lib/enabled';
import { useThemeSwitch } from '@/hooks/useThemeSwitch';
import AnnouncementBanner from '@/components/AnnouncementBanner';
import type { SiteAnnouncement } from '@/features/admin/actions/config';
import BrandLogo from '@/components/shared/BrandLogo';
import NotificationBell from '@/features/notifications/components/NotificationBell';
import HeaderSearch from './HeaderSearch';
import SearchOverlay from './SearchOverlay';
import UserMenu from './UserMenu';
import CartButton from '@/features/shop/components/CartButton';
import { brainEntryUrl, showBrainLink } from '@/features/brain/lib/host';

const noopSubscribe = () => () => {};

type NavItem = { href: string; label: string; icon: LucideIcon };

export default function MemberHeader({
  announcement,
  session,
  booksEnabled = false,
}: {
  announcement?: SiteAnnouncement | null;
  session?: Session | null;
  /** Admin switch (Cài đặt → Tính năng) for the "Sách" menu item. */
  booksEnabled?: boolean;
}) {
  const pathname = usePathname();
  const user = session?.user as (NonNullable<Session['user']> & { canWrite?: boolean; role?: string }) | undefined;
  const isLoggedIn = !!user;
  const isWriting = pathname.startsWith('/write');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { resolvedTheme } = useTheme();
  const { toggle: toggleThemeAt } = useThemeSwitch();
  const toggleTheme = (e: ReactMouseEvent) => toggleThemeAt(e);
  // next-themes only knows the theme in the browser: false while server rendering, true after hydration.
  const themeReady = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const closeSearch = useCallback(() => setMobileSearchOpen(false), []);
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

  // Shorts is hidden from the menu for now; /shorts still opens. Flip to true to show it again.
  const showShorts = false;
  const mainNav: NavItem[] = [
    { href: isLoggedIn ? '/' : '/explore', label: 'Khám phá', icon: Compass },
    // Things to read first, then people, then tools and the shop.
    { href: '/topics', label: 'Chủ đề', icon: FolderOpen },
    ...(booksEnabled ? [{ href: '/books', label: 'Sách', icon: Library }] : []),
    ...(showShorts ? [{ href: '/shorts', label: 'Shorts', icon: Clapperboard }] : []),
    ...(communityEnabled() ? [{ href: communityEntryUrl(), label: 'Cộng đồng', icon: MessagesSquare }] : []),
    { href: '/authors', label: 'Thành viên', icon: Users },
    { href: '/tools', label: 'Tiện ích', icon: LayoutGrid },
    { href: '/shop', label: 'Cửa hàng', icon: Store },
  ];
  const personalNav: NavItem[] = [
    { href: '/bookmarks', label: 'Bài viết đã lưu', icon: Bookmark },
    { href: '/history', label: 'Lịch sử đọc', icon: History },
    { href: notesEntryUrl(), label: 'Sổ note', icon: NotebookPen },
    ...(user?.canWrite || user?.role === 'ADMIN' ? [{ href: '/write/shorts', label: 'Short của tôi', icon: Clapperboard }] : []),
    ...(showBrainLink(user?.role) ? [{ href: brainEntryUrl(), label: 'Brain', icon: Brain }] : []),
    { href: '/cart', label: 'Giỏ hàng', icon: ShoppingCart },
  ];
  // The glossary is one of the tools now, so "Tiện ích" stays lit on its pages.
  const under = (href: string) => pathname === href || (href !== '/' && pathname.startsWith(href + '/'));
  const active = (href: string) => under(href) || (href === '/tools' && under('/glossary'));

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
          {themeReady && (
            <button type="button" onClick={toggleTheme} className="ui-sidebar-link w-full text-left">
              {resolvedTheme === 'dark'
                ? <Sun key="sun" size={17} strokeWidth={1.7} className="ui-theme-icon" />
                : <Moon key="moon" size={17} strokeWidth={1.7} className="ui-theme-icon" />}
              <span className="ui-sidebar-label">{resolvedTheme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối'}</span>
            </button>
          )}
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
          {/* lg:min-w-max: in the topbar grid the logo column must not shrink under the nav. */}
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
            <button type="button" className="ui-icon-button 2xl:hidden" aria-label="Mở tìm kiếm" aria-haspopup="dialog"
              aria-expanded={mobileSearchOpen} onClick={() => setMobileSearchOpen(true)}>
              <Search size={18} />
            </button>
            {/* On phones the cart lives in the side menu, so the bar keeps room for the logo. */}
            {isLoggedIn && <div className="hidden sm:contents"><CartButton /></div>}
            {isLoggedIn && <NotificationBell />}
            {isLoggedIn && user?.canWrite && <Link href="/write" className="ui-topbar-cta hidden md:inline-flex"><PenLine size={14} /> Viết bài</Link>}
            {isLoggedIn ? <UserMenu /> : <Link href="/login" className="ui-topbar-cta">Đăng nhập</Link>}
          </div>
        </div>
        {mobileSearchOpen && <SearchOverlay onClose={closeSearch} />}
      </header>
    </>
  );
}
