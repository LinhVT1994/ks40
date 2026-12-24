import type { Metadata } from 'next';
import Link from 'next/link';
import { MailX } from 'lucide-react';
import { readUnsubscribeToken } from '@/features/notifications/server/unsubscribe';

export const metadata: Metadata = { title: 'Hủy nhận email', robots: { index: false, follow: false } };

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ t?: string | string[]; done?: string }> }) {
  const { t, done } = await searchParams;
  const valid = !done && readUnsubscribeToken(t) !== null;
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-md flex-col items-center justify-center px-6 py-16 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary"><MailX className="h-6 w-6" /></span>
      <h1 className="mt-5 text-2xl font-semibold tracking-tight text-ink">
        {done ? 'Đã hủy nhận email' : valid ? 'Hủy nhận tin từ Lenote?' : 'Link không dùng được'}
      </h1>
      <p className="mt-2 text-[15px] leading-relaxed text-muted">
        {done ? 'Bạn sẽ không nhận email tin từ Lenote nữa. Các email khác, như trả lời bình luận, vẫn giữ nguyên.'
          : valid ? 'Bạn vẫn nhận các email khác, như trả lời bình luận hay đặt lại mật khẩu.'
          : 'Bạn có thể tắt email trong phần Cài đặt sau khi đăng nhập.'}
      </p>
      {valid && (
        <form action="/api/email/unsubscribe" method="post" className="mt-6">
          <input type="hidden" name="t" value={String(t)} />
          <button className="ui-pill ui-pill-primary">Hủy nhận</button>
        </form>
      )}
      {!valid && <Link href="/settings?tab=notifications" className="ui-link mt-6 text-sm">Cài đặt email</Link>}
    </main>
  );
}
