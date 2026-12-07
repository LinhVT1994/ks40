'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { UserPlus, Users, X } from 'lucide-react';
import Avatar from '@/components/shared/Avatar';
import GroupPanel from './GroupPanel';
import { listMembersAction } from '../actions/community';

/*
 * A group's members, from its header: a few faces and the count. A click opens the group panel in a dialog: everyone in
 * it, the invite link (for its owner), and leaving or archiving the group.
 */

type Member = Awaited<ReturnType<typeof listMembersAction>>[number];

export default function GroupMembersButton({ spaceId, isOwner, inviteCode, count }: {
  spaceId: string; isOwner: boolean; inviteCode: string | null; count: number;
}) {
  const [open, setOpen] = useState(false);
  const [faces, setFaces] = useState<Member[]>([]);
  useEffect(() => { void listMembersAction(spaceId).then(m => setFaces(m.slice(0, 4))); }, [spaceId]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-full bg-white/80 py-1 pl-1 pr-3 ring-1 ring-line/70 transition hover:ring-primary/40 hover:text-primary dark:bg-white/[0.05]">
        <span className="flex -space-x-1.5">
          {faces.length ? faces.map(m => (
            <span key={m.user.id} className="rounded-full ring-2 ring-white dark:ring-slate-900"><Avatar src={m.user.image} name={m.user.name} size={22} /></span>
          )) : <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-ink/[0.06]"><Users className="h-3 w-3 text-muted" /></span>}
        </span>
        <span><b className="font-semibold tabular-nums text-ink">{count}</b> <span className="text-muted">thành viên</span></span>
      </button>
      {isOwner && (
        <button type="button" onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 font-medium text-white shadow-[0_6px_16px_-8px] shadow-primary/70 transition hover:bg-primary/90">
          <UserPlus className="h-3.5 w-3.5" />Mời bạn
        </button>
      )}

      {open && createPortal(
        <div className="fixed inset-0 z-[300] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Thành viên nhóm">
          <button type="button" aria-label="Đóng" onClick={() => setOpen(false)} className="absolute inset-0 bg-zinc-950/50 backdrop-blur-sm" />
          <div className="relative max-h-[85vh] w-full max-w-md overflow-y-auto rounded-3xl border border-line bg-white p-5 shadow-2xl dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-ink">Thành viên nhóm</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Đóng" className="rounded-full p-1.5 text-muted hover:bg-ink/[0.05]"><X className="h-4 w-4" /></button>
            </div>
            <GroupPanel spaceId={spaceId} isOwner={isOwner} inviteCode={inviteCode} />
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
