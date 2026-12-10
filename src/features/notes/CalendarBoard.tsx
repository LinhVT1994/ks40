'use client';

/**
 * A calendar board: a month at a time (or a week, taller), big, with notes stuck right on its days and written there. + on a day, a double
 * click on it, or "Thêm note" (⌘⇧M, on the day last clicked) sticks a new one on it; a note is dragged by its grip to
 * another day; its colour and the bin show when the pointer is on it.
 */
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, GripVertical, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { RichText, insertInto } from './RichText';
import { EmotionButton } from './EmotionPicker';
import { createCalendarNoteAction, deletePageNoteAction, moveCalendarNoteAction, setBoardSettingsAction, updatePageNoteAction } from './actions';
import { ADD_NOTE_EVENT, NOTE_COLORS, PAGE_NOTE_LIMITS, PAPER, WEEKDAYS, dayOf, monthGrid, monthOf, tiltOf, type CalendarNote, type PageNoteColor } from './lib';
import { play } from './sounds';
import type { NotebookBoard } from './server';

const MONTHS = ['Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6', 'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'];
const DAY_NAMES = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];

/** "Thứ tư, 9 tháng 12" (and the year, when it is not this one). */
function dayTitle(day: string, today: string) {
  const [y, m] = monthOf(day), d = Number(day.slice(8, 10));
  const w = new Date(Date.UTC(y, m, d)).getUTCDay();
  return `${DAY_NAMES[w]}, ${d} tháng ${m + 1}${day.slice(0, 4) === today.slice(0, 4) ? '' : `, ${y}`}`;
}
const byOrder = (a: CalendarNote, b: CalendarNote) => a.order - b.order;

export type CalendarView = 'month' | 'week';

/** The Monday of the week a day is in. */
function mondayOf(day: string) {
  const [y, m] = monthOf(day), d = Number(day.slice(8, 10));
  const w = new Date(Date.UTC(y, m, d)).getUTCDay();
  return dayOf(y, m, d - ((w + 6) % 7));
}
const plusDays = (day: string, n: number) => { const [y, m] = monthOf(day); return dayOf(y, m, Number(day.slice(8, 10)) + n); };

