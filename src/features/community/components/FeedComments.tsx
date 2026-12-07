'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { CheckCircle2, CornerDownRight, Loader2, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import Avatar from '@/components/shared/Avatar';
import { FEED_LIMITS } from '../lib/limits';
import { MENTION_RE } from '../lib/mentions';
import type { FeedCommentView } from '../server/community';
import { createFeedCommentAction, deleteFeedCommentAction } from '../actions/community';
import { AiBadge, timeAgo } from './FeedPostCard';
import { useCommunityLinks } from './CommunityHost';

/*
 * A post's comments, threaded one level deep as on Facebook: top comments, each with its replies indented under a
 * thread line. "Trả lời" opens a small box under the thread; a reply to a reply joins the same thread and opens with
 * @their name (the server adds it). Replies written by a member's AI carry the same "qua Claude" badge as comments.
 * On a question, the asker marks one comment (or reply) as the answer: it turns green, its thread moves to the top.
 */

const profile = (a: { id: string; username: string | null }) => `/@${a.username ?? a.id}`;
/** Replies shown before "Xem thêm": the newest ones. */
const SHOWN_REPLIES = 2;

/** The text, with each @handle (whom a reply answers, or anyone mentioned) drawn as a link to their page. */
function Body({ content }: { content: string }) {
  const { m: main } = useCommunityLinks();
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of content.matchAll(MENTION_RE)) {
    const at = m.index + m[1].length;
    if (at > last) out.push(content.slice(last, at));
    out.push(<Link key={at} href={main(`/@${m[2].toLowerCase()}`)} className="rounded bg-primary/[0.08] px-1 font-semibold text-primary hover:bg-primary/15">@{m[2]}</Link>);
    last = at + 1 + m[2].length;
  }
  if (last < content.length) out.push(content.slice(last));
  return <>{out}</>;
}

function CommentBox({ placeholder, autoFocus, onSend, onCancel, signedIn, needLogin, small }: {
  placeholder: string; autoFocus?: boolean; onSend: (text: string) => Promise<boolean>; onCancel?: () => void;
  signedIn: boolean; needLogin: () => void; small?: boolean;
}) {
  const [draft, setDraft] = useState('');
  const [sending, startSend] = useTransition();
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (autoFocus) ref.current?.focus(); }, [autoFocus]);

  const send = () => {
    if (!signedIn) return needLogin();
    const text = draft.trim();
    if (!text || sending) return;
    startSend(async () => { if (await onSend(text)) setDraft(''); });
  };

  return (
    <form onSubmit={e => { e.preventDefault(); send(); }} className="flex items-end gap-2">
      <textarea ref={ref} value={draft} onChange={e => setDraft(e.target.value)} rows={1} maxLength={FEED_LIMITS.comment}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
          if (e.key === 'Escape' && onCancel) { e.preventDefault(); onCancel(); }
        }}
        onFocus={() => { if (!signedIn) needLogin(); }}
        placeholder={signedIn ? placeholder : 'Đăng nhập để bình luận'}
        className={`field-sizing-content block max-h-40 flex-1 resize-none rounded-2xl border border-line bg-white/80 text-ink outline-none transition placeholder:text-muted focus:border-primary focus:ring-[3px] focus:ring-primary/20 dark:bg-white/[0.04] ${
          small ? 'min-h-9 px-3 py-1.5 text-[16px] sm:text-[13.5px]' : 'min-h-10 px-3.5 py-2 text-[16px] sm:text-[14px]'}`} />
      <button type="submit" disabled={sending || !draft.trim()} aria-label={onCancel ? 'Gửi trả lời' : 'Gửi bình luận'}
        className={`flex shrink-0 items-center justify-center rounded-full bg-primary text-white transition hover:bg-primary/90 disabled:opacity-40 ${small ? 'h-9 w-9' : 'h-10 w-10'}`}>
        {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
      </button>
    </form>
  );
}

