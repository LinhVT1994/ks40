'use client';

/*
 * Note mới: a page to write a note at leisure, on a big sheet of paper. Bold, colours and sizes come up when text is
 * selected (RichText), #tags are written in the text.
 *
 * Where it goes: a member keeps it in their notebook (in the account), or, with boards (Premium), sticks it on one.
 * A guest keeps it in this browser (localNotes). The same page opens a note written so to change it (?id=), and
 * keeps what is being written of a new one in this browser until it is saved, so a closed tab loses nothing.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ChevronDown, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { RichText } from './RichText';
import NoteIcon from './NoteIcon';
import { createNoteAction, deleteLooseNoteAction, updateLooseNoteAction } from './actions';
import { DueInput } from './Due';
import { addLocalNote, getLocalNote, isLocalId, removeLocalNote, updateLocalNote } from './localNotes';
import { boardHref } from './NoteBoard';
import { notesHref } from './host';
import { NOTE_COLORS, NOTE_PROMPTS, PAGE_NOTE_LIMITS as L, PAPER, linesStyle, lookClass, lookTilt, lookToKeep, plainText, readLook, type LooseNote, type NoteLook, type PageNoteColor } from './lib';
import NoteAttach from './NoteAttach';
import LookSettings from './LookSettings';
import { play } from './sounds';
import type { NotebookBoard } from './server';

/** The prompt in an empty note: one per visit, the same across its renders. */
const promptPick = Math.floor(Math.random() * NOTE_PROMPTS.length);
const noop = () => () => {};

const DRAFT = 'notes:new-draft';
/** Where a note goes: "" is the notebook itself, else a board's path. */
type Draft = { content: string; color: PageNoteColor; dest: string; due?: string | null; look?: Partial<NoteLook> | null };
const colorOf = (c: string | undefined): PageNoteColor => ((NOTE_COLORS as readonly string[]).includes(c ?? '') ? c as PageNoteColor : 'yellow');

