'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { BookOpen, RotateCw } from 'lucide-react';
import Oops from './Oops';
import { NOTES_PREFIX } from './host';

/**
 * A page of Sổ note failed: said plainly, a retry, and the way back to the notebook. In the notebook's frame (its
 * error.tsx), or the whole window when the frame itself failed (the site's error.tsx, on a notebook address).
 */
export default function NotesError({ error, retry, full = false }: { error: Error & { digest?: string }; retry: () => void; full?: boolean }) {
  useEffect(() => { console.error(error); }, [error]);
  // On the site its addresses start with /notes; on its own host they don't.
  const pathname = usePathname() ?? '';
  const home = pathname === NOTES_PREFIX || pathname.startsWith(`${NOTES_PREFIX}/`) ? NOTES_PREFIX : '/';
  return (
    <Oops full={full} code="500" scrawl="Ối, giấy bị kẹt rồi…" front="pink" back="blue"
      title="Sổ note vừa gặp trục trặc."
      body="Lỗi nằm ở phía Lenote, không phải do bạn. Note đã lưu vẫn còn nguyên. Thử lại nhé; nếu vẫn lỗi, quay lại sau ít phút."
      actions={[
        { label: 'Thử lại', onClick: retry, icon: <RotateCw size={16} /> },
        { label: 'Về Sổ note', href: home, icon: <BookOpen size={16} /> },
      ]}
      digest={error.digest} />
  );
}
