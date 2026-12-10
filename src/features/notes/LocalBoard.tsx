'use client';

/*
 * The board of someone using Sổ note anonymously: a dotted board to draw on. The notes on it are drawn by
 * StickyNotes, as a member's are (moved, resized, folded, tied with threads, picked in a box), and kept in this
 * browser (boardStore's localStore), the drawing too (localDrawings: no images, they would be uploaded). The first
 * time, it holds a sample board that shows how (sampleBoard.ts). The same notes are in the list; once signed in
 * they can be brought into the account.
 */
import { useLayoutEffect, useState } from 'react';
import Link from 'next/link';
import { useLocalNotes } from './localNotes';
import { LOCAL_BOARD_MOST, laySample, localDrawings } from './boardStore';
import { markGuest } from './host';
import DrawLayer from './DrawLayer';
import BoardFrame from './BoardFrame';

export default function LocalBoard({ list }: { list: string }) {
  const all = useLocalNotes();
  // "Trang trí" is open when the board is: its pens are there at once (closed, the notes are to be moved and written on).
  const [drawing, setDrawing] = useState(true);
  // The first time, the sample board, laid before the board is first painted (so "empty" never shows for a moment)
  // and before its drawing is read.
  // And this browser is marked as one that uses the notebook: its home is now the notebook, not the landing page.
  useLayoutEffect(() => { laySample(); markGuest(); }, []);
  return (
    <BoardFrame>
      <DrawLayer path="/notes/board" drawing={drawing} onDone={() => setDrawing(false)} store={localDrawings} photos={false} />
      {/* What it does is shown by the sample notes; "Dán note", the list and signing in are in the sidebar. */}
      {all.length === 0 && !drawing && (
        <p className="note-hand pointer-events-none absolute left-1/2 top-40 -translate-x-1/2 text-center text-[20px] text-muted">Bảng còn trống. Bấm <b className="text-ink">Dán note</b> để dán tờ đầu tiên ✍️</p>
      )}
      {/* Held in the window, over the board's top right: it stays put however far the board is scrolled. */}
      <div className="fixed right-5 top-[calc(var(--notes-head)+2rem)] z-[98] flex items-center gap-2 md:right-12">
        {/* Open, its tools are along the foot of the board, "Đóng" with them: the button shows again once they are closed. */}
        {!drawing && (<button type="button" onClick={() => setDrawing(d => !d)} aria-pressed={drawing} title="Trang trí bảng: vẽ, viết chữ, thêm hình" aria-label="Trang trí bảng"
          className={`flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-medium ring-1 transition ${drawing ? 'bg-zinc-900 text-white ring-zinc-900 dark:bg-white dark:text-zinc-900' : 'bg-[var(--ui-glass)] text-muted ring-black/10 backdrop-blur hover:bg-[var(--ui-panel)] hover:text-ink dark:ring-white/15'}`}>
          <span aria-hidden className="text-[15px] leading-none">🎨</span>Trang trí
        </button>)}
      </div>
      {all.length > LOCAL_BOARD_MOST && (
        <p className="note-hand absolute bottom-6 left-1/2 -translate-x-1/2 text-[17px] text-muted">Bảng chỉ hiện {LOCAL_BOARD_MOST} tờ mới nhất; xem hết ở <Link href={list} className="text-primary hover:underline">danh sách</Link>.</p>
      )}
    </BoardFrame>
  );
}