function CommentRow({ c, reply, onReply, onDelete, canDelete, replying, isAnswer, onAnswer }: {
  c: FeedCommentView; reply?: boolean; onReply?: () => void; onDelete: () => void; canDelete: boolean; replying?: boolean;
  /** The question's chosen answer. */
  isAnswer?: boolean;
  /** The asker's "Chọn làm lời giải" (or "Bỏ chọn" on the answer). */
  onAnswer?: () => void;
}) {
  const { m } = useCommunityLinks();
  return (
    <div id={`comment-${c.id}`} className="group flex scroll-mt-28 gap-2.5">
      <Link href={m(profile(c.author))} className="shrink-0">
        <Avatar src={c.author.image} name={c.author.name} size={reply ? 24 : 30} />
      </Link>
      <div className="min-w-0 flex-1">
        <div className={`inline-block max-w-full rounded-2xl rounded-tl-md px-3.5 py-2 transition ${
          isAnswer ? 'bg-emerald-50 ring-1 ring-inset ring-emerald-500/40 dark:bg-emerald-500/[0.1] dark:ring-emerald-400/30'
          : c.viaAi ? 'bg-violet-50/80 ring-1 ring-inset ring-violet-200/60 dark:bg-violet-500/[0.08] dark:ring-violet-400/20' : 'bg-ink/[0.04] dark:bg-white/[0.06]'
        } ${replying ? 'ring-2 ring-primary/30' : ''}`}>
          <p className="flex flex-wrap items-center gap-1.5 text-[13px]">
            <Link href={m(profile(c.author))} className="font-semibold text-ink hover:text-primary">{c.author.name ?? 'Thành viên'}</Link>
            {c.viaAi && <AiBadge client={c.aiClient} />}
            {c.choice && c.choice.length > 0 && (
              // On a poll: what this person voted for, so the comment reads with its reason.
              <span className="max-w-[16rem] truncate rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary" title={`Đã chọn: ${c.choice.join(', ')}`}>
                đã chọn {c.choice.join(', ')}
              </span>
            )}
            {isAnswer && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                <CheckCircle2 className="h-3 w-3" />Lời giải
              </span>
            )}
          </p>
          <p className={`mt-0.5 whitespace-pre-line break-words text-ink/90 ${reply ? 'text-[13.5px]' : 'text-[14px]'}`}><Body content={c.content} /></p>
        </div>
        <p className="mt-1 flex items-center gap-3 pl-2 text-[11px] font-medium text-muted">
          <span className="font-normal" suppressHydrationWarning>{timeAgo(c.createdAt)}</span>
          {onReply && (
            <button type="button" onClick={onReply} className={`transition hover:text-primary ${replying ? 'text-primary' : ''}`}>Trả lời</button>
          )}
          {onAnswer && (
            <button type="button" onClick={onAnswer}
              className={`inline-flex items-center gap-1 transition ${isAnswer ? 'text-emerald-700 hover:text-rose-600 dark:text-emerald-300' : 'text-emerald-700 hover:text-emerald-800 dark:text-emerald-300'}`}>
              {!isAnswer && <CheckCircle2 className="h-3 w-3" />}{isAnswer ? 'Bỏ chọn lời giải' : 'Chọn làm lời giải'}
            </button>
          )}
          {canDelete && (
            <button type="button" onClick={onDelete} className="opacity-0 transition hover:text-rose-600 group-hover:opacity-100 focus:opacity-100">Xoá</button>
          )}
        </p>
      </div>
    </div>
  );
}

