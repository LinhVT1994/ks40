'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Play } from 'lucide-react';
import { botColor } from '../lib/colors';
import TeamGraph from './TeamGraph';
import { readLayout, readLinks } from '../lib/limits';
import { teamPrompt, type RunnableMember } from '../lib/run';
import { countTeamCopyAction } from '../actions/copy';

/*
 * Prompts sit in divs, not <pre>: a global rule forces white-space: pre on every <pre>, and these must wrap.
 *
 * The working part of a team page: the bots as a relay (who hands what to whom), the selected bot's own prompt, and
 * the whole team as one prompt to run in a single chat. Nothing is saved; copies are counted.
 */

const ASSISTANTS = [
  { name: 'Claude', url: (q: string) => `https://claude.ai/new?q=${encodeURIComponent(q)}` },
  { name: 'ChatGPT', url: (q: string) => `https://chatgpt.com/?q=${encodeURIComponent(q)}` },
];

function CopyBar({ text, teamId, label }: { text: string; teamId: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const count = () => { void countTeamCopyAction(teamId); };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      count();
    } catch { /* clipboard blocked: the text is still selectable */ }
  };
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <button type="button" onClick={copy} className="ui-pill ui-pill-primary inline-flex items-center gap-2">
        {copied ? <Check size={16} /> : <Copy size={16} />}{copied ? 'Đã copy' : label}
      </button>
      {ASSISTANTS.map(a => (
        <a key={a.name} href={a.url(text)} target="_blank" rel="noopener noreferrer" onClick={count} className="ui-pill ui-pill-glass inline-flex items-center gap-2">
          Mở trong {a.name}<ExternalLink size={14} />
        </a>
      ))}
    </div>
  );
}

export default function TeamFlow({ teamId, name, outcome, layout, links: rawLinks, members }: {
  teamId: string; name: string; outcome: string | null; layout?: unknown; links?: unknown;
  members: (RunnableMember & { id: string; posX?: number | null; posY?: number | null })[];
}) {
  const [at, setAt] = useState(0);
  const detail = useRef<HTMLElement>(null);
  // On a phone the bot's prompt sits below the whole diagram: bring it into view.
  const pick = useCallback((i: number) => setAt(i), []);
  const links = useMemo(() => readLinks(rawLinks, members.length), [rawLinks, members.length]);
  const whole = useMemo(() => teamPrompt({ name, outcome }, members, links), [name, outcome, members, links]);
  const m = members[at];
  const c = botColor(at);

  return (
    <div className="space-y-8">
      <TeamGraph members={members} outcome={outcome} layout={readLayout(layout)} links={links} at={at} onPick={pick} />
      <div>
        {/* The selected bot's own prompt. */}
        {m && (
          <section key={at} ref={detail} className="team-fade scroll-mt-24 self-start rounded-[28px] border border-line bg-white/60 p-5 md:p-7 dark:bg-white/[0.03]">
            <div className="flex items-start gap-3">
              <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-lg font-semibold text-white shadow-sm ${c.bg}`}>{at + 1}</span>
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-wider text-muted">Bước {at + 1} / {members.length}</p>
                <h3 className="text-xl font-semibold tracking-tight text-ink">{m.name}</h3>
                <p className="text-sm text-muted">{m.role}</p>
              </div>
            </div>
            <div className="mt-5 grid gap-2 text-sm sm:grid-cols-2">
              <p className="rounded-2xl bg-ink/[0.03] px-3.5 py-2.5 dark:bg-white/[0.04]">
                <span className="block text-[11px] font-medium uppercase tracking-wider text-muted">Nhận</span>
                <span className="text-ink">{at === 0 ? 'Yêu cầu của bạn' : members[at - 1].handoff || `Kết quả của ${members[at - 1].name}`}</span>
              </p>
              <p className={`rounded-2xl px-3.5 py-2.5 ${c.soft}`}>
                <span className="block text-[11px] font-medium uppercase tracking-wider opacity-80">Giao cho {at < members.length - 1 ? members[at + 1].name : 'bạn'}</span>
                <span>{m.handoff || 'Kết quả của bước này'}</span>
              </p>
            </div>
            {links.some(l => l.from === at || l.to === at) && (
              <div className="mt-2 space-y-1 rounded-2xl bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-900 dark:text-amber-200">
                {links.filter(l => l.from === at).map(l => <p key={`t${l.to}`}>⇄ Nhắn <b className="font-semibold">{members[l.to].name}</b> khi {l.when}</p>)}
                {links.filter(l => l.to === at).map(l => <p key={`f${l.from}`}>⇄ <b className="font-semibold">{members[l.from].name}</b> có thể nhắn bot này khi {l.when}</p>)}
              </div>
            )}
            <div className="mt-4 max-h-[26rem] overflow-auto whitespace-pre-wrap break-words rounded-2xl border border-line/70 bg-white/70 p-4 text-[15px] leading-relaxed text-ink md:p-5 dark:bg-black/20">{m.prompt}</div>
            <div className="mt-5"><CopyBar text={m.prompt} teamId={teamId} label="Copy prompt của bot" /></div>
            <div className="mt-5 flex items-center justify-between border-t border-line/60 pt-4 text-sm">
              <button type="button" onClick={() => setAt(i => Math.max(0, i - 1))} disabled={at === 0} className="text-muted hover:text-primary disabled:opacity-30">‹ Bot trước</button>
              <button type="button" onClick={() => setAt(i => Math.min(members.length - 1, i + 1))} disabled={at === members.length - 1} className="text-muted hover:text-primary disabled:opacity-30">Bot sau ›</button>
            </div>
          </section>
        )}
      </div>

      {/* The whole team as one prompt. */}
      <section className="rounded-[28px] bg-gradient-to-br from-primary/[0.08] via-transparent to-violet-500/[0.08] p-5 ring-1 ring-inset ring-primary/15 md:p-7">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink"><Play size={16} className="text-primary" />Chạy cả đội trong một lần</h2>
        <p className="mt-1 text-sm text-muted">Một prompt duy nhất: AI lần lượt đóng từng vai theo đúng thứ tự, bước sau dùng kết quả bước trước.</p>
        <details className="group mt-4">
          <summary className="cursor-pointer list-none text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Xem prompt cả đội ›</span><span className="hidden group-open:inline">Ẩn prompt</span>
          </summary>
          <div className="mt-3 max-h-[26rem] overflow-auto whitespace-pre-wrap break-words rounded-2xl border border-line/70 bg-white/70 p-4 font-sans text-[14px] leading-relaxed text-ink dark:bg-black/20">{whole}</div>
        </details>
        <div className="mt-5"><CopyBar text={whole} teamId={teamId} label="Copy prompt cả đội" /></div>
      </section>
    </div>
  );
}
