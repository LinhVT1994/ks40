'use client';

/*
 * Bảng note: a board of one's own to pin sticky notes on, belonging to no page. The board is only the paper; the
 * notes are the page's sticky notes (StickyNotes lays them on the notebook's surface), so they are dragged,
 * written, recoloured and kept exactly as anywhere else, and show in the notebook as "Bảng note".
 */
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ADD_NOTE_EVENT, BOARD_EMOJIS, PAPER } from './lib';
import { notesHref } from './host';
import { deleteBoardAction, renameBoardAction } from './actions';
import type { NotebookBoard } from './server';

/** The address of a board in the notebook: "/board" for the first, "/board/<id>" for the others. */
export const boardHref = (base: string, b: Pick<NotebookBoard, 'id'>) => notesHref(base, b.id ? `/board/${b.id}` : '/board');

export default function NoteBoard({ canStick, base, board }: { canStick: boolean; base: string; board: NotebookBoard }) {
  if (!canStick) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <div className="note-paper note-tilt relative max-w-sm px-7 pb-7 pt-9 text-center shadow-[0_20px_40px_-22px_rgb(0_0_0/0.5)]"
          style={{ ['--paper' as string]: PAPER.purple.bg, ['--tape' as string]: PAPER.purple.tape, ['--tilt' as string]: '-1.5deg', color: PAPER.purple.ink }}>
          <span className="note-tape" aria-hidden />
          <p className="text-4xl" aria-hidden>🔮</p>
          <h1 className="mt-3 text-lg font-semibold">Bảng note dành cho hội viên Premium</h1>
          <p className="note-hand mt-2 text-[19px] leading-snug opacity-80">Ghim note tự do lên bảng, kéo đi đâu tuỳ thích. Sổ note thì bạn vẫn dùng thoải mái!</p>
          <Link href={notesHref(base, '/')} className="ui-pill ui-pill-primary mt-5 inline-flex">Về Sổ note</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="note-board relative min-h-[2400px] w-full flex-1">
      <div className="pointer-events-none sticky top-0 z-10 flex items-start justify-between gap-4 px-5 pt-8 md:px-12">
        <div className="pointer-events-auto max-w-md rounded-2xl bg-[var(--ui-glass)] px-5 py-4 shadow-sm ring-1 ring-black/5 backdrop-blur dark:ring-white/10">
          <BoardTitle board={board} base={base} />
          <p className="note-hand text-[17px] leading-snug text-muted">
            Ghim ý tưởng vu vơ, việc cần làm, nháp nhanh. Kéo tờ note đi đâu cũng được; bấm nút sợi chỉ trên một tờ để nối sang tờ khác.
          </p>
        </div>
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(ADD_NOTE_EVENT))} title="Dán một tờ note (⌘⇧M)"
          className="note-wiggle pointer-events-auto inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-[15px] font-medium shadow-[0_8px_18px_-10px_rgb(0_0_0/0.5)] transition hover:-translate-y-0.5"
          style={{ background: PAPER.yellow.strip, color: PAPER.yellow.ink }}>
          <span aria-hidden>{PAPER.yellow.emoji}</span>Dán note
        </button>
      </div>
    </div>
  );
}

/** The board's name: the first board's is fixed; a board of one's own can be renamed, given an emoji, or thrown away. */
export function BoardTitle({ board, base }: { board: NotebookBoard; base: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(board.name);
  const [emoji, setEmoji] = useState(board.emoji);
  const [confirm, setConfirm] = useState(false);

  if (!board.id) return <h1 className="text-[15px] font-semibold text-ink">{board.name} <span aria-hidden>{board.emoji}</span></h1>;

  const save = async () => {
    const res = await renameBoardAction(board.id, name, emoji);
    if (!res.ok) { toast.error(res.error); return; }
    setEditing(false);
    router.refresh();
  };
  const remove = async () => {
    if (!confirm) { setConfirm(true); setTimeout(() => setConfirm(false), 3000); return; }
    const res = await deleteBoardAction(board.id);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success(`Đã bỏ bảng “${board.name}”`);
    router.replace(notesHref(base, '/board'));
    router.refresh();
  };

  if (editing) {
    return (
      <form onSubmit={e => { e.preventDefault(); void save(); }} className="space-y-2">
        <div className="flex items-center gap-2">
          <input value={name} onChange={e => setName(e.target.value)} maxLength={40} autoFocus aria-label="Tên bảng"
            className="min-w-0 flex-1 rounded-lg border border-line bg-white/80 px-2.5 py-1 text-[15px] font-semibold text-ink outline-none focus:border-primary dark:bg-white/10" />
          <button type="submit" aria-label="Lưu tên bảng" className="ui-icon-button"><Check className="h-4 w-4" /></button>
        </div>
        <div className="flex flex-wrap gap-1">
          {BOARD_EMOJIS.map(e => (
            <button key={e} type="button" onClick={() => setEmoji(e)} aria-pressed={emoji === e}
              className={`flex h-7 w-7 items-center justify-center rounded-lg text-[15px] transition hover:bg-black/5 ${emoji === e ? 'bg-black/10 ring-1 ring-ink/20' : ''}`}>{e}</button>
          ))}
        </div>
      </form>
    );
  }
  return (
    <div className="group flex items-center gap-1.5">
      <h1 className="text-[15px] font-semibold text-ink">{board.name} <span aria-hidden>{board.emoji}</span></h1>
      <button type="button" onClick={() => setEditing(true)} aria-label="Đổi tên bảng" title="Đổi tên"
        className="flex h-6 w-6 items-center justify-center rounded-full text-muted opacity-60 transition hover:bg-black/5 hover:opacity-100"><Pencil size={12} /></button>
      <button type="button" onClick={() => void remove()} aria-label={confirm ? 'Bấm lần nữa để bỏ bảng cùng các note trên đó' : 'Bỏ bảng'}
        title={confirm ? 'Bấm lần nữa: bỏ bảng cùng các note trên đó' : 'Bỏ bảng'}
        className={`flex h-6 items-center gap-1 rounded-full px-1.5 transition ${confirm ? 'bg-rose-500 text-white' : 'text-muted opacity-60 hover:bg-black/5 hover:opacity-100'}`}>
        <Trash2 size={12} />{confirm && <span className="note-hand text-[14px]">Bỏ cả bảng?</span>}
      </button>
    </div>
  );
}
