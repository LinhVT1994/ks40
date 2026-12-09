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
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, GripVertical, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { createLaneCardAction, deletePageNoteAction, moveLaneCardAction, setLaneWidthAction, setLanesAction, updatePageNoteAction } from './actions';
import { ADD_NOTE_EVENT, laneOrderAt, LANE_EMOJIS, LANE_WIDTHS, type LaneWidth, LANE_LIMITS, NOTE_COLORS, PAPER, PAGE_NOTE_LIMITS, tiltOf, type Lane, type LaneCard } from './lib';
import { play } from './sounds';
import { BoardTitle } from './NoteBoard';
import type { NotebookBoard } from './server';

const byOrder = (a: LaneCard, b: LaneCard) => a.order - b.order;

export default function LaneBoard({ board, cards: initial, base }: { board: NotebookBoard; cards: LaneCard[]; base: string }) {
  const router = useRouter();
  const [lanes, setLanes] = useState<Lane[]>(board.lanes);
  const [width, setWidth] = useState<LaneWidth>(board.laneWidth);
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
    const res = await createLaneCardAction(board.id, lane, NOTE_COLORS[cards.length % NOTE_COLORS.length]);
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
      <div className="flex items-start justify-between gap-4 px-5 pt-8 md:px-12">
        <div className="max-w-xl rounded-2xl bg-[var(--ui-glass)] px-5 py-4 shadow-sm ring-1 ring-black/5 backdrop-blur dark:ring-white/10">
          <BoardTitle board={board} base={base} />
          <p className="note-hand text-[17px] leading-snug text-muted">Kéo thẻ sang cột khác khi đổi trạng thái. Bấm vào tên cột để đổi tên, ⋯ để sắp xếp hay bỏ cột.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px]">
            <span className="text-muted">Độ rộng cột</span>
            <div className="flex rounded-full bg-black/[0.05] p-0.5 dark:bg-white/[0.07]" role="radiogroup" aria-label="Độ rộng cột">
              {LANE_WIDTHS.map(w => (
                <button key={w.key} type="button" role="radio" aria-checked={width === w.key} onClick={() => void pickWidth(w.key)}
                  title={w.px ? `Mỗi cột ${w.px}px, cuộn ngang khi nhiều cột` : 'Các cột chia đều cả chiều ngang'}
                  className={`rounded-full px-2.5 py-1 transition ${width === w.key ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'}`}>{w.name}</button>
              ))}
            </div>
          </div>
        </div>
        <button type="button" onClick={() => lanes[0] && void add(lanes[0].id)} title={`Thêm thẻ vào “${lanes[0]?.name ?? ''}” (⌘⇧M)`}
          className="note-wiggle inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-[15px] font-medium shadow-[0_8px_18px_-10px_rgb(0_0_0/0.5)] transition hover:-translate-y-0.5"
          style={{ background: PAPER.yellow.strip, color: PAPER.yellow.ink }}>
          <span aria-hidden>{PAPER.yellow.emoji}</span>Thêm thẻ
        </button>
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
              style={fixed ? { width: fixed } : undefined}
              className={`flex shrink-0 snap-start flex-col rounded-[22px] p-3 ring-1 transition min-h-[50vh] ${fixed ? 'max-w-[85vw]' : 'w-[85vw] sm:w-auto sm:min-w-[220px] sm:flex-1 sm:basis-0'} ${dropIndex >= 0 ? 'bg-black/[0.07] ring-ink/25 dark:bg-white/[0.09]' : 'bg-black/[0.035] ring-black/5 dark:bg-white/[0.05] dark:ring-white/10'}`}>
              <LaneHead lane={lane} count={list.length} first={li === 0} last={li === lanes.length - 1} onlyOne={lanes.length === 1}
                onChange={l => void saveLanes(lanes.map(x => (x.id === lane.id ? l : x)))}
                onShift={d => { const next = [...lanes]; next.splice(li, 1); next.splice(li + d, 0, lane); void saveLanes(next); }}
                onRemove={() => void saveLanes(lanes.filter(x => x.id !== lane.id))} />
              <div className="mt-2 flex min-h-16 flex-1 flex-col gap-3 pb-1 pt-2">
                {list.map(c => {
                  const i = c.id === dragId ? -1 : k++;
                  return (
                  <div key={c.id}>
                    {i >= 0 && dropIndex === i && <DropLine />}
                    <Card card={c} autoFocus={fresh === c.id} canLeft={li > 0} canRight={li < lanes.length - 1}
                      onChange={p => change(c.id, p)} onDelete={() => void remove(c.id)}
                      onShift={d => void move(c.id, lanes[li + d].id)}
                      onDragStart={() => setDragId(c.id)} onDragEnd={() => { setDragId(null); setDrop(null); }} />
                  </div>
                  );
                })}
                {dropIndex === others && <DropLine />}
                {!list.length && dropIndex < 0 && <p className="note-hand py-3 text-center text-[16px] text-muted">Trống trơn, kéo thẻ vào đây 🍃</p>}
              </div>
              <button type="button" onClick={() => void add(lane.id)}
                className="mt-1 flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-[13px] text-muted transition hover:bg-black/5 hover:text-ink dark:hover:bg-white/10">
                <Plus size={15} />Thêm thẻ
              </button>
            </section>
          );
        })}
        {lanes.length < LANE_LIMITS.lanes && <NewLane onAdd={(name, emoji) => void saveLanes([...lanes, { id: `l${Date.now().toString(36)}`, name, emoji }])} />}
      </div>
    </div>
  );
}

