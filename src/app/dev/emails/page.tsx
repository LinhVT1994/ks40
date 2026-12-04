import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { consultationEmailHtml, passwordResetEmailHtml } from '@/lib/email';
import { SITE_URL } from '@/lib/seo';
import { CONSULTATION_SAMPLES } from './samples';

export const metadata: Metadata = { title: 'Xem trước email', robots: { index: false, follow: false } };

/**
 * Dev-only preview of every email template with sample data. Edit the templates in src/lib/email.ts
 * and reload. Not available in production builds.
 */
export default function EmailPreviewPage() {
  if (process.env.NODE_ENV === 'production') notFound();

  const emails = [
    { id: 'reset', group: 'Tài khoản', sentWhen: 'Người dùng bấm “Quên mật khẩu”', subject: 'Đặt lại mật khẩu Lenote',
      template: 'passwordResetEmailHtml', html: passwordResetEmailHtml('ban@email.com', `${SITE_URL}/reset-password?token=preview`) },
    ...CONSULTATION_SAMPLES.map(e => ({ id: e.id, group: e.group, sentWhen: e.sentWhen, subject: e.subject, template: 'consultationEmailHtml', html: consultationEmailHtml(e) })),
  ];
  // Real emails point at the live site; here images load from this dev server instead.
  const local = (html: string) => html.replaceAll(`${SITE_URL}/`, '/');

  return (
    <main className="mx-auto max-w-[1200px] px-6 py-12">
      <h1 className="text-3xl font-semibold tracking-tight text-ink">Xem trước email</h1>
      <p className="mt-2 max-w-2xl text-[15px] text-muted">
        {emails.length} email hệ thống gửi, với dữ liệu mẫu. Sửa giao diện trong <code className="rounded bg-ink/[0.06] px-1.5 py-0.5 text-[13px]">src/lib/email.ts</code> rồi tải lại trang.
        Trang này chỉ có khi chạy dev.
      </p>
      <nav className="mt-6 flex flex-wrap gap-2 text-sm">
        {emails.map(e => <a key={e.id} href={`#${e.id}`} className="ui-pill ui-pill-glass !text-[13px]">{e.subject.length > 34 ? e.subject.slice(0, 32) + '…' : e.subject}</a>)}
      </nav>
      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        {emails.map(e => (
          <section key={e.id} id={e.id} className="scroll-mt-24">
            <p className="text-xs font-medium uppercase tracking-wider text-muted">{e.group} · {e.template}</p>
            <h2 className="mt-1 text-[17px] font-semibold text-ink">{e.subject}</h2>
            <p className="text-sm text-muted">Gửi khi: {e.sentWhen}</p>
            <iframe title={e.subject} srcDoc={local(e.html)} sandbox="" className="mt-3 h-[620px] w-full rounded-2xl border border-black/10 bg-white" />
          </section>
        ))}
      </div>
    </main>
  );
}
