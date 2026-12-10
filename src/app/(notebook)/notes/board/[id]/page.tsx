import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { auth } from '@/auth';
import { notesLinks, redirectToLogin } from '@/features/notes/links';
import { boardPageOf, getBoards, getCalendarNotes, getLaneCards } from '@/features/notes/server';
import CalendarBoard from '@/features/notes/CalendarBoard';
import { isDay, todayIn } from '@/features/notes/lib';
import LaneBoard from '@/features/notes/LaneBoard';
import NoteBoard from '@/features/notes/NoteBoard';
import PremiumUpsell from '@/features/notes/premium/Upsell';
import { mayOpenBoard } from '@/features/notes/premium/plan';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string; d?: string; v?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ id }, session] = await Promise.all([params, auth()]);
  const board = session?.user?.id ? (await getBoards(session.user.id)).find(b => b.id === id) : null;
  return { title: board?.name ?? 'Bảng note' };
}

/** One of the member's own boards. */
export default async function OwnBoardPage({ params, searchParams }: Props) {
  const [{ id }, { m, d, v }, session, links] = await Promise.all([params, searchParams, auth(), notesLinks()]);
  if (!session?.user?.id) await redirectToLogin(`/board/${id}`);
  const board = (await getBoards(session!.user!.id!)).find(b => b.id === id);
  if (!board) notFound();
  // A board beyond the first is Premium's; one made while it was, its notes kept, opens on the way back to it.
  const premium = session!.user!.notesPremium === true;
  if (!mayOpenBoard(board.id, premium)) {
    return <PremiumUpsell base={links.base} emoji={board.emoji} title={board.name}
      body="Bảng này cần Sổ note Premium. Note của bạn trên bảng vẫn được giữ nguyên, gia hạn là mở lại ngay." />;
  }
  if (board.kind === 'calendar') {
    // Opened at a day (a link from the notebook), or at a month (?m=2026-12, as the calendar keeps it), or today; by month
    // or by week as the address says (?v=tuan / ?v=thang), or else as the calendar was last left.
    const start = isDay(d) ? d : typeof m === 'string' && isDay(`${m}-01`) ? `${m}-01` : undefined;
    return <CalendarBoard board={board} notes={await getCalendarNotes(session!.user!.id!, board)} today={todayIn()} start={start} view={v === 'tuan' ? 'week' : v === 'thang' ? 'month' : board.settings.view} />;
  }
  const at = (await boardPageOf(session!.user!.id!, board, ''))!;
  if (board.kind === 'lanes') {
    return <LaneBoard key={at.page.path} board={board} cards={await getLaneCards(session!.user!.id!, board)} base={links.base} pages={at.pages} page={at.page} />;
  }
  return <NoteBoard premium={premium} base={links.base} board={board} {...at} />;
}