function DropLine() {
  return <div className="mb-3 h-1 rounded-full bg-rose-400/80 shadow-[0_0_0_3px_rgb(251_113_133/0.2)]" aria-hidden />;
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
  const done = () => { setEditing(false); const n = name.trim(); if (n && n !== lane.name) onChange({ ...lane, name: n }); else setName(lane.name); };

  return (
    <div className="relative flex items-center gap-2 px-1">
      <button type="button" onClick={() => onChange({ ...lane, emoji: LANE_EMOJIS[(LANE_EMOJIS.indexOf(lane.emoji) + 1) % LANE_EMOJIS.length] })}
        title="Đổi biểu tượng" aria-label={`Đổi biểu tượng cột ${lane.name}`} className="text-[18px] leading-none transition hover:scale-125">{lane.emoji}</button>
      {editing ? (
        <input value={name} onChange={e => setName(e.target.value)} onBlur={done} autoFocus maxLength={LANE_LIMITS.name} aria-label="Tên cột"
          onKeyDown={e => { if (e.key === 'Enter') done(); if (e.key === 'Escape') { setName(lane.name); setEditing(false); } }}
          className="min-w-0 flex-1 rounded-lg border border-line bg-white/80 px-2 py-0.5 text-[14px] font-semibold text-ink outline-none focus:border-primary dark:bg-white/10" />
      ) : (
        <button type="button" onClick={() => setEditing(true)} title="Đổi tên cột" aria-label={`${lane.name}: bấm để đổi tên cột`} className="min-w-0 flex-1 truncate text-left text-[14px] font-semibold text-ink">{lane.name}</button>
      )}
      <span className="rounded-full bg-black/[0.07] px-2 py-0.5 text-[12px] tabular-nums text-muted dark:bg-white/10">{count}</span>
      <button type="button" onClick={() => setMenu(m => !m)} aria-expanded={menu} aria-label={`Tuỳ chọn cột ${lane.name}`}
        className="flex h-7 w-7 items-center justify-center rounded-full text-muted transition hover:bg-black/5 hover:text-ink dark:hover:bg-white/10"><MoreHorizontal size={16} /></button>
      {menu && (
        <div role="menu" onMouseLeave={() => { setMenu(false); setConfirm(false); }}
          className="absolute right-0 top-9 z-30 w-48 rounded-xl bg-white p-1.5 text-[13px] text-zinc-800 shadow-xl ring-1 ring-black/10 dark:bg-zinc-900 dark:text-zinc-100">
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
        className="flex min-h-[50vh] w-14 shrink-0 items-center justify-center gap-1.5 rounded-[22px] border-2 border-dashed border-line px-4 py-5 text-[14px] text-muted transition hover:border-ink/30 hover:text-ink">
        <Plus size={18} /><span className="sr-only">Thêm cột</span>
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
function Card({ card, autoFocus, canLeft, canRight, onChange, onDelete, onShift, onDragStart, onDragEnd }: {
  card: LaneCard; autoFocus: boolean; canLeft: boolean; canRight: boolean;
  onChange: (p: Partial<LaneCard>) => void; onDelete: () => void; onShift: (d: -1 | 1) => void;
  onDragStart: () => void; onDragEnd: () => void;
}) {
  const paper = PAPER[card.color];
  const area = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [gone, setGone] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => { if (autoFocus) area.current?.focus({ preventScroll: true }); }, [autoFocus]);
  useEffect(() => {
    const t = area.current; if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${Math.min(280, Math.max(48, t.scrollHeight))}px`;
  }, [card.content]);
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
        <span className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
          {NOTE_COLORS.map(c => (
            <button key={c} type="button" aria-label={PAPER[c].name} title={PAPER[c].name} aria-pressed={c === card.color}
              onClick={() => { onChange({ color: c }); void updatePageNoteAction(card.id, { color: c }); }}
              className={`text-[12px] leading-none transition hover:scale-125 ${c === card.color ? '' : 'opacity-50 grayscale-[.3]'}`}><span aria-hidden>{PAPER[c].emoji}</span></button>
          ))}
        </span>
        <span className="ml-auto flex items-center opacity-60 transition group-hover:opacity-100 sm:opacity-0 group-focus-within:opacity-100">
          {canLeft && <button type="button" onClick={() => onShift(-1)} aria-label="Chuyển sang cột trái" title="Sang cột trái" className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-black/10"><ChevronLeft size={14} /></button>}
          {canRight && <button type="button" onClick={() => onShift(1)} aria-label="Chuyển sang cột phải" title="Sang cột phải" className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-black/10"><ChevronRight size={14} /></button>}
          <button type="button" onClick={() => (confirm ? (setGone(true), onDelete()) : (setConfirm(true), setTimeout(() => setConfirm(false), 2500)))}
            aria-label={confirm ? 'Bấm lần nữa để xoá' : 'Xoá thẻ'} title={confirm ? 'Bấm lần nữa để xoá' : 'Xoá thẻ'}
            className={`flex h-6 items-center gap-1 rounded-full px-1.5 ${confirm ? 'bg-rose-500 text-white' : 'hover:bg-black/10'}`}>
            <Trash2 size={12} />{confirm && <span className="note-hand text-[13px]">Vò bỏ?</span>}
          </button>
        </span>
      </div>
      <textarea ref={area} value={card.content} onChange={e => write(e.target.value)} maxLength={PAGE_NOTE_LIMITS.content}
        placeholder="Việc gì đây nhỉ…" aria-label="Nội dung thẻ" rows={2}
        className="note-hand block w-full resize-none bg-transparent px-3.5 pb-3 text-[18px] leading-[24px] outline-none placeholder:opacity-40"
        style={{ color: paper.ink }} />
    </div>
  );
}
