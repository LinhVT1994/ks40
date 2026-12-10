'use client';

/*
 * A status board: cards in lanes, such as "Cần làm · Đang làm · Xong". A card is a small sheet of note paper (so
 * the chosen look applies); it is written in place, recoloured, dragged to another lane or along its own, or moved
 * a lane left or right with its arrows (on a phone, where there is no dragging). Lanes are renamed, given an emoji,
 * added, moved and taken away; a lane taken away hands its cards to the first.
 *
 * A card's order in its lane is a number: a card dropped between two takes the halfway number, so nothing else moves.
 */
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { RichText, insertInto } from './RichText';
import { PageBar } from './NoteBoard';
import { EmotionButton } from './EmotionPicker';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, FileInput, GripVertical, MoreVertical, Plus, Settings2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { createLaneCardAction, deletePageNoteAction, moveNoteToPageAction, moveLaneCardAction, setBoardSettingsAction, setLaneWidthAction, setLanesAction, updatePageNoteAction } from './actions';
import { ADD_NOTE_EVENT, cardRef, CARD_GAPS, CARD_PADS, TEXT_SIZES, textSizeOf, type BoardSettings as CardSettings, laneOrderAt, LANE_WIDTHS, type LaneWidth, LANE_LIMITS, NOTE_COLORS, PAPER, PAGE_NOTE_LIMITS, tiltOf, type Lane, type LaneCard } from './lib';
import type { BoardPage } from './lib';
import { play } from './sounds';
import IconPicker from './IconPicker';
import NoteIcon from './NoteIcon';
import type { NotebookBoard } from './server';

const byOrder = (a: LaneCard, b: LaneCard) => a.order - b.order;

