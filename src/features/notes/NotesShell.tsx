'use client';

/*
 * The frame of Sổ note, an app of its own like Studio: a sidebar (the notebook's shelves, the board, colours and
 * the places notes were made, with counts) and a header (where you are, a search, your account). The content area
 * scrolls on its own and is where sticky notes are laid (data-note-surface), so the board's notes scroll with it.
 *
 * Filters live in the address (?kind= ?color= ?source= ?q=), so every shelf is a link and can be shared or kept.
 */
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowUpRight, Check, ChevronRight, Download, Menu, Palette, PanelLeftClose, PanelLeftOpen, Plus, Search, Volume2, VolumeX, X } from 'lucide-react';
import { toast } from 'sonner';
import BrandLogo from '@/components/shared/BrandLogo';
import Avatar from '@/components/shared/Avatar';
import { BOARD_TEMPLATES, NOTE_COLORS, PAPER, type BoardTemplate } from './lib';
import type { NotebookBoard, NotebookSummary } from './server';
import { createBoardAction } from './actions';
import { boardHref } from './NoteBoard';
import { setSoundOn, useSoundOn } from './sounds';
import { ActivityGrid } from './ActivityGrid';
import { notesHref } from './host';
import { NOTE_STYLES, setNoteStyle, useNoteStyle, type NoteStyle } from './styles';

type User = { name?: string | null; image?: string | null };

