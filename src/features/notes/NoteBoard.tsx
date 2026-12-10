'use client';

/*
 * Bảng note: a board of one's own to pin sticky notes on, belonging to no page. The board is only the paper; the
 * notes are the page's sticky notes (StickyNotes lays them on the notebook's surface), so they are dragged,
 * written, recoloured and kept exactly as anywhere else, and show in the notebook as "Bảng note".
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ChevronLeft, ChevronRight, MoreVertical, Pencil, Plus, Settings2, Trash2 } from 'lucide-react';
import { play } from './sounds';
import DrawLayer from './DrawLayer';
import BoardFrame from './BoardFrame';
import { toast } from 'sonner';
import { ARRANGE_EVENT, ARRANGEMENTS, NOTES_COUNT_EVENT, PAGE_LIMITS, type Arrangement, type BoardPage } from './lib';
import IconPicker from './IconPicker';
import NoteIcon from './NoteIcon';
import { notesHref } from './host';
import { addPageAction, deleteBoardAction, deletePageAction, orderPagesAction, renameBoardAction, renamePageAction } from './actions';
import type { NotebookBoard } from './server';
import PremiumUpsell from './premium/Upsell';

/** The address of a board in the notebook: "/board" for the first, "/board/<id>" for the others. */
export const boardHref = (base: string, b: Pick<NotebookBoard, 'id'>) => notesHref(base, b.id ? `/board/${b.id}` : '/board');

export default function NoteBoard({ premium, locked = false, base, board, pages, page, count }: {
  /** Sổ note Premium: more pages on the board. */
  premium: boolean;
  /** A Free member on a board (or page) of Premium's: the way to Premium instead, their notes there kept. */
  locked?: boolean;
  base: string; board: NotebookBoard; pages: BoardPage[]; page: BoardPage; count: number;
}) {
  if (locked) return <PremiumUpsell base={base} emoji={board.emoji} title={page.id ? `${board.name} · ${page.name}` : board.name}
    body="Bảng và trang này cần Sổ note Premium. Note của bạn vẫn được giữ nguyên, gia hạn là mở lại ngay." />;

  return <FreeBoard key={page.path} count={count} path={page.path} pageBar={<PageBar board={board} base={base} pages={pages} page={page} premium={premium} />} />;
}

/** A free board: the notes on it are StickyNotes'; its "Trang trí" and arrange buttons ("Dán note" is in the sidebar), and a word on how it works while it is empty. */
function FreeBoard({ count, path, pageBar }: { count: number; path: string; pageBar: React.ReactNode }) {
  const [empty, setEmpty] = useState(count === 0);
  // "Trang trí" is open when the board is: its pens are there at once (closed, the notes are to be moved and written on).
  const [drawing, setDrawing] = useState(true);
  useEffect(() => {
    const on = (e: Event) => setEmpty((e as CustomEvent<number>).detail === 0);
    window.addEventListener(NOTES_COUNT_EVENT, on);
    return () => window.removeEventListener(NOTES_COUNT_EVENT, on);
  }, []);
  return (
    <BoardFrame tall>
      <DrawLayer path={path} drawing={drawing} onDone={() => setDrawing(false)} />
      {!drawing && pageBar}
      <div className="pointer-events-none sticky top-0 z-[95] flex items-start justify-between gap-4 px-5 pt-8 md:px-12">
        {empty && !drawing ? (
          <div className="sticky-note-in pointer-events-auto max-w-md rounded-2xl bg-[var(--ui-glass)] px-5 py-4 shadow-sm ring-1 ring-black/5 backdrop-blur dark:ring-white/10">
            <p className="note-hand text-[17px] leading-snug text-muted">
              Ghim ý tưởng vu vơ, việc cần làm, nháp nhanh. Kéo tờ note đi đâu cũng được; bấm nút sợi chỉ trên một tờ để nối sang tờ khác.
            </p>
          </div>
        ) : <span />}
        {/* Held in the window, just under the header: it stays put however far the board is scrolled. */}
        <div className="pointer-events-auto fixed right-5 top-[calc(var(--notes-head)+2rem)] z-[98] flex shrink-0 items-center gap-2 md:right-12">
        {/* Open, its tools are along the foot of the board, "Đóng" with them: the button shows again once they are closed. */}
        {!drawing && (<button type="button" onClick={() => setDrawing(d => !d)} aria-pressed={drawing} title="Trang trí bảng: vẽ, viết chữ, thêm hình" aria-label="Trang trí bảng"
          className={`flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-medium ring-1 transition ${drawing ? 'bg-zinc-900 text-white ring-zinc-900 dark:bg-white dark:text-zinc-900' : 'bg-[var(--ui-glass)] text-muted ring-black/10 hover:bg-[var(--ui-panel)] hover:text-ink dark:ring-white/15'}`}>
          <span aria-hidden className="text-[15px] leading-none">🎨</span>Trang trí
        </button>)}
        <ArrangeMenu off={empty} />
        </div>
      </div>
    </BoardFrame>
  );
}

