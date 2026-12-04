'use client';

import { useEffect } from 'react';
import { RotateCw } from 'lucide-react';
import { EmptyIllustration } from '@/components/shared/EmptyState';
import './globals.css';

/** The root layout itself failed, so this page brings its own <html> and styles. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="vi">
      <body className="font-sans antialiased bg-background-light text-zinc-800">
        <div className="flex min-h-screen items-center justify-center bg-canvas px-6 py-20 text-ink">
          <div className="max-w-md text-center">
            <EmptyIllustration art="broken" className="mx-auto mb-6 w-44" />
            <p className="mb-4 text-xs font-medium tracking-[0.2em] text-muted">LỖI 500</p>
            <h1 className="font-display text-4xl font-normal leading-tight">Lenote vừa gặp trục trặc.</h1>
            <p className="mt-5 text-sm leading-7 text-muted">Ứng dụng không tải được. Hãy tải lại trang; nếu vẫn lỗi, quay lại sau ít phút nhé.</p>
            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button type="button" onClick={reset} className="ui-button"><RotateCw size={16} /> Tải lại</button>
              {/* A full navigation: the app shell is what broke. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/" className="ui-button ui-button-secondary">Về trang chủ</a>
            </div>
            {error.digest && <p className="mt-8 font-mono text-[11px] text-muted">Mã lỗi: {error.digest}</p>}
          </div>
        </div>
      </body>
    </html>
  );
}
