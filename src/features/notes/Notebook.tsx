'use client';

/*
 * Sổ note: everything the member noted on Lenote, on one page. Notes and highlights made in articles and sticky
 * notes stuck on pages, as paper cards; newest first or grouped by where they were made. A card opens the very spot
 * it came from; it can be thrown away from here.
 *
 * What is shown follows the address, as the notebook's sidebar sets it: ?kind= ?color= ?source= ?tag= ?pinned=1
 * ?q= (searched without minding accents) and ?view=source. Pinned cards come first; above them, a few passages to
 * see again today.
 */
import { useMemo, useState, Fragment } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { formatDistanceToNow } from 'date-fns';
import { vi } from 'date-fns/locale';
import { ArrowUpRight, ClipboardList, Layers, ListOrdered, Pin, PinOff, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { deleteAnnotationAction } from '@/features/articles/actions/annotation';
import { copyToBoardAction, deletePageNoteAction, setPinnedAction } from './actions';
import { play } from './sounds';
import DailyReview from './DailyReview';
import { NOTE_COLORS, PAPER, paperOf, plainText, tiltOf } from './lib';
import type { NotebookBoard, NotebookItem, NotebookKind } from './server';
import { pageHref } from './host';

const KINDS: { key: NotebookKind | 'all'; label: string; emoji: string }[] = [
  { key: 'all', label: 'Tất cả', emoji: '📒' },
  { key: 'note', label: 'Ghi chú', emoji: '✏️' },
  { key: 'highlight', label: 'Highlight', emoji: '🖍️' },
  { key: 'sticky', label: 'Note dán', emoji: '📌' },
];
const KIND_LABEL: Record<NotebookKind, string> = { note: '✏️ Ghi chú', highlight: '🖍️ Highlight', sticky: '📌 Note dán' };

/** A friendly line about how full the notebook is. */
function cheer(n: number): string {
  if (n === 0) return '';
  if (n < 5) return 'Mới bắt đầu thôi, cứ ghi tiếp nhé ✍️';
  if (n < 20) return `${n} tờ note rồi đó, chăm ghê 🌱`;
  if (n < 60) return `${n} tờ note: sổ bắt đầu dày rồi 📚`;
  return `${n} tờ note: đúng là cây bút chăm chỉ 🏆`;
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

export default function Notebook({ items: initial, review, boards, base, site }: {
  items: NotebookItem[];
  /** Today's passages to see again. */
  review: NotebookItem[];
  /** The boards a card can be copied onto: none for members who cannot stick notes. */
  boards: NotebookBoard[];
  /** Where the notebook's links start, and the Lenote site's (see notesLinks). */
  base: string; site: string;
}) {
  const go = (path: string) => pageHref(path, base, site);
  const [items, setItems] = useState(initial);
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const kindParam = params.get('kind');
  const kind: NotebookKind | 'all' = kindParam === 'note' || kindParam === 'highlight' || kindParam === 'sticky' ? kindParam : 'all';
  const color = (NOTE_COLORS as readonly string[]).includes(params.get('color') ?? '') ? params.get('color') : null;
  const source = params.get('source');
  const q = params.get('q') ?? '';
  const tag = params.get('tag');
  const pinnedOnly = params.get('pinned') === '1';
  const grouped = params.get('view') === 'source';
  // A filter changed in place, the others kept.
  const hrefWith = (key: string, value: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value); else next.delete(key);
    const qs = next.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };
  const sourceTitle = source ? items.find(i => i.source.href === source)?.source.title ?? 'Một nguồn' : null;

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: items.length, note: 0, highlight: 0, sticky: 0 };
    for (const i of items) c[i.kind]++;
    return c;
  }, [items]);

  const shown = useMemo(() => {
    const needle = fold(q.trim());
    return items.filter(i => (kind === 'all' || i.kind === kind) && (!color || i.color === color) && (!source || i.source.href === source)
      && (!tag || i.tags.includes(tag)) && (!pinnedOnly || i.pinned)
      && (!needle || fold(`${plainText(i.text)} ${i.quote} ${i.source.title}`).includes(needle)))
      // Pinned first, each part newest first (the order they came in).
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [items, kind, color, source, tag, pinnedOnly, q]);
  const filtered = kind !== 'all' || !!color || !!source || !!tag || pinnedOnly || !!q;

  const groups = useMemo(() => {
    const m = new Map<string, { title: string; href: string; items: NotebookItem[] }>();
    for (const i of shown) {
      const g = m.get(i.source.href) ?? { title: i.source.title, href: i.source.href, items: [] };
      g.items.push(i);
      m.set(i.source.href, g);
    }
    return [...m.values()];
  }, [shown]);

  const remove = async (item: NotebookItem) => {
    play('remove');
    setItems(xs => xs.filter(x => x.id !== item.id));
    try {
      if (item.kind === 'sticky') {
        const res = await deletePageNoteAction(item.id);
        if (!res.ok) throw new Error(res.error);
      } else await deleteAnnotationAction(item.id);
      // The sidebar's counts follow.
      router.refresh();
    } catch (e) {
      setItems(xs => [...xs, item].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      toast.error(e instanceof Error && e.message ? e.message : 'Không xoá được.');
    }
  };

  const pin = async (item: NotebookItem) => {
    const pinned = !item.pinned;
    setItems(xs => xs.map(x => (x.id === item.id ? { ...x, pinned } : x)));
    const res = await setPinnedAction(item.kind, item.id, pinned);
    if (!res.ok) { setItems(xs => xs.map(x => (x.id === item.id ? { ...x, pinned: !pinned } : x))); toast.error(res.error); return; }
    play('stick');
    router.refresh();
  };

  const toBoard = async (item: NotebookItem, board: NotebookBoard) => {
    const res = await copyToBoardAction({
      text: plainText(item.text), quote: item.quote, source: item.kind === 'sticky' ? '' : item.source.title, color: item.color, board: board.path,
    });
    if (!res.ok) { toast.error(res.error); return; }
    play('stick');
    toast.success(`Đã dán lên ${board.emoji} ${board.name}`, { action: { label: 'Xem bảng', onClick: () => router.push(go(board.path)) } });
    router.refresh();
  };
  const actions = { onDelete: remove, onPin: pin, onBoard: toBoard, boards, go, tagHref: (t: string) => hrefWith('tag', t) };

  return (
    <div className="mx-auto w-full max-w-[1320px] px-5 pb-28 pt-10 md:px-12 md:pt-14">
      <header className="relative flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-ink md:text-5xl">
            Sổ note<span className="text-primary">.</span>
            <span className="note-bob ml-2 inline-block align-middle text-3xl md:text-4xl" aria-hidden>📒</span>
          </h1>
          <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-muted">
            Mọi thứ bạn ghi lại trên Lenote: ghi chú và highlight trong bài, note dán trên các trang. Bấm một tờ để quay về đúng chỗ đó.
          </p>
          {items.length > 0 && <p className="note-hand mt-3 -rotate-1 text-[21px] text-primary">{cheer(items.length)}</p>}
        </div>
      </header>

      {filtered && (
        <div className="mt-6 flex flex-wrap items-center gap-2.5 text-sm">
          <span className="text-muted">Đang xem:</span>
          {kind !== 'all' && <Chip href={hrefWith('kind', null)}>{KINDS.find(k => k.key === kind)?.emoji} {KINDS.find(k => k.key === kind)?.label}</Chip>}
          {color && <Chip href={hrefWith('color', null)} paper={color}>{PAPER[color as keyof typeof PAPER].emoji} {PAPER[color as keyof typeof PAPER].name}</Chip>}
          {source && <Chip href={hrefWith('source', null)}>📍 {sourceTitle}</Chip>}
          {tag && <Chip href={hrefWith('tag', null)}>#{tag}</Chip>}
          {pinnedOnly && <Chip href={hrefWith('pinned', null)}>📍 Đã ghim</Chip>}
          {q && <Chip href={hrefWith('q', null)}>🔎 “{q}”</Chip>}
          <Link href={pathname} className="note-hand ml-1 text-[17px] text-primary hover:underline">bỏ lọc hết</Link>
        </div>
      )}

      {items.length === 0 ? (
        <div className="mt-12">
          <div className="note-board mx-auto flex max-w-xl flex-col items-center rounded-[28px] border border-dashed border-line px-6 py-14 text-center">
            <div className="relative h-28 w-40" aria-hidden>
              {(['blue', 'pink', 'yellow'] as const).map((c, i) => (
                <span key={c} className="note-paper absolute left-1/2 top-1/2 flex h-20 w-20 items-center justify-center text-3xl shadow-[0_12px_24px_-14px_rgb(0_0_0/0.45)]"
                  style={{ ['--paper' as string]: paperOf(c).bg, transform: `translate(-50%,-50%) translateX(${(i - 1) * 34}px) rotate(${(i - 1) * 12}deg)`, zIndex: i === 1 ? 2 : 1 }}>
                  {i === 1 && <span className="note-bob">{paperOf(c).emoji}</span>}
                </span>
              ))}
            </div>
            <h2 className="mt-6 text-xl font-semibold text-ink">Sổ note còn trắng tinh</h2>
            <p className="note-hand mt-2 text-[19px] leading-snug text-muted">
              Bôi đen một đoạn trong bài để highlight hoặc ghi chú, hoặc dán note lên bất kỳ trang nào (⌘⇧M). Mọi thứ sẽ về đây hết!
            </p>
            <Link href={`${site}/explore`} className="ui-pill ui-pill-primary mt-6">Đi tìm bài để đọc ✨</Link>
          </div>
        </div>
      ) : (
        <>
          {!filtered && !grouped && review.length > 0 && <DailyReview items={review} go={go} />}

          <div className="mt-10 flex flex-wrap items-center gap-3">
            {/* On a phone the header has no room for the search: it is here. */}
            <MobileSearch q={q} hrefWith={hrefWith} />
            <div className="flex rounded-full border border-line bg-black/[0.03] p-1 text-sm dark:bg-white/[0.03] sm:ml-auto">
              {([[false, 'Mới nhất', ListOrdered], [true, 'Theo nguồn', Layers]] as const).map(([g, label, Icon]) => (
                <Link key={label} href={hrefWith('view', g ? 'source' : null)} replace scroll={false} aria-current={grouped === g ? 'true' : undefined}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 transition ${grouped === g ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'}`}>
                  <Icon size={14} />{label}
                </Link>
              ))}
            </div>
          </div>

          {/* The shelves, for screens without the sidebar. */}
          <div className="mt-4 flex flex-wrap gap-2 lg:hidden">
            {KINDS.map(k => (
              <Link key={k.key} href={hrefWith('kind', k.key === 'all' ? null : k.key)} replace scroll={false} aria-current={kind === k.key ? 'true' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition ${
                  kind === k.key ? 'border-transparent bg-ink text-canvas' : 'border-line bg-black/[0.03] text-ink/80 hover:border-ink/25 dark:bg-white/[0.03]'}`}>
                <span aria-hidden>{k.emoji}</span>{k.label}<span className="tabular-nums opacity-60">{counts[k.key]}</span>
              </Link>
            ))}
          </div>

          {shown.length === 0 ? (
            <p className="note-hand mt-16 text-center text-[21px] text-muted">Lục tung cả sổ mà không thấy tờ nào khớp 🙈</p>
          ) : grouped ? (
            <div className="mt-10 space-y-16">
              {groups.map(g => (
                <section key={g.href}>
                  <Link href={go(g.href)} className="group inline-flex items-center gap-2 text-lg font-semibold tracking-tight text-ink hover:text-primary">
                    {g.title}<ArrowUpRight size={16} className="opacity-40 transition group-hover:opacity-100" />
                    <span className="text-sm font-normal text-muted">{g.items.length}</span>
                  </Link>
                  <Cards items={g.items} {...actions} hideSource />
                </section>
              ))}
            </div>
          ) : (
            <Cards items={shown} {...actions} />
          )}
        </>
      )}
    </div>
  );
}

function Chip({ href, paper, children }: { href: string; paper?: string; children: React.ReactNode }) {
  const p = paper ? PAPER[paper as keyof typeof PAPER] : null;
  return (
    <Link href={href} replace scroll={false} title="Bỏ lọc này"
      className="group inline-flex items-center gap-1.5 rounded-full border border-line bg-white/70 py-1 pl-3 pr-2 text-ink transition hover:border-ink/30 dark:bg-white/[0.04]"
      style={p ? { background: p.strip, color: p.ink, borderColor: 'transparent' } : undefined}>
      {children}<X size={13} className="opacity-50 group-hover:opacity-100" />
    </Link>
  );
}

function MobileSearch({ q, hrefWith }: { q: string; hrefWith: (key: string, value: string | null) => string }) {
  const router = useRouter();
  const [text, setText] = useState(q);
  return (
    <form className="relative min-w-[200px] flex-1 sm:hidden" onSubmit={e => { e.preventDefault(); router.replace(hrefWith('q', text.trim() || null), { scroll: false }); }}>
      <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
      <input value={text} onChange={e => setText(e.target.value)} placeholder="Tìm trong sổ note…" aria-label="Tìm trong sổ note" enterKeyHint="search"
        className="w-full rounded-full border border-line bg-white/70 py-2.5 pl-10 pr-3 text-[15px] text-ink outline-none focus:border-primary dark:bg-white/[0.04]" />
    </form>
  );
}

type CardActions = {
  onDelete: (i: NotebookItem) => void; onPin: (i: NotebookItem) => void; onBoard: (i: NotebookItem, b: NotebookBoard) => void;
  boards: NotebookBoard[]; go: (path: string) => string; tagHref: (tag: string) => string;
};

function Cards({ items, hideSource, ...actions }: CardActions & { items: NotebookItem[]; hideSource?: boolean }) {
  return (
    <div className="note-board mt-6 columns-1 gap-10 rounded-[32px] px-1.5 pt-4 sm:-mx-4 sm:px-4 sm:columns-2 lg:columns-3">
      {items.map(i => <Card key={i.id} item={i} {...actions} hideSource={hideSource} />)}
    </div>
  );
}

/** A note's text with its #tags made into links to the shelf of that tag. */
function Tagged({ text, tagHref }: { text: string; tagHref: (tag: string) => string }) {
  const parts = text.split(/((?:^|(?<=[\s(]))#[\p{L}\p{N}_-]{1,32})/u);
  return (
    <>
      {parts.map((p, i) => (p.startsWith('#') && i % 2 === 1
        ? <Link key={i} href={tagHref(p.slice(1).toLowerCase())} replace scroll={false} onClick={e => e.stopPropagation()}
            className="relative z-10 rounded px-0.5 font-semibold underline decoration-current/30 decoration-wavy underline-offset-4 hover:bg-black/5">{p}</Link>
        : <Fragment key={i}>{p}</Fragment>))}
    </>
  );
}

function Card({ item, onDelete, onPin, onBoard, boards, go, tagHref, hideSource }: CardActions & { item: NotebookItem; hideSource?: boolean }) {
  const [menu, setMenu] = useState(false);
  const paper = paperOf(item.color);
  const [confirm, setConfirm] = useState(false);
  const [gone, setGone] = useState(false);
  const text = plainText(item.text);
  const tilt = tiltOf(item.id, 1.8);
  return (
    <div className="break-inside-avoid pb-10 pt-4">
    <article className={`note-paper note-tilt group relative shadow-[0_16px_30px_-18px_rgb(0_0_0/0.45),0_2px_5px_-2px_rgb(0_0_0/0.12)] hover:-translate-y-1 hover:shadow-[0_26px_44px_-22px_rgb(0_0_0/0.5)] ${gone ? 'note-crumple' : ''}`}
      style={{ color: paper.ink, ['--paper' as string]: paper.bg, ['--tape' as string]: paper.tape, ['--tilt' as string]: `${tilt}deg`, ['--tape-tilt' as string]: `${-tilt * 2}deg` }}>
      <span className="note-tape" aria-hidden />
      {item.pinned && <span className="absolute -right-2 -top-3 z-10 rotate-12 text-[22px] drop-shadow" title="Đã ghim" aria-label="Đã ghim">📍</span>}
      <div className="flex items-center gap-1.5 px-6 pt-6 text-[12px] font-semibold">
        <span className="opacity-75">{KIND_LABEL[item.kind]}</span>
        {item.status && <span className="rounded-full bg-black/[0.08] px-2 py-0.5 font-medium">{item.status}</span>}
        <time className="note-hand ml-auto text-[14px] font-normal opacity-55" dateTime={item.updatedAt}>
          {formatDistanceToNow(new Date(item.updatedAt), { addSuffix: true, locale: vi })}
        </time>
      </div>
      <div className="relative px-6 pb-4 pt-3">
        {/* The whole sheet opens the spot it came from; #tags inside it open their shelf. */}
        <Link href={go(item.href)} className="absolute inset-0" aria-label={`Mở: ${item.source.title}`} />
        {item.quote && (
          <p className={`rounded-sm leading-snug ${text ? 'mb-3 border-l-[3px] pl-3 text-[14px] leading-relaxed italic opacity-70' : 'note-hand text-[20px]'}`}
            style={text ? { borderColor: paper.dot } : { background: `linear-gradient(transparent 55%, ${paper.dot}66 55%)`, display: 'inline' }}>
            “{item.quote.length > 240 ? item.quote.slice(0, 240) + '…' : item.quote}”
          </p>
        )}
        {text && <p className="note-hand pointer-events-none whitespace-pre-wrap text-[21px] leading-[1.45] [&_a]:pointer-events-auto"><Tagged text={text.length > 600 ? text.slice(0, 600) + '…' : text} tagHref={tagHref} /></p>}
        {!text && !item.quote && <p className="note-hand text-[20px] opacity-45">Tờ này còn trống trơn 🍃</p>}
      </div>
      <div className="flex items-center gap-2 px-6 pb-5 pr-9 text-[12.5px]">
        {!hideSource && (
          <Link href={go(item.source.href)} className="min-w-0 truncate opacity-60 hover:underline hover:opacity-100">↳ {item.source.title}</Link>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-0.5">
        <button type="button" onClick={() => onPin(item)} aria-pressed={item.pinned} aria-label={item.pinned ? 'Bỏ ghim' : 'Ghim lên đầu sổ'} title={item.pinned ? 'Bỏ ghim' : 'Ghim lên đầu sổ'}
          className={`flex items-center rounded-full px-1.5 py-1 transition hover:bg-black/10 focus:opacity-100 ${item.pinned ? 'opacity-70' : 'opacity-50 sm:opacity-0 sm:group-hover:opacity-70'}`}>
          {item.pinned ? <PinOff size={13} /> : <Pin size={13} />}
        </button>
        {boards.length > 0 && (
          <span className="relative">
            <button type="button" onClick={() => setMenu(m => !m)} aria-expanded={menu} aria-label="Dán lên bảng" title="Dán lên bảng"
              className="flex items-center rounded-full px-1.5 py-1 opacity-50 transition hover:bg-black/10 focus:opacity-100 sm:opacity-0 sm:group-hover:opacity-70">
              <ClipboardList size={13} />
            </button>
            {menu && (
              <span role="menu" className="absolute bottom-8 right-0 z-30 w-52 rounded-xl bg-white p-1.5 text-zinc-800 shadow-xl ring-1 ring-black/10 dark:bg-zinc-900 dark:text-zinc-100" onMouseLeave={() => setMenu(false)}>
                <span className="block px-2 pb-1 pt-0.5 text-[11.5px] font-semibold text-zinc-500">Dán một bản lên bảng</span>
                {boards.map(b => (
                  <button key={b.path} type="button" role="menuitem" onClick={() => { setMenu(false); onBoard(item, b); }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-black/5 dark:hover:bg-white/10">
                    <span aria-hidden>{b.emoji}</span><span className="min-w-0 flex-1 truncate">{b.name}</span>
                  </button>
                ))}
              </span>
            )}
          </span>
        )}
        <button type="button" onClick={() => (confirm ? (setGone(true), setTimeout(() => onDelete(item), 300)) : (setConfirm(true), setTimeout(() => setConfirm(false), 2500)))}
          aria-label={confirm ? 'Bấm lần nữa để xoá' : 'Xoá'} title={confirm ? 'Bấm lần nữa để xoá' : 'Xoá'}
          className={`flex shrink-0 items-center gap-1 rounded-full px-1.5 py-1 transition ${confirm ? 'bg-rose-500 text-white' : 'opacity-50 hover:bg-black/10 sm:opacity-0 sm:group-hover:opacity-70 focus:opacity-100'}`}>
          <Trash2 size={13} />{confirm && <span className="note-hand text-[14px]">Vò bỏ?</span>}
        </button>
        </span>
      </div>
    </article>
    </div>
  );
}
