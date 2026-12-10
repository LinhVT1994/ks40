'use client';

/*
 * The frame of Sổ note, an app of its own like Studio: a sidebar (a new note, all the notes, the boards, the streak and
 * the account) and, on a phone, a header with where you are and a search. Someone anonymous gets the same, with the
 * notes and the one board in their browser and "Ẩn danh" for the account. The look of the notes is picked from the account's (or Ẩn danh's) menu. The tags, colours and kinds filter the list, so they are set above its cards (Notebook). The page
 * scrolls on its own and is where sticky notes are laid (data-note-surface), so the board's notes scroll with it.
 *
 * Filters live in the address (?kind= ?color= ?source= ?q=), so every view is a link and can be shared or kept.
 */
import { Suspense, useEffect, useMemo, useState, useSyncExternalStore, ViewTransition } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowUpRight, BookOpen, Check, ChevronRight, ChevronsUpDown, Download, LogIn, LogOut, Menu, Moon, Palette, PanelLeftClose, PanelLeftOpen, Plus, Sun, UserRound, VenetianMask, Volume2, VolumeX } from 'lucide-react';
import { toast } from 'sonner';
import { signOut } from 'next-auth/react';
import NotesLogo from './NotesLogo';
import NoteIcon from './NoteIcon';
import Avatar from '@/components/shared/Avatar';
import { ADD_NOTE_EVENT, BOARD_TEMPLATES, NOTES_SIDEBAR_COOKIE, PAPER, readBoardSettings, type BoardTemplate } from './lib';
import { LOCAL_BOARD_MOST } from './boardStore';
import type { NotebookBoard, NotebookSummary } from './server';
import { createBoardAction } from './actions';
import { BoardMenu, boardHref } from './NoteBoard';
import { setSoundOn, useSoundOn } from './sounds';
import { ActivityGrid } from './ActivityGrid';
import { Popover } from './Popover';
import { useLocalNotes } from './localNotes';
import { notesHref } from './host';
import { useThemeSwitch } from '@/hooks/useThemeSwitch';
import { SearchBox, searchKey } from './SearchBox';
import { NOTE_STYLES, setNoteStyle, useNoteStyle, type NoteStyle } from './styles';

type User = { name?: string | null; image?: string | null };

export default function NotesShell({ summary, boards, user, login, canStick, base, site, folded = false, children }: {
  summary: NotebookSummary; boards: NotebookBoard[]; canStick: boolean; children: React.ReactNode;
  /** Who is signed in; none for someone using it anonymously, whose notes are kept in their browser. */
  user: User | null;
  /** Where to sign in. */
  login: string;
  /** A member's sidebar was left folded (a cookie): it opens so again. */
  folded?: boolean;
  /** Where the notebook's links start ("" on its own host, "/notes" on the site), and the Lenote site's. */
  base: string; site: string;
}) {
  return <SidebarFrame summary={summary} boards={boards} user={user} login={login} canStick={canStick} base={base} site={site} folded={folded}>{children}</SidebarFrame>;
}

/**
 * Someone using Sổ note without an account, at the sidebar's foot where a member's account is: "Ẩn danh", where their
 * notes are kept, the way to sign in, the look of the notes and the theme.
 */
function SideAnonymous({ login, site, collapsed }: { login: string; site: string; collapsed: boolean }) {
  const [styling, setStyling] = useState(false);
  return (
    <div className="relative" data-style-picker>
      <Popover label="Ẩn danh" side="top" className="w-[260px] !p-3"
        trigger={({ open, toggle }) => (
          <button type="button" onClick={toggle} aria-expanded={open} title={collapsed ? 'Bạn đang ẩn danh' : undefined}
            className={`flex w-full items-center gap-2.5 rounded-xl py-2 text-left transition hover:bg-black/[0.05] dark:hover:bg-white/[0.07] ${collapsed ? 'px-2.5 lg:justify-center lg:px-0' : 'px-2.5'} ${open ? 'bg-black/[0.05] dark:bg-white/[0.07]' : ''}`}>
            <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" aria-hidden>
              <VenetianMask className="h-4 w-4" strokeWidth={2} />
            </span>
            <span className={`min-w-0 flex-1 ${collapsed ? 'lg:hidden' : ''}`}>
              <span className="block truncate text-[14px] font-medium text-ink">Ẩn danh</span>
              <span className="block truncate text-[12px] text-muted">Đăng nhập để giữ note</span>
            </span>
            <ChevronsUpDown className={`h-4 w-4 shrink-0 text-muted ${collapsed ? 'lg:hidden' : ''}`} strokeWidth={1.8} />
          </button>
        )}>
        {close => (
          <>
            <p className="text-[14px] font-semibold">🕶️ Bạn đang ẩn danh</p>
            <p className="mt-1 text-[13px] leading-snug text-zinc-500">Note chỉ lưu trong trình duyệt này. Đăng nhập để giữ trong tài khoản Lenote, mang theo mọi nơi; note đã viết chuyển vào được.</p>
            <a href={login} onClick={close} className="mt-3 flex h-9 items-center justify-center gap-1.5 rounded-lg bg-zinc-900 text-[13px] font-medium text-white transition hover:bg-black dark:bg-white dark:text-zinc-900">
              <LogIn className="h-4 w-4" />Đăng nhập
            </a>
            <div className="mt-2 border-t border-black/5 pt-1 dark:border-white/10">
              <StyleItem onClick={() => { close(); setStyling(true); }} />
              <ThemeItem />
              <a href={`${site}/`} onClick={close} className={MENU_ITEM}><ArrowUpRight className="h-4 w-4 text-zinc-500" strokeWidth={1.8} />Về trang Lenote</a>
            </div>
          </>
        )}
      </Popover>
      {styling && <StylePanel onClose={() => setStyling(false)} place="bottom-full left-0 mb-2" />}
    </div>
  );
}

