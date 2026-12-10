import { PAPER, type PageNoteColor } from '../lib';

/* A few notes on a dotted board, to show what the notebook is for: on its sign-in page and its landing page. */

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
export default function ShowBoard() {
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