export default function CalendarBoard({ board, notes: initial, today, start, view: startView = 'month' }: {
  board: NotebookBoard; notes: CalendarNote[]; today: string; start?: string; view?: CalendarView;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState(initial);
  const [picked, setPicked] = useState(start ?? today);
  const [view, setView] = useState<CalendarView>(startView);
  // The day the view is at: its month is shown, or its week.
  const [anchor, setAnchor] = useState(start ?? today);
  const [fresh, setFresh] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [y, m] = monthOf(anchor);
  const month = anchor.slice(0, 7);
  const monday = mondayOf(anchor);
  const days = view === 'week' ? Array.from({ length: 7 }, (_, i) => plusDays(monday, i)) : monthGrid(y, m);
  const on = (day: string) => notes.filter(n => n.day === day).sort(byOrder);

  // The month (or the week) shown is kept in the address, so a reload or a link opens it again.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (view === 'week') { url.searchParams.set('v', 'tuan'); url.searchParams.set('d', monday); url.searchParams.delete('m'); }
    else { url.searchParams.set('v', 'thang'); url.searchParams.set('m', month); url.searchParams.delete('d'); }
    window.history.replaceState(window.history.state, '', url);
  }, [view, month, monday]);

  const turn = (by: number) => setAnchor(a => (view === 'week' ? plusDays(a, 7 * by) : dayOf(y, m + by, 1)));
  const goToday = () => { setAnchor(today); setPicked(today); };
  // The view picked is kept with the board: it opens so next time, here or on another device.
  const show = (v: CalendarView) => {
    if (v === view) return;
    setView(v);
    if (v === 'week') setAnchor(picked.startsWith(month) ? picked : anchor);
    void setBoardSettingsAction(board.id, { view: v }).then(r => { if (!r.ok) toast.error(r.error); else router.refresh(); });
  };
  const pick = (day: string) => { setPicked(day); if (!days.includes(day)) setAnchor(day); };

  const add = async (day: string) => {
    pick(day);
    const res = await createCalendarNoteAction(board.id, day, NOTE_COLORS[notes.length % NOTE_COLORS.length]);
    if (!res.ok) { toast.error(res.error); return; }
    setNotes(ns => [...ns, res.note]);
    setFresh(res.note.id);
    play('stick');
    router.refresh();
  };
  // "Dán note" and ⌘⇧M stick one on the day picked.
  const addHere = useRef(() => {});
  useEffect(() => { addHere.current = () => void add(picked); });
  useEffect(() => {
    const onAdd = () => addHere.current();
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'm') { e.preventDefault(); onAdd(); } };
    window.addEventListener(ADD_NOTE_EVENT, onAdd);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener(ADD_NOTE_EVENT, onAdd); window.removeEventListener('keydown', onKey); };
  }, []);

  const moveTo = async (id: string, day: string) => {
    const was = notes.find(n => n.id === id);
    if (!was || was.day === day) return;
    const order = (on(day).at(-1)?.order ?? 0) + 1;
    setNotes(ns => ns.map(n => (n.id === id ? { ...n, day, order } : n)));
    play('thread');
    const res = await moveCalendarNoteAction(id, day, order);
    if (!res.ok) { setNotes(ns => ns.map(n => (n.id === id ? was : n))); toast.error(res.error); }
  };
  const change = (id: string, p: Partial<CalendarNote>) => setNotes(ns => ns.map(n => (n.id === id ? { ...n, ...p } : n)));
  const remove = async (id: string) => {
    play('remove');
    await new Promise(r => setTimeout(r, 280));
    setNotes(ns => ns.filter(n => n.id !== id));
    const res = await deletePageNoteAction(id);
    if (!res.ok) toast.error(res.error);
    router.refresh();
  };

  const dropOn = (day: string) => ({
    onDragOver: (e: DragEvent) => { if (!dragId) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== day) setOver(day); },
    onDragLeave: (e: DragEvent) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setOver(o => (o === day ? null : o)); },
    onDrop: (e: DragEvent) => { e.preventDefault(); const id = dragId; setDragId(null); setOver(null); if (id) void moveTo(id, day); },
  });

  const week = view === 'week';
  const shown = week ? notes.filter(n => days.includes(n.day)).length : notes.filter(n => n.day.startsWith(month)).length;
  // Only the weeks the month is in (a sixth week of next month's days is left out); a week view is one week.
  const weeks = week ? [0] : [0, 1, 2, 3, 4, 5].filter(w => days.slice(w * 7, w * 7 + 7).some(d => d.startsWith(month)));
  const last = days[6];
  const sameMonth = monday.slice(0, 7) === last.slice(0, 7);
  const title = week
    ? <>{Number(monday.slice(8, 10))}{sameMonth ? '' : `/${Number(monday.slice(5, 7))}`} – {Number(last.slice(8, 10))} {MONTHS[monthOf(last)[1]].toLowerCase()} <span className="font-normal text-muted">{last.slice(0, 4)}</span></>
    : <>{MONTHS[m]} <span className="font-normal text-muted">{y}</span></>;
  const unit = week ? 'tuần' : 'tháng';
  const tab = (v: CalendarView, label: string) => (
    <button type="button" role="radio" aria-checked={view === v} onClick={() => show(v)}
      className={`h-8 rounded-full px-3.5 text-[13px] font-medium transition ${view === v ? 'bg-ink text-[var(--ui-panel)] shadow-sm' : 'text-muted hover:text-ink'}`}>{label}</button>
  );

  return (
    <div className="relative flex w-full shrink-0 flex-col px-3 pb-10 pt-5 md:px-6" data-note-calendar>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-[220px] text-[32px] font-semibold tracking-[-0.02em] text-ink">{title}</h2>
          <div className="flex items-center rounded-full bg-[var(--ui-panel)] p-0.5 shadow-sm ring-1 ring-black/5 dark:ring-white/10">
            <button type="button" onClick={() => turn(-1)} aria-label={`${unit[0].toUpperCase()}${unit.slice(1)} trước`} title={`${unit[0].toUpperCase()}${unit.slice(1)} trước`} className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-black/[0.05] hover:text-ink dark:hover:bg-white/10"><ChevronLeft size={17} /></button>
            <button type="button" onClick={goToday} className="h-8 rounded-full px-3 text-[13px] font-medium text-ink transition hover:bg-black/[0.05] dark:hover:bg-white/10">Hôm nay</button>
            <button type="button" onClick={() => turn(1)} aria-label={`${unit[0].toUpperCase()}${unit.slice(1)} sau`} title={`${unit[0].toUpperCase()}${unit.slice(1)} sau`} className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-black/[0.05] hover:text-ink dark:hover:bg-white/10"><ChevronRight size={17} /></button>
          </div>
          <div role="radiogroup" aria-label="Xem theo" className="flex items-center rounded-full bg-black/[0.05] p-0.5 dark:bg-white/10">
            {tab('month', 'Tháng')}{tab('week', 'Tuần')}
          </div>
          <span className="ml-1 hidden text-[12.5px] text-muted lg:inline">{shown ? `${shown} note trong ${unit}` : 'Bấm đúp vào một ngày để dán note'}</span>
        </div>
        <button type="button" onClick={() => void add(picked)} title={`Dán note vào ${dayTitle(picked, today)} (⌘⇧M)`}
          className="flex h-10 items-center gap-2 rounded-full bg-[#fde68a] px-4 text-[14px] font-semibold text-amber-950 shadow-[0_8px_18px_-10px_rgb(180_120_0/0.7)] transition hover:-translate-y-0.5 hover:bg-[#fcd34d]">
          <span aria-hidden>{PAPER.yellow.emoji}</span>Thêm note
        </button>
      </div>

      <div role="grid" aria-label={week ? `Tuần từ ${dayTitle(monday, today)}` : `${MONTHS[m]} ${y}`} className="overflow-clip rounded-2xl bg-[var(--ui-panel)] shadow-[0_18px_40px_-28px_rgb(0_0_0/0.4)] ring-1 ring-black/[0.06] dark:ring-white/10">
        <div role="row" className="grid grid-cols-7 border-b border-black/[0.06] dark:border-white/10">
          {WEEKDAYS.map((w, i) => (
            <div key={w} role="columnheader" className={`px-4 py-3 text-[14px] font-bold uppercase tracking-wide ${i >= 5 ? 'text-rose-400' : 'text-muted'}`}>
              {week ? DAY_NAMES[(i + 1) % 7] : w}
            </div>
          ))}
        </div>
        {weeks.map(w => (
          <div key={w} role="row" className="grid grid-cols-7">
            {days.slice(w * 7, w * 7 + 7).map((day, i) => {
              const here = on(day), out = !week && !day.startsWith(month), isToday = day === today, isPicked = day === picked;
              return (
                <div key={day} role="gridcell" aria-selected={isPicked} aria-label={`${dayTitle(day, today)}: ${here.length} note`} {...dropOn(day)}
                  onClick={() => setPicked(day)} onDoubleClick={e => { if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.cellBlank !== undefined) void add(day); }}
                  style={{ minHeight: week ? 'max(520px, calc(100vh - 200px))' : `max(300px, calc((100vh - 190px) / ${weeks.length}))` }}
                  className={`group/day relative flex min-w-0 flex-col border-b border-r border-black/[0.06] p-2.5 transition last:border-r-0 dark:border-white/[0.07]
                    ${out ? 'bg-black/[0.02] dark:bg-white/[0.02]' : isToday ? 'bg-amber-50/70 dark:bg-amber-400/[0.06]' : ''}
                    ${over === day ? '!bg-amber-100/80 ring-2 ring-inset ring-amber-400 dark:!bg-amber-400/15' : isPicked ? 'ring-1 ring-inset ring-amber-300/70' : ''}`}>
                  <div data-cell-blank className="mb-1.5 flex items-center justify-between">
                    <span data-cell-blank className={`flex h-9 min-w-9 items-center justify-center rounded-full px-2 text-[18px] tabular-nums
                      ${isToday ? 'bg-amber-400 font-bold text-white' : out ? 'text-muted/50' : i >= 5 ? 'font-semibold text-rose-500/80' : 'font-semibold text-ink'}`}>
                      {Number(day.slice(8, 10))}{(day.endsWith('-01') || (week && i === 0)) && !isToday && <span className="ml-0.5 text-[13px] font-normal text-muted">/{Number(day.slice(5, 7))}</span>}
                    </span>
                    <button type="button" onClick={e => { e.stopPropagation(); void add(day); }} aria-label={`Thêm note ngày ${dayTitle(day, today)}`} title="Dán note vào ngày này"
                      className="flex h-9 w-9 items-center justify-center rounded-full text-muted opacity-0 transition hover:bg-amber-100 hover:text-amber-800 focus:opacity-100 group-hover/day:opacity-100 dark:hover:bg-amber-400/15 [@media(hover:none)]:opacity-60">
                      <Plus size={19} />
                    </button>
                  </div>
                  <div data-cell-blank className={`flex flex-1 flex-col gap-3 pt-1 ${out ? 'opacity-60' : ''}`}>
                    {here.map(n => (
                      <CellNote key={n.id} note={n} autoFocus={fresh === n.id} dragging={dragId === n.id} onChange={p => change(n.id, p)} onDelete={() => void remove(n.id)}
                        onDragStart={() => setDragId(n.id)} onDragEnd={() => { setDragId(null); setOver(null); }} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/** A note stuck on a day, written right there: dragged by its grip to another day; its colour and the bin show on hover. */
function CellNote({ note, autoFocus, dragging, onChange, onDelete, onDragStart, onDragEnd }: {
  note: CalendarNote; autoFocus: boolean; dragging: boolean; onChange: (p: Partial<CalendarNote>) => void; onDelete: () => void; onDragStart: () => void; onDragEnd: () => void;
}) {
  const paper = PAPER[note.color];
  const area = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [gone, setGone] = useState(false);
  useEffect(() => { if (autoFocus) area.current?.focus({ preventScroll: true }); }, [autoFocus]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const write = (content: string) => {
    onChange({ content });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const res = await updatePageNoteAction(note.id, { content });
      if (!res.ok) toast.error(res.error);
    }, 700);
  };
  const paint = async (color: PageNoteColor) => {
    onChange({ color });
    const res = await updatePageNoteAction(note.id, { color });
    if (!res.ok) toast.error(res.error);
  };

  return (
    <div onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}
      className={`group/note relative rounded-[7px] shadow-[0_10px_18px_-10px_rgb(0_0_0/0.5),0_1px_3px_rgb(0_0_0/0.1)] transition ${gone ? 'note-crumple' : ''} ${dragging ? 'opacity-40' : ''}`}
      style={{ background: paper.bg, color: paper.ink, transform: `rotate(${tiltOf(note.id, 0.7)}deg)` }}>
      <span aria-hidden className="absolute -top-2 left-1/2 h-4 w-12 -translate-x-1/2 rotate-[-2deg] rounded-[2px] opacity-80" style={{ background: paper.tape }} />
      <div className="pointer-events-none absolute -top-5 right-1 z-10 flex items-center gap-1 rounded-full bg-white/95 px-1.5 py-1 opacity-0 shadow-sm ring-1 ring-black/10 transition group-focus-within/note:pointer-events-auto group-focus-within/note:opacity-100 group-hover/note:pointer-events-auto group-hover/note:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-80">
        <span draggable onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', note.id); onDragStart(); }} onDragEnd={onDragEnd}
          title="Kéo sang ngày khác" aria-label="Kéo sang ngày khác" className="flex h-5 w-4 cursor-grab items-center justify-center text-zinc-400 active:cursor-grabbing"><GripVertical size={12} /></span>
        {NOTE_COLORS.map(c => (
          <button key={c} type="button" onClick={() => void paint(c)} aria-label={PAPER[c].name} title={PAPER[c].name} aria-pressed={c === note.color}
            className={`h-4 w-4 rounded-full ring-1 ring-black/10 transition hover:scale-125 ${c === note.color ? 'ring-2 ring-zinc-500' : ''}`} style={{ background: PAPER[c].bg }} />
        ))}
        <EmotionButton onPick={e => insertInto(area.current, e)} />
        <button type="button" onClick={() => (confirm ? (setGone(true), onDelete()) : (setConfirm(true), setTimeout(() => setConfirm(false), 2500)))}
          aria-label={confirm ? 'Bấm lần nữa để xoá' : 'Xoá note'} title={confirm ? 'Bấm lần nữa để xoá' : 'Xoá note'}
          className={`ml-0.5 flex h-5 items-center gap-1 rounded-full px-1 text-zinc-500 ${confirm ? 'bg-rose-500 text-white' : 'hover:bg-black/10 hover:text-rose-600'}`}>
          <Trash2 size={11} />{confirm && <span className="text-[11px]">Xoá?</span>}
        </button>
      </div>
      <RichText elRef={area} value={note.content} onChange={write} maxLength={PAGE_NOTE_LIMITS.content}
        placeholder="Viết gì đó…" label={`Note ngày ${note.day}`}
        className="note-hand block max-h-[300px] min-h-[44px] w-full overflow-y-auto break-words bg-transparent px-3 pb-2.5 pt-3 outline-none"
        style={{ ['--rich-base' as string]: '19px', color: paper.ink, fontSize: 19, lineHeight: '25px' }} />
    </div>
  );
}
