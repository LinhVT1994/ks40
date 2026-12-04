"use client";

import React, { useState, useRef, useEffect, useTransition, Suspense } from 'react';
import { Search, LogOut, User, ChevronDown, ChevronRight, ExternalLink, Menu } from 'lucide-react';
import Avatar from '@/components/shared/Avatar';
import NotificationBell from '@/features/notifications/components/NotificationBell';
import Link from 'next/link';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { signOut } from 'next-auth/react';

function MobileMenuButton() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const openMobileMenu = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('menu', 'open');
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  return (
    <button
      onClick={openMobileMenu}
      aria-label="Mở menu quản trị"
      className="ui-icon-button -ml-1.5 lg:hidden"
    >
      <Menu className="w-5 h-5" />
    </button>
  );
}

interface AdminHeaderProps {
  breadcrumb?: { label: string; href?: string }[];
  draftingTitle?: string;
}

export default function AdminHeader({ breadcrumb, draftingTitle }: AdminHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const { data: session } = useSession();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const user = session?.user;

  const handleSignOut = () => {
    startTransition(() => signOut({ callbackUrl: '/login' }));
  };

  return (
    <header className="ui-admin-header sticky top-0 z-30 flex h-14 w-full shrink-0 items-center justify-between px-4 md:px-8">
      <div className="flex items-center gap-2 lg:gap-3">
        {/* Mobile Hamburger */}
        <Suspense fallback={<div className="lg:hidden w-9 h-9" />}>
          <MobileMenuButton />
        </Suspense>

        {/* Breadcrumb */}
        <nav aria-label="Vị trí" className="flex min-w-0 items-center gap-1 text-[13px]">
        {breadcrumb ? (
          breadcrumb.map((crumb, i) => (
            <React.Fragment key={i}>
              {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted/70" aria-hidden="true" />}
              {crumb.href ? (
                <Link href={crumb.href} className="text-muted transition-colors hover:text-ink">
                  {crumb.label}
                </Link>
              ) : (
                <span aria-current="page" className="truncate font-semibold text-ink">{crumb.label}</span>
              )}
            </React.Fragment>
          ))
        ) : (
          <span className="text-muted">Studio</span>
        )}
        </nav>
      </div>

      {draftingTitle && (
        <div className="hidden lg:flex items-center justify-center px-4 overflow-hidden absolute left-1/2 -translate-x-1/2 w-1/3">
          <span className="truncate text-[13px] text-muted">
            Đang soạn: <strong className="font-semibold text-ink">{draftingTitle}</strong>
          </span>
        </div>
      )}

      {/* Actions */}
      <div className="z-10 flex items-center justify-end gap-1.5 md:gap-2">
        <label className="ui-admin-search mr-1 hidden md:flex">
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">Tìm kiếm</span>
          <input type="search" placeholder="Tìm kiếm" />
        </label>

        <NotificationBell />

        {/* Avatar + dropdown */}
        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setMenuOpen(v => !v)}
            aria-label="Tài khoản" aria-expanded={menuOpen} className="group flex items-center gap-1 rounded-full p-0.5 pr-1.5 outline-none transition-colors hover:bg-ink/[0.06] focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <Avatar src={user?.image} name={user?.name} size={30} />
            <ChevronDown className={`w-3.5 h-3.5 text-muted transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
          </button>

          {menuOpen && (
            <div className="absolute right-0 z-50 mt-2 w-60 origin-top-right overflow-hidden rounded-2xl bg-panel/95 p-1.5 shadow-[0_18px_50px_-12px_rgb(0_0_0/0.25)] ring-1 ring-card-line backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center gap-3 px-3 py-3">
                <Avatar src={user?.image} name={user?.name} size={36} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">{user?.name ?? 'Admin'}</p>
                  <p className="truncate text-xs text-muted">{user?.email}</p>
                </div>
              </div>
              <div className="border-t border-card-line py-1">
                <a
                  href="/"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMenuOpen(false)}
                  className="flex w-full items-center gap-3 rounded-[10px] px-3 py-2 text-sm text-ink transition-colors hover:bg-ink/[0.06]"
                >
                  <ExternalLink className="h-4 w-4 text-muted" /> Xem trang Lenote
                </a>
                <Link
                  href="/admin/settings"
                  onClick={() => setMenuOpen(false)}
                  className="flex w-full items-center gap-3 rounded-[10px] px-3 py-2 text-sm text-ink transition-colors hover:bg-ink/[0.06]"
                >
                  <User className="h-4 w-4 text-muted" /> Cài đặt Studio
                </Link>
              </div>
              <div className="border-t border-card-line pt-1">
                <button
                  onClick={handleSignOut}
                  disabled={isPending}
                  className="flex w-full items-center gap-3 rounded-[10px] px-3 py-2 text-sm text-rose-500 transition-colors hover:bg-rose-500/10 disabled:opacity-50"
                >
                  <LogOut className="w-4 h-4" />
                  {isPending ? 'Đang đăng xuất...' : 'Đăng xuất'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
