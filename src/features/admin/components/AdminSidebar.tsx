"use client";

import React, { useState } from 'react';
import Link from 'next/link';
import BrandLogo from '@/components/shared/BrandLogo';
import { teamsEnabled } from '@/features/tools/teams/lib/enabled';
import { communityEnabled } from '@/features/community/lib/enabled';
import { usePathname, useSearchParams, useRouter } from 'next/navigation';
import {
  LayoutDashboard, FileText, Users, MessageSquare,
  Settings, PanelLeftClose, PanelLeftOpen, ArrowUpRight,
  Activity, Bell, Share2, BarChart3, BookMarked, Wallet, Store, Brain, Clapperboard, Sparkles, Rss, Library, UsersRound } from 'lucide-react';

/** `tabs`: the parts of a page, listed under it while it is open; '' is the one shown without `?tab=`. */
type NavItem = { href: string; icon: React.ElementType; label: string; tabs?: { tab: string; label: string }[] };

const navGroups: { label: string; items: NavItem[] }[] = [
  { label: 'Tổng quan', items: [
    { href: '/admin/overview',      icon: LayoutDashboard, label: 'Tổng quan' },
    { href: '/admin/analytics',     icon: BarChart3,       label: 'Phân tích' },
  ] },
  { label: 'Nội dung', items: [
    { href: '/admin/documents',     icon: FileText,        label: 'Bài viết' },
    { href: '/admin/books',         icon: Library,         label: 'Sách' },
    { href: '/admin/glossary',      icon: BookMarked,      label: 'Thuật ngữ' },
    { href: '/admin/shorts',        icon: Clapperboard,    label: 'Shorts' },
    { href: '/admin/prompts',       icon: Sparkles,        label: 'Prompt' },
    ...(teamsEnabled() ? [{ href: '/admin/teams', icon: UsersRound, label: 'Đội AI' }] : []),
    ...(communityEnabled() ? [{ href: '/admin/feed', icon: Rss, label: 'Feed' }] : []),
    { href: '/admin/comments',      icon: MessageSquare,   label: 'Bình luận' },
    { href: '/admin/shares',        icon: Share2,          label: 'Chia sẻ file' },
  ] },
  { label: 'Cộng đồng', items: [
    { href: '/admin/users',         icon: Users,           label: 'Người dùng' },
    { href: '/admin/notifications', icon: Bell,            label: 'Thông báo', tabs: [
      { tab: '', label: 'Danh sách' },
      { tab: 'send', label: 'Gửi thông báo' },
      { tab: 'email', label: 'Gửi email' },
      { tab: 'banner', label: 'Banner ghim' },
    ] },
    { href: '/admin/brain',         icon: Brain,           label: 'Brain' },
  ] },
  { label: 'Kinh doanh', items: [
    { href: '/admin/payments',      icon: Wallet,          label: 'Thanh toán' },
    { href: '/admin/products',      icon: Store,           label: 'Sản phẩm' },
  ] },
  { label: 'Hệ thống', items: [
    { href: '/admin/activity',      icon: Activity,        label: 'Hoạt động' },
    { href: '/admin/settings',      icon: Settings,        label: 'Cài đặt' },
  ] },
];

export default function AdminSidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const mobileOpen = searchParams.get('menu') === 'open';

  const closeMenu = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('menu');
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  return (
    <>
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/25 backdrop-blur-sm dark:bg-black/60" onClick={closeMenu} />
      )}

      <aside className={`
        ui-admin-sidebar fixed lg:sticky top-0 left-0 z-50 h-[100dvh] flex flex-col shrink-0 transition-[transform,width] duration-300 ease-in-out
        ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
        ${collapsed ? 'lg:w-[68px] w-60' : 'w-60'}
      `}>
        <Link href="/admin/overview" onClick={() => mobileOpen && closeMenu()}
          className={`flex h-16 shrink-0 items-center gap-2.5 ${collapsed ? 'lg:justify-center px-4 lg:px-0' : 'px-4'}`}
          aria-label="Lenote.dev Studio — Tổng quan">
          <BrandLogo size={28} />
          <span className={`flex min-w-0 items-baseline gap-1.5 ${collapsed ? 'lg:hidden' : ''}`}>
            <span className="ui-wordmark !p-0 whitespace-nowrap">Lenote<span>.dev</span></span>
            <span className="text-[13px] font-medium text-muted">Studio</span>
          </span>
        </Link>

        <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 pb-4 pt-2" aria-label="Điều hướng quản trị">
          {navGroups.map(group => (
            <div key={group.label} className="space-y-0.5">
              <p className={`ui-admin-nav-heading ${collapsed ? 'lg:hidden' : ''}`}>{group.label}</p>
              {group.items.map(item => {
                const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
                const Icon = item.icon;
                // With its parts listed below, the one that is open carries the mark; collapsed, there is no room for them.
                const tabs = isActive ? item.tabs : undefined;
                const marked = isActive && !(tabs && !collapsed);
                return (
                  <React.Fragment key={item.href}>
                  <Link href={item.href}
                    aria-current={isActive && !tabs ? 'page' : undefined}
                    title={collapsed ? item.label : undefined}
                    onClick={() => mobileOpen && closeMenu()}
                    className={`ui-admin-nav-link ${marked ? 'is-active' : tabs ? 'font-medium' : ''} ${collapsed ? 'lg:justify-center' : ''}`}>
                    <Icon strokeWidth={1.8} />
                    <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>{item.label}</span>
                  </Link>
                  {tabs && (
                    <ul className={`ml-[1.15rem] space-y-0.5 border-l border-card-line pl-2.5 ${collapsed ? 'lg:hidden' : ''}`}>
                      {tabs.map(({ tab, label }) => {
                        const open = (searchParams.get('tab') ?? '') === tab;
                        return (
                          <li key={tab}>
                            {/* The address has no `menu=open`, so on a phone the menu closes by itself. */}
                            <Link href={tab ? `${item.href}?tab=${tab}` : item.href} aria-current={open ? 'page' : undefined} className={`ui-admin-nav-link ${open ? 'is-active' : ''}`}>
                              <span className="truncate">{label}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  </React.Fragment>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="shrink-0 space-y-0.5 border-t border-card-line px-2.5 py-3">
          <Link href="/" className={`ui-admin-nav-link ${collapsed ? 'lg:justify-center' : ''}`} title={collapsed ? 'Về trang Lenote' : undefined}>
            <ArrowUpRight strokeWidth={1.8} />
            <span className={collapsed ? 'lg:hidden' : ''}>Về trang Lenote</span>
          </Link>
          <button type="button" onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
            aria-expanded={!collapsed}
            className={`ui-admin-nav-link hidden w-full text-muted lg:flex ${collapsed ? 'lg:justify-center' : ''}`}>
            {collapsed ? <PanelLeftOpen strokeWidth={1.8} /> : <PanelLeftClose strokeWidth={1.8} />}
            <span className={collapsed ? 'lg:hidden' : ''}>Thu gọn</span>
          </button>
        </div>
      </aside>
    </>
  );
}
