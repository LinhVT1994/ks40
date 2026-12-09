import type { Metadata } from 'next';
import { auth } from '@/auth';
import { notesLinks, redirectToLogin } from '@/features/notes/links';
import { getBoards } from '@/features/notes/server';
import NoteBoard from '@/features/notes/NoteBoard';

export const metadata: Metadata = { title: 'Bảng note' };

export default async function NoteBoardPage() {
  const [session, links] = await Promise.all([auth(), notesLinks()]);
  if (!session?.user?.id) await redirectToLogin('/board');
  const role = (session!.user as { role?: string }).role;
  const [first] = await getBoards(session!.user!.id!);
  return <NoteBoard canStick={role === 'PREMIUM' || role === 'ADMIN'} base={links.base} board={first} />;
}