const MENU_ITEM = 'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13.5px] transition hover:bg-black/5 dark:hover:bg-white/10';

/** "Phong cách note" in a menu, with the look picked now. */
function StyleItem({ onClick }: { onClick: () => void }) {
  const current = useNoteStyle();
  const now = NOTE_STYLES.find(x => x.key === current) ?? NOTE_STYLES[0];
  return (
    <button type="button" onClick={onClick} className={MENU_ITEM}>
      <Palette className="h-4 w-4 text-zinc-500" strokeWidth={1.8} />
      <span className="flex-1 whitespace-nowrap">Phong cách</span>
      <span className="truncate text-[12px] text-zinc-500">{now.emoji} {now.name}</span>
    </button>
  );
}

/** Light or dark: switched at once, the menu left open to see it (the light spreads from where it was clicked). */
function ThemeItem() {
  const { isDark, toggle } = useThemeSwitch();
  // The theme is known only in the browser: until hydrated, as the server drew it.
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const dark = hydrated && isDark;
  return (
    <button type="button" role="menuitemcheckbox" aria-checked={dark} onClick={e => toggle(e)} className={MENU_ITEM}>
      {dark ? <Moon className="h-4 w-4 text-zinc-500" strokeWidth={1.8} /> : <Sun className="h-4 w-4 text-zinc-500" strokeWidth={1.8} />}
      <span className="flex-1">Giao diện</span>
      <span className="text-[12px] text-zinc-500">{dark ? 'Tối' : 'Sáng'}</span>
    </button>
  );
}
const noop = () => () => {};

/** What the account menu holds: one's page on Lenote, the look of the notes, the notebook as a file, the way back to the site, signing out. */
function AccountItems({ site, at, close, onStyle }: { site: string; at: (path: string) => string; close: () => void; onStyle: () => void }) {
  const item = MENU_ITEM;
  return (
        <div className="space-y-0.5">
          <a href={`${site}/me`} className={item} onClick={close}><UserRound className="h-4 w-4 text-zinc-500" strokeWidth={1.8} />Trang cá nhân</a>
          <StyleItem onClick={() => { close(); onStyle(); }} />
          <ThemeItem />
          {/* A file to keep: plain <a>, the browser downloads it. */}
          <a href={at('/export')} download className={item} onClick={close}><Download className="h-4 w-4 text-zinc-500" strokeWidth={1.8} />Tải sổ về (.md)</a>
          <a href={`${site}/`} className={item} onClick={close}><ArrowUpRight className="h-4 w-4 text-zinc-500" strokeWidth={1.8} />Về trang Lenote</a>
          <div className="my-1 h-px bg-black/5 dark:bg-white/10" />
          {/* One login for every Lenote app, so one sign-out too; the notebook stays open, used anonymously. */}
          <button type="button" className={`${item} w-full text-left`} title="Đăng xuất khỏi tài khoản Lenote (mọi ứng dụng Lenote)"
            onClick={() => { close(); void signOut({ callbackUrl: at('/') }); }}>
            <LogOut className="h-4 w-4 text-zinc-500" strokeWidth={1.8} />Đăng xuất
          </button>
        </div>
  );
}

/* ── Signed in: the notebook with its sidebar ───────────────────────────────────────────────────────────── */

/** Someone anonymous's one board, kept in their browser. */
const GUEST_BOARD: NotebookBoard = {
  id: '', name: 'Bảng dán', emoji: '📌', path: '/notes/board', notesPath: '/notes/board', kind: 'free', lanes: [], laneWidth: 'auto',
  settings: readBoardSettings(null), count: 0,
};

