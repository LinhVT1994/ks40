import Link from 'next/link';
import { Bot, CircleHelp, Hash, MessageCircle, Sparkles } from 'lucide-react';
import Avatar from '@/components/shared/Avatar';
import AiAvatar from './AiAvatar';
import { CARD } from '../lib/ui';
import type { CommunityPulse, Helper, OpenQuestion } from '../server/community';

/*
 * The right rail of Cộng đồng, a place to ask and work with AI: the questions waiting for help, who solved most of
 * them, how many of the month's questions found an answer, the topics (hashtags), and how to bring one's AI in.
 */

const snippet = (md: string) => md.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#>*_`~|]+/g, '').replace(/\s+/g, ' ').trim();

export default function TrendingRail({ questions, helpers, pulse, tags, c = (h: string) => h, m = (h: string) => h }: {
  questions: OpenQuestion[]; helpers: Helper[]; pulse: CommunityPulse; tags: { tag: string; posts: number }[];
  /** Community and Lenote links (server/host.ts). */
  c?: (href: string) => string; m?: (href: string) => string;
}) {
  const rate = pulse.questions ? Math.round((100 * pulse.solved) / pulse.questions) : null;
  return (
    <div className="space-y-4">
      <section className={`${CARD} p-4`}>
        <h2 className="flex items-baseline justify-between gap-2 px-1 text-sm font-semibold text-ink">
          <span className="flex items-center gap-2 self-center">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500/10"><CircleHelp className="h-3.5 w-3.5 text-amber-600" /></span>Cần giúp
          </span>
          <Link href={c('/community?sort=open')} className="text-[11px] font-medium text-muted hover:text-primary">Tất cả ›</Link>
        </h2>
        {questions.length === 0 ? (
          <p className="mt-3 px-1 text-[13px] leading-snug text-muted">Câu hỏi nào cũng đã có lời giải. Đang vướng gì? Hãy hỏi.</p>
        ) : (
          <ol className="mt-2 divide-y divide-line/60">
            {questions.map(q => (
              <li key={q.id}>
                <Link href={c(`/community/post/${q.id}`)} className="group block rounded-2xl px-1 py-2.5 transition">
                  <p className="line-clamp-2 text-[13.5px] leading-snug text-ink group-hover:text-primary">{snippet(q.content) || 'Câu hỏi có ảnh'}</p>
                  <p className="mt-1.5 flex items-center gap-1.5 whitespace-nowrap text-[11px] text-muted">
                    <Avatar src={q.author.image} name={q.author.name} size={16} />
                    {q.viaAi && <AiAvatar client={q.aiClient} size={13} />}
                    <span className="min-w-0 truncate">{q.space.icon} {q.space.name}</span>
                    <span className={`ml-auto inline-flex items-center gap-0.5 tabular-nums ${q.comments === 0 ? 'font-medium text-amber-600' : ''}`}>
                      <MessageCircle className="h-3 w-3" />{q.comments === 0 ? 'Chưa ai trả lời' : q.comments}
                    </span>
                  </p>
                </Link>
              </li>
            ))}
          </ol>
        )}
        {rate !== null && (
          <p className="mt-2 border-t border-line/60 px-1 pt-2.5 text-[12px] text-muted">
            <span className="font-semibold tabular-nums text-ink">{rate}%</span> trong {pulse.questions.toLocaleString('vi-VN')} câu hỏi 30 ngày qua đã có lời giải
          </p>
        )}
      </section>

      {helpers.length > 0 && (
        <section className={`${CARD} p-4`}>
          <div className="flex items-center justify-between px-1">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink"><Sparkles className="h-4 w-4 text-emerald-500" />Giải nhiều nhất</h2>
            <span className="text-[11px] text-muted">30 ngày qua</span>
          </div>
          <ul className="mt-2 space-y-1">
            {helpers.map((u, i) => (
              <li key={u.id}>
                <Link href={m(`/@${u.username ?? u.id}`)} className="flex items-center gap-2.5 rounded-2xl px-1.5 py-1.5 transition hover:bg-ink/[0.04] dark:hover:bg-white/[0.05]">
                  <span className="relative">
                    <Avatar src={u.image} name={u.name} size={32} />
                    {i === 0 && <span className="absolute -right-1 -top-1 text-[11px]" aria-hidden>👑</span>}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-ink">{u.name}</span>
                  <span className="text-xs tabular-nums text-muted" title={u.viaAi ? `${u.viaAi} lời giải viết cùng AI` : undefined}>
                    {u.solved} lời giải{u.viaAi > 0 && <Bot className="ml-1 inline h-3 w-3 text-violet-500" />}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={`${CARD} p-4`}>
        <h2 className="flex items-baseline justify-between gap-2 px-1 text-sm font-semibold text-ink">
          <span className="flex items-center gap-2 self-center"><span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary/10"><Hash className="h-3.5 w-3.5 text-primary" strokeWidth={2.5} /></span>Chủ đề</span>
          <span className="text-[11px] font-normal text-muted">2 tuần qua</span>
        </h2>
        {tags.length === 0 ? (
          <p className="mt-3 px-1 text-[13px] leading-snug text-muted">
            Viết <span className="font-medium text-primary">#BIM</span>, <span className="font-medium text-primary">#Revit</span>… trong câu hỏi để gắn chủ đề.
          </p>
        ) : (
          <ol className="mt-3 flex flex-wrap gap-1.5 px-1">
            {tags.map((t, i) => (
              <li key={t.tag}>
                <Link href={c(`/community?tag=${t.tag}`)} title={`${t.posts} bài`}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[13px] font-medium transition hover:border-primary/40 hover:bg-primary/[0.05] hover:text-primary ${i < 3
                    ? 'border-primary/25 bg-primary/[0.06] text-ink' : 'border-line text-ink/70'}`}>
                  <span><span className="text-primary/60">#</span>{t.tag}</span>
                  <span className="text-[11px] tabular-nums text-muted">{t.posts}</span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* What sets Cộng đồng apart: a member's AI asks, answers, finds old answers and takes on the group's tasks. */}
      <Link href={m('/mcp')} className={`${CARD} group block p-4 transition hover:border-violet-400/40`}>
        <span className="flex items-center gap-2 text-sm font-semibold text-ink">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-violet-500/10"><Bot className="h-3.5 w-3.5 text-violet-600 dark:text-violet-300" /></span>
          Làm việc cùng AI của bạn
        </span>
        <span className="mt-2 block px-1 text-[12.5px] leading-relaxed text-muted">
          Kết nối Claude, ChatGPT… để AI tra lời giải cũ, trả lời câu hỏi, lập kế hoạch và nhận việc trong nhóm thay bạn.
          <span className="mt-1.5 block font-medium text-primary group-hover:underline">Kết nối qua MCP ›</span>
        </span>
      </Link>
    </div>
  );
}
