import type { Metadata } from 'next';
import { BookOpen, StickyNote } from 'lucide-react';
import Oops from '@/features/notes/Oops';
import { notesLinks } from '@/features/notes/links';
import { notesHref } from '@/features/notes/host';

export const metadata: Metadata = { title: 'Không tìm thấy' };

/** An address in Sổ note that leads nowhere (or a board, a page of one, that is gone): in the notebook's frame. */
export default async function NotesNotFound() {
  const { base } = await notesLinks();
  return (
    <Oops code="404" scrawl="Tờ này bay mất rồi…" front="yellow" back="pink"
      title="Không thấy trang này trong sổ."
      body="Đường dẫn có thể gõ nhầm, hoặc bảng, trang bảng đã bị xoá. Note của bạn vẫn an toàn."
      actions={[
        { label: 'Về Sổ note', href: notesHref(base, '/'), icon: <BookOpen size={16} /> },
        { label: 'Mở bảng dán', href: notesHref(base, '/board'), icon: <StickyNote size={16} /> },
      ]} />
  );
}
