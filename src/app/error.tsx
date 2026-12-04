'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, RotateCw } from 'lucide-react';
import { EmptyIllustration } from '@/components/shared/EmptyState';

/** A page failed to render: same calm layout as the 404, with a retry. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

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
