'use client';

import { useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

type Result = { success: true } | { success: false; error: string };

/** A button that asks first, runs a server action, then refreshes (or goes to `after`). */
export default function ConfirmButton({ confirmText, action, done, after, className, children, title }: {
  confirmText: string;
  action: () => Promise<Result>;
  done: string;
  after?: string;
  className?: string;
  children: ReactNode;
  title?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} title={title} aria-label={title}
      className={cn('disabled:opacity-50', className)}
      onClick={() => {
        if (!confirm(confirmText)) return;
        start(async () => {
          const res = await action();
          if (!res.success) { toast.error(res.error); return; }
          toast.success(done);
          if (after) router.push(after); else router.refresh();
        });
      }}>
      {children}
    </button>
  );
}
