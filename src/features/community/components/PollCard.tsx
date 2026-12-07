'use client';

import { useEffect, useState, useTransition } from 'react';
import { BarChart3, Bot, Check, Clock, Loader2, Lock, RotateCcw, Trophy, Users } from 'lucide-react';
import { toast } from 'sonner';
import { closePollAction, votePollAction } from '../actions/community';
import type { FeedPollView } from '../server/polls';

/*
 * A post's poll (Bình chọn). Before voting: each option a tile with its letter (A, B, C…); one tap votes, or with
 * several choices tick them and "Gửi bình chọn". After voting, for the poll's maker, or once it closed: a bar per
 * option that grows into place, the leader marked (the winner once closed), the reader's choice ticked. The vote can
 * be changed until the poll closes; its maker can close it.
 */

const letter = (i: number) => String.fromCharCode(65 + i);

function timeLeft(iso: string) {
  const ms = new Date(iso).getTime() - Date.now();
  const days = Math.floor(ms / 86400_000);
  if (days >= 1) return `Còn ${days} ngày`;
  const hours = Math.round(ms / 3_600_000);
  return hours >= 1 ? `Còn ${hours} giờ` : 'Sắp kết thúc';
}

export default function PollCard({ postId, initial, signedIn, needLogin }: {
  postId: string; initial: FeedPollView; signedIn: boolean; needLogin?: () => void;
}) {
  const [poll, setPoll] = useState(initial);
  const [picked, setPicked] = useState<string[]>(initial.mine);
  // Choosing again after voting: the tiles come back.
  const [changing, setChanging] = useState(false);
  // The tile just tapped, spinning while its vote is sent.
  const [sending, setSending] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const voting = poll.canVote && (!poll.mine.length || changing);
  const showBars = poll.showResults && !voting;

  // The bars grow from nothing each time the results appear.
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setGrown(showBars));
    return () => cancelAnimationFrame(id);
  }, [showBars, poll]);

  const total = poll.options.reduce((n, o) => n + (o.votes ?? 0), 0);
  const top = Math.max(0, ...poll.options.map(o => o.votes ?? 0));

  const send = (ids: string[], tile?: string) => {
    if (!signedIn) { needLogin?.(); return; }
    setSending(tile ?? null);
    start(async () => {
      const r = await votePollAction(postId, ids);
      setSending(null);
      if (!r.ok) { toast.error(r.error); return; }
      setPoll(r.poll); setPicked(r.poll.mine); setChanging(false);
    });
  };
  const choose = (id: string) => {
    if (!poll.multiple) { send([id], id); return; }
    setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  };
  const close = () => start(async () => {
    const r = await closePollAction(postId);
    if (!r.ok) { toast.error(r.error); return; }
    setPoll(r.poll); setChanging(false);
    toast.success('Đã kết thúc bình chọn.');
  });

  return (
    <section onClick={e => e.stopPropagation()} aria-label="Bình chọn"
      className="mt-3.5 overflow-hidden rounded-[22px] border border-line/70 bg-gradient-to-b from-primary/[0.035] to-transparent dark:from-primary/[0.06]">
      <header className="flex items-center gap-3 px-4 pb-2 pt-3.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-sky-500 text-white shadow-[0_6px_16px_-8px] shadow-primary/70">
          <BarChart3 className="h-[18px] w-[18px]" strokeWidth={2.4} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold leading-tight text-ink">{poll.closed ? 'Kết quả bình chọn' : 'Bình chọn'}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-muted">
            <span>{poll.multiple ? 'Chọn một hoặc nhiều' : 'Chọn một phương án'}</span>
            <span aria-hidden>·</span>
            {poll.closed
              ? <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" />Đã kết thúc</span>
              : <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{poll.closesAt ? timeLeft(poll.closesAt) : 'Không giới hạn'}</span>}
          </p>
        </div>
        {poll.allowAi && (
          <span title="AI của thành viên (qua Lenote MCP) được bình chọn thay họ; phiếu đó được đánh dấu."
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-violet-500/10 px-2.5 py-1 text-[11.5px] font-medium text-violet-700 ring-1 ring-violet-500/20 dark:text-violet-300">
            <Bot className="h-3.5 w-3.5" />AI được chọn
          </span>
        )}
      </header>

      <ul className="space-y-2 px-3 pb-1 pt-1.5">
        {poll.options.map((o, i) => {
          const mine = poll.mine.includes(o.id);
          if (showBars) {
            const votes = o.votes ?? 0;
            const pct = total ? Math.round((votes * 100) / total) : 0;
            const lead = votes > 0 && votes === top;
            return (
              <li key={o.id} className={`relative overflow-hidden rounded-2xl ring-1 transition ${mine ? 'ring-primary/40' : 'ring-line/60'} bg-white/80 dark:bg-white/[0.03]`}>
                <span aria-hidden style={{ width: grown ? `${pct}%` : '0%' }}
                  className={`absolute inset-y-0 left-0 rounded-2xl transition-[width] duration-700 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none ${lead
                    ? 'bg-gradient-to-r from-primary/25 to-sky-400/25' : mine ? 'bg-primary/15' : 'bg-ink/[0.06] dark:bg-white/[0.07]'}`} />
                <span className="relative flex min-h-12 items-center gap-3 px-3.5 py-2.5">
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${mine
                    ? 'bg-primary text-white' : 'bg-white text-ink/60 ring-1 ring-line dark:bg-white/10'}`}>
                    {mine ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : letter(i)}
                  </span>
                  <span className={`min-w-0 flex-1 text-[14.5px] leading-snug ${mine || lead ? 'font-semibold text-ink' : 'text-ink/85'}`}>
                    {o.label}
                    {lead && (
                      <span className="ml-2 inline-flex translate-y-[-1px] items-center gap-0.5 rounded-full bg-amber-400/20 px-1.5 py-px align-middle text-[10.5px] font-semibold text-amber-700 dark:text-amber-300">
                        <Trophy className="h-3 w-3" />{poll.closed ? 'Thắng' : 'Dẫn đầu'}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-right leading-tight">
                    <span className="block text-[15px] font-bold tabular-nums text-ink">{pct}%</span>
                    <span className="block text-[11px] tabular-nums text-muted">{votes} phiếu</span>
                  </span>
                </span>
              </li>
            );
          }
          const on = picked.includes(o.id);
          const spinning = sending === o.id && pending;
          return (
            <li key={o.id}>
              <button type="button" disabled={pending || !poll.canVote} onClick={() => choose(o.id)} aria-pressed={on}
                className={`group flex min-h-12 w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left transition duration-150 active:scale-[0.99] disabled:cursor-default ${on
                  ? 'bg-primary/[0.07] ring-2 ring-primary shadow-[0_8px_20px_-14px] shadow-primary/60'
                  : 'bg-white/90 ring-1 ring-line/70 hover:-translate-y-px hover:bg-white hover:shadow-[0_8px_20px_-16px_rgb(15_23_42/0.35)] hover:ring-primary/40 dark:bg-white/[0.035] dark:hover:bg-white/[0.06]'}`}>
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold transition ${on
                  ? 'bg-primary text-white' : 'bg-ink/[0.05] text-ink/60 group-hover:bg-primary/10 group-hover:text-primary dark:bg-white/10'}`}>
                  {spinning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : letter(i)}
                </span>
                <span className={`min-w-0 flex-1 text-[14.5px] leading-snug ${on ? 'font-semibold text-ink' : 'text-ink/90'}`}>{o.label}</span>
                <span aria-hidden className={`flex h-5 w-5 shrink-0 items-center justify-center border-2 transition ${poll.multiple ? 'rounded-md' : 'rounded-full'} ${on
                  ? 'border-primary bg-primary text-white' : 'border-ink/20 group-hover:border-primary/50'}`}>
                  {on && (poll.multiple ? <Check className="h-3 w-3" strokeWidth={3.5} /> : <span className="h-2 w-2 rounded-full bg-white" />)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <footer className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line/60 px-4 py-2.5 text-[12.5px] text-muted">
        <span className="inline-flex items-center gap-1.5 tabular-nums"><Users className="h-3.5 w-3.5" />{poll.voters.toLocaleString('vi-VN')} người đã bình chọn</span>
        {showBars && poll.aiVotes ? (
          <span className="inline-flex items-center gap-1 tabular-nums text-violet-600 dark:text-violet-300"><Bot className="h-3.5 w-3.5" />{poll.aiVotes} phiếu qua AI</span>
        ) : null}
        {!poll.closed && !poll.showResults && <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" />Bình chọn để xem kết quả</span>}
        <span className="ml-auto flex items-center gap-1.5">
          {voting && changing && (
            <button type="button" onClick={() => { setChanging(false); setPicked(poll.mine); }}
              className="h-8 rounded-full px-3 font-medium transition hover:bg-ink/[0.05] hover:text-ink">Huỷ</button>
          )}
          {voting && poll.multiple && (
            <button type="button" disabled={pending || !picked.length} onClick={() => send(picked)}
              className="ui-pill ui-pill-primary !h-8 inline-flex items-center gap-1.5 !px-4 !text-[13px] disabled:opacity-50">
              {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Gửi bình chọn{picked.length > 0 ? ` (${picked.length})` : ''}
            </button>
          )}
          {!voting && poll.canVote && poll.mine.length > 0 && (
            <button type="button" onClick={() => setChanging(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 font-medium text-primary transition hover:bg-primary/[0.08]">
              <RotateCcw className="h-3.5 w-3.5" />Đổi lựa chọn
            </button>
          )}
          {poll.canClose && (
            <button type="button" disabled={pending} onClick={close}
              className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 font-medium ring-1 ring-line transition hover:bg-ink/[0.04] hover:text-ink disabled:opacity-50">
              <Lock className="h-3.5 w-3.5" />Kết thúc
            </button>
          )}
        </span>
      </footer>
    </section>
  );
}
