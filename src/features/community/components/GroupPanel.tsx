'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, Check, Copy, Crown, LogOut, RefreshCw, UserMinus, Users } from 'lucide-react';
import { toast } from 'sonner';
import Avatar from '@/components/shared/Avatar';
import { archiveSpaceAction, leaveGroupAction, listMembersAction, removeMemberAction, resetInviteAction } from '../actions/community';

/** A group's side panel: its members; for the owner, the invite link (copy, or a new one) and removing members. */

type Member = Awaited<ReturnType<typeof listMembersAction>>[number];

export default function GroupPanel({ spaceId, isOwner, inviteCode: initialCode }: { spaceId: string; isOwner: boolean; inviteCode: string | null }) {
  const router = useRouter();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [code, setCode] = useState(initialCode);
  const [copied, setCopied] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [pending, start] = useTransition();
  const link = code ? `${typeof location !== 'undefined' ? location.origin : ''}/community/join/${code}` : '';

  useEffect(() => { void listMembersAction(spaceId).then(setMembers); }, [spaceId]);

  const copy = async () => {
    await navigator.clipboard.writeText(link).catch(() => {});
    setCopied(true); setTimeout(() => setCopied(false), 1600);
  };
  const reset = () => start(async () => {
    const r = await resetInviteAction(spaceId);
    if (r.ok) { setCode(r.code); toast.success('Đã tạo link mới. Link cũ không dùng được nữa.'); } else toast.error(r.error);
  });
  const remove = (userId: string) => start(async () => {
    const r = await removeMemberAction(spaceId, userId);
    if (r.ok) setMembers(m => m?.filter(x => x.user.id !== userId) ?? null); else toast.error(r.error);
  });
  const leave = () => start(async () => {
    const r = await leaveGroupAction(spaceId);
    if (r.ok) { toast.success('Đã rời nhóm.'); router.push('/community'); } else toast.error(r.error);
  });
  const archive = () => start(async () => {
    const r = await archiveSpaceAction(spaceId);
    if (r.ok) { toast.success('Đã lưu trữ nhóm.'); router.push('/community'); } else toast.error(r.error);
  });

  return (
    <div className="space-y-4">
      {isOwner && code && (
        <section className="rounded-3xl border border-primary/20 bg-primary/[0.04] p-4">
          <p className="text-sm font-semibold text-ink">Mời vào nhóm</p>
          <p className="mt-0.5 text-xs text-muted">Ai có link này và đã đăng nhập đều vào được nhóm.</p>
          <div className="mt-3 flex items-center gap-1.5 rounded-xl border border-line bg-white px-2.5 py-1.5 dark:bg-white/5">
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-ink/80" suppressHydrationWarning>{link}</span>
            <button type="button" onClick={copy} aria-label="Copy link mời" className="rounded-lg p-1.5 text-muted hover:bg-ink/[0.05] hover:text-primary">
              {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
          <button type="button" onClick={reset} disabled={pending} className="mt-2 inline-flex items-center gap-1 text-xs text-muted hover:text-primary">
            <RefreshCw className="h-3 w-3" />Tạo link mới
          </button>
        </section>
      )}

      <section className="rounded-3xl border border-line p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Users className="h-4 w-4" />Thành viên {members && <span className="font-normal text-muted">{members.length}</span>}</p>
        <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto">
          {members === null
            ? Array.from({ length: 3 }, (_, i) => <li key={i} className="h-8 animate-pulse rounded-xl bg-ink/[0.05]" />)
            : members.map(m => (
              <li key={m.user.id} className="group flex items-center gap-2.5">
                <Avatar src={m.user.image} name={m.user.name} size={28} />
                <span className="min-w-0 flex-1 truncate text-sm text-ink">{m.user.name}</span>
                {m.role === 'OWNER'
                  ? <Crown className="h-3.5 w-3.5 text-amber-500" aria-label="Chủ nhóm" />
                  : isOwner && (
                    <button type="button" onClick={() => remove(m.user.id)} disabled={pending} aria-label={`Xoá ${m.user.name} khỏi nhóm`}
                      className="rounded-md p-1 text-muted opacity-0 transition hover:text-rose-600 group-hover:opacity-100 focus:opacity-100"><UserMinus className="h-3.5 w-3.5" /></button>
                  )}
              </li>
            ))}
        </ul>
      </section>

      {isOwner ? (
        confirmArchive ? (
          <p className="flex flex-wrap items-center gap-2 px-1 text-xs text-muted">
            Ẩn nhóm khỏi Feed của mọi thành viên?
            <button type="button" onClick={archive} disabled={pending} className="font-semibold text-rose-600 hover:underline">Lưu trữ</button>
            <button type="button" onClick={() => setConfirmArchive(false)} className="hover:underline">Thôi</button>
          </p>
        ) : (
          <button type="button" onClick={() => setConfirmArchive(true)} className="inline-flex items-center gap-1.5 px-1 text-xs text-muted hover:text-rose-600">
            <Archive className="h-3.5 w-3.5" />Lưu trữ nhóm
          </button>
        )
      ) : (
        <button type="button" onClick={leave} disabled={pending} className="inline-flex items-center gap-1.5 px-1 text-xs text-muted hover:text-rose-600">
          <LogOut className="h-3.5 w-3.5" />Rời nhóm
        </button>
      )}
    </div>
  );
}
