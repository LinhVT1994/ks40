'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { declineContributorAction } from '@/features/admin/actions/user';
import type { User } from '@/features/admin/data/users';

const STATUS = {
  PENDING: { label: 'Chờ duyệt', className: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400' },
  APPROVED: { label: 'Đã duyệt', className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' },
  DECLINED: { label: 'Đã từ chối', className: 'bg-zinc-100 text-zinc-600 dark:bg-white/10 dark:text-slate-400' },
} as const;

/**
 * A member's request to write for Lenote, in the user details window. Approving is turning on
 * "Quyền viết bài" above and saving; declining is here.
 */
export default function ContributorRequest({ userId, request, granting }: {
  userId: string;
  request: NonNullable<User['contributor']>;
  /** "Quyền viết bài" was just switched on but not saved yet. */
  granting: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Shown at once after "Từ chối"; follows the request again when the window shows someone else.
  const [current, setCurrent] = useState(request.status);
  useEffect(() => setCurrent(request.status), [request.status, userId]);
  const status = STATUS[current];

  const decline = () => startTransition(async () => {
    await declineContributorAction(userId);
    setCurrent('DECLINED');
    router.refresh();
  });

  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-widest text-zinc-500 mb-3">Đăng ký cộng tác viên</p>
      <div className="rounded-xl border border-zinc-300 dark:border-white/10 p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {request.fields.map(f => (
              <span key={f} className="text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary">{f}</span>
            ))}
          </div>
          <span className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full ${status.className}`}>{status.label}</span>
        </div>
        <p className="text-sm leading-relaxed text-zinc-700 dark:text-slate-300 whitespace-pre-line">{request.description || <span className="italic text-zinc-400">Không có mô tả</span>}</p>
        <p className="text-[11px] text-zinc-500">Gửi ngày {new Date(request.createdAt).toLocaleDateString('vi-VN')}</p>
        {current === 'PENDING' && (
          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-zinc-500">
              {granting ? 'Lưu để duyệt và báo cho thành viên.' : 'Duyệt: bật "Quyền viết bài" ở trên rồi lưu.'}
            </p>
            <button type="button" onClick={decline} disabled={pending}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-zinc-300 dark:border-white/10 text-zinc-600 dark:text-slate-300 hover:bg-zinc-50 dark:hover:bg-white/5 disabled:opacity-50">
              {pending && <Loader2 className="w-3 h-3 animate-spin" />} Từ chối
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