export default function LaneBoard({ board, cards: initial, base, pages, page }: { board: NotebookBoard; cards: LaneCard[]; base: string; pages: BoardPage[]; page: BoardPage }) {
  const router = useRouter();
  const [lanes, setLanes] = useState<Lane[]>(board.lanes);
  const [width, setWidth] = useState<LaneWidth>(board.laneWidth);
  const [look, setLook] = useState<CardSettings>(board.settings);
  const pickLook = async (p: Partial<CardSettings>) => {
    const was = look;
    setLook(l => ({ ...l, ...p }));
    const res = await setBoardSettingsAction(board.id, p);
    if (!res.ok) { setLook(was); toast.error(res.error); }
  };
  const fixed = LANE_WIDTHS.find(w => w.key === width)?.px ?? 0;
  const pickWidth = async (w: LaneWidth) => {
    const was = width;
    setWidth(w);
    const res = await setLaneWidthAction(board.id, w);
    if (!res.ok) { setWidth(was); toast.error(res.error); }
  };
  const [cards, setCards] = useState<LaneCard[]>(initial);
  const [fresh, setFresh] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ lane: string; index: number } | null>(null);

  const inLane = (lane: string, except?: string) => cards.filter(c => c.lane === lane && c.id !== except).sort(byOrder);

  const add = async (lane: string) => {
    const res = await createLaneCardAction(board.id, lane, NOTE_COLORS[cards.length % NOTE_COLORS.length], page.id);
    if (!res.ok) { toast.error(res.error); return; }
    setCards(cs => [...cs, res.note]);
    setFresh(res.note.id);
    play('stick');
    router.refresh();
  };
  // "Dán note" and ⌘⇧M add a card to the first lane here.
  const addFirst = useRef(add);
  useEffect(() => { addFirst.current = add; });
  useEffect(() => {
    const onAdd = () => { if (lanes[0]) void addFirst.current(lanes[0].id); };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'm') { e.preventDefault(); onAdd(); }
    };
    window.addEventListener(ADD_NOTE_EVENT, onAdd);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener(ADD_NOTE_EVENT, onAdd); window.removeEventListener('keydown', onKey); };
  }, [lanes]);

  const move = async (id: string, lane: string, index?: number) => {
    const others = inLane(lane, id);
    const order = laneOrderAt(others, index ?? others.length);
    const was = cards.find(c => c.id === id);
    if (!was || (was.lane === lane && was.order === order)) return;
    setCards(cs => cs.map(c => (c.id === id ? { ...c, lane, order } : c)));
    play('thread');
    const res = await moveLaneCardAction(id, lane, order);
    if (!res.ok) { setCards(cs => cs.map(c => (c.id === id ? was : c))); toast.error(res.error); }
  };

  const change = (id: string, p: Partial<LaneCard>) => setCards(cs => cs.map(c => (c.id === id ? { ...c, ...p } : c)));
  const remove = async (id: string) => {
    play('remove');
    await new Promise(r => setTimeout(r, 280));
    setCards(cs => cs.filter(c => c.id !== id));
    const res = await deletePageNoteAction(id);
    if (!res.ok) toast.error(res.error);
    router.refresh();
  };
  const toPage = async (id: string, to: BoardPage) => {
    play('remove');
    setCards(cs => cs.filter(c => c.id !== id));
    const res = await moveNoteToPageAction(id, to.path);
    if (res.ok) toast.success(`Đã chuyển thẻ sang ${to.name}`); else toast.error(res.error);
    router.refresh();
  };

  const saveLanes = async (next: Lane[]) => {
    const was = lanes;
    setLanes(next);
    const res = await setLanesAction(board.id, next);
    if (!res.ok) { setLanes(was); toast.error(res.error); return; }
    // Cards of a lane taken away are in the first lane now.
    const ids = new Set(next.map(l => l.id));
    setCards(cs => cs.map(c => (ids.has(c.lane) ? c : { ...c, lane: next[0].id })));
    router.refresh();
  };

  // Where a dragged card would land in a lane: before the first card whose middle is below the pointer.
  const over = (e: DragEvent<HTMLElement>, lane: string) => {
    if (!dragId) return;
    e.preventDefault();
    const els = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[data-card]')).filter(el => el.dataset.card !== dragId);
    const index = els.findIndex(el => { const r = el.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
    const at = { lane, index: index === -1 ? els.length : index };
    if (drop?.lane !== at.lane || drop.index !== at.index) setDrop(at);
  };
  const dropped = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    if (dragId && drop) void move(dragId, drop.lane, drop.index);
    setDragId(null); setDrop(null);
  };

  return (
    <div className="relative flex min-h-0 w-full flex-1 flex-col" data-note-lanes>
      <PageBar board={board} base={base} pages={pages} page={page} premium />
      <div className="flex items-center justify-between gap-4 px-5 pt-8 md:px-12">
        <div className="min-w-0">
          {cards.length === 0 ? (
            <p className="note-hand max-w-xl text-[17px] leading-snug text-muted">Kéo thẻ sang cột khác khi đổi trạng thái. Bấm vào tên cột để đổi tên, ⋮ để sắp xếp hay bỏ cột.</p>
          ) : lanes.length > 1 && (() => {
            const last = lanes[lanes.length - 1], n = inLane(last.id).length, pct = Math.round((n / cards.length) * 100);
            return (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]" title="Tiến độ: bao nhiêu thẻ đã sang cột cuối cùng">
                <span className="font-medium text-ink">Tiến độ</span>
                <span className="h-2 w-28 overflow-hidden rounded-full bg-black/[0.07] dark:bg-white/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}
                  aria-label={`Tiến độ ${pct}%: ${n} trên ${cards.length} thẻ đã sang cột ${last.name}`}>
                  <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: DONE_TONE }} />
                </span>
                <span className="font-semibold tabular-nums text-ink">{pct}%</span>
                <span className="flex items-center gap-1 text-muted">· {n}/{cards.length} thẻ đã sang <NoteIcon value={last.emoji} size={13} /><b className="font-medium text-ink">{last.name}</b></span>
              </div>
            );
          })()}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <BoardSettings width={width} onWidth={w => void pickWidth(w)} look={look} onLook={p => void pickLook(p)} />
          <button type="button" onClick={() => lanes[0] && void add(lanes[0].id)} title={`Thêm thẻ vào “${lanes[0]?.name ?? ''}” (⌘⇧M)`}
            className="note-wiggle inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-[15px] font-medium shadow-[0_8px_18px_-10px_rgb(0_0_0/0.5)] transition hover:-translate-y-0.5"
            style={{ background: PAPER.yellow.strip, color: PAPER.yellow.ink }}>
            <span aria-hidden>{PAPER.yellow.emoji}</span>Thêm thẻ
          </button>
        </div>
      </div>

      <div className="flex flex-1 snap-x scroll-px-5 items-start gap-4 overflow-x-auto px-5 pb-16 pt-8 md:scroll-px-12 md:px-12" role="list" aria-label="Các cột">
        {lanes.map((lane, li) => {
          const list = inLane(lane.id);
          // The card being dragged stays where it is (dimmed): taking it out of the page would end the drag.
          const others = list.filter(c => c.id !== dragId).length;
          const dropIndex = drop?.lane === lane.id ? drop.index : -1;
          let k = 0;
          return (
            <section key={lane.id} role="listitem" aria-label={`${lane.name}: ${list.length} thẻ`}
              onDragOver={e => over(e, lane.id)} onDrop={dropped} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null); }}
              style={{ ...(fixed ? { width: fixed } : {}), ['--lane' as string]: toneOf(li, lanes.length),
                background: dropIndex >= 0 ? tint(14) : tint(6), boxShadow: `inset 0 0 0 ${dropIndex >= 0 ? 2 : 1}px ${tint(dropIndex >= 0 ? 55 : 16)}` }}
              className={`note-lane relative flex min-h-[50vh] shrink-0 snap-start flex-col overflow-hidden rounded-[22px] px-3 pb-3 pt-4 transition-[background,box-shadow] ${fixed ? 'max-w-[85vw]' : 'w-[85vw] sm:w-auto sm:min-w-[220px] sm:flex-1 sm:basis-0'}`}>
              <span className="note-lane-bar absolute inset-x-0 top-0 h-1" style={{ background: 'var(--lane)' }} aria-hidden />
              <span className="note-lane-tape" aria-hidden />
              <LaneHead lane={lane} count={list.length} first={li === 0} last={li === lanes.length - 1} onlyOne={lanes.length === 1}
                onChange={l => void saveLanes(lanes.map(x => (x.id === lane.id ? l : x)))}
                onShift={d => { const next = [...lanes]; next.splice(li, 1); next.splice(li + d, 0, lane); void saveLanes(next); }}
                onRemove={() => void saveLanes(lanes.filter(x => x.id !== lane.id))} />
              <div className="mt-3 flex min-h-16 flex-1 flex-col pb-1 pt-1" style={{ gap: CARD_GAPS.find(g => g.key === look.gap)!.px }}>
                {list.map(c => {
                  const i = c.id === dragId ? -1 : k++;
                  return (
                  <div key={c.id}>
                    {i >= 0 && dropIndex === i && <DropLine />}
                    <Card card={c} cardId={cardRef(board.name, c.number)} look={look} autoFocus={fresh === c.id} canLeft={li > 0} canRight={li < lanes.length - 1}
                      onChange={p => change(c.id, p)} onDelete={() => void remove(c.id)}
                      onShift={d => void move(c.id, lanes[li + d].id)}
                      pages={pages.filter(p => p.id !== page.id)} onToPage={p => void toPage(c.id, p)}
                      onDragStart={() => setDragId(c.id)} onDragEnd={() => { setDragId(null); setDrop(null); }} />
                  </div>
                  );
                })}
                {dropIndex === others && <DropLine />}
                {!list.length && dropIndex < 0 && (
                  <div className="flex flex-col items-center gap-1 rounded-2xl border-2 border-dashed px-3 py-7 text-center" style={{ borderColor: tint(28) }}>
                    <span className="opacity-60 grayscale-[30%]" style={{ color: 'var(--lane)' }}><NoteIcon value={lane.emoji} size={28} /></span>
                    <p className="note-hand text-[16px] text-muted">Trống trơn, kéo thẻ vào đây</p>
                  </div>
                )}
              </div>
              <button type="button" onClick={() => void add(lane.id)}
                className="note-lane-add group/add mt-2 flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-transparent px-2.5 py-2 text-[13px] font-medium text-muted transition hover:text-ink"
                onMouseEnter={e => { e.currentTarget.style.background = tint(12); e.currentTarget.style.borderColor = tint(40); }}
                onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.borderColor = ''; }}>
                <Plus size={15} className="transition group-hover/add:rotate-90" />Thêm thẻ
              </button>
            </section>
          );
        })}
        {lanes.length < LANE_LIMITS.lanes && <NewLane onAdd={(name, emoji) => void saveLanes([...lanes, { id: `l${Date.now().toString(36)}`, name, emoji }])} />}
      </div>
    </div>
  );
}

