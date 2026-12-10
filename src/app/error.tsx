'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, RotateCw } from 'lucide-react';
import { EmptyIllustration } from '@/components/shared/EmptyState';
import NotesError from '@/features/notes/NotesError';
import { NOTES_PREFIX, browserOnNotesHost } from '@/features/notes/host';

const noop = () => () => {};

/** A page failed to render: same calm layout as the 404, with a retry. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const pathname = usePathname() ?? '';
  // Known only in the browser: the server draws the site's page, then it is Sổ note's if that is where we are.
  const notesHost = useSyncExternalStore(noop, browserOnNotesHost, () => false);
  useEffect(() => {
    console.error(error);
  }, [error]);
  // Sổ note's frame itself failed: its own page, the whole window.
  if (notesHost || pathname === NOTES_PREFIX || pathname.startsWith(`${NOTES_PREFIX}/`)) return <NotesError error={error} retry={reset} full />;

  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-canvas px-6 py-20 text-ink">
      <div className="max-w-md text-center">
        <EmptyIllustration art="broken" className="mx-auto mb-6 w-44" />
        <p className="mb-4 text-xs font-medium tracking-[0.2em] text-muted">LỖI 500</p>
        <h1 className="font-display text-4xl font-normal leading-tight">Trang này vừa gặp trục trặc.</h1>
        <p className="mt-5 text-sm leading-7 text-muted">Lỗi nằm ở phía chúng tôi, không phải do bạn. Hãy thử lại; nếu vẫn lỗi, quay lại sau ít phút nhé.</p>
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button type="button" onClick={reset} className="ui-button"><RotateCw size={16} /> Thử lại</button>
          <Link href="/" className="ui-button ui-button-secondary"><ArrowLeft size={16} /> Về trang chủ</Link>
        </div>
        {error.digest && <p className="mt-8 font-mono text-[11px] text-muted">Mã lỗi: {error.digest}</p>}
      </div>
    </div>
  );
}