/**
 * The frame: a sidebar (all the notes, the boards, a new note, the streak and the account) and a header. Someone
 * anonymous gets it too: their notes (kept in their browser) counted, their one board, and "Ẩn danh" for the account.
 */
function SidebarFrame({ summary: given, boards: theirs, user, login, canStick, base, site, folded, children }: {
  summary: NotebookSummary; boards: NotebookBoard[]; user: User | null; login: string; canStick: boolean; base: string; site: string; folded: boolean; children: React.ReactNode;
}) {
  const at = (path: string) => notesHref(base, path);
  const local = useLocalNotes();
  const guest = !user;
  const summary = guest ? { ...given, total: local.length } : given;
  const boards = guest ? [{ ...GUEST_BOARD, count: Math.min(local.length, LOCAL_BOARD_MOST) }] : theirs;
  const [collapsed, setCollapsed] = useState(folded);
  const fold = () => {
    document.cookie = `${NOTES_SIDEBAR_COOKIE}=${collapsed ? 'open' : 'folded'}; path=/; max-age=31536000; samesite=lax`;
    setCollapsed(!collapsed);
  };
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  // The drawer closes on its own when a shelf is picked.
  useEffect(() => { queueMicrotask(() => setOpen(false)); }, [pathname]);

  return (
    <div className="notes-app ui-admin flex h-screen overflow-hidden bg-canvas font-sans text-ink">
      {open && <div className="fixed inset-0 z-40 bg-black/25 backdrop-blur-sm lg:hidden dark:bg-black/60" onClick={() => setOpen(false)} />}
      <aside className={`ui-admin-sidebar fixed left-0 top-0 z-50 flex h-[100dvh] shrink-0 flex-col transition-[transform,width] duration-300 ease-in-out lg:sticky
        ${open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'} ${collapsed ? 'w-[264px] lg:w-[68px]' : 'w-[264px]'}`}>
        <div className={`notes-brand group/brand relative flex h-16 shrink-0 items-center gap-2 ${collapsed ? 'px-4 lg:justify-center lg:px-0' : 'pl-4 pr-2.5'}`}>
          <Link href={at('/')} className={`flex min-w-0 flex-1 items-center gap-2.5 ${collapsed ? 'lg:flex-none lg:group-hover/brand:invisible' : ''}`} aria-label="Lenote.dev Sổ note">
            <NotesLogo size={28} />
            <span className={`flex min-w-0 items-baseline gap-1.5 ${collapsed ? 'lg:hidden' : ''}`}>
              <span className="ui-wordmark !p-0 whitespace-nowrap">Lenote<span>.dev</span></span>
              <span className="note-hand text-[18px] text-muted">Sổ note</span>
            </span>
          </Link>
          {/* The band (.notes-brand, which the looks colour) is the whole row, the fold button in it. Folded, the logo gives way to the open button when the pointer is on it. */}
          <button type="button" onClick={fold} aria-expanded={!collapsed}
            aria-label={collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'} title={collapsed ? 'Mở rộng' : 'Thu gọn'}
            className={`ui-icon-button hidden shrink-0 text-muted hover:text-ink lg:flex ${collapsed ? 'lg:absolute lg:inset-0 lg:m-auto lg:opacity-0 lg:group-hover/brand:opacity-100 lg:focus-visible:opacity-100' : ''}`}>
            {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" strokeWidth={1.8} /> : <PanelLeftClose className="h-[18px] w-[18px]" strokeWidth={1.8} />}
          </button>
        </div>
        <SideAddNote boards={boards} base={base} at={at} collapsed={collapsed} />
        <Suspense fallback={<nav className="flex-1" />}>
          <Shelves summary={summary} boards={boards} canStick={canStick || guest} guest={guest} collapsed={collapsed} at={at} base={base} />
        </Suspense>
        <div className="shrink-0 space-y-1 border-t border-card-line px-3 pb-3 pt-2">
          {user ? (
            <>
              <SideStreak summary={summary} collapsed={collapsed} />
              <SideAccount user={user} site={site} at={at} collapsed={collapsed} />
            </>
          ) : <SideAnonymous login={login} site={site} collapsed={collapsed} />}
        </div>
      </aside>

      <main data-note-surface className="notes-app-main relative isolate flex h-screen w-full flex-1 flex-col overflow-y-auto">
        <Suspense fallback={<div className="ui-admin-header h-14 shrink-0" />}>
          <Header summary={summary} boards={boards} guest={guest} onMenu={() => setOpen(true)} at={at} base={base} />
        </Suspense>
        <PageSwap>{children}</PageSwap>
      </main>
    </div>
  );
}

/** The shelves' line icons, one size. */
const ICON = { className: 'h-[17px] w-[17px]', strokeWidth: 1.8 } as const;

/** The sidebar's shelves. Which one is lit follows the address. */
function Shelves({ summary, boards, canStick, guest, collapsed, at, base }: {
  summary: NotebookSummary; boards: NotebookBoard[]; canStick: boolean; guest: boolean; collapsed: boolean; at: (path: string) => string; base: string;
}) {
  const pathname = usePathname();
  // "Tất cả note" stays lit under the list's filters (kind, pinned, tag, colour, source), which are set above its cards.
  const onList = pathname === at('/');
  const hide = collapsed ? 'lg:hidden' : '';

  const shelf = (href: string, emoji: React.ReactNode, label: string, count: number | null, on: boolean) => (
    <Link key={href} href={href} aria-current={on ? 'page' : undefined} title={collapsed ? label : undefined}
      className={`ui-admin-nav-link ${on ? 'is-active' : ''} ${collapsed ? 'lg:justify-center' : ''}`}>
      <span className="notes-side-icon flex w-[18px] shrink-0 justify-center text-[15px] leading-none" aria-hidden>{emoji}</span>
      <span className={`min-w-0 flex-1 truncate ${hide}`}>{label}</span>
      {count !== null && <span className={`board-count text-[12px] tabular-nums text-muted transition-opacity ${hide}`}>{count}</span>}
    </Link>
  );

  return (
    <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-6 pt-2" aria-label="Kệ sổ note">
      <div className="space-y-1">
        {shelf(at('/'), <BookOpen {...ICON} />, 'Tất cả note', summary.total, onList)}
      </div>

      {canStick && (
        <div className="space-y-1">
          <p className={`notes-side-heading ${hide}`}>Bảng</p>
          {boards.map(b => {
            const on = pathname === boardHref(base, b) || pathname.startsWith(`${boardHref(base, b)}/p/`);
            // A board of one's own has a ⋯ (on hover) to rename or remove it; the count steps aside for it.
            const icon = <NoteIcon value={b.emoji} size={15} />;
            return !b.id || collapsed ? shelf(boardHref(base, b), icon, b.name, b.count, on) : (
              <div key={b.id} className="group relative [@media(hover:none)]:[&_.board-count]:hidden [&:hover_.board-count]:opacity-0 [&:has([aria-expanded=true])_.board-count]:opacity-0">
                {shelf(boardHref(base, b), icon, b.name, b.count, on)}
                <BoardMenu board={b} base={base} on={on} />
              </div>
            );
          })}
          {/* More boards are a member's. */}
          {!guest && <div className={hide}><NewBoard base={base} side /></div>}
        </div>
      )}
    </nav>
  );
}

const KIND_NAMES: Record<string, string> = { note: 'Ghi chú', highlight: 'Highlight', sticky: 'Note dán' };

/** A member's header: where you are, and a search through the notebook. */
function Header({ summary, boards, guest, onMenu, at, base }: {
  summary: NotebookSummary; boards: NotebookBoard[]; guest: boolean; onMenu: () => void; at: (path: string) => string; base: string;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  // A board's further pages are "<its address>/p/<page>".
  const board = boards.find(b => pathname === boardHref(base, b) || pathname.startsWith(`${boardHref(base, b)}/p/`));
  const onBoard = !!board || pathname.startsWith(at('/board'));
  const writing = pathname === at('/new');

  const kind = params.get('kind'), color = params.get('color'), source = params.get('source'), tag = params.get('tag');
  const here = writing ? (params.get('id') ? 'Sửa note' : 'Note mới')
    : params.get('pinned') ? 'Đã ghim'
    : tag ? `#${tag}`
    : kind ? KIND_NAMES[kind] ?? 'Tất cả'
    : color ? PAPER[color as keyof typeof PAPER]?.name ?? 'Tất cả'
    : source ? summary.sources.find(s => s.href === source)?.title ?? 'Một nguồn'
    : 'Tất cả';

  // A board has no header: all of the window is the board. On a phone, the button that opens the sidebar floats.
  if (onBoard) return (
    <>
      <span className="notes-no-head" hidden />
      <button type="button" onClick={onMenu} aria-label="Mở kệ sổ note"
        className="fixed left-3 top-4 z-[100] flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ui-glass)] text-muted shadow-sm ring-1 ring-black/10 backdrop-blur transition hover:text-ink lg:hidden dark:ring-white/15"><Menu className="h-5 w-5" /></button>
    </>
  );

  return (
    // On a wide screen no header at all, the page all of the window (the list's search is by its title); on a phone and
    // a tablet, a short one: the button that opens the sidebar, where you are, and the search.
    <header className="ui-admin-header sticky top-0 z-[100] flex h-16 w-full shrink-0 items-center justify-between gap-3 px-5 md:px-12 lg:hidden" style={{ viewTransitionName: 'notes-header' }}>
      <div className="flex min-w-0 items-center gap-2">
        <button type="button" onClick={onMenu} aria-label="Mở kệ sổ note" className="ui-icon-button -ml-1.5 lg:hidden"><Menu className="h-5 w-5" /></button>
        <nav aria-label="Vị trí" className="flex min-w-0 items-center gap-1 text-[13px]">
          <Link href={at('/')} className="shrink-0 whitespace-nowrap text-muted transition-colors hover:text-ink">Sổ note</Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted/70" aria-hidden />
          <span aria-current="page" className="truncate font-semibold text-ink">{here}</span>
        </nav>
      </div>
      <div className="flex items-center gap-3">
        {/* Started afresh when a shelf or a chip changes what is shown, not while it is being typed in. */}
        {/* A search runs through a member's notebook, kept on the server. */}
        {!onBoard && !writing && !guest && <SearchBox key={searchKey(params)} at={at} />}
      </div>
    </header>
  );
}

/** The days in a row with a note: a small card at the foot of the sidebar, the weeks' grid above it when opened. */
function SideStreak({ summary, collapsed }: { summary: NotebookSummary; collapsed: boolean }) {
  const week = useMemo(() => {
    const end = Date.parse(`${summary.today}T00:00:00Z`);
    let n = 0;
    for (let d = 0; d < 7; d++) n += summary.activity[new Date(end - d * 86_400_000).toISOString().slice(0, 10)] ?? 0;
    return n;
  }, [summary.activity, summary.today]);
  const icon = summary.streak > 0 ? '🔥' : '🌱';
  return (
    <Popover label="Nhịp ghi chép" side="top" className="w-[260px] !p-3"
      trigger={({ open, toggle }) => (
        <button type="button" onClick={toggle} aria-expanded={open} title={collapsed ? (summary.streak ? `${summary.streak} ngày liền có ghi` : 'Nhịp ghi chép') : undefined}
          className={`flex w-full items-center gap-2.5 rounded-xl text-left transition hover:bg-black/[0.05] dark:hover:bg-white/[0.07] ${collapsed ? 'px-3 py-2.5 lg:justify-center lg:px-0' : 'px-3 py-2.5'} ${open ? 'bg-black/[0.05] dark:bg-white/[0.07]' : ''}`}>
          <span className="text-[20px] leading-none" aria-hidden>{icon}</span>
          <span className={`min-w-0 flex-1 ${collapsed ? 'lg:hidden' : ''}`}>
            <span className="note-hand block text-[17px] leading-tight text-ink">{summary.streak > 0 ? `${summary.streak} ngày liền` : 'Chưa có chuỗi ngày'}</span>
            <span className="block text-[12px] text-muted">{week ? `${week} tờ trong 7 ngày qua` : 'Viết một dòng hôm nay nhé'}</span>
          </span>
        </button>
      )}>
      {() => <ActivityGrid activity={summary.activity} streak={summary.streak} today={summary.today} />}
    </Popover>
  );
}

/**
 * The big button of the sidebar: on a board, a note stuck on it at once (as ⌘⇧M does); anywhere else, the "Note mới"
 * page, to write one at leisure.
 */
function SideAddNote({ boards, base, at, collapsed }: { boards: NotebookBoard[]; base: string; at: (path: string) => string; collapsed: boolean }) {
  const pathname = usePathname();
  const board = boards.find(b => pathname === boardHref(base, b) || pathname.startsWith(`${boardHref(base, b)}/p/`));
  const on = pathname === at('/new');
  const look = `group flex h-10 w-full items-center gap-2 rounded-xl bg-ink text-[14px] font-medium text-canvas shadow-[0_6px_16px_-8px_rgb(0_0_0/0.5)] transition hover:-translate-y-px hover:shadow-[0_10px_20px_-10px_rgb(0_0_0/0.55)] active:translate-y-0 ${on ? 'ring-2 ring-[var(--side-on)] ring-offset-2 ring-offset-[var(--notes-side,var(--ui-canvas))]' : ''} ${collapsed ? 'px-3.5 lg:justify-center lg:px-0' : 'px-3.5'}`;
  const inner = (
    <>
      <Plus className="h-[18px] w-[18px] shrink-0 transition group-hover:rotate-90" strokeWidth={2.2} />
      <span className={`flex-1 text-left ${collapsed ? 'lg:hidden' : ''}`}>{board ? 'Dán note' : 'Note mới'}</span>
      {board && <kbd className={`rounded-md bg-white/15 px-1.5 py-0.5 font-sans text-[11px] text-canvas/80 dark:bg-black/15 ${collapsed ? 'lg:hidden' : ''}`}>⌘⇧M</kbd>}
    </>
  );
  return (
    <div className={`shrink-0 pb-2 pt-1 ${collapsed ? 'px-3 lg:px-3.5' : 'px-3'}`}>
      {board ? (
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(ADD_NOTE_EVENT))} title={`Dán một tờ note lên ${board.name} (⌘⇧M)`} className={look}>{inner}</button>
      ) : (
        <Link href={at('/new')} aria-current={on ? 'page' : undefined} title={collapsed ? 'Note mới' : 'Viết một tờ note mới'} className={look}>{inner}</Link>
      )}
    </div>
  );
}

/** The account, at the foot of the sidebar: one's page on Lenote, the look of the notes, the notebook as a file, the way back to the site, signing out. */
function SideAccount({ user, site, at, collapsed }: { user: User; site: string; at: (path: string) => string; collapsed: boolean }) {
  const [styling, setStyling] = useState(false);
  return (
    <div className="relative" data-style-picker>
    <Popover label="Tài khoản" side="top" className="w-56"
      trigger={({ open, toggle }) => (
        <button type="button" onClick={toggle} aria-expanded={open} aria-haspopup="menu" aria-label="Tài khoản" title={collapsed ? user.name ?? 'Tài khoản' : undefined}
          className={`flex w-full items-center gap-2.5 rounded-xl py-2 text-left transition hover:bg-black/[0.05] dark:hover:bg-white/[0.07] ${collapsed ? 'px-2.5 lg:justify-center lg:px-0' : 'px-2.5'} ${open ? 'bg-black/[0.05] dark:bg-white/[0.07]' : ''}`}>
          <Avatar src={user.image} name={user.name ?? ''} size={30} />
          <span className={`min-w-0 flex-1 truncate text-[14px] font-medium text-ink ${collapsed ? 'lg:hidden' : ''}`}>{user.name ?? 'Tài khoản'}</span>
          <ChevronsUpDown className={`h-4 w-4 shrink-0 text-muted ${collapsed ? 'lg:hidden' : ''}`} strokeWidth={1.8} />
        </button>
      )}>
      {close => <AccountItems site={site} at={at} close={close} onStyle={() => setStyling(true)} />}
    </Popover>
    {styling && <StylePanel onClose={() => setStyling(false)} place="bottom-full left-0 mb-2" />}
    </div>
  );
}

/* A small picture of each look, drawn on its own (the real looks follow <html>, so they cannot be shown side by side). */
const PREVIEW: Record<NoteStyle, { board: React.CSSProperties; card: React.CSSProperties; pin: React.CSSProperties; ink: string; hand: boolean | string }> = {
  paper: {
    board: { background: '#f5f5f7', backgroundImage: 'radial-gradient(rgb(0 0 0 / .1) 1px, transparent 1.2px)', backgroundSize: '9px 9px' },
    card: { background: '#fff6b3', borderRadius: '2px 2px 9px 2px', rotate: '-3deg', boxShadow: '0 4px 8px -4px rgb(0 0 0 / .4)' },
    pin: { width: 22, height: 7, top: -4, background: 'repeating-linear-gradient(-45deg, rgb(255 255 255 / .4) 0 3px, transparent 3px 6px), #f9a8d4', opacity: .85 }, ink: '#4a3f00', hand: true,
  },
  cork: {
    board: { background: '#c9a37b', backgroundImage: 'radial-gradient(rgb(92 58 22 / .3) 1px, transparent 1.4px)', backgroundSize: '5px 5px' },
    card: { background: '#ffd9e6', borderRadius: '2px 2px 9px 2px', rotate: '2deg', boxShadow: '0 5px 8px -4px rgb(60 30 0 / .6)' },
    pin: { width: 9, height: 9, top: -4, borderRadius: 9, background: 'radial-gradient(circle at 35% 30%, #ff9a9a, #e03131 50%, #8f1515)' }, ink: '#5b1530', hand: true,
  },
  notebook: {
    board: { background: '#fdfaf1', backgroundImage: 'linear-gradient(90deg, transparent 13px, rgb(239 68 68 / .4) 13px 14px, transparent 14px), repeating-linear-gradient(transparent 0 8px, rgb(59 130 246 / .2) 8px 9px)' },
    card: { background: '#fff', borderTop: '4px solid #b5daff', borderRadius: 2, boxShadow: '0 3px 8px -4px rgb(0 0 0 / .3)' },
    pin: { display: 'none' }, ink: '#0f2e52', hand: true,
  },
  chalk: {
    board: { background: '#22332a' },
    card: { background: '#2b3f34', border: '1.5px dashed #d7f5dc', borderRadius: 6, rotate: '-2deg' },
    pin: { display: 'none' }, ink: '#f4f2e8', hand: true,
  },
  minimal: {
    board: { background: '#f5f5f7' },
    card: { background: '#fff', borderRadius: 7, boxShadow: 'inset 3px 0 0 #e9dcff, 0 0 0 1px #e3e3e8' },
    pin: { display: 'none' }, ink: '#1d1d1f', hand: false,
  },
  sketch: {
    board: { background: '#fbfaf6', backgroundImage: 'repeating-linear-gradient(-30deg, rgb(0 0 0 / .025) 0 1px, transparent 1px 5px)' },
    card: { background: '#fff6b3', border: '1.5px solid #2b2b2b', borderRadius: '30px 4px 26px 5px / 5px 24px 5px 30px', rotate: '-2deg', boxShadow: '3px 3px 0 -1px rgb(43 43 43 / .55)' },
    pin: { display: 'none' }, ink: '#2b2b2b', hand: true,
  },
  excalidraw: {
    board: { background: '#fff', backgroundImage: 'linear-gradient(rgb(0 0 0 / .05) 1px, transparent 1px), linear-gradient(90deg, rgb(0 0 0 / .05) 1px, transparent 1px)', backgroundSize: '10px 10px' },
    card: { background: 'repeating-linear-gradient(-55deg, #a5d8ff 0 1.5px, transparent 1.5px 5px), #fff', border: '2px solid #1e1e1e', borderRadius: '12px 5px 10px 4px / 4px 10px 5px 12px' },
    pin: { display: 'none' }, ink: '#1e1e1e', hand: 'var(--font-doodle)',
  },
  cute: {
    board: { background: '#fff3f8', backgroundImage: 'radial-gradient(#ffd1e6 2px, transparent 2.5px)', backgroundSize: '12px 12px' },
    card: { background: '#ffe0ee', border: '2.5px solid #fff', borderRadius: 14, boxShadow: '0 4px 0 #f6b5d1' },
    pin: { width: 14, height: 6, top: -4, borderRadius: 6, background: '#ff8fc0' }, ink: '#8a3a62', hand: 'var(--font-cute)',
  },
  blueprint: {
    board: { background: '#1f4f8a', backgroundImage: 'linear-gradient(rgb(255 255 255 / .12) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / .12) 1px, transparent 1px)', backgroundSize: '8px 8px' },
    card: { background: 'rgb(255 255 255 / .07)', border: '1.5px solid rgb(255 255 255 / .85)', borderRadius: 1 },
    pin: { display: 'none' }, ink: '#fff', hand: true,
  },
  pixel: {
    board: { background: '#e9e6f7', backgroundImage: 'conic-gradient(rgb(0 0 0 / .04) 25%, transparent 0 50%, rgb(0 0 0 / .04) 0 75%, transparent 0)', backgroundSize: '8px 8px' },
    card: { background: '#c3f0ca', boxShadow: '0 -3px 0 #222, 0 3px 0 #222, -3px 0 0 #222, 3px 0 0 #222, 5px 6px 0 rgb(0 0 0 / .25)' },
    pin: { display: 'none' }, ink: '#222', hand: 'var(--font-pixel)',
  },
};

/** The look of every note: a panel opened from the account's menu, the looks to pick from, kept in this browser. */
function StylePanel({ onClose, place = 'right-0 top-11' }: { onClose: () => void; place?: string }) {
  const current = useNoteStyle();
  useEffect(() => {
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as HTMLElement).closest('[data-style-picker]')) onClose();
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', close); };
  }, [onClose]);

  return (
    <>
      {(
        <div role="dialog" aria-label="Chọn phong cách note"
          className={`sticky-note-in absolute ${place} z-[120] w-[min(440px,calc(100vw-2rem))] rounded-2xl bg-white p-3 text-zinc-800 shadow-[0_24px_48px_-20px_rgb(0_0_0/0.45)] ring-1 ring-black/5 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10`}>
          <div className="flex items-center gap-2 px-1 pb-2">
            <p className="text-[13px] font-semibold">Phong cách note <span className="font-normal text-zinc-500">· cho cả note dán, note ở lề</span></p>
            <SoundToggle />
          </div>
          <div className="grid max-h-[min(70vh,560px)] grid-cols-2 gap-2 overflow-y-auto p-0.5 sm:grid-cols-3">
            {NOTE_STYLES.map(st => {
              const pv = PREVIEW[st.key];
              const on = st.key === current;
              return (
                <button key={st.key} type="button" onClick={() => setNoteStyle(st.key)} aria-pressed={on}
                  className={`group overflow-hidden rounded-xl text-left ring-1 transition hover:-translate-y-0.5 ${on ? 'ring-2 ring-blue-500' : 'ring-black/10 dark:ring-white/10'}`}>
                  <span className="relative flex h-16 items-center justify-center" style={pv.board}>
                    <span className="relative flex h-9 w-14 items-center justify-center text-[11px] transition group-hover:scale-105"
                      style={{ ...pv.card, color: pv.ink, fontFamily: pv.hand ? `${typeof pv.hand === 'string' ? pv.hand : 'var(--font-hand)'}, cursive` : undefined, fontSize: pv.hand === 'var(--font-pixel)' ? 14 : undefined }}>
                      <span className="absolute left-1/2 -translate-x-1/2" style={pv.pin} />
                      ý hay ✨
                    </span>
                    {on && <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-blue-500 text-white"><Check className="h-3 w-3" /></span>}
                  </span>
                  <span className="block px-2.5 py-1.5">
                    <span className="block text-[13px] font-medium">{st.emoji} {st.name}</span>
                    <span className="line-clamp-2 block text-[11.5px] leading-snug text-zinc-500">{st.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}

/** Sounds for notes (stuck, crumpled, a thread tied), off unless turned on. */
function SoundToggle() {
  const on = useSoundOn();
  return (
    <button type="button" onClick={() => setSoundOn(!on)} aria-pressed={on} title={on ? 'Tắt âm thanh note' : 'Bật âm thanh note'}
      className={`ml-auto flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[12px] font-medium transition ${on ? 'bg-blue-500 text-white' : 'bg-black/5 text-zinc-600 hover:bg-black/10 dark:bg-white/10 dark:text-zinc-300'}`}>
      {on ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}{on ? 'Có tiếng' : 'Im lặng'}
    </button>
  );
}

/** A new board: a name and a kind (free, or a status board from a template) picked in the sidebar or the boards menu, then there it is. */
function NewBoard({ base, side = false }: { base: string; side?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [template, setTemplate] = useState<BoardTemplate>('free');
  const [busy, setBusy] = useState(false);
  const create = async () => {
    if (busy) return;
    setBusy(true);
    const res = await createBoardAction(name, template);
    setBusy(false);
    if (!res.ok) { toast.error(res.error); return; }
    setOpen(false); setName(''); setTemplate('free');
    router.push(boardHref(base, { id: res.note.id }));
    router.refresh();
  };
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={side ? 'ui-admin-nav-link w-full text-muted' : 'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13.5px] text-zinc-500 transition hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-zinc-100'}>
        <Plus className="h-4 w-4" /><span>Bảng mới</span>
      </button>
    );
  }
  return (
    <form onSubmit={e => { e.preventDefault(); void create(); }} onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}
      className="space-y-2 rounded-xl bg-black/[0.035] p-2 dark:bg-white/[0.05]">
      <input value={name} onChange={e => setName(e.target.value)} placeholder="Tên bảng, vd. Việc tuần này" maxLength={40} autoFocus aria-label="Tên bảng mới"
        className="w-full rounded-lg border border-line bg-white/70 px-2.5 py-1.5 text-[13px] text-ink outline-none focus:border-primary dark:bg-white/10" />
      <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Loại bảng">
        {BOARD_TEMPLATES.map(t => (
          <button key={t.key} type="button" role="radio" aria-checked={template === t.key} onClick={() => setTemplate(t.key)} title={t.hint}
            className={`rounded-lg px-2 py-1.5 text-left text-[12px] leading-tight transition ${template === t.key ? 'bg-ink text-canvas' : 'bg-white/60 text-ink hover:bg-white dark:bg-white/[0.06] dark:hover:bg-white/10'}`}>
            <span className="block text-[14px]" aria-hidden>{t.emoji}</span>{t.name}
          </button>
        ))}
      </div>
      <p className="note-hand px-0.5 text-[14px] leading-tight text-muted">{BOARD_TEMPLATES.find(t => t.key === template)?.hint}</p>
      <div className="flex gap-1.5">
        <button type="submit" disabled={busy || !name.trim()} className="flex-1 rounded-lg bg-ink py-1.5 text-[13px] font-medium text-canvas disabled:opacity-40">Tạo bảng</button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-2.5 py-1.5 text-[13px] text-muted hover:text-ink">Thôi</button>
      </div>
    </form>
  );
}

/**
 * A page of the notebook, swapped for the next one as it is opened: the old one fades away, the new one fades in
 * rising a little (globals.css, notes-page-*). Its header stays put. Only on going to another page: a page brought up
 * to date (a note saved) does not move.
 */
function PageSwap({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return <ViewTransition key={path} enter="notes-page-in" exit="notes-page-out" default="none">{children}</ViewTransition>;
}