/** Each lane's tone, by place: the last of several reads as "done", in green. */
const TONES = ['#3b82f6', '#f59e0b', '#8b5cf6', '#f43f5e', '#14b8a6', '#f97316', '#0ea5e9'];
const DONE_TONE = '#22c55e';
const toneOf = (i: number, n: number) => (n > 1 && i === n - 1 ? DONE_TONE : TONES[i % TONES.length]);
const tint = (pct: number) => `color-mix(in srgb, var(--lane) ${pct}%, transparent)`;

/** The board's settings, behind a gear by "Thêm thẻ": how wide the lanes are, for now. */
function BoardSettings({ width, onWidth, look, onLook }: { width: LaneWidth; onWidth: (w: LaneWidth) => void; look: CardSettings; onLook: (p: Partial<CardSettings>) => void }) {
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

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-haspopup="dialog" aria-label="Cài đặt bảng" title="Cài đặt bảng"
        className={`flex h-10 w-10 items-center justify-center rounded-full text-muted ring-1 ring-black/10 transition hover:text-ink dark:ring-white/15 ${open ? 'bg-[var(--ui-panel)] text-ink' : 'bg-[var(--ui-glass)] hover:bg-[var(--ui-panel)]'}`}>
        <Settings2 className={`h-[18px] w-[18px] transition-transform duration-300 ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div role="dialog" aria-label="Cài đặt bảng"
          className="sticky-note-in absolute right-0 top-12 z-40 max-h-[calc(100vh-140px)] w-[300px] overflow-y-auto rounded-2xl bg-[var(--ui-panel)] p-4 text-ink shadow-[0_24px_48px_-20px_rgb(0_0_0/0.45)] ring-1 ring-black/10 dark:ring-white/10">
          <p className="text-[13px] font-semibold">Cài đặt bảng</p>
          <div className="mt-3">
            <p className="mb-2 text-[12px] font-medium text-muted">Độ rộng cột</p>
            <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Độ rộng cột">
              {LANE_WIDTHS.map(w => {
                const on = width === w.key;
                return (
                  <button key={w.key} type="button" role="radio" aria-checked={on} onClick={() => onWidth(w.key)}
                    title={w.px ? `Mỗi cột ${w.px}px, cuộn ngang khi nhiều cột` : 'Các cột chia đều cả chiều ngang'}
                    className={`flex flex-col items-center gap-1.5 rounded-xl px-1 pb-1.5 pt-2 text-[11.5px] ring-1 transition ${on ? 'bg-ink/[0.06] font-semibold text-ink ring-ink/40' : 'text-muted ring-black/10 hover:text-ink dark:ring-white/10'}`}>
                    {/* A little picture of the lanes at this width. */}
                    <span className="flex h-6 w-full items-stretch justify-center gap-[3px] overflow-hidden px-1" aria-hidden>
                      {(w.px ? [0, 1, 2, 3].slice(0, w.px > 300 ? 2 : w.px > 240 ? 3 : 4) : [0, 1, 2]).map(i => (
                        <span key={i} className={`rounded-[3px] ${on ? 'bg-ink/35' : 'bg-black/15 dark:bg-white/20'}`}
                          style={w.px ? { width: w.px / 30 } : { flex: 1 }} />
                      ))}
                      {w.px > 0 && <span className="w-1 rounded-[3px] bg-gradient-to-r from-black/10 to-transparent dark:from-white/15" />}
                    </span>
                    {w.name}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11.5px] leading-snug text-muted">
              {width === 'auto' ? 'Các cột chia đều cả chiều ngang, giãn theo màn hình.' : `Mỗi cột ${LANE_WIDTHS.find(w => w.key === width)?.px}px; nhiều cột thì cuộn ngang.`}
            </p>
          </div>
          <Segments label="Cỡ chữ thẻ" items={TEXT_SIZES.map((t, i) => ({ key: t.key, name: t.name, face: <span className="font-serif font-bold leading-none" style={{ fontSize: 10 + i * 3.5 }}>A</span> }))}
            value={look.text} onPick={k => onLook({ text: k as CardSettings['text'] })} />
          <Segments label="Độ dày thẻ" items={CARD_PADS.map((p, i) => ({ key: p.key, name: p.name, face: <span className="w-6 rounded-[3px] bg-current opacity-40" style={{ height: 6 + i * 5 }} /> }))}
            value={look.pad} onPick={k => onLook({ pad: k as CardSettings['pad'] })} />
          <Segments label="Khoảng cách thẻ" items={CARD_GAPS.map((g, i) => ({ key: g.key, name: g.name, face: (
            <span className="flex flex-col items-center" style={{ gap: 1 + i * 2.5 }}><span className="h-1.5 w-5 rounded-[2px] bg-current opacity-40" /><span className="h-1.5 w-5 rounded-[2px] bg-current opacity-40" /></span>) }))}
            value={look.gap} onPick={k => onLook({ gap: k as CardSettings['gap'] })} />
          <div className="mt-4 border-t border-card-line pt-3 text-[11.5px] leading-snug text-muted">
            Kéo thẻ sang cột khác khi đổi trạng thái. Bấm tên cột để đổi tên, bấm icon cột để chọn icon, ⋮ để sắp xếp hay bỏ cột.
          </div>
        </div>
      )}
    </div>
  );
}

/** A row of choices in the board's settings, each a little picture over its name. */
export function Segments({ label, items, value, onPick }: { label: string; items: { key: string; name: string; face: React.ReactNode }[]; value: string; onPick: (k: string) => void }) {
  return (
    <div className="mt-4">
      <p className="mb-2 text-[12px] font-medium text-muted">{label}</p>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={label}>
        {items.map(it => {
          const on = it.key === value;
          return (
            <button key={it.key} type="button" role="radio" aria-checked={on} onClick={() => onPick(it.key)}
              className={`flex flex-col items-center gap-1 rounded-xl px-1 pb-1.5 pt-2 text-[11.5px] ring-1 transition ${on ? 'bg-ink/[0.06] font-semibold text-ink ring-ink/40' : 'text-muted ring-black/10 hover:text-ink dark:ring-white/10'}`}>
              <span className="flex h-6 items-center justify-center" aria-hidden>{it.face}</span>{it.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function DropLine() {
  return <div className="mb-3 h-1 rounded-full" style={{ background: 'var(--lane)', boxShadow: `0 0 0 3px ${tint(25)}` }} aria-hidden />;
}

/** A lane's name (click to rename), its emoji, how many cards, and a menu to move or take it away. */
function LaneHead({ lane, count, first, last, onlyOne, onChange, onShift, onRemove }: {
  lane: Lane; count: number; first: boolean; last: boolean; onlyOne: boolean;
  onChange: (l: Lane) => void; onShift: (d: -1 | 1) => void; onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(lane.name);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [icons, setIcons] = useState(false);
  const iconBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!icons) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !iconBox.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest('[aria-expanded="true"]')) setIcons(false);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', close); };
  }, [icons]);
  const done = () => { setEditing(false); const n = name.trim(); if (n && n !== lane.name) onChange({ ...lane, name: n }); else setName(lane.name); };

  return (
    <div className="relative flex items-center gap-2.5 px-0.5">
      <button type="button" onClick={() => setIcons(o => !o)} aria-expanded={icons}
        title="Đổi biểu tượng" aria-label={`Đổi biểu tượng cột ${lane.name}`} style={{ background: tint(16), color: 'color-mix(in srgb, var(--lane) 80%, var(--ui-ink))' }}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl leading-none transition hover:rotate-[-8deg] hover:scale-110"><NoteIcon value={lane.emoji} size={17} /></button>
      {icons && (
        <div ref={iconBox} className="sticky-note-in absolute left-0 top-10 z-30 w-[248px] rounded-xl bg-[var(--ui-panel)] p-2.5 text-ink shadow-[0_18px_40px_-18px_rgb(0_0_0/0.45)] ring-1 ring-black/10 dark:ring-white/10">
          <IconPicker value={lane.emoji} onPick={v => { setIcons(false); onChange({ ...lane, emoji: v }); }} />
        </div>
      )}
      {editing ? (
        <input value={name} onChange={e => setName(e.target.value)} onBlur={done} autoFocus maxLength={LANE_LIMITS.name} aria-label="Tên cột"
          onKeyDown={e => { if (e.key === 'Enter') done(); if (e.key === 'Escape') { setName(lane.name); setEditing(false); } }}
          className="min-w-0 flex-1 rounded-lg border border-line bg-white/80 px-2 py-0.5 text-[14px] font-semibold text-ink outline-none focus:border-primary dark:bg-white/10" />
      ) : (
        <button type="button" onClick={() => setEditing(true)} title="Đổi tên cột" aria-label={`${lane.name}: bấm để đổi tên cột`} className="min-w-0 flex-1 truncate text-left text-[14.5px] font-semibold tracking-[-0.01em] text-ink">{lane.name}</button>
      )}
      <span className="min-w-6 rounded-full px-2 py-0.5 text-center text-[12px] font-semibold tabular-nums" style={{ background: tint(16), color: 'color-mix(in srgb, var(--lane) 75%, var(--ui-ink))' }}>{count}</span>
      <button type="button" onClick={() => setMenu(m => !m)} aria-expanded={menu} aria-label={`Tuỳ chọn cột ${lane.name}`}
        className="-mr-1 flex h-7 w-6 items-center justify-center rounded-lg text-muted transition hover:bg-black/5 hover:text-ink dark:hover:bg-white/10"><MoreVertical size={16} /></button>
      {menu && (
        <div role="menu" onMouseLeave={() => { setMenu(false); setConfirm(false); }}
          className="sticky-note-in absolute right-0 top-10 z-30 w-52 rounded-xl bg-[var(--ui-panel)] p-1 text-[13px] text-ink shadow-[0_18px_40px_-18px_rgb(0_0_0/0.45)] ring-1 ring-black/10 dark:ring-white/10">
          {!first && <button type="button" role="menuitem" onClick={() => { setMenu(false); onShift(-1); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-black/5 dark:hover:bg-white/10"><ChevronLeft size={14} />Dời sang trái</button>}
          {!last && <button type="button" role="menuitem" onClick={() => { setMenu(false); onShift(1); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-black/5 dark:hover:bg-white/10"><ChevronRight size={14} />Dời sang phải</button>}
          {!onlyOne && (
            <button type="button" role="menuitem" onClick={() => (confirm ? (setMenu(false), onRemove()) : setConfirm(true))}
              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 ${confirm ? 'bg-rose-500 text-white' : 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10'}`}>
              <Trash2 size={14} />{confirm ? (count ? 'Bỏ cột, dồn thẻ sang cột đầu?' : 'Bấm lần nữa để bỏ') : 'Bỏ cột'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function NewLane({ onAdd }: { onAdd: (name: string, emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} title="Thêm cột"
        className="group/new flex min-h-[50vh] w-14 shrink-0 items-center justify-center rounded-[22px] border-2 border-dashed border-line text-muted transition hover:w-20 hover:border-ink/30 hover:bg-black/[0.03] hover:text-ink dark:hover:bg-white/[0.04]">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/[0.05] transition group-hover/new:rotate-90 group-hover/new:bg-ink group-hover/new:text-canvas dark:bg-white/10"><Plus size={18} /></span><span className="sr-only">Thêm cột</span>
      </button>
    );
  }
  return (
    <form onSubmit={e => { e.preventDefault(); if (name.trim()) { onAdd(name.trim(), '⭐'); setName(''); setOpen(false); } }}
      className="flex w-[260px] shrink-0 items-center gap-1.5 rounded-[22px] bg-black/[0.035] p-3 ring-1 ring-black/5 dark:bg-white/[0.05]">
      <input value={name} onChange={e => setName(e.target.value)} autoFocus maxLength={LANE_LIMITS.name} placeholder="Tên cột, vd. Chờ phản hồi" aria-label="Tên cột mới"
        onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}
        className="min-w-0 flex-1 rounded-lg border border-line bg-white/80 px-2.5 py-1.5 text-[13px] text-ink outline-none focus:border-primary dark:bg-white/10" />
      <button type="submit" disabled={!name.trim()} className="rounded-lg bg-ink px-2.5 py-1.5 text-[13px] text-canvas disabled:opacity-40">Thêm</button>
    </form>
  );
}

