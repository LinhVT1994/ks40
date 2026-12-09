"use client";

import { useState, useRef, useEffect, useTransition } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useThemeSwitch } from "@/hooks/useThemeSwitch";
import { useSession } from "next-auth/react";
import { Sun, Moon, User, Settings, LogOut, ShieldCheck, CalendarClock, Receipt, Store, Wallet, Brain, MessagesSquare, NotebookPen } from "lucide-react";
import { communityEntryUrl } from "@/features/community/lib/host";
import { notesEntryUrl } from "@/features/notes/host";
import { communityEnabled } from "@/features/community/lib/enabled";
import { signOut } from "next-auth/react";
import Avatar from "@/components/shared/Avatar";
import { brainEntryUrl, showBrainLink } from "@/features/brain/lib/host";

export default function UserMenu() {
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const { theme } = useTheme();
  const { toggle: toggleTheme } = useThemeSwitch();
  const { data: session } = useSession();
  const menuRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const handleClickOutside = (e: MouseEvent) => {
      const isOutsideButton = menuRef.current && !menuRef.current.contains(e.target as Node);
      const isOutsideDropdown = dropdownRef.current && !dropdownRef.current.contains(e.target as Node);
      
      if (isOutsideButton && isOutsideDropdown) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (!mounted) return (
    <div className="flex items-center gap-3">
      <div className="hidden sm:flex flex-col items-end gap-1">
        <div className="h-3 w-20 rounded-full bg-zinc-200 dark:bg-white/10 animate-pulse" />
        <div className="h-2.5 w-12 rounded-full bg-zinc-100 dark:bg-white/5 animate-pulse" />
      </div>
      <div className="w-10 h-10 rounded-full bg-zinc-200 dark:bg-white/10 animate-pulse" />
    </div>
  );

  const user = session?.user;

  // Guest — show login/register buttons
  if (!user) {
    return (
      <div className="flex items-center gap-2">
        <Link
          href="/login"
          className="inline-block rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white sm:bg-transparent sm:text-sm sm:text-zinc-600 sm:dark:text-slate-300 sm:hover:text-primary transition-colors"
        >
          Đăng nhập
        </Link>
        <Link
          href="/register"
          className="hidden sm:inline-block px-3 py-1.5 text-sm font-semibold bg-brand text-white rounded-xl hover:bg-brand/90 transition-colors shadow-sm"
        >
          Tạo tài khoản
        </Link>
      </div>
    );
  }
  const role = (user as { role?: string })?.role;
  const roleLabel = role === 'ADMIN' ? 'Quản trị viên' : role === 'PREMIUM' ? 'Premium' : 'Member';

  const handleSignOut = () => {
    startTransition(() => signOut({ callbackUrl: '/login' }));
  };

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Menu tài khoản"
        aria-expanded={isOpen}
        className="flex items-center gap-3 px-2 py-1 rounded-xl transition-all hover:bg-zinc-100 dark:hover:bg-white/5 group outline-none"
      >
        {/* One line each, never wrapped: a long name is cut short instead of pushing the header into a tall column. */}
        <div className="hidden min-w-0 max-w-[10rem] text-right sm:block lg:hidden 2xl:block">
          <p className="truncate whitespace-nowrap text-xs font-bold text-primary transition-colors group-hover:text-primary/80">{user?.name ?? '...'}</p>
          <p className="truncate whitespace-nowrap text-[10px] text-zinc-500">{roleLabel}</p>
        </div>
        <Avatar src={user?.image} name={user?.name} size={40} className="border-[1.5px]! border-primary! ring-2 ring-background-light dark:ring-background-dark shadow-sm transition-transform group-hover:scale-105" />
      </button>

      {isOpen && mounted && (
        <div 
          ref={dropdownRef}
          className="absolute right-0 top-[calc(100%+8px)] w-56 origin-top-right border border-zinc-300 dark:border-white/10 rounded-2xl shadow-2xl z-[99999] py-2 overflow-hidden animate-in fade-in zoom-in duration-200 bg-surface"
        >
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-white/5">
            <p className="text-sm font-bold text-primary truncate">{user?.name}</p>
            <p className="text-xs text-zinc-500 dark:text-slate-400 truncate">{user?.email}</p>
          </div>

          <div className="p-2 space-y-1">
            {role === 'ADMIN' && (
              <a
                href="/admin/overview"
                className="w-full flex items-center gap-3 px-3 py-2 text-sm text-primary hover:bg-primary/5 rounded-xl transition-colors"
                onClick={() => setIsOpen(false)}
              >
                <ShieldCheck className="w-4 h-4" /> Trang quản trị
              </a>
            )}
              <a
                href="/me"
                className="w-full flex items-center gap-3 px-3 py-2 text-sm text-zinc-700 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
                onClick={() => setIsOpen(false)}
              >
                <User className="w-4 h-4" /> Trang cá nhân
              </a>
              <Link
                href={notesEntryUrl()}
                className="w-full flex items-center gap-3 px-3 py-2 text-sm text-zinc-700 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-white/5 rounded-xl transition-colors"
                onClick={() => setIsOpen(false)}
              >
                <NotebookPen className="w-4 h-4" /> Sổ note
              </Link>
            {showBrainLink(role) && (
              <a
                href={brainEntryUrl()}
                className="w-full flex items-center gap-3 px-3 py-2 text-sm text-zinc-700 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-white/5 rounded-xl transition-colors"
                onClick={() => setIsOpen(false)}
              >
                <Brain className="w-4 h-4" /> Brain
              </a>
            )}
            {communityEnabled() && <a
              href={communityEntryUrl()}
              className="w-full flex items-center gap-3 px-3 py-2 text-sm text-zinc-700 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-white/5 rounded-xl transition-colors"
              onClick={() => setIsOpen(false)}
            >
              <MessagesSquare className="w-4 h-4" /> Cộng đồng
            </a>}
            <a
              href="/consultations"
              className="w-full flex items-center gap-3 px-3 py-2 text-sm text-zinc-700 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-white/5 rounded-xl transition-colors"
              onClick={() => setIsOpen(false)}
            >
              <CalendarClock className="w-4 h-4" /> Lịch tư vấn
            </a>
            <a
              href="/orders"
              className="w-full flex items-center gap-3 px-3 py-2 text-sm text-zinc-700 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-white/5 rounded-xl transition-colors"
              onClick={() => setIsOpen(false)}
            >
              <Receipt className="w-4 h-4" /> Đơn hàng
            </a>
            {user?.canSell && (
              <a
                href="/shop/manage"
                className="w-full flex items-center gap-3 px-3 py-2 text-sm text-zinc-700 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-white/5 rounded-xl transition-colors"
                onClick={() => setIsOpen(false)}
              >
                <Store className="w-4 h-4" /> Cửa hàng của tôi
              </a>
            )}
            {(user?.canSell || user?.canConsult || user?.canWrite) && (
              <a
                href="/earnings"
                className="w-full flex items-center gap-3 px-3 py-2 text-sm text-zinc-700 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-white/5 rounded-xl transition-colors"
                onClick={() => setIsOpen(false)}
              >
                <Wallet className="w-4 h-4" /> Thu nhập
              </a>
            )}
            <a
              href="/settings"
              className="w-full flex items-center gap-3 px-3 py-2 text-sm text-zinc-700 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-white/5 rounded-xl transition-colors"
              onClick={() => setIsOpen(false)}
            >
              <Settings className="w-4 h-4" /> Cài đặt
            </a>
          </div>

          <div className="px-4 py-2 bg-zinc-50/50 dark:bg-white/5 my-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Chế độ tối</span>
              <button
                onClick={e => toggleTheme(e)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${theme === 'dark' ? 'bg-brand' : 'bg-zinc-200'}`}
              >
                <div className={`transform transition-transform duration-200 ease-in-out bg-white rounded-full w-4 h-4 shadow-sm flex items-center justify-center ${theme === 'dark' ? 'translate-x-6' : 'translate-x-1'}`}>
                  {theme === 'dark' ? <Moon key="moon" className="ui-theme-icon w-2.5 h-2.5 text-primary" /> : <Sun key="sun" className="ui-theme-icon w-2.5 h-2.5 text-orange-400" />}
                </div>
              </button>
            </div>
          </div>

          <div className="p-2">
            <button
              onClick={handleSignOut}
              disabled={isPending}
              className="w-full flex items-center gap-3 px-3 py-2 text-sm text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-xl transition-colors disabled:opacity-50"
            >
              <LogOut className="w-4 h-4" />
              {isPending ? 'Đang đăng xuất...' : 'Đăng xuất'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
