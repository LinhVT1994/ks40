/*
 * What a Free member sees where Sổ note Premium is needed (another board, a further page, a status or calendar board):
 * a sticky note saying so, the way to Premium, and the way back to their own board. Their notes there are kept.
 */
import Link from 'next/link';
import { PAPER } from '../lib';
import { notesHref } from '../host';
import NoteIcon from '../NoteIcon';

export default function PremiumUpsell({ base, title, body, emoji = '👑' }: {
  base: string;
  /** What is locked, e.g. the board's name. */
  title?: string;
  body?: string;
  emoji?: string;
}) {
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <div className="note-paper note-tilt relative max-w-sm px-7 pb-7 pt-9 text-center shadow-[0_20px_40px_-22px_rgb(0_0_0/0.5)]"
        style={{ ['--paper' as string]: PAPER.purple.bg, ['--tape' as string]: PAPER.purple.tape, ['--tilt' as string]: '-1.5deg', color: PAPER.purple.ink }}>
        <span className="note-tape" aria-hidden />
        <p className="flex justify-center text-4xl" aria-hidden><NoteIcon value={emoji} size={36} /></p>
        <h1 className="mt-3 text-lg font-semibold">{title ?? 'Dành cho Sổ note Premium'}</h1>
        <p className="note-hand mt-2 text-[19px] leading-snug opacity-80">
          {body ?? 'Thêm bảng, bảng trạng thái, lịch và nhiều trang cho mỗi bảng. Note của bạn vẫn được giữ nguyên, nâng cấp là mở lại ngay.'}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <Link href={notesHref(base, '/premium')} className="ui-pill ui-pill-primary inline-flex">✨ Nâng cấp Premium</Link>
          <Link href={notesHref(base, '/board')} className="ui-pill ui-pill-glass inline-flex">Về Bảng note</Link>
        </div>
      </div>
    </div>
  );
}
