/*
 * Sổ note's own pages for what went wrong (404, 500): on its dotted board, the code written on a sticky note with
 * another under it, and a red thread hanging from it, cut. The words and the ways on are the page's own.
 */
import Link from 'next/link';
import { PAPER, type PageNoteColor } from './lib';

export type OopsAction = { label: string; href?: string; onClick?: () => void; icon?: React.ReactNode };

export default function Oops({ code, scrawl, title, body, front, back, actions, digest, full = false }: {
  /** The code, written big on the note ("404"). */
  code: string;
  /** A word by hand under it. */
  scrawl: string;
  title: string; body: React.ReactNode;
  /** The papers of the note on top and of the one under it. */
  front: PageNoteColor; back: PageNoteColor;
  /** The first is the one to take. */
  actions: OopsAction[];
  /** An error's id, to find it in the logs. */
  digest?: string;
  /** The whole window (no frame of the notebook around it). */
  full?: boolean;
}) {
  const top = PAPER[front], under = PAPER[back];
  return (
    <div className={`note-board flex w-full flex-1 items-center justify-center bg-canvas px-6 py-16 text-ink ${full ? 'min-h-screen' : 'min-h-[calc(100vh-var(--notes-head))]'}`}>
      <div className="flex max-w-xl flex-col items-center text-center">
        <div className="relative mb-12 h-[190px] w-[250px]" aria-hidden>
          {/* The note underneath, peeking out. */}
          <div className="note-paper absolute inset-0 translate-x-6 translate-y-3 rotate-[7deg] shadow-[0_18px_36px_-24px_rgb(0_0_0/0.55)]"
            style={{ ['--paper' as string]: under.bg }} />
          {/* The note on top: the code, by hand. */}
          <div className="note-paper note-ruled absolute inset-0 -rotate-[4deg] shadow-[0_24px_48px_-24px_rgb(0_0_0/0.6)]"
            style={{ ['--paper' as string]: top.bg, ['--tape' as string]: top.tape, ['--tape-tilt' as string]: '5deg', color: top.ink }}>
            <span className="note-tape" />
            <p className="note-hand pt-9 text-[84px] font-bold leading-none tracking-tight">{code}</p>
            <p className="note-hand mt-3 text-[20px] opacity-75">{scrawl}</p>
          </div>
          {/* A thread tied to it, cut short. */}
          <svg className="absolute -right-[92px] top-[58px] h-[120px] w-[110px] overflow-visible" viewBox="0 0 110 120" fill="none">
            <path d="M2 8 C 40 0, 70 30, 60 62 S 78 104, 96 108" stroke="#d6336c" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="0" />
            <circle cx="2" cy="8" r="4" fill="#fff" stroke="#d6336c" strokeWidth="2.4" />
            <path d="M92 101 l9 9 M101 101 l-9 9" stroke="#d6336c" strokeWidth="2" strokeLinecap="round" opacity=".7" />
          </svg>
        </div>

        <h1 className="font-display text-3xl font-semibold tracking-tight md:text-[34px]">{title}</h1>
        <p className="mt-4 max-w-md text-[15px] leading-7 text-muted">{body}</p>
        <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row">
          {actions.map((a, i) => {
            const look = i === 0
              ? 'bg-ink text-canvas shadow-[0_8px_18px_-10px_rgb(0_0_0/0.55)] hover:-translate-y-px'
              : 'text-ink ring-1 ring-black/10 hover:bg-black/5 dark:ring-white/15 dark:hover:bg-white/10';
            const cls = `flex h-10 items-center gap-2 rounded-full px-5 text-[14px] font-medium transition ${look}`;
            return a.href
              ? <Link key={a.label} href={a.href} className={cls}>{a.icon}{a.label}</Link>
              : <button key={a.label} type="button" onClick={a.onClick} className={cls}>{a.icon}{a.label}</button>;
          })}
        </div>
        {digest && <p className="mt-8 font-mono text-[11px] text-muted">Mã lỗi: {digest}</p>}
      </div>
    </div>
  );
}