export default function NewNote({ boards, base, board: asked, guest = false, login, editing, editId }: {
  boards: NotebookBoard[]; base: string;
  /** The board asked for in the address (?board=). */
  board?: string;
  /** Not signed in: the note is kept in this browser. */
  guest?: boolean;
  login: string;
  /** A note of the account's being changed (?id=), as it is now. */
  editing?: LooseNote | null;
  /** The id asked for: one of the account's (then `editing`), or one kept in this browser. */
  editId?: string;
}) {
  const router = useRouter();
  const [note, setNote] = useState<LooseNote | null>(editing ?? null);
  const [content, setContent] = useState(editing?.content ?? '');
  const [color, setColor] = useState<PageNoteColor>(colorOf(editing?.color));
  const [due, setDue] = useState<string | null>(editing?.due ?? null);
  const [look, setLook] = useState<NoteLook>(readLook(editing?.look));
  const [styling, setStyling] = useState(false);
  const [dest, setDest] = useState(boards.some(b => b.path === asked) ? asked! : '');
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  // A prompt picked at random, but only in the browser: the server draws the first, so hydration matches.
  const prompt = useSyncExternalStore(noop, () => NOTE_PROMPTS[promptPick], () => NOTE_PROMPTS[0]);
  const area = useRef<HTMLDivElement | null>(null);
  const ready = useRef(false);

  // A note kept in this browser is opened from it; a new one takes up the draft left here last time.
  useEffect(() => {
    queueMicrotask(() => {
      if (editId && isLocalId(editId)) {
        const n = getLocalNote(editId);
        if (n) { setNote(n); setContent(n.content); setColor(colorOf(n.color)); setDue(n.due ?? null); setLook(readLook(n.look)); }
      } else if (!editing) {
        try {
          const d = JSON.parse(localStorage.getItem(DRAFT) ?? 'null') as Draft | null;
          if (d?.content) setContent(d.content);
          if (d?.color) setColor(colorOf(d.color));
          if (d?.due) setDue(d.due);
          if (d?.look) setLook(readLook(d.look));
          if (!asked && d?.dest && boards.some(b => b.path === d.dest)) setDest(d.dest);
        } catch { /* no draft */ }
      }
      ready.current = true;
      area.current?.focus();
    });
  }, [editId, editing, asked, boards]);
  useEffect(() => {
    if (!ready.current || note) return;
    if (plainText(content).trim()) localStorage.setItem(DRAFT, JSON.stringify({ content, color, dest, due, look: lookToKeep(look) } satisfies Draft));
    else localStorage.removeItem(DRAFT);
  }, [content, color, dest, due, look, note]);

  const paper = PAPER[color];
  const target = boards.find(b => b.path === dest);
  const empty = !plainText(content).trim();
  const list = notesHref(base, '/');

  const save = async () => {
    if (busy || empty) return;
    setBusy(true);
    try {
      if (note) {
        // Changed where it is kept.
        if (isLocalId(note.id)) updateLocalNote(note.id, { content, color, due, look: lookToKeep(look) });
        else { const res = await updateLooseNoteAction(note.id, { content, color, due, look: lookToKeep(look) }); if (!res.ok) throw new Error(res.error); }
        play('stick');
        toast.success('Đã lưu note');
        router.push(list);
        router.refresh();
        return;
      }
      const board = target;
      if (guest) { const n = addLocalNote(content, color); updateLocalNote(n.id, { due, look: lookToKeep(look) }); }
      else { const res = await createNoteAction({ content, color, board: dest || undefined, due, look: lookToKeep(look) }); if (!res.ok) throw new Error(res.error); }
      play('stick');
      localStorage.removeItem(DRAFT);
      const where = board ? board.name : guest ? 'trình duyệt này' : 'Sổ note';
      const href = board ? boardHref(base, board) : list;
      if (more) {
        setContent('');
        setDue(null);
        area.current?.focus();
        toast.success(board ? `Đã dán lên ${where}` : `Đã lưu vào ${where}`, { action: { label: board ? 'Xem bảng' : 'Xem sổ', onClick: () => router.push(href) } });
        router.refresh();
      } else {
        router.push(href);
        router.refresh();
      }
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : 'Không lưu được note.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!note) return;
    if (!sure) { setSure(true); setTimeout(() => setSure(false), 2500); return; }
    if (isLocalId(note.id)) removeLocalNote(note.id);
    else { const res = await deleteLooseNoteAction(note.id); if (!res.ok) { toast.error(res.error); return; } }
    play('remove');
    router.push(list);
    router.refresh();
  };

  const action = note ? 'Lưu' : target ? 'Dán lên bảng' : 'Lưu vào sổ';

  return (
    <div className="mx-auto w-full max-w-[880px] px-5 pb-28 pt-10 md:px-12 md:pt-14"
      onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); void save(); } }}>
      <h1 className="font-display text-4xl font-semibold tracking-tight text-ink md:text-5xl">
        {note ? 'Sửa note' : 'Note mới'}<span className="text-primary">.</span>
      </h1>
      <p className="note-hand mt-3 text-[20px] text-muted">
        {note ? 'Sửa thoải mái, xong bấm Lưu.' : 'Viết thong thả, xong thì lưu.'} Bôi đen chữ để tô đậm, đổi màu, đổi cỡ; gõ #thẻ để gắn thẻ.
      </p>

      {guest && (
        <p className="mt-4 inline-flex flex-wrap items-center gap-x-2 rounded-xl bg-amber-100/70 px-3 py-2 text-[13.5px] text-amber-950 ring-1 ring-amber-300/60 dark:bg-amber-400/10 dark:text-amber-100 dark:ring-amber-300/20">
          🕶️ Đang ẩn danh: note lưu trong trình duyệt này thôi.
          <a href={login} className="font-medium underline underline-offset-2">Đăng nhập để giữ trong tài khoản</a>
        </p>
      )}

      {/* The sheet: the colour picked is the paper's. */}
      {/* The sheet: the colour and the look picked are its own. It leans less than a small note would. */}
      <div className={`note-paper note-tilt relative mt-8 px-6 pb-8 pt-10 ${lookClass(look)} shadow-[0_24px_48px_-26px_rgb(0_0_0/0.55)] transition-[background] md:px-10`}
        style={{ ['--paper' as string]: paper.bg, ['--tape' as string]: paper.tape, ['--tilt' as string]: `${lookTilt(look, note?.id ?? 'new-note', 0.8)}deg`, ['--tape-tilt' as string]: `${-lookTilt(look, note?.id ?? 'new-note', 0.8) * 2}deg`, color: paper.ink }}>
        <NoteAttach look={look} />
        <RichText elRef={area} value={content} onChange={setContent} maxLength={L.content} placeholder={prompt} label={note ? 'Nội dung note' : 'Nội dung note mới'}
          className="note-hand w-full bg-transparent outline-none"
          style={{ ['--rich-base' as string]: '22px', minHeight: 300, fontSize: 22, lineHeight: '34px', color: paper.ink,
            ...linesStyle(look.lines, 34), backgroundAttachment: 'local', backgroundPosition: '0 4px' }} />
        <span className="absolute bottom-3 right-6 text-[12px] tabular-nums opacity-50">{plainText(content).length}/{L.content}</span>
      </div>

      <div className="mt-8 grid gap-6 md:grid-cols-[auto_1fr]">
        <div>
          <p className="note-hand mb-2 text-[17px] text-muted">Màu giấy</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Màu giấy">
            {NOTE_COLORS.map(c => (
              <button key={c} type="button" role="radio" aria-checked={c === color} onClick={() => setColor(c)} title={PAPER[c].name}
                className={`relative flex h-9 w-9 items-center justify-center rounded-full text-[16px] transition hover:-translate-y-0.5 ${c === color ? 'ring-2 ring-ink/50 ring-offset-2 ring-offset-canvas' : 'ring-1 ring-black/10'}`}
                style={{ background: PAPER[c].bg }}>
                <span aria-hidden>{PAPER[c].emoji}</span>
              </button>
            ))}
          </div>
          <p className="note-hand mb-2 mt-5 text-[17px] text-muted">Hạn chót</p>
          <DueInput value={due} onChange={setDue} />
          {/* How it is held up and where, its lean, lines, corner and shadow: as a sticky note's Aa panel has them. */}
          <div className="relative mt-5">
            <button type="button" onClick={() => setStyling(o => !o)} aria-expanded={styling}
              className="note-hand flex items-center gap-1.5 text-[17px] text-muted transition hover:text-ink">
              Kiểu giấy<span className="font-sans text-[12.5px]">{look.attach === 'tape' ? '🩹' : look.attach === 'pin' ? '📍' : look.attach === 'clip' ? '📎' : '∅'}</span>
              <ChevronDown className={`h-4 w-4 transition ${styling ? 'rotate-180' : ''}`} />
            </button>
            {styling && (
              <div className="notes-popover sticky-note-in mt-2 w-[248px] rounded-2xl bg-white p-3 text-zinc-800 shadow-[0_18px_40px_-20px_rgb(0_0_0/0.45)] ring-1 ring-black/5 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10 [&>div]:border-t-0 [&>div]:pt-0">
                <LookSettings look={look} onPick={p => setLook(l => ({ ...l, ...p }))} />
              </div>
            )}
          </div>
        </div>
        {/* Boards are a place to put it only for a new note of a member who has them. */}
        {!note && boards.length > 0 && (
          <div className="min-w-0">
            <p className="note-hand mb-2 text-[17px] text-muted">Lưu vào</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Lưu vào">
              {[{ path: '', name: 'Sổ note', emoji: '📒', kind: 'free' as const }, ...boards].map(b => (
                <button key={b.path || 'notebook'} type="button" role="radio" aria-checked={b.path === dest} onClick={() => setDest(b.path)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition ${
                    b.path === dest ? 'border-transparent bg-ink text-canvas' : 'border-line bg-black/[0.03] text-ink/80 hover:border-ink/25 dark:bg-white/[0.03]'}`}>
                  <NoteIcon value={b.emoji} size={14} />{b.name}
                  {b.kind !== 'free' && <span className="text-[11px] opacity-60">{b.kind === 'lanes' ? 'cột đầu' : 'hôm nay'}</span>}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="mt-10 flex flex-wrap items-center gap-4 border-t border-line pt-6">
        {note ? (
          <button type="button" onClick={() => void remove()}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm transition ${sure ? 'bg-rose-500 text-white' : 'text-muted hover:bg-black/5 hover:text-ink dark:hover:bg-white/10'}`}>
            <Trash2 className="h-4 w-4" />{sure ? 'Bấm lần nữa để xoá' : 'Xoá note'}
          </button>
        ) : (
          <label className="flex cursor-pointer items-center gap-2 text-sm text-muted">
            <span className={`flex h-[18px] w-[18px] items-center justify-center rounded-[5px] ring-1 transition ${more ? 'bg-ink text-canvas ring-ink' : 'ring-line'}`}>
              {more && <Check className="h-3 w-3" strokeWidth={3} />}
            </span>
            <input type="checkbox" className="sr-only" checked={more} onChange={e => setMore(e.target.checked)} />
            Lưu xong viết tiếp tờ khác
          </label>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Link href={target ? boardHref(base, target) : list} className="rounded-full px-4 py-2 text-sm text-muted transition hover:text-ink">{target ? 'Xem bảng' : 'Về sổ'}</Link>
          <button type="button" onClick={() => void save()} disabled={busy || empty}
            className="flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-[15px] font-medium text-canvas shadow-[0_8px_20px_-10px_rgb(0_0_0/0.55)] transition hover:-translate-y-px disabled:pointer-events-none disabled:opacity-40">
            {busy ? 'Đang lưu…' : action}
            <kbd className="rounded-md bg-white/15 px-1.5 py-0.5 font-sans text-[11px] text-canvas/80 dark:bg-black/15">⌘↵</kbd>
          </button>
        </div>
      </div>
    </div>
  );
}