/**
 * A board's pages, as a book is turned: a small bar floating at the foot of the board, ‹ and › to the page before and after,
 * a dot for each page, and + to add one. The page's name opens the list of pages, where one is renamed, dragged to
 * another place (the first page stays first) or thrown away; a double click on the name renames the open page.
 */
export function PageBar({ board, base, pages, page, premium }: { board: NotebookBoard; base: string; pages: BoardPage[]; page: BoardPage; premium: boolean }) {
  const router = useRouter();
  const href = (p: BoardPage) => boardHref(base, board) + (p.id ? `/p/${p.id}` : '');
  const [list, setList] = useState(pages);
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  // Centred on the board (the content area), not on the window, which has the sidebar in it.
  const [mid, setMid] = useState<number | null>(null);
  useEffect(() => {
    const surface = document.querySelector<HTMLElement>('[data-note-surface]');
    if (!surface) return;
    const place = () => { const r = surface.getBoundingClientRect(); setMid(r.left + r.width / 2); };
    const ro = new ResizeObserver(place);
    ro.observe(surface);
    window.addEventListener('resize', place);
    return () => { ro.disconnect(); window.removeEventListener('resize', place); };
  }, []);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.('[data-page-bar]')) { setOpen(false); setSure(null); setRenaming(null); } };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !renaming) { setOpen(false); setSure(null); } };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc); };
  }, [open, renaming]);

  const at = Math.max(0, list.findIndex(p => p.id === page.id));
  const prev = list[at - 1], next = list[at + 1];

  const add = async () => {
    setBusy(true);
    const res = await addPageAction(board.notesPath);
    setBusy(false);
    if (!res.ok) { toast.error(res.error); return; }
    setList(l => [...l, res.note]);
    setOpen(false);
    play('stick');
    router.push(href(res.note));
  };
  const rename = async (p: BoardPage, name: string) => {
    setRenaming(null);
    const n = name.trim().replace(/\s+/g, ' ').slice(0, PAGE_LIMITS.name);
    if (!n || n === p.name) return;
    setList(l => l.map(x => (x.id === p.id ? { ...x, name: n } : x)));
    const res = await renamePageAction(board.notesPath, p.id, n);
    if (!res.ok) { toast.error(res.error); setList(l => l.map(x => (x.id === p.id ? p : x))); return; }
    router.refresh();
  };
  const remove = async (p: BoardPage) => {
    setSure(null);
    const res = await deletePageAction(board.notesPath, p.id);
    if (!res.ok) { toast.error(res.error); return; }
    const i = list.findIndex(x => x.id === p.id);
    setList(l => l.filter(x => x.id !== p.id));
    toast.success(`Đã xoá ${p.name}`);
    if (p.id === page.id) router.push(href(list[i - 1] ?? list[0])); else router.refresh();
  };
  const drop = async () => {
    const from = list.findIndex(p => p.id === dragging), to = dropAt;
    setDragging(null); setDropAt(null);
    if (from < 1 || to === null || to < 1 || to === from || to === from + 1) return;
    const nextList = [...list]; const [moved] = nextList.splice(from, 1); nextList.splice(to > from ? to - 1 : to, 0, moved);
    const was = list; setList(nextList);
    const res = await orderPagesAction(board.notesPath, nextList.slice(1).map(p => p.id));
    if (!res.ok) { toast.error(res.error); setList(was); }
  };
  const nameField = (p: BoardPage, className: string) => (
    <form className="min-w-0 flex-1" onSubmit={e => { e.preventDefault(); void rename(p, new FormData(e.currentTarget).get('name') as string); }}>
      <input name="name" defaultValue={p.name} maxLength={PAGE_LIMITS.name} autoFocus aria-label="Tên trang" onFocus={e => e.currentTarget.select()}
        onBlur={e => void rename(p, e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setRenaming(null); } }}
        className={`w-full rounded-lg bg-white px-2 outline-none ring-2 ring-amber-400 dark:bg-zinc-800 ${className}`} />
    </form>
  );
  const turn = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-500 transition hover:bg-black/[0.06] hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white';

  return (
    <nav aria-label="Các trang của bảng" data-page-bar style={mid === null ? undefined : { left: mid }}
      className="sticky-note-in fixed bottom-5 left-1/2 z-[100] -translate-x-1/2 text-zinc-800 dark:text-zinc-100">
      {open && (
        <div role="dialog" aria-label="Danh sách trang" className="sticky-note-in absolute bottom-full left-1/2 mb-2.5 w-64 -translate-x-1/2 rounded-2xl bg-white p-1.5 text-[13px] shadow-[0_22px_48px_-18px_rgb(0_0_0/0.5)] ring-1 ring-black/10 dark:bg-zinc-900 dark:ring-white/10">
          <p className="px-2.5 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">Các trang · kéo để đổi chỗ</p>
          <ol className="max-h-[50vh] overflow-y-auto">
            {list.map((p, i) => (
              <li key={p.id || 'main'} className={`relative ${dragging === p.id ? 'opacity-40' : ''}`}
                draggable={!!p.id && renaming !== p.id} onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.id); setDragging(p.id); }}
                onDragEnd={() => { setDragging(null); setDropAt(null); }}
                onDragOver={e => { if (!dragging) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); setDropAt(Math.max(1, e.clientY < r.top + r.height / 2 ? i : i + 1)); }}
                onDrop={e => { e.preventDefault(); void drop(); }}>
                {dragging && dropAt === i && i > 0 && <span className="absolute inset-x-2 -top-px h-0.5 rounded-full bg-amber-400" aria-hidden />}
                {dragging && dropAt === i + 1 && i === list.length - 1 && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-amber-400" aria-hidden />}
                <div className={`group flex items-center gap-2 rounded-xl px-2 py-1 ${p.id === page.id ? 'bg-amber-50 dark:bg-amber-400/10' : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'}`}>
                  <span className={`flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md px-1 text-[10.5px] font-bold ${p.id === page.id ? 'bg-amber-400 text-white' : 'bg-black/[0.06] text-zinc-500 dark:bg-white/10'}`}>{i + 1}</span>
                  {renaming === p.id ? nameField(p, 'h-7 text-[13px]') : sure === p.id ? (
                    <span className="min-w-0 flex-1 truncate text-[12px] text-rose-600">Xoá cả note và nét vẽ?</span>
                  ) : (
                    <Link href={href(p)} draggable={false} onClick={() => setOpen(false)} aria-current={p.id === page.id ? 'page' : undefined}
                      className={`min-w-0 flex-1 truncate py-1 ${p.id === page.id ? 'font-semibold' : ''}`}>{p.name}</Link>
                  )}
                  {renaming !== p.id && (
                    <span className={`flex shrink-0 items-center ${sure === p.id ? '' : 'opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-70'}`}>
                      {sure !== p.id && (
                        <button type="button" onClick={() => setRenaming(p.id)} aria-label={`Đổi tên ${p.name}`} title="Đổi tên"
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-black/[0.06] hover:text-zinc-800 dark:hover:bg-white/10 dark:hover:text-white"><Pencil size={13} /></button>
                      )}
                      {p.id && (sure === p.id ? (
                        <>
                          <button type="button" onClick={() => void remove(p)} className="rounded-lg bg-rose-500 px-2 py-1 text-[12px] font-medium text-white hover:bg-rose-600">Xoá</button>
                          <button type="button" onClick={() => setSure(null)} className="rounded-lg px-2 py-1 text-[12px] text-zinc-500 hover:bg-black/[0.05]">Thôi</button>
                        </>
                      ) : (
                        <button type="button" onClick={() => setSure(p.id)} aria-label={`Xoá ${p.name}`} title="Xoá trang"
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"><Trash2 size={13} /></button>
                      ))}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {premium ? (
            <button type="button" onClick={() => void add()} disabled={busy || list.length >= PAGE_LIMITS.perBoard}
              className="mt-1 flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-zinc-500 hover:bg-black/[0.04] hover:text-zinc-900 disabled:opacity-40 dark:hover:bg-white/[0.06] dark:hover:text-white">
              <span className="flex h-5 w-5 items-center justify-center rounded-md border border-dashed border-current"><Plus size={12} /></span>Thêm trang
            </button>
          ) : (
            <Link href={notesHref(base, '/premium')} className="mt-1 flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-zinc-500 hover:bg-black/[0.04] hover:text-zinc-900 dark:hover:bg-white/[0.06] dark:hover:text-white">
              <span className="flex h-5 w-5 items-center justify-center rounded-md border border-dashed border-current"><Plus size={12} /></span>Thêm trang
              <span className="ml-auto rounded-full bg-amber-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">✨ Premium</span>
            </Link>
          )}
        </div>
      )}
      <div className="flex items-center gap-0.5 rounded-full bg-white/90 p-1 shadow-[0_14px_34px_-16px_rgb(0_0_0/0.45),0_1px_3px_rgb(0_0_0/0.08)] ring-1 ring-black/[0.07] backdrop-blur dark:bg-zinc-900/90 dark:ring-white/10">
        {list.length > 1 && (prev
          ? <Link href={href(prev)} aria-label={`Trang trước: ${prev.name}`} title={prev.name} className={turn}><ChevronLeft size={17} /></Link>
          : <span className={`${turn} pointer-events-none opacity-30`} aria-hidden><ChevronLeft size={17} /></span>)}
        {renaming === page.id && !open ? (
          <div className="w-40 px-1">{nameField(page, 'h-8 text-[13.5px] font-semibold')}</div>
        ) : (
          <button type="button" onClick={() => { setOpen(o => !o); setSure(null); }} onDoubleClick={() => { setOpen(false); setRenaming(page.id); }}
            aria-expanded={open} aria-haspopup="dialog" title="Các trang · bấm đúp để đổi tên"
            className={`flex min-w-0 flex-col items-center rounded-full px-3.5 py-1 transition hover:bg-black/[0.05] dark:hover:bg-white/[0.07] ${open ? 'bg-black/[0.05] dark:bg-white/[0.07]' : ''}`}>
            <span className="flex max-w-[220px] items-baseline gap-1.5 text-[13.5px] leading-tight">
              <span className="truncate font-semibold">{list[at]?.name ?? page.name}</span>
              <span className="shrink-0 text-[11.5px] tabular-nums text-zinc-400">{at + 1}/{list.length}</span>
            </span>
            {list.length > 1 && list.length <= 12 && (
              <span className="mt-1 flex items-center gap-1" aria-hidden>
                {list.map((p, i) => <span key={p.id || 'main'} className={`h-1 rounded-full transition-all ${i === at ? 'w-3.5 bg-amber-400' : 'w-1 bg-zinc-300 dark:bg-zinc-600'}`} />)}
              </span>
            )}
          </button>
        )}
        {list.length > 1 && (next
          ? <Link href={href(next)} aria-label={`Trang sau: ${next.name}`} title={next.name} className={turn}><ChevronRight size={17} /></Link>
          : <span className={`${turn} pointer-events-none opacity-30`} aria-hidden><ChevronRight size={17} /></span>)}
        <span className="mx-0.5 h-5 w-px bg-black/10 dark:bg-white/10" aria-hidden />
        {premium ? (
          <button type="button" onClick={() => void add()} disabled={busy || list.length >= PAGE_LIMITS.perBoard} title="Thêm trang" aria-label="Thêm trang"
            className={`${turn} disabled:opacity-40`}><Plus size={17} className={busy ? 'animate-spin' : ''} /></button>
        ) : (
          // More pages are Premium's: the + leads there, a small crown on it.
          <Link href={notesHref(base, '/premium')} title="Thêm trang · Sổ note Premium" aria-label="Thêm trang (Sổ note Premium)" className={`${turn} relative`}>
            <Plus size={17} /><span className="absolute -right-0.5 -top-0.5 text-[10px] leading-none" aria-hidden>✨</span>
          </Link>
        )}
      </div>
    </nav>
  );
}

/** A free board's settings: lay its notes out again, in one of a few ways. Each note's own size is on the note ("Aa"). */
/** The board's settings: how to lay its notes out again. There always, in its place; with no notes, nothing to lay out. */
function ArrangeMenu({ off = false }: { off?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', close); };
  }, [open]);
  const go = (how: Arrangement) => { setOpen(false); window.dispatchEvent(new CustomEvent(ARRANGE_EVENT, { detail: how })); };

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(o => !o)} disabled={off} aria-expanded={open} aria-haspopup="dialog" aria-label="Cài đặt bảng" title={off ? 'Dán vài note để sắp xếp' : 'Cài đặt bảng'}
        className={`flex h-10 w-10 items-center justify-center rounded-full text-muted ring-1 ring-black/10 transition hover:text-ink disabled:pointer-events-none disabled:opacity-40 dark:ring-white/15 ${open ? 'bg-[var(--ui-panel)] text-ink' : 'bg-[var(--ui-glass)] hover:bg-[var(--ui-panel)]'}`}>
        <Settings2 className={`h-[18px] w-[18px] transition-transform duration-300 ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div role="dialog" aria-label="Cài đặt bảng"
          className="sticky-note-in absolute right-0 top-12 z-40 w-[300px] rounded-2xl bg-[var(--ui-panel)] p-4 text-ink shadow-[0_24px_48px_-20px_rgb(0_0_0/0.45)] ring-1 ring-black/10 dark:ring-white/10">
          <p className="text-[13px] font-semibold">Sắp xếp lại các note</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {ARRANGEMENTS.map(a => (
              <button key={a.key} type="button" onClick={() => go(a.key)}
                className="group flex flex-col items-start gap-1.5 rounded-xl p-2.5 text-left ring-1 ring-black/10 transition hover:bg-black/[0.03] hover:ring-ink/30 dark:ring-white/10 dark:hover:bg-white/[0.05]">
                <ArrangePicture how={a.key} />
                <span className="text-[12.5px] font-semibold">{a.name}</span>
                <span className="text-[11px] leading-snug text-muted">{a.hint}</span>
              </button>
            ))}
          </div>
          <p className="mt-3 border-t border-card-line pt-3 text-[11.5px] leading-snug text-muted">
            Muốn chữ to hơn hay tờ note rộng hơn? Bấm <b className="font-serif">Aa</b> trên từng tờ, hoặc kéo góc dưới bên phải của tờ.
          </p>
        </div>
      )}
    </div>
  );
}

/** A little picture of each arrangement. */
function ArrangePicture({ how }: { how: Arrangement }) {
  const c = ['#fde96b', '#ffbcd2', '#b5daff', '#b4ebbd', '#d6c2ff', '#fde96b'];
  const cells: [number, number, number, string][] =
    how === 'grid' ? [[2, 2, 0, c[0]], [16, 2, 0, c[1]], [30, 2, 0, c[2]], [2, 14, 0, c[3]], [16, 14, 0, c[4]], [30, 14, 0, c[5]]]
    : how === 'spread' ? [[1, 1, -6, c[0]], [22, 3, 5, c[1]], [9, 15, 4, c[2]], [32, 14, -5, c[3]]]
    : how === 'colors' ? [[2, 2, 0, c[0]], [2, 14, 0, c[0]], [16, 2, 0, c[1]], [30, 2, 0, c[2]], [30, 14, 0, c[2]]]
    : [[2, 2, 0, c[0]], [6, 6, 0, c[1]], [10, 10, 0, c[2]], [14, 14, 0, c[3]]];
  return (
    <span className="relative block h-[26px] w-[44px]" aria-hidden>
      {cells.map(([x, y, r, bg], i) => (
        <span key={i} className="absolute h-[10px] w-[12px] rounded-[2px] shadow-[0_1px_2px_rgb(0_0_0/0.2)]" style={{ left: x, top: y, rotate: `${r}deg`, background: bg }} />
      ))}
    </span>
  );
}

/** A board's ⋯ in the sidebar (shown on hover): rename it, give it an emoji, or throw it away with its notes. */
export function BoardMenu({ board, base, on }: { board: Pick<NotebookBoard, 'id' | 'name' | 'emoji'>; base: string; on: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState<false | 'menu' | 'rename'>(false);
  const [name, setName] = useState(board.name);
  const [emoji, setEmoji] = useState(board.emoji);
  const [confirm, setConfirm] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) { setOpen(false); setConfirm(false); }
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', close); };
  }, [open]);

  const save = async () => {
    const res = await renameBoardAction(board.id, name, emoji);
    if (!res.ok) { toast.error(res.error); return; }
    setOpen(false);
    router.refresh();
  };
  const remove = async () => {
    if (!confirm) { setConfirm(true); return; }
    const res = await deleteBoardAction(board.id);
    if (!res.ok) { toast.error(res.error); return; }
    setOpen(false);
    toast.success(`Đã bỏ bảng “${board.name}”`);
    if (on) router.replace(notesHref(base, '/board'));
    router.refresh();
  };
  const item = 'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition hover:bg-black/5 dark:hover:bg-white/10';

  return (
    <div ref={box} className="absolute inset-y-0 right-1.5 flex items-center">
      <button type="button" onClick={() => { setOpen(o => (o ? false : 'menu')); setName(board.name); setEmoji(board.emoji); setConfirm(false); }}
        aria-label={`Tuỳ chọn bảng “${board.name}”`} aria-expanded={!!open} aria-haspopup="menu"
        className={`flex h-6 w-6 items-center justify-center rounded-md transition hover:bg-black/10 focus-visible:opacity-100 dark:hover:bg-white/15 ${open ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100'} ${on ? 'text-[var(--nav-on-ink)]' : 'text-muted'}`}>
        <MoreVertical className="h-4 w-4" />
      </button>
      {open === 'menu' && (
        <div role="menu" className="sticky-note-in absolute right-0 top-8 z-50 w-48 rounded-xl bg-[var(--ui-panel)] p-1 text-ink shadow-[0_18px_40px_-18px_rgb(0_0_0/0.45)] ring-1 ring-black/10 dark:ring-white/10">
          <button type="button" role="menuitem" onClick={() => setOpen('rename')} className={item}><Pencil className="h-3.5 w-3.5" />Đổi tên</button>
          <button type="button" role="menuitem" onClick={() => void remove()}
            className={`${item} ${confirm ? 'bg-rose-500 text-white hover:bg-rose-600' : 'text-rose-600 dark:text-rose-400'}`}>
            <Trash2 className="h-3.5 w-3.5" />{confirm ? 'Bấm lần nữa: bỏ cả note' : 'Xoá bảng'}
          </button>
        </div>
      )}
      {open === 'rename' && (
        <form onSubmit={e => { e.preventDefault(); void save(); }}
          className="sticky-note-in absolute right-0 top-8 z-50 w-[232px] space-y-2 rounded-xl bg-[var(--ui-panel)] p-2.5 text-ink shadow-[0_18px_40px_-18px_rgb(0_0_0/0.45)] ring-1 ring-black/10 dark:ring-white/10">
          <div className="flex items-center gap-1.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-black/[0.05] dark:bg-white/10"><NoteIcon value={emoji} size={17} /></span>
            <input value={name} onChange={e => setName(e.target.value)} maxLength={40} autoFocus aria-label="Tên bảng"
              className="min-w-0 flex-1 rounded-lg border border-line bg-white/80 px-2 py-1 text-[13px] font-semibold text-ink outline-none focus:border-primary dark:bg-white/10" />
            <button type="submit" aria-label="Lưu tên bảng" className="ui-icon-button"><Check className="h-4 w-4" /></button>
          </div>
          <IconPicker value={emoji} onPick={setEmoji} />
        </form>
      )}
    </div>
  );
}
