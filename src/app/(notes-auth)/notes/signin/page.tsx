import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { loginHref, notesLinks, safeNext } from '@/features/notes/links';
import { notesHref } from '@/features/notes/host';
import NotesLogo from '@/features/notes/NotesLogo';
import { PAPER, type PageNoteColor } from '@/features/notes/lib';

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

          <Board />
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

/** One sheet on the board: its paper, tape and tilt, and its place (classes, so it can move on a phone). */
function Sheet({ color, tilt, pos, delay, wide, children, phone }: {
  color: PageNoteColor; tilt: number; pos: string; delay: number; wide?: boolean;
  /** Kept on a phone, where the board has room for two. */
  phone?: boolean; children: React.ReactNode;
}) {
  const p = PAPER[color];
  return (
    <div className={`sticky-note-in note-paper note-tilt absolute px-5 pb-5 pt-6 shadow-[0_18px_32px_-18px_rgb(0_0_0/0.5),0_2px_5px_-2px_rgb(0_0_0/0.12)] hover:z-10 hover:-translate-y-1 hover:shadow-[0_28px_44px_-22px_rgb(0_0_0/0.5)] ${wide ? 'w-[250px]' : 'w-[170px] md:w-[200px]'} ${phone ? '' : 'max-md:hidden'} ${pos}`}
      style={{ ['--paper' as string]: p.bg, ['--tape' as string]: p.tape, ['--tilt' as string]: `${tilt}deg`, ['--tape-tilt' as string]: `${-tilt * 2}deg`,
        color: p.ink, animationDelay: `${delay}ms`, animationFillMode: 'backwards' }}>
      <span className="note-tape" aria-hidden />
      {children}
    </div>
  );
}

/** What the notebook holds, as a few notes on a dotted board, two of them tied with a thread. */
function Board() {
  return (
    <div className="note-board relative mt-9 h-[260px] rounded-[28px] border border-dashed border-line md:h-[400px]" aria-hidden>
      {/* The thread between the idea and the to-do list. */}
      <svg className="pointer-events-none absolute inset-0 hidden h-full w-full md:block" preserveAspectRatio="none" viewBox="0 0 100 100">
        <path d="M31 36 C 40 52, 45 42, 50 53" fill="none" stroke="#e03131" strokeWidth="0.5" strokeDasharray="1.6 1.2" vectorEffect="non-scaling-stroke" opacity=".7" style={{ strokeWidth: 2 }} />
        
      </svg>

      <Sheet color="yellow" tilt={-4} pos="left-[3%] top-[6%] md:top-[8%]" delay={60} phone>
        <p className="text-[11px] font-semibold uppercase tracking-wide opacity-60">💡 Ý tưởng</p>
        <p className="note-hand mt-1.5 text-[19px] leading-snug">Viết bài về cache-aside cho <u className="decoration-wavy decoration-current/40">#redis</u> ✨</p>
      </Sheet>

      <Sheet color="pink" tilt={3} pos="left-[38%] top-[5%]" delay={160} wide>
        <p className="text-[11px] font-semibold uppercase tracking-wide opacity-60">🖍️ Highlight</p>
        <p className="mt-1.5 text-[14px] italic leading-relaxed" style={{ background: `linear-gradient(transparent 58%, ${PAPER.pink.dot}55 58%)`, display: 'inline' }}>
          “Đọc ít mà nhớ lâu, nhờ ghi lại bằng lời của chính mình.”
        </p>
        <p className="mt-2 text-[11.5px] opacity-60">↳ Cách ghi chú khi đọc sách</p>
      </Sheet>

      <Sheet color="blue" tilt={-2} pos="right-[3%] top-[42%] md:left-[36%] md:right-auto md:top-[52%]" delay={260} phone>
        <p className="text-[11px] font-semibold uppercase tracking-wide opacity-60">✅ Hôm nay</p>
        <ul className="note-hand mt-1.5 space-y-0.5 text-[18px] leading-snug">
          <li><s className="opacity-55">Đọc 1 bài</s> ✔</li>
          <li><s className="opacity-55">Highlight 3 ý</s> ✔</li>
          <li>Ôn lại #react ☐</li>
        </ul>
      </Sheet>

      <Sheet color="green" tilt={5} pos="left-[4%] top-[56%]" delay={360}>
        <p className="note-hand text-[20px] leading-none">🔥 12 ngày liền</p>
        <div className="mt-3 grid grid-cols-7 gap-[3px]">
          {[0, 1, 2, 1, 3, 2, 4, 1, 2, 3, 4, 3, 2, 4].map((n, i) => (
            <span key={i} className="h-[11px] rounded-[3px]" style={{ background: n ? `rgb(22 101 52 / ${0.18 + n * 0.18})` : 'rgb(0 0 0 / .08)' }} />
          ))}
        </div>
        <p className="mt-2 text-[11.5px] opacity-60">34 tờ trong 2 tuần</p>
      </Sheet>

      <Sheet color="purple" tilt={-5} pos="right-[2%] top-[38%]" delay={460}>
        <p className="note-hand text-[18px] leading-snug">Mẹo: bấm <kbd className="rounded bg-black/10 px-1 font-sans text-[12px]">⌘⇧M</kbd> để dán note lên bất kỳ trang nào 📌</p>
      </Sheet>
    </div>
  );
}