export default function NotesShell({ summary, boards, user, canStick, base, site, children }: {
  summary: NotebookSummary; boards: NotebookBoard[]; user: User; canStick: boolean; children: React.ReactNode;
  /** Where the notebook's links start ("" on its own host, "/notes" on the site), and the Lenote site's. */
  base: string; site: string;
}) {
  const at = (path: string) => notesHref(base, path);
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  // The drawer closes on its own when a shelf is picked.
  useEffect(() => { queueMicrotask(() => setOpen(false)); }, [pathname]);

  return (
    <div className="notes-app ui-admin flex h-screen overflow-hidden bg-canvas font-sans text-ink">
      {open && <div className="fixed inset-0 z-40 bg-black/25 backdrop-blur-sm lg:hidden dark:bg-black/60" onClick={() => setOpen(false)} />}
      <aside className={`ui-admin-sidebar fixed left-0 top-0 z-50 flex h-[100dvh] shrink-0 flex-col transition-[transform,width] duration-300 ease-in-out lg:sticky
        ${open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'} ${collapsed ? 'w-64 lg:w-[68px]' : 'w-64'}`}>
        <Link href={at('/')} className={`flex h-16 shrink-0 items-center gap-2.5 ${collapsed ? 'px-4 lg:justify-center lg:px-0' : 'px-4'}`} aria-label="Lenote.dev Sổ note">
          <span className="relative shrink-0">
            <BrandLogo size={28} />
            <span className="note-bob absolute -bottom-1.5 -right-1.5 text-[14px] leading-none" aria-hidden>🌼</span>
          </span>
          <span className={`flex min-w-0 items-baseline gap-1.5 ${collapsed ? 'lg:hidden' : ''}`}>
            <span className="ui-wordmark !p-0 whitespace-nowrap">Lenote<span>.dev</span></span>
            <span className="note-hand text-[18px] text-muted">Sổ note</span>
          </span>
        </Link>
        <Suspense fallback={<nav className="flex-1" />}>
          <Shelves summary={summary} boards={boards} canStick={canStick} collapsed={collapsed} at={at} base={base} />
        </Suspense>
        <div className="shrink-0 space-y-0.5 border-t border-card-line px-2.5 py-3">
          {/* A file to keep: plain <a>, the browser downloads it. */}
          <a href={at('/export')} download className={`ui-admin-nav-link ${collapsed ? 'lg:justify-center' : ''}`} title={collapsed ? 'Tải sổ về (.md)' : undefined}>
            <Download strokeWidth={1.8} /><span className={collapsed ? 'lg:hidden' : ''}>Tải sổ về (.md)</span>
          </a>
          <a href={`${site}/`} className={`ui-admin-nav-link ${collapsed ? 'lg:justify-center' : ''}`} title={collapsed ? 'Về trang Lenote' : undefined}>
            <ArrowUpRight strokeWidth={1.8} /><span className={collapsed ? 'lg:hidden' : ''}>Về trang Lenote</span>
          </a>
          <button type="button" onClick={() => setCollapsed(c => !c)} aria-expanded={!collapsed}
            aria-label={collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
            className={`ui-admin-nav-link hidden w-full text-muted lg:flex ${collapsed ? 'lg:justify-center' : ''}`}>
            {collapsed ? <PanelLeftOpen strokeWidth={1.8} /> : <PanelLeftClose strokeWidth={1.8} />}
            <span className={collapsed ? 'lg:hidden' : ''}>Thu gọn</span>
          </button>
        </div>
      </aside>

      <main data-note-surface className="notes-app-main relative flex h-screen w-full flex-1 flex-col overflow-y-auto">
        <Suspense fallback={<div className="ui-admin-header h-14 shrink-0" />}>
          <Header user={user} summary={summary} boards={boards} onMenu={() => setOpen(true)} at={at} site={site} base={base} />
        </Suspense>
        {children}
      </main>
    </div>
  );
}

/** The sidebar's shelves. Which one is lit follows the address. */
function Shelves({ summary, boards, canStick, collapsed, at, base }: {
  summary: NotebookSummary; boards: NotebookBoard[]; canStick: boolean; collapsed: boolean; at: (path: string) => string; base: string;
}) {
  const pathname = usePathname();
  const q = useSearchParams();
  const onList = pathname === at('/');
  const kind = q.get('kind'), color = q.get('color'), source = q.get('source'), tag = q.get('tag'), pinned = q.get('pinned');
  const hide = collapsed ? 'lg:hidden' : '';

  const shelf = (href: string, emoji: string, label: string, count: number | null, on: boolean) => (
    <Link key={href} href={href} aria-current={on ? 'page' : undefined} title={collapsed ? label : undefined}
      className={`ui-admin-nav-link ${on ? 'is-active' : ''} ${collapsed ? 'lg:justify-center' : ''}`}>
      <span className="w-[18px] shrink-0 text-center text-[15px] leading-none" aria-hidden>{emoji}</span>
      <span className={`min-w-0 flex-1 truncate ${hide}`}>{label}</span>
      {count !== null && <span className={`text-[12px] tabular-nums ${on ? 'text-white/80' : 'text-muted'} ${hide}`}>{count}</span>}
    </Link>
  );

  return (
    <nav className="flex-1 space-y-7 overflow-y-auto px-3 pb-6 pt-3" aria-label="Kệ sổ note">
      <div className="space-y-1">
        <p className={`ui-admin-nav-heading ${hide}`}>Sổ note</p>
        {shelf(at('/'), '📒', 'Tất cả', summary.total, onList && !kind && !color && !source && !tag && !pinned)}
        {summary.pinned > 0 && shelf(at('/?pinned=1'), '📍', 'Đã ghim', summary.pinned, onList && !!pinned)}
        {shelf(at('/?kind=note'), '✏️', 'Ghi chú', summary.kinds.note, onList && kind === 'note')}
        {shelf(at('/?kind=highlight'), '🖍️', 'Highlight', summary.kinds.highlight, onList && kind === 'highlight')}
        {shelf(at('/?kind=sticky'), '📌', 'Note dán', summary.kinds.sticky, onList && kind === 'sticky')}
      </div>

      {canStick && (
        <div className="space-y-1">
          <p className={`ui-admin-nav-heading ${hide}`}>Bảng</p>
          {boards.map(b => shelf(boardHref(base, b), b.emoji, b.name, b.count, pathname === boardHref(base, b)))}
          <NewBoard base={base} hide={hide} />
        </div>
      )}

      {summary.tags.length > 0 && (
        <div className={`space-y-1.5 ${hide}`}>
          <p className="ui-admin-nav-heading">Thẻ</p>
          <div className="flex flex-wrap gap-1.5 px-2">
            {summary.tags.map(t => {
              const on = onList && tag === t.tag;
              return (
                <Link key={t.tag} href={on ? at('/') : at(`/?tag=${encodeURIComponent(t.tag)}`)} aria-current={on ? 'page' : undefined}
                  className={`note-hand rounded-full px-2 py-0.5 text-[15px] transition hover:-translate-y-0.5 ${on ? 'bg-ink text-canvas' : 'bg-black/[0.05] text-ink/80 dark:bg-white/[0.07]'}`}>
                  #{t.tag}<span className="ml-1 font-sans text-[11px] tabular-nums opacity-60">{t.count}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      <div className={`space-y-1.5 ${hide}`}>
        <p className="ui-admin-nav-heading">Màu</p>
        <div className="flex flex-wrap gap-2 px-2">
          {NOTE_COLORS.map(c => {
            const on = onList && color === c;
            return (
              <Link key={c} href={on ? at('/') : at(`/?color=${c}`)} aria-current={on ? 'page' : undefined} title={PAPER[c].name}
                className={`flex items-center gap-1 rounded-full px-2 py-1 text-[12px] font-medium transition hover:-translate-y-0.5 ${on ? 'ring-2 ring-ink/30' : ''}`}
                style={{ background: PAPER[c].strip, color: PAPER[c].ink }}>
                <span aria-hidden>{PAPER[c].emoji}</span><span className="tabular-nums">{summary.colors[c] ?? 0}</span>
              </Link>
            );
          })}
        </div>
      </div>

      <div className={hide}>
        <ActivityGrid activity={summary.activity} streak={summary.streak} today={summary.today} />
      </div>

      {summary.sources.length > 0 && (
        <div className={`space-y-0.5 ${hide}`}>
          <p className="ui-admin-nav-heading">Ghi ở đâu</p>
          {summary.sources.map(s => {
            const on = onList && source === s.href;
            return (
              <Link key={s.href} href={on ? at('/') : at(`/?source=${encodeURIComponent(s.href)}`)} aria-current={on ? 'page' : undefined}
                className={`ui-admin-nav-link !min-h-[34px] !py-1.5 text-[13px] ${on ? 'is-active' : ''}`}>
                <span className="w-[18px] shrink-0 text-center text-[12px] leading-none" aria-hidden>{s.href.startsWith('/article/') ? '📄' : '📍'}</span>
                <span className="min-w-0 flex-1 truncate">{s.title}</span>
                <span className={`text-[12px] tabular-nums ${on ? 'text-white/80' : 'text-muted'}`}>{s.count}</span>
              </Link>
            );
          })}
        </div>
      )}
    </nav>
  );
}

/** The filters besides the search, and whether there is one: what restarts the search box. */
function searchKey(params: URLSearchParams): string {
  const rest = new URLSearchParams(params.toString());
  const has = rest.has('q');
  rest.delete('q');
  return `${rest.toString()}|${has}`;
}

/** The notebook's search: written into the address a moment after the last key, the other filters kept. */
function SearchBox({ at }: { at: (path: string) => string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [text, setText] = useState(params.get('q') ?? '');
  useEffect(() => {
    if (text.trim() === (params.get('q') ?? '')) return;
    const t = setTimeout(() => {
      const next = new URLSearchParams(params.toString());
      if (text.trim()) next.set('q', text.trim()); else next.delete('q');
      const qs = next.toString();
      router.replace(at(qs ? `/?${qs}` : '/'), { scroll: false });
    }, 300);
    return () => clearTimeout(t);
  }, [text, params, router, at]);
  return (
    <label className="ui-admin-search hidden sm:flex">
      <Search className="h-4 w-4 shrink-0" />
      <input value={text} onChange={e => setText(e.target.value)} placeholder="Tìm trong sổ…" aria-label="Tìm trong sổ note" autoFocus={!!text} />
      {text && <button type="button" onClick={() => setText('')} aria-label="Xoá tìm kiếm" className="text-muted hover:text-ink"><X className="h-3.5 w-3.5" /></button>}
    </label>
  );
}

const KIND_NAMES: Record<string, string> = { note: 'Ghi chú', highlight: 'Highlight', sticky: 'Note dán' };

/** Where you are, a search through the notebook, and your account. */
function Header({ user, summary, boards, onMenu, at, site, base }: {
  user: User; summary: NotebookSummary; boards: NotebookBoard[]; onMenu: () => void; at: (path: string) => string; site: string; base: string;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const board = boards.find(b => pathname === boardHref(base, b));
  const onBoard = !!board || pathname.startsWith(at('/board'));

  const kind = params.get('kind'), color = params.get('color'), source = params.get('source'), tag = params.get('tag');
  const here = onBoard ? board?.name ?? 'Bảng note'
    : params.get('pinned') ? 'Đã ghim'
    : tag ? `#${tag}`
    : kind ? KIND_NAMES[kind] ?? 'Tất cả'
    : color ? PAPER[color as keyof typeof PAPER]?.name ?? 'Tất cả'
    : source ? summary.sources.find(s => s.href === source)?.title ?? 'Một nguồn'
    : 'Tất cả';

  return (
    <header className="ui-admin-header sticky top-0 z-30 flex h-16 w-full shrink-0 items-center justify-between gap-3 px-5 md:px-12">
      <div className="flex min-w-0 items-center gap-2">
        <button type="button" onClick={onMenu} aria-label="Mở kệ sổ note" className="ui-icon-button -ml-1.5 lg:hidden"><Menu className="h-5 w-5" /></button>
        <nav aria-label="Vị trí" className="flex min-w-0 items-center gap-1 text-[13px]">
          <Link href={at("/")} className="shrink-0 whitespace-nowrap text-muted transition-colors hover:text-ink">Sổ note</Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted/70" aria-hidden />
          <span aria-current="page" className="truncate font-semibold text-ink">{here}</span>
        </nav>
      </div>
      <div className="flex items-center gap-3">
        {/* Started afresh when a shelf or a chip changes what is shown, not while it is being typed in. */}
        {!onBoard && <SearchBox key={searchKey(params)} at={at} />}
        <StylePicker />
        <a href={`${site}/me`} aria-label="Trang cá nhân trên Lenote" className="shrink-0"><Avatar src={user.image} name={user.name ?? ''} size={32} /></a>
      </div>
    </header>
  );
}

/* A small picture of each look, drawn on its own (the real looks follow <html>, so they cannot be shown side by side). */
const PREVIEW: Record<NoteStyle, { board: React.CSSProperties; card: React.CSSProperties; pin: React.CSSProperties; ink: string; hand: boolean }> = {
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
};

/** The look of every note: a button in the header, five looks to pick from, kept in this browser. */
function StylePicker() {
  const current = useNoteStyle();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as HTMLElement).closest('[data-style-picker]')) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', close); };
  }, [open]);
  const now = NOTE_STYLES.find(x => x.key === current) ?? NOTE_STYLES[0];

  return (
    <div className="relative" data-style-picker>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-haspopup="dialog" title="Phong cách note"
        className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-ink transition hover:bg-black/5 dark:hover:bg-white/10">
        <Palette className="h-4 w-4" /><span className="hidden md:inline">{now.name}</span>
      </button>
      {open && (
        <div role="dialog" aria-label="Chọn phong cách note"
          className="sticky-note-in absolute right-0 top-11 z-[120] w-[min(340px,calc(100vw-2rem))] rounded-2xl bg-white p-3 text-zinc-800 shadow-[0_24px_48px_-20px_rgb(0_0_0/0.45)] ring-1 ring-black/5 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10">
          <div className="flex items-center gap-2 px-1 pb-2">
            <p className="text-[13px] font-semibold">Phong cách note <span className="font-normal text-zinc-500">· cho cả note dán, note ở lề</span></p>
            <SoundToggle />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {NOTE_STYLES.map(st => {
              const pv = PREVIEW[st.key];
              const on = st.key === current;
              return (
                <button key={st.key} type="button" onClick={() => setNoteStyle(st.key)} aria-pressed={on}
                  className={`group overflow-hidden rounded-xl text-left ring-1 transition hover:-translate-y-0.5 ${on ? 'ring-2 ring-blue-500' : 'ring-black/10 dark:ring-white/10'}`}>
                  <span className="relative flex h-16 items-center justify-center" style={pv.board}>
                    <span className="relative flex h-9 w-14 items-center justify-center text-[11px] transition group-hover:scale-105"
                      style={{ ...pv.card, color: pv.ink, fontFamily: pv.hand ? 'var(--font-hand), cursive' : undefined }}>
                      <span className="absolute left-1/2 -translate-x-1/2" style={pv.pin} />
                      ý hay ✨
                    </span>
                    {on && <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-blue-500 text-white"><Check className="h-3 w-3" /></span>}
                  </span>
                  <span className="block px-2.5 py-1.5">
                    <span className="block text-[13px] font-medium">{st.emoji} {st.name}</span>
                    <span className="block truncate text-[11.5px] text-zinc-500">{st.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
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

/** A new board: a name and a kind (free, or a status board from a template) picked in the sidebar, then there it is. */
function NewBoard({ base, hide }: { base: string; hide: string }) {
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
      <button type="button" onClick={() => setOpen(true)} className={`ui-admin-nav-link w-full text-muted ${hide}`}>
        <Plus className="!h-4 !w-4" /><span>Bảng mới</span>
      </button>
    );
  }
  return (
    <form onSubmit={e => { e.preventDefault(); void create(); }} onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}
      className={`space-y-2 rounded-xl bg-black/[0.035] p-2 dark:bg-white/[0.05] ${hide}`}>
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