/** A card: a small sheet written in place, saved a moment after the last key. */
function Card({ card, cardId, look, autoFocus, canLeft, canRight, onChange, onDelete, onShift, onDragStart, onDragEnd, pages, onToPage }: {
  card: LaneCard; cardId: string; look: CardSettings; autoFocus: boolean; canLeft: boolean; canRight: boolean;
  /** The board's other pages, and moving the card to one. */
  pages: BoardPage[]; onToPage: (p: BoardPage) => void;
  onChange: (p: Partial<LaneCard>) => void; onDelete: () => void; onShift: (d: -1 | 1) => void;
  onDragStart: () => void; onDragEnd: () => void;
}) {
  const paper = PAPER[card.color];
  const area = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [gone, setGone] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [moving, setMoving] = useState(false);

  useEffect(() => { if (autoFocus) area.current?.focus({ preventScroll: true }); }, [autoFocus]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const write = (content: string) => {
    onChange({ content });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const res = await updatePageNoteAction(card.id, { content });
      if (!res.ok) toast.error(res.error);
    }, 700);
  };

  return (
    <div data-card={card.id}
      className={`note-paper note-tilt group relative shadow-[0_10px_20px_-14px_rgb(0_0_0/0.5),0_1px_3px_rgb(0_0_0/0.1)] ${gone ? 'note-crumple' : ''} ${dragging ? 'opacity-40' : ''}`}
      style={{ color: paper.ink, ['--paper' as string]: paper.bg, ['--tape' as string]: paper.tape, ['--tilt' as string]: `${tiltOf(card.id, 0.8)}deg` }}>
      <div draggable onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', card.id); setDragging(true); onDragStart(); }}
        onDragEnd={() => { setDragging(false); onDragEnd(); }}
        className="flex h-8 cursor-grab items-center gap-1 px-2 active:cursor-grabbing" title="Kéo để chuyển thẻ">
        <GripVertical size={14} className="opacity-30" aria-hidden />
        {cardId && (
          <button type="button" title="Bấm để chép mã thẻ" aria-label={`Mã thẻ ${cardId}, bấm để chép`}
            onClick={() => { void navigator.clipboard?.writeText(cardId).then(() => toast.success(`Đã chép ${cardId}`)); }}
            className="rounded-md px-1 font-mono text-[11px] font-semibold tracking-tight opacity-55 transition hover:bg-black/10 hover:opacity-100">{cardId}</button>
        )}
        <span className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
          {NOTE_COLORS.map(c => (
            <button key={c} type="button" aria-label={PAPER[c].name} title={PAPER[c].name} aria-pressed={c === card.color}
              onClick={() => { onChange({ color: c }); void updatePageNoteAction(card.id, { color: c }); }}
              className={`text-[12px] leading-none transition hover:scale-125 ${c === card.color ? '' : 'opacity-50 grayscale-[.3]'}`}><span aria-hidden>{PAPER[c].emoji}</span></button>
          ))}
        </span>
        <span className="ml-auto flex items-center opacity-60 transition group-hover:opacity-100 sm:opacity-0 group-focus-within:opacity-100">
          <EmotionButton onPick={e => insertInto(area.current, e)} />
          {canLeft && <button type="button" onClick={() => onShift(-1)} aria-label="Chuyển sang cột trái" title="Sang cột trái" className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-black/10"><ChevronLeft size={14} /></button>}
          {canRight && <button type="button" onClick={() => onShift(1)} aria-label="Chuyển sang cột phải" title="Sang cột phải" className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-black/10"><ChevronRight size={14} /></button>}
          {pages.length > 0 && <button type="button" onClick={() => setMoving(o => !o)} aria-expanded={moving} aria-label="Chuyển sang trang khác" title="Chuyển sang trang khác" className={`flex h-6 w-6 items-center justify-center rounded-full hover:bg-black/10 ${moving ? 'bg-black/10' : ''}`}><FileInput size={13} /></button>}
          <button type="button" onClick={() => (confirm ? (setGone(true), onDelete()) : (setConfirm(true), setTimeout(() => setConfirm(false), 2500)))}
            aria-label={confirm ? 'Bấm lần nữa để xoá' : 'Xoá thẻ'} title={confirm ? 'Bấm lần nữa để xoá' : 'Xoá thẻ'}
            className={`flex h-6 items-center gap-1 rounded-full px-1.5 ${confirm ? 'bg-rose-500 text-white' : 'hover:bg-black/10'}`}>
            <Trash2 size={12} />{confirm && <span className="note-hand text-[13px]">Vò bỏ?</span>}
          </button>
        </span>
      </div>
      {moving && (
        <div role="menu" aria-label="Chuyển sang trang" className="sticky-note-in absolute right-2 top-9 z-20 w-[190px] rounded-xl bg-white/95 p-1 text-[13px] text-zinc-800 shadow-[0_14px_30px_-14px_rgb(0_0_0/0.45)] ring-1 ring-black/10">
          <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Chuyển sang trang</p>
          {pages.map(p => (
            <button key={p.id || 'main'} type="button" role="menuitem" onClick={() => { setMoving(false); setGone(true); onToPage(p); }}
              className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-left hover:bg-black/[0.05]"><span className="truncate">{p.name}</span></button>
          ))}
        </div>
      )}
      <RichText elRef={area} value={card.content} onChange={write} maxLength={PAGE_NOTE_LIMITS.content}
        placeholder="Việc gì đây nhỉ…" label="Nội dung thẻ"
        className={`note-hand block max-h-[280px] min-h-12 w-full overflow-y-auto bg-transparent outline-none ${look.pad === 'compact' ? 'px-3 pb-1.5' : look.pad === 'roomy' ? 'px-5 pb-6 pt-2' : 'px-3.5 pb-3'}`}
        style={{ ['--rich-base' as string]: `${textSizeOf(look.text).px - 1}px`, color: paper.ink, fontSize: textSizeOf(look.text).px - 1, lineHeight: `${textSizeOf(look.text).line - 2}px` }} />
    </div>
  );
}
