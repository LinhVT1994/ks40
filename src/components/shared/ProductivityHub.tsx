'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { FileEdit, LayoutGrid, Maximize2, Moon, StickyNote, Sun, Timer, X } from 'lucide-react';
import { ADD_NOTE_EVENT } from '@/features/notes/lib';
import { browserOnNotesHost, canonicalPath, notesBase, notesHref } from '@/features/notes/host';
import { useNotes } from '@/context/NotesContext';
import { useThemeSwitch } from '@/hooks/useThemeSwitch';

/*
 * Launcher: a floating button, bottom right, that opens the reading tools of Premium members and admins:
 * focus mode, the timer and notes, plus the light/dark switch (handy on pages without a header, like Brain).
 * A member with only Sổ note Premium gets it with "Dán note" alone. Others don't get it, since every tool in it would be locked.
 */

const noop = () => () => {};

const HIDE_PATHS = ['/login', '/register', '/forgot-password', '/reset-password', '/onboarding', '/embed'];
const TIMER_KEY = 'ks-global-timer';

function timerRunning() {
  try {
    return !!JSON.parse(localStorage.getItem(TIMER_KEY) ?? 'null')?.isVisible;
  } catch {
    return false;
  }
}

export default function ProductivityHub() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();
  const { toggleSidebar } = useNotes();
  const { isDark, toggle: toggleTheme } = useThemeSwitch();
  // The theme is known only in the browser: until hydrated, render as the server did.
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const dark = hydrated && isDark;
  const [open, setOpen] = useState(false);
  const [focusOn, setFocusOn] = useState(false);
  const [timerOn, setTimerOn] = useState(false);
  const [visible, setVisible] = useState(true);
  const lastY = useRef(0);
  const ref = useRef<HTMLDivElement>(null);

  const role = (session?.user as { role?: string } | undefined)?.role;
  const sitePremium = role === 'PREMIUM' || role === 'ADMIN';
  // Sổ note Premium bought on its own sticks notes on every page: the launcher then holds that (and the theme) only.
  const allowed = sitePremium || session?.user?.notesPremium === true;
  // Sổ note has its own way to everything (its account menu holds the light/dark switch): no hub there.
  const inNotebook = pathname.startsWith('/notes') || (hydrated && browserOnNotesHost());
  const hidden = !allowed || inNotebook || HIDE_PATHS.some(p => pathname.startsWith(p));
  // Focus mode belongs to the reading pages (an article, a book chapter): elsewhere it has nothing to focus on.
  const canFocus = /^\/article\/|^\/books\/[^/]+\/[^/]+/.test(pathname);

  // Follow focus mode and the timer, which other parts of the page can switch too.
  useEffect(() => {
    if (hidden) return;
    const syncFocus = () => setFocusOn(document.documentElement.classList.contains('focus-mode'));
    const syncTimer = () => setTimerOn(timerRunning());
    const onFocus = (e: Event) => setFocusOn(!!(e as CustomEvent<{ active?: boolean }>).detail?.active);
    const onTimer = () => setTimeout(syncTimer, 50);
    // On phones the button steps aside while reading down the page, and comes back on scrolling up.
    const onScroll = () => {
      const y = window.scrollY;
      setVisible(window.innerWidth >= 768 || y < lastY.current || y < 100);
      lastY.current = y;
    };
    syncFocus();
    syncTimer();
    window.addEventListener('focus-mode-changed', onFocus);
    window.addEventListener('toggle-global-timer', onTimer);
    window.addEventListener('storage', syncTimer);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('focus-mode-changed', onFocus);
      window.removeEventListener('toggle-global-timer', onTimer);
      window.removeEventListener('storage', syncTimer);
      window.removeEventListener('scroll', onScroll);
    };
  }, [hidden]);

  // ⌘. / Ctrl+. opens and closes it; Escape or a click outside closes it.
  useEffect(() => {
    if (hidden) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '.') { e.preventDefault(); setOpen(o => !o); }
      else if (e.key === 'Escape') setOpen(false);
    };
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('keydown', onKey);
    if (open) window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [hidden, open]);

  if (hidden) return null;

  const run = (fn: () => void) => () => { fn(); setOpen(false); };
  const tools = [
    ...(canFocus && sitePremium ? [{ key: 'focus', label: 'Tập trung', hint: 'Chỉ còn bài đang đọc', icon: Maximize2, on: focusOn,
      action: run(() => window.dispatchEvent(new CustomEvent('toggle-focus-mode'))) }] : []),
    ...(sitePremium ? [{ key: 'timer', label: 'Hẹn giờ', hint: 'Đếm giờ đọc, học', icon: Timer, on: timerOn,
      action: run(() => window.dispatchEvent(new CustomEvent('toggle-global-timer'))) }] : []),
    { key: 'sticky', label: 'Dán note', hint: 'Dán một tờ note lên trang này', icon: StickyNote, on: false,
      // The notebook's list holds no sticky notes: its board does.
      action: run(() => (canonicalPath(pathname, browserOnNotesHost()) === '/notes'
        ? router.push(notesHref(notesBase(browserOnNotesHost()), '/board'))
        : window.dispatchEvent(new CustomEvent(ADD_NOTE_EVENT)))) },
    ...(sitePremium ? [{ key: 'notes', label: 'Ghi chú', hint: 'Sổ ghi chú bên cạnh', icon: FileEdit, on: false,
      action: run(toggleSidebar) }] : []),
  ];
  const busy = focusOn || timerOn;

  return (
    <div
      ref={ref}
      className={`fixed bottom-6 right-4 z-[100] transition-all duration-500 md:bottom-8 md:right-8 ${
        open || visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-24 opacity-0'
      }`}
    >
      <div
        id="lenote-launcher"
        role="menu"
        aria-label="Công cụ"
        className={`ui-glass absolute bottom-full right-0 mb-3 w-64 origin-bottom-right rounded-3xl p-2 transition-all duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] ${
          open ? 'translate-y-0 scale-100 opacity-100' : 'pointer-events-none translate-y-3 scale-95 opacity-0'
        }`}
      >
        <p className="px-3 pb-1 pt-2 text-xs font-medium text-zinc-500 dark:text-slate-400">Công cụ</p>
        {tools.map(t => (
          <button
            key={t.key}
            type="button"
            role="menuitemcheckbox"
            aria-checked={t.key === 'notes' || t.key === 'sticky' ? undefined : t.on}
            tabIndex={open ? 0 : -1}
            onClick={t.action}
            className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-zinc-900/5 dark:hover:bg-white/10"
          >
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
              t.on ? 'bg-primary text-white' : 'bg-zinc-900/5 text-zinc-700 dark:bg-white/10 dark:text-slate-200'
            }`}>
              <t.icon className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-zinc-800 dark:text-white">{t.label}</span>
              <span className="block truncate text-xs text-zinc-500 dark:text-slate-400">{t.hint}</span>
            </span>
            {t.key !== 'notes' && (
              <span className={`text-[11px] font-medium ${t.on ? 'text-primary' : 'text-zinc-400'}`}>{t.on ? 'Đang bật' : 'Tắt'}</span>
            )}
          </button>
        ))}
        <div className="mx-3 my-1 h-px bg-zinc-900/5 dark:bg-white/10" />
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={dark}
          tabIndex={open ? 0 : -1}
          onClick={e => toggleTheme(e)}
          className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-zinc-900/5 dark:hover:bg-white/10"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900/5 text-zinc-700 dark:bg-white/10 dark:text-slate-200">
            {dark ? <Moon key="moon" className="ui-theme-icon h-4 w-4" /> : <Sun key="sun" className="ui-theme-icon h-4 w-4" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-semibold text-zinc-800 dark:text-white">Giao diện</span>
            <span className="block truncate text-xs text-zinc-500 dark:text-slate-400">Chuyển sang {dark ? 'sáng' : 'tối'}</span>
          </span>
          <span className="text-[11px] font-medium text-zinc-400">{dark ? 'Tối' : 'Sáng'}</span>
        </button>
        <p className="px-3 pb-1.5 pt-2 text-[11px] text-zinc-400">Mở nhanh: ⌘ . hoặc Ctrl + .</p>
      </div>

      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-controls="lenote-launcher"
        aria-label={open ? 'Đóng công cụ' : 'Mở công cụ'}
        title="Công cụ (⌘ .)"
        className="ui-glass relative flex h-11 w-11 items-center justify-center rounded-full text-zinc-700 transition-transform duration-300 hover:scale-105 active:scale-95 dark:text-slate-200"
      >
        {open ? <X className="h-[18px] w-[18px]" /> : <LayoutGrid className="h-[18px] w-[18px]" />}
        {busy && !open && (
          <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-white dark:ring-slate-900" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