export default function FeedComments({ postId, comments, hidden, signedIn, postCanDelete, needLogin, onAdded, onRemoved, answerId = null, onAnswer }: {
  postId: string; comments: FeedCommentView[]; hidden: boolean; signedIn: boolean; postCanDelete: boolean; needLogin: () => void;
  onAdded: (c: FeedCommentView) => void; onRemoved: (ids: string[]) => void;
  /** The question's chosen answer. */
  answerId?: string | null;
  /** Given to the asker of a question: choose a comment as the answer, or null to take it back. */
  onAnswer?: (c: FeedCommentView | null) => void;
}) {
  // The comment being answered, and the thread (top comment) its box sits under.
  const [replyTo, setReplyTo] = useState<{ id: string; thread: string; name: string } | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [, start] = useTransition();

  const ids = new Set(comments.map(c => c.id));
  // A reply whose top comment is gone (hidden for this reader) is shown as a top comment.
  const answer = comments.find(c => c.id === answerId);
  const answerThread = answer && (answer.parentId && ids.has(answer.parentId) ? answer.parentId : answer.id);
  // The answer's thread first, then the rest in order.
  const tops = comments.filter(c => !c.parentId || !ids.has(c.parentId))
    .sort((a, b) => Number(b.id === answerThread) - Number(a.id === answerThread));
  const answerProps = (c: FeedCommentView) => ({
    isAnswer: c.id === answerId,
    onAnswer: onAnswer ? () => onAnswer(c.id === answerId ? null : c) : undefined,
  });
  const repliesOf = (id: string) => comments.filter(c => c.parentId === id);

  const startReply = (c: FeedCommentView, thread: string) => {
    if (!signedIn) return needLogin();
    setReplyTo(r => (r?.id === c.id ? null : { id: c.id, thread, name: c.author.name ?? 'Thành viên' }));
    setExpanded(s => new Set(s).add(thread));
  };

  const send = async (text: string, reply?: string) => {
    const r = await createFeedCommentAction(postId, text, reply);
    if (!r.ok) { toast.error(r.error); return false; }
    onAdded(r.comment);
    if (reply) setReplyTo(null);
    return true;
  };

  const remove = (c: FeedCommentView) => start(async () => {
    const r = await deleteFeedCommentAction(c.id);
    if (!r.ok) { toast.error(r.error); return; }
    // Its replies go with it.
    onRemoved([c.id, ...repliesOf(c.id).map(x => x.id)]);
    if (replyTo && (replyTo.id === c.id || replyTo.thread === c.id)) setReplyTo(null);
  });

  const canDelete = (c: FeedCommentView) => c.canDelete || postCanDelete;

  return (
    <div className="mt-2 space-y-3 border-t border-line/60 pt-3">
      {comments.length === 0 ? (
        <p className="text-sm text-muted">Chưa có bình luận. Hãy là người đầu tiên.</p>
      ) : (
        <ul className="space-y-3.5">
          {tops.map(top => {
            const replies = repliesOf(top.id);
            // The answer's thread is shown whole, so the answer is never folded away.
            const open = expanded.has(top.id) || top.id === answerThread;
            const shown = open ? replies : replies.slice(-SHOWN_REPLIES);
            const boxHere = !hidden && replyTo?.thread === top.id;
            return (
              <li key={top.id}>
                <CommentRow c={top} {...answerProps(top)} canDelete={canDelete(top)} onDelete={() => remove(top)} replying={replyTo?.id === top.id}
                  onReply={hidden ? undefined : () => startReply(top, top.id)} />
                {(replies.length > 0 || boxHere) && (
                  // The thread: indented under the top comment's avatar, with a line down its left.
                  <div className="ml-[14px] mt-2 space-y-2.5 border-l-2 border-line/70 pl-[22px] dark:border-white/10">
                    {replies.length > shown.length && (
                      <button type="button" onClick={() => setExpanded(s => new Set(s).add(top.id))}
                        className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted transition hover:text-primary">
                        <CornerDownRight className="h-3.5 w-3.5" />Xem thêm {replies.length - shown.length} câu trả lời
                      </button>
                    )}
                    {shown.map(r => (
                      <CommentRow key={r.id} c={r} reply {...answerProps(r)} canDelete={canDelete(r)} onDelete={() => remove(r)} replying={replyTo?.id === r.id}
                        onReply={hidden ? undefined : () => startReply(r, top.id)} />
                    ))}
                    {boxHere && replyTo && (
                      <div>
                        <p className="mb-1.5 flex items-center gap-1.5 pl-1 text-[12px] text-muted">
                          <CornerDownRight className="h-3.5 w-3.5 text-primary" />
                          Đang trả lời <span className="font-semibold text-ink/80">{replyTo.name}</span>
                          <button type="button" onClick={() => setReplyTo(null)} aria-label="Huỷ trả lời"
                            className="ml-0.5 rounded-full p-0.5 transition hover:bg-ink/[0.06] hover:text-ink"><X className="h-3 w-3" /></button>
                        </p>
                        <CommentBox key={replyTo.id} small autoFocus placeholder={`Trả lời ${replyTo.name}…`} signedIn={signedIn} needLogin={needLogin}
                          onCancel={() => setReplyTo(null)} onSend={text => send(text, replyTo.id)} />
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!hidden && <CommentBox placeholder="Viết bình luận…" signedIn={signedIn} needLogin={needLogin} onSend={text => send(text)} />}
    </div>
  );
}
