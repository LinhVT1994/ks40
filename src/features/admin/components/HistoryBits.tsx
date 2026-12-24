'use client';

import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

/* What the history of emails and that of notifications share. */

export const card = 'rounded-2xl border border-zinc-300 bg-white dark:border-white/10 dark:bg-white/[0.02]';
export const at = (d: Date) => new Date(d).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const share = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '0%');
/** Loads again when `key` changes; undefined while loading, null when it failed. */
export function useLoad<T>(key: string, load: () => Promise<T>): T | null | undefined {
  const [got, setGot] = useState<{ key: string; data: T | null }>();
  useEffect(() => {
    let stale = false;
    load().catch(() => null).then(data => { if (!stale) setGot({ key, data }); });
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` names everything `load` reads
  }, [key]);
  return got?.key === key ? got.data : undefined;
}

export const Wait = ({ failed }: { failed: boolean }) => (
  <p className="grid h-32 place-items-center text-sm text-zinc-500">{failed ? 'Không tải được. Bạn thử tải lại trang.' : <Loader2 className="h-5 w-5 animate-spin" aria-label="Đang tải" />}</p>
);
