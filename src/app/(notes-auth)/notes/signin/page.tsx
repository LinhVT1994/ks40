import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { loginHref, notesLinks, safeNext } from '@/features/notes/links';
import { notesHref } from '@/features/notes/host';
import NotesLogo from '@/features/notes/NotesLogo';
import { PAPER } from '@/features/notes/lib';
import ShowBoard from '@/features/notes/landing/ShowBoard';

export const metadata: Metadata = { title: { absolute: 'Đăng nhập · Sổ note' }, robots: { index: false, follow: false } };

/**
 * Sổ note's own sign-in: a page of the notebook's, that signs in with Lenote, the one login of every Lenote app
 * (the session is shared across them). Or the notebook is used without an account, its notes kept in the browser.
 * Beside it, a board with a few notes on it, to show what the notebook is for.
 */
export default async function NotesSignIn({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [{ next }, session, links] = await Promise.all([searchParams, auth(), notesLinks()]);
  const back = safeNext(next);
  if (session?.user?.id) redirect(notesHref(links.base, back));
  const lenote = await loginHref(back);
  // Without an account there are no boards: such a visitor lands on the notebook itself.
  const guestBack = back === '/board' || back.startsWith('/board/') ? '/' : back;

  return (
    <main className="notes-app relative min-h-[100dvh] overflow-hidden bg-canvas font-sans text-ink">
      <div className="mx-auto grid min-h-[100dvh] max-w-[1180px] items-center gap-10 px-5 py-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-16 lg:px-10">
        <section className="min-w-0">
          <Link href={notesHref(links.base, '/')} className="inline-flex items-center gap-2.5" aria-label="Sổ note">
            <NotesLogo size={34} />
            <span className="flex items-baseline gap-1.5">
              <span className="ui-wordmark !p-0">Lenote<span>.dev</span></span>
              <span className="note-hand text-[20px] text-muted">Sổ note</span>
            </span>
          </Link>
          <h1 className="mt-8 max-w-[560px] font-display text-[34px] font-semibold leading-[1.12] tracking-tight md:text-[44px]">
            Ghi lại điều đáng nhớ,{' '}
            <span className="note-hand relative inline-block -rotate-1 font-normal text-primary">
              dán ở đâu cũng được.
              <svg className="absolute -bottom-2 left-0 h-3 w-full text-primary/50" viewBox="0 0 200 12" preserveAspectRatio="none" aria-hidden>
                <path d="M2 8 C 50 2, 100 12, 198 4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </span>
          </h1>
          <p className="mt-5 max-w-[520px] text-[16px] leading-relaxed text-muted">
            Ghi chú và highlight khi đọc bài, note dán lên bất kỳ trang nào, bảng việc và lịch. Tất cả về một cuốn sổ, tìm lại trong một giây.
          </p>

          <ShowBoard />
        </section>

        <SignInCard lenote={lenote} register={`${links.site}/register`} guest={notesHref(links.base, guestBack)} />
      </div>
    </main>
  );
}

function SignInCard({ lenote, register, guest }: { lenote: string; register: string; guest: string }) {
  return (
    <div className="relative mx-auto w-full max-w-[400px] lg:mx-0">
      {/* A sheet under the card, peeking out, as if the card were the top of a pad. */}
      <span className="note-paper absolute inset-x-6 -bottom-3 top-6 -z-10 rotate-2 opacity-80 shadow-[0_20px_40px_-24px_rgb(0_0_0/0.5)]"
        style={{ ['--paper' as string]: PAPER.yellow.bg }} aria-hidden />
      <div className="relative rounded-[28px] bg-[var(--ui-panel)] px-7 pb-8 pt-9 shadow-[0_30px_60px_-30px_rgb(0_0_0/0.45)] ring-1 ring-black/5 dark:ring-white/10">
        <span className="note-tape" style={{ ['--tape' as string]: PAPER.pink.tape, ['--tape-tilt' as string]: '3deg' }} aria-hidden />
        <h2 className="font-display text-[26px] font-semibold tracking-tight">Đăng nhập</h2>
        <p className="mt-2 text-[14.5px] leading-relaxed text-muted">
          Một tài khoản Lenote cho mọi ứng dụng: <b className="font-medium text-ink">Lenote.dev, Sổ note, Brain</b>. Đăng nhập ở một nơi là dùng được ở mọi nơi.
        </p>

        <a href={lenote}
          className="group mt-7 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-zinc-900 text-[16px] font-medium text-white shadow-[0_12px_26px_-12px_rgb(0_0_0/0.6)] transition hover:-translate-y-px hover:bg-black dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100">
          {/* Its own colours, not the look's: on some looks the accent is the ink, and ".dev" would vanish. */}
          Tiếp tục với
          <span className="font-display text-[19px] font-semibold tracking-tight">Lenote<span className="text-sky-400 dark:text-sky-600">.dev</span></span>
          <span className="text-[18px] transition group-hover:translate-x-1" aria-hidden>→</span>
        </a>
        <p className="mt-3 text-center text-[13px] text-muted">
          Chưa có tài khoản? <a href={register} className="font-medium text-primary hover:underline">Đăng ký miễn phí</a>
        </p>

        <ul className="mt-6 space-y-2 rounded-2xl bg-black/[0.03] px-4 py-3.5 text-[13.5px] dark:bg-white/[0.04]">
          {[
            ['☁️', 'Note theo bạn sang mọi máy'],
            ['🖍️', 'Ghi chú, highlight ngay trong bài đọc'],
            ['📥', 'Note viết lúc ẩn danh chuyển vào sau'],
          ].map(([icon, text]) => (
            <li key={text} className="flex items-center gap-2.5"><span aria-hidden>{icon}</span><span>{text}</span></li>
          ))}
        </ul>

        <div className="my-6 flex items-center gap-3 text-[12px] text-muted">
          <span className="h-px flex-1 bg-[var(--ui-card-line)]" />hoặc<span className="h-px flex-1 bg-[var(--ui-card-line)]" />
        </div>

        <Link href={guest}
          className="flex h-11 w-full items-center justify-center rounded-2xl border border-line text-[14px] font-medium transition hover:bg-black/[0.04] dark:hover:bg-white/[0.06]">
          🕶️ Dùng ẩn danh
        </Link>
        <p className="note-hand mt-3 text-center text-[16px] leading-snug text-muted">
          Không cần tài khoản, note nằm trong trình duyệt này thôi nhé
        </p>
      </div>
    </div>
  );
}
